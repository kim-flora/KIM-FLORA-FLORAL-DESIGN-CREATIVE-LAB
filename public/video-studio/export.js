// Export: renders every frame through the same Compositor used by the preview,
// encodes H.264 with WebCodecs, mixes audio offline and writes a real MP4.
import { Mp4Muxer } from './mp4-mux.js';
import { demuxVideo, DecodeReader } from './mp4-demux.js';
import { Assets, overlayMedia } from './overlays.js';
import { decodeMedia, denoised, forgetAudio } from './audio-fx.js';
import { fontFaces } from './text-fx.js';
import { Compositor, segments, activeSegments, duration, outputSize, sourceTime, audioGainAt } from './engine.js';

const bitrates = { high:1, medium:.6, light:.35 };
export function exportPlan(project){
  const [W,H]=outputSize(project.canvas.ratio, project.export.short), fps=project.export.fps;
  const base=16e6*(W*H)/(1080*1920)*(fps>30?1.5:1);   // 16 Mbps at 1080×1920/30 fps ≈ phone camera bitrate
  return { W, H, fps, bitrate:Math.round(base*(bitrates[project.export.quality]||1)), duration:duration(project) };
}
// Frames go to the encoder as BT.709 limited-range I420, the format phone cameras record and every
// player expects. Handing the encoder the RGB canvas makes Chrome tag the file full-range + sRGB,
// which many phone galleries and apps misread (washed or over-contrasty, shifted colours).
let yuvBuf=null, yuvOk=true;
function toVideoFrame(ctx,canvas,W,H,timestamp,duration){
  if(yuvOk&&W%2===0&&H%2===0){
    try{
      const d=ctx.getImageData(0,0,W,H).data, n=W*H, q=n>>2;
      if(!yuvBuf||yuvBuf.length!==n+2*q) yuvBuf=new Uint8Array(n+2*q);
      const Yp=yuvBuf, U0=n, V0=n+q, W2=W>>1;
      for(let i=0,j=0;j<n;i+=4,j++) Yp[j]=(16896+187*d[i]+629*d[i+1]+63*d[i+2])>>10;
      for(let y=0;y<H;y+=2) for(let x=0;x<W;x+=2){
        const a=(y*W+x)*4, b=a+W*4;
        const r=d[a]+d[a+4]+d[b]+d[b+4], g=d[a+1]+d[a+5]+d[b+1]+d[b+5], bl=d[a+2]+d[a+6]+d[b+2]+d[b+6], k=(y>>1)*W2+(x>>1);
        Yp[U0+k]=(526336-103*r-347*g+450*bl)>>12; Yp[V0+k]=(526336+450*r-409*g-41*bl)>>12;
      }
      return new VideoFrame(yuvBuf,{format:'I420',codedWidth:W,codedHeight:H,timestamp,duration,
        colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}});
    }catch(e){ yuvOk=false; console.warn('I420 path unavailable, using canvas frames',e); }
  }
  return new VideoFrame(canvas,{timestamp,duration});
}
async function pickVideoCodec(W,H,fps,bitrate){
  const mbs=Math.ceil(W/16)*Math.ceil(H/16), list=[];
  if(mbs<=8192&&fps<=30) list.push('avc1.640028','avc1.4d0028');
  if(mbs<=8704) list.push('avc1.64002a','avc1.4d002a');
  list.push('avc1.640033','avc1.4d0033');
  for(const codec of list){
    const cfg={codec,width:W,height:H,bitrate,framerate:fps,avc:{format:'avc'},latencyMode:'quality',bitrateMode:'variable'};
    try{ if((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; }catch{}
  }
  return null;
}
async function pickAudioCodec(){
  for(const [codec,name] of [['mp4a.40.2','aac'],['opus','opus']]){
    const cfg={codec,sampleRate:48000,numberOfChannels:2,bitrate:160000};
    try{ if((await AudioEncoder.isConfigSupported(cfg)).supported) return {cfg,name}; }catch{}
  }
  return null;
}
export async function checkSupport(){
  const res={webcodecs:typeof VideoEncoder!=='undefined'&&typeof AudioEncoder!=='undefined', h264:false, audio:null, webgl2:!!document.createElement('canvas').getContext('webgl2')};
  if(res.webcodecs){ res.h264=!!(await pickVideoCodec(1080,1920,30,8e6)); res.audio=(await pickAudioCodec())?.name||null; }
  return res;
}

const trackCache=new Map();
function trackFor(media){ if(!trackCache.has(media.id)) trackCache.set(media.id, demuxVideo(media.blob).catch(()=>null)); return trackCache.get(media.id); }
export function forgetMedia(id){ trackCache.delete(id); forgetAudio(id); }
// Decoded audio, noise-reduced when the item asks for it.
async function audioFor(media,strength){
  if(strength>0){ try{ const b=await denoised(media,strength); if(b) return b; }catch{} }
  return decodeMedia(media);
}
export async function mixAudio(project,getMedia,total){
  const segs=segments(project), jobs=[];
  if(project.originalAudio) for(const s of segs){ const c=s.clip; if(c.kind==='video'&&!c.muted&&(c.volume??1)>0) jobs.push({kind:'clip',s}); }
  for(const a of project.audio) if((a.volume??1)>0&&a.start<total) jobs.push({kind:'music',a});
  for(const o of project.overlays||[]) if(o.kind==='pip'&&!o.isImage&&!o.muted&&(o.volume??1)>0&&o.start<total) jobs.push({kind:'pip',o});
  if(!jobs.length) return null;
  const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(total*48000)),48000);
  let any=false;
  for(const j of jobs){
    const item=j.kind==='clip'?j.s.clip:j.kind==='pip'?j.o:j.a;
    const m=getMedia(item.mediaId); if(!m?.blob) continue;
    const buf=await audioFor(m,item.denoise||0); if(!buf) continue;
    const src=ctx.createBufferSource(), g=ctx.createGain(); src.buffer=buf; src.connect(g); g.connect(ctx.destination);
    if(j.kind==='clip'){
      // The gain curve is sampled from the same function the preview uses,
      // so clip fades and transition crossfades sound identical.
      const s=j.s, c=s.clip, end=Math.min(total,s.end), len=end-s.start; if(len<=0) continue;
      src.playbackRate.value=c.speed||1;
      const n=Math.max(2,Math.ceil(len*100)), curve=new Float32Array(n);
      for(let i=0;i<n;i++) curve[i]=audioGainAt(segs,s,s.start+len*i/(n-1));
      g.gain.setValueCurveAtTime(curve,s.start,len);
      src.start(s.start, c.in); src.stop(end);
    } else if(j.kind==='pip'){
      const o=j.o, v=o.volume??1, end=Math.min(total,o.end,o.start+Math.max(0,buf.duration-(o.in||0))); if(end<=o.start) continue;
      const fade=o.anim==='none'?0:Math.min(.3,(end-o.start)/2);
      g.gain.setValueAtTime(fade?0:v,o.start); if(fade){ g.gain.linearRampToValueAtTime(v,o.start+fade); g.gain.setValueAtTime(v,end-fade); g.gain.linearRampToValueAtTime(0,end); }
      src.start(o.start,o.in||0); src.stop(end);
    } else {
      const a=j.a, v=a.volume??1, end=Math.min(total,a.start+(a.out-a.in));
      if(end<=a.start) continue;
      g.gain.setValueAtTime(a.fadeIn>0?0:v, a.start);
      if(a.fadeIn>0) g.gain.linearRampToValueAtTime(v, a.start+a.fadeIn);
      if(a.fadeOut>0){ g.gain.setValueAtTime(v, Math.max(a.start,end-a.fadeOut)); g.gain.linearRampToValueAtTime(0,end); }
      src.start(a.start, a.in); src.stop(end);
    }
    any=true;
  }
  return any ? await ctx.startRendering() : null;
}

function waitEvent(el,name,ms=8000){
  return new Promise((res,rej)=>{ const t=setTimeout(()=>{cleanup();rej(Error('Trình duyệt không phản hồi khi đọc video ('+name+').'));},ms);
    const ok=()=>{cleanup();res();}, bad=()=>{cleanup();rej(Error('Không đọc được tệp video – định dạng/codec có thể chưa được hỗ trợ.'));};
    const cleanup=()=>{clearTimeout(t);el.removeEventListener(name,ok);el.removeEventListener('error',bad);};
    el.addEventListener(name,ok,{once:true}); el.addEventListener('error',bad,{once:true}); });
}
async function seekTo(v,time){
  if(Math.abs(v.currentTime-time)<1e-4&&v.readyState>=2) return;
  const p=waitEvent(v,'seeked'); v.currentTime=time; await p;
  // Make sure the decoded frame for this position is the one presented.
  if('requestVideoFrameCallback' in v) await Promise.race([new Promise(r=>v.requestVideoFrameCallback(()=>r())),new Promise(r=>setTimeout(r,120))]);
}

// Frame sources. Each returns {img, w, h, rot} for a source time.
class ImageReader {
  constructor(blob){ this.blob=blob; this.mode='image'; }
  async frameAt(){ this.bmp??=await createImageBitmap(this.blob); return {img:this.bmp,w:this.bmp.width,h:this.bmp.height,rot:0}; }
  close(){ this.bmp?.close(); }
}
class SeekReader { // fallback for files WebCodecs cannot demux/decode
  constructor(url){ this.url=url; this.mode='seek'; this.v=document.createElement('video'); this.v.muted=true; this.v.playsInline=true; this.v.preload='auto'; }
  async frameAt(st){ if(!this.loaded){ this.v.src=this.url; await waitEvent(this.v,'loadeddata'); this.loaded=true; } await seekTo(this.v,st); return {img:this.v,w:this.v.videoWidth,h:this.v.videoHeight,rot:0}; }
  close(){ this.v.removeAttribute('src'); this.v.load(); }
}

/**
 * @param opts {project, getMedia, presets, onProgress(fraction, label), signal, mode:'auto'|'seek'}
 * @returns {blob, info}
 */
export async function exportVideo({project, getMedia, presets, onProgress=()=>{}, signal, mode='auto', masks=null, faces=null}){
  const plan=exportPlan(project), {W,H,fps}=plan, total=plan.duration;
  if(!project.clips.length||total<=0) throw Error('Chưa có clip nào trên timeline.');
  if(typeof VideoEncoder==='undefined') throw Error('Trình duyệt này chưa hỗ trợ WebCodecs. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.');
  const vcfg=await pickVideoCodec(W,H,fps,plan.bitrate);
  if(!vcfg) throw Error(`Thiết bị không mã hóa được H.264 ở ${W}×${H} ${fps}fps. Hãy giảm độ phân giải hoặc FPS.`);
  const abortCheck=()=>{ if(signal?.aborted) throw new DOMException('Đã hủy xuất video.','AbortError'); };
  for(const c of project.clips){ const m=getMedia(c.mediaId); if(!m?.url) throw Error(`Clip "${m?.name||c.mediaId}" thiếu tệp gốc. Hãy liên kết lại trước khi xuất.`); }

  // Make sure web fonts used by text are ready, so exported frames match the preview.
  try{ await Promise.race([Promise.all(['Inter','Playfair Display',...fontFaces].map(f=>document.fonts.load(`700 40px "${f}"`))),new Promise(r=>setTimeout(r,4000))]); }catch{}
  onProgress(0,'Đang trộn âm thanh…');
  const mixed=await mixAudio(project,getMedia,total); abortCheck();
  const acodec=mixed?await pickAudioCodec():null;
  if(mixed&&!acodec) throw Error('Trình duyệt không mã hóa được âm thanh (AAC/Opus).');

  const muxer=new Mp4Muxer({video:{width:W,height:H,fps,timescale:fps*1000}, audio:acodec?{codec:acodec.name,sampleRate:48000,channels:2}:null});
  let encErr=null;
  const venc=new VideoEncoder({output:(c,m)=>muxer.addVideoChunk(c,m), error:e=>encErr=e});
  venc.configure(vcfg);
  const comp=new Compositor(); comp.presets=presets; comp.masks=masks; comp.faces=faces;
  const assets=new Assets(getMedia); await assets.preload(overlayMedia(project.overlays)); comp.assets=assets;
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true}); let hdrSeen=false;
  const frameDur=1e6/fps, totalFrames=Math.max(1,Math.round(total*fps)), gop=fps*2;
  const readers=new Map(), usedModes=new Set();
  const openReader=async(seg,st)=>{
    const m=getMedia(seg.clip.mediaId);
    if(seg.clip.kind==='image') return new ImageReader(m.blob);
    const track=mode==='seek'?null:await trackFor(m);
    return track?new DecodeReader(track,st,signal):new SeekReader(m.url);
  };
  try{
    for(let k=0;k<totalFrames;k++){
      abortCheck(); if(encErr) throw encErr;
      const t=(k+.5)/fps, act=activeSegments(project,t), layers=[];
      // Close sources of clips that have finished.
      for(const [id,r] of readers){ const pip=id.startsWith('pip#')?(project.overlays||[]).find(o=>'pip#'+o.id===id):null;
        if(pip?t>=pip.start&&t<pip.end:act.some(s=>s.clip.id===id)) continue; r.close(); readers.delete(id); }
      for(const seg of act){
        const st=sourceTime(seg,t);
        let r=readers.get(seg.clip.id); if(!r){ r=await openReader(seg,st); readers.set(seg.clip.id,r); }
        const f=await r.frameAt(st); usedModes.add(r.mode);
        if(/hlg|pq|smpte2084|arib/i.test(f.img?.colorSpace?.transfer||'')) hdrSeen=true;
        layers.push({seg,src:f.img,sw:f.w,sh:f.h,rot:f.rot});
      }
      const pips=new Map();
      for(const o of (project.overlays||[])) if(o.kind==='pip'&&!o.isImage&&t>=o.start&&t<o.end){
        const key='pip#'+o.id, m=getMedia(o.mediaId); if(!m?.url) continue;
        const st=Math.max(0,(o.in||0)+(t-o.start));
        let r=readers.get(key); if(!r){ const track=mode==='seek'?null:await trackFor(m); r=track?new DecodeReader(track,st,signal):new SeekReader(m.url); readers.set(key,r); }
        if(m.duration&&st>m.duration-.02) { const f=r.last; if(f) pips.set(o.id,f); continue; }
        const f=await r.frameAt(st); usedModes.add(r.mode); r.last={src:f.img,sw:f.w,sh:f.h,rot:f.rot}; pips.set(o.id,r.last);
      }
      comp.compose(ctx,W,H,project,layers,t,{},pips);
      const vf=toVideoFrame(ctx,canvas,W,H,Math.round(k*frameDur),Math.round(frameDur));
      venc.encode(vf,{keyFrame:k%gop===0}); vf.close();
      if(venc.encodeQueueSize>8) await new Promise(r=>{ const tick=()=>venc.encodeQueueSize<=4||encErr?r():setTimeout(tick,4); tick(); });
      onProgress(.05+.85*(k+1)/totalFrames, `Đang dựng khung ${k+1}/${totalFrames}`);
    }
    for(const r of readers.values()) r.close(); readers.clear();
    onProgress(.92,'Đang hoàn tất video…');
    await venc.flush(); if(encErr) throw encErr;

    if(mixed){
      onProgress(.95,'Đang mã hóa âm thanh…');
      let aerr=null; const aenc=new AudioEncoder({output:(c,m)=>muxer.addAudioChunk(c,m), error:e=>aerr=e});
      aenc.configure(acodec.cfg);
      const n=mixed.length, step=4800, L=mixed.getChannelData(0), R=mixed.getChannelData(1);
      for(let i=0;i<n;i+=step){
        abortCheck(); const len=Math.min(step,n-i), data=new Float32Array(len*2);
        data.set(L.subarray(i,i+len),0); data.set(R.subarray(i,i+len),len);
        const ad=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:len,numberOfChannels:2,timestamp:Math.round(i/48000*1e6),data});
        aenc.encode(ad); ad.close();
      }
      await aenc.flush(); aenc.close(); if(aerr) throw aerr;
    }
    const blob=muxer.finalize();
    onProgress(1,'Xong');
    return {blob, info:{width:W,height:H,fps,frames:totalFrames,duration:totalFrames/fps,videoCodec:vcfg.codec,audioCodec:acodec?.name||null,bitrate:plan.bitrate,modes:[...usedModes],hdr:hdrSeen}};
  } finally {
    for(const r of readers.values()) try{ r.close(); }catch{}
    try{ if(venc.state!=='closed') venc.close(); }catch{}
    trackCache.clear(); // release the demuxed file buffers
    assets.clear();
  }
}

// Single frame at export resolution (PNG), drawn with the export compositor.
export async function captureFrame({project,getMedia,presets,t}){
  const [W,H]=outputSize(project.canvas.ratio, project.export.short);
  const act=activeSegments(project,t); if(!act.length) throw Error('Không có clip tại vị trí này.');
  const comp=new Compositor(); comp.presets=presets;
  const assets=new Assets(getMedia); await assets.preload(overlayMedia(project.overlays)); comp.assets=assets;
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H; const ctx=canvas.getContext('2d');
  const readers=[], layers=[];
  try{
    for(const seg of act){
      const m=getMedia(seg.clip.mediaId); if(!m?.url) throw Error('Thiếu tệp gốc.');
      const r=seg.clip.kind==='image'?new ImageReader(m.blob):new SeekReader(m.url); readers.push(r);
      const f=await r.frameAt(sourceTime(seg,t)); layers.push({seg,src:f.img,sw:f.w,sh:f.h,rot:f.rot});
    }
    const pips=new Map();
    for(const o of (project.overlays||[])) if(o.kind==='pip'&&!o.isImage&&t>=o.start&&t<o.end){
      const m=getMedia(o.mediaId); if(!m?.url) continue; const r=new SeekReader(m.url); readers.push(r);
      const f=await r.frameAt(Math.min(Math.max(0,(o.in||0)+(t-o.start)),Math.max(0,(m.duration||1e9)-.05))); pips.set(o.id,{src:f.img,sw:f.w,sh:f.h,rot:f.rot});
    }
    comp.compose(ctx,W,H,project,layers,t,{},pips);
    return await new Promise(r=>canvas.toBlob(r,'image/png'));
  } finally { readers.forEach(r=>r.close()); assets.clear(); }
}
