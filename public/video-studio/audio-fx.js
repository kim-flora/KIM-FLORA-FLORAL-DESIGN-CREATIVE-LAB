// Shared audio decoding and noise reduction. Preview playback and export use the
// same processed buffers, so what you hear is what gets exported.
const decodeCache = new Map();
export function decodeMedia(media){
  if(!media?.blob) return Promise.resolve(null);
  if(decodeCache.has(media.id)) return decodeCache.get(media.id);
  const p=(async()=>{ try{ const buf=await media.blob.arrayBuffer(); const ctx=new OfflineAudioContext(2,1,48000); return await ctx.decodeAudioData(buf); }catch{ return null; } })();
  decodeCache.set(media.id,p); return p;
}

// Strength is stored 0..100; it is quantised to steps of 10 so dragging the slider
// does not start a new pass for every value.
export const denoiseStep = v => Math.max(0,Math.min(100,Math.round((+v||0)/10)*10));
const dnCache = new Map(); // `${mediaId}|${strength}` → {promise, buffer, progress}
let worker=null, nextId=1; const jobs=new Map();
function getWorker(){
  if(worker) return worker;
  worker=new Worker(new URL('./denoise-worker.js', import.meta.url));
  worker.onmessage=e=>{ const j=jobs.get(e.data.id); if(!j) return;
    if(e.data.progress!==undefined) j.onProgress?.(e.data.progress);
    else if(e.data.error){ jobs.delete(e.data.id); j.reject(Error(e.data.error)); }
    else if(e.data.done){ jobs.delete(e.data.id); j.resolve(e.data.channels); } };
  return worker;
}
function runWorker(channels,strength,onProgress){
  return new Promise((resolve,reject)=>{ const id=nextId++; jobs.set(id,{resolve,reject,onProgress}); getWorker().postMessage({id,channels,strength},channels.map(c=>c.buffer)); });
}
/** Ready buffer or null (and starts work). listener(progress 0..1 | 'done' | 'error'). */
export function denoisedNow(media,strength,listener){
  const s=denoiseStep(strength); if(!s||!media) return null;
  const key=media.id+'|'+s; let e=dnCache.get(key);
  if(!e){
    e={buffer:null,progress:0,listeners:new Set()}; dnCache.set(key,e);
    e.promise=(async()=>{
      const src=await decodeMedia(media); if(!src) throw Error('Không đọc được âm thanh của tệp.');
      const chans=[]; for(let c=0;c<src.numberOfChannels;c++) chans.push(src.getChannelData(c).slice());
      const outs=await runWorker(chans,s/100,p=>{ e.progress=p; e.listeners.forEach(l=>l(p)); });
      const buf=new AudioBuffer({length:src.length,numberOfChannels:src.numberOfChannels,sampleRate:src.sampleRate});
      outs.forEach((o,c)=>buf.copyToChannel(o,c));
      e.buffer=buf; e.listeners.forEach(l=>l('done')); return buf;
    })();
    e.promise.catch(()=>{ dnCache.delete(key); e.listeners.forEach(l=>l('error')); });
  }
  if(listener&&!e.buffer) e.listeners.add(listener);
  return e.buffer;
}
export async function denoised(media,strength){ denoisedNow(media,strength); const e=dnCache.get(media.id+'|'+denoiseStep(strength)); return e?e.promise:null; }
export function denoiseProgress(media,strength){ const e=dnCache.get(media?.id+'|'+denoiseStep(strength)); return e?(e.buffer?1:e.progress):null; }
export function forgetAudio(id){ decodeCache.delete(id); for(const k of [...dnCache.keys()]) if(k.startsWith(id+'|')) dnCache.delete(k); }
