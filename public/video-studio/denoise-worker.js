// Noise reduction by spectral gating, run off the main thread.
// 1. STFT (Hann, 2048 samples, hop 512).
// 2. Noise profile per frequency bin = mean magnitude of the quietest 20 % of frames
//    (steady noise: fan, air conditioner, hiss, hum, room tone).
// 3. Per-bin gain g = max(floor, 1 − α·noise/magnitude), smoothed across neighbouring
//    bins and over time (fast attack, slow release) to avoid "musical noise".
// 4. Inverse STFT with weighted overlap-add.
// strength 0..1: α = 1 + 1.5·s, floor = 0.06 + 0.94·(1 − s)^1.6 (s = 0.6 → about −12 dB, s = 1 → about −24 dB on pure noise).
const N = 2048, HOP = 512, BINS = N / 2 + 1;

const win = new Float32Array(N);
for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
const rev = new Uint32Array(N);
for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
const cosT = new Float32Array(N / 2), sinT = new Float32Array(N / 2);
for (let i = 0; i < N / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / N); sinT[i] = Math.sin(2 * Math.PI * i / N); }

// In-place iterative radix-2 FFT; inverse when inv is true (unscaled).
function fft(re, im, inv) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N; size <<= 1) {
    const half = size >> 1, step = N / size;
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < half; k++) {
        const c = cosT[k * step], s = inv ? sinT[k * step] : -sinT[k * step];
        const a = start + k, b = a + half;
        const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  }
}

function processChannel(x, strength, report) {
  const len = x.length, frames = Math.max(1, Math.ceil((len + N) / HOP));
  const pad = N; // frame f covers samples [f*HOP - pad, f*HOP - pad + N)
  const re = new Float32Array(N), im = new Float32Array(N);
  const frameAt = (f) => {
    const o = f * HOP - pad;
    for (let i = 0; i < N; i++) { const k = o + i; re[i] = k >= 0 && k < len ? x[k] * win[i] : 0; im[i] = 0; }
    fft(re, im, false);
  };
  // Pass 1: frame energies and magnitudes of a sample of frames for the noise profile.
  const energy = new Float32Array(frames);
  const sampleEvery = Math.max(1, Math.floor(frames / 1500));
  const sampled = [];
  for (let f = 0; f < frames; f += sampleEvery) {
    frameAt(f);
    const mag = new Float32Array(BINS); let e = 0;
    for (let k = 0; k < BINS; k++) { const m = Math.hypot(re[k], im[k]); mag[k] = m; e += m * m; }
    energy[f] = e; sampled.push([e, mag]);
  }
  // Ignore digital silence (padding, muted parts) when looking for the noise floor.
  const live = sampled.filter(([e]) => e > 1e-9);
  const pool = (live.length ? live : sampled).sort((a, b) => a[0] - b[0]);
  const take = Math.max(1, Math.round(pool.length * 0.2));
  const noise = new Float32Array(BINS);
  for (let i = 0; i < take; i++) { const m = pool[i][1]; for (let k = 0; k < BINS; k++) noise[k] += m[k]; }
  for (let k = 0; k < BINS; k++) noise[k] /= take;

  const alpha = 1 + 1.5 * strength, floor = 0.06 + 0.94 * Math.pow(1 - strength, 1.6);
  const out = new Float32Array(len), norm = new Float32Array(len);
  const g = new Float32Array(BINS), gs = new Float32Array(BINS), prev = new Float32Array(BINS).fill(1);
  for (let f = 0; f < frames; f++) {
    frameAt(f);
    for (let k = 0; k < BINS; k++) { const m = Math.hypot(re[k], im[k]) + 1e-12; g[k] = Math.max(floor, 1 - alpha * noise[k] / m); }
    for (let k = 0; k < BINS; k++) gs[k] = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(BINS - 1, k + 1)]) / 4;
    for (let k = 0; k < BINS; k++) { const v = gs[k] >= prev[k] ? gs[k] : prev[k] * 0.65 + gs[k] * 0.35; prev[k] = v;
      re[k] *= v; im[k] *= v; if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; } }
    fft(re, im, true);
    const o = f * HOP - pad;
    for (let i = 0; i < N; i++) { const k = o + i; if (k < 0 || k >= len) continue; out[k] += re[i] / N * win[i]; norm[k] += win[i] * win[i]; }
    if ((f & 255) === 0) report(f / frames);
  }
  for (let i = 0; i < len; i++) out[i] = norm[i] > 1e-6 ? out[i] / norm[i] : 0;
  return out;
}

self.onmessage = (e) => {
  const { id, channels, strength } = e.data;
  try {
    const outs = channels.map((ch, c) => processChannel(ch, strength, (p) => self.postMessage({ id, progress: (c + p) / channels.length })));
    self.postMessage({ id, done: true, channels: outs }, outs.map((o) => o.buffer));
  } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
