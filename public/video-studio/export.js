// Export: renders every frame through the same Compositor used by the preview,
// encodes H.264 with WebCodecs, mixes audio offline and writes a real MP4.
import { Mp4Muxer } from './mp4-mux.js';
import { demuxVideo, decodeRange } from './mp4-demux.js';
import { Compositor, segments, duration, outputSize, sourceTime, fadeAt } from './engine.js';

const bitrates = { high:1, medium:.65, light:.4 };
export function exportPlan(project){
  const [W,H]=outputSize(project.canvas.ratio, project.export.short), fps=project.export.fps;
  const base=12e6*(W*H)/(1080*1920)*(fps>30?1.5:1);
  return { W, H, fps, bitrate:Math.round(base*(bitrates[project.export.quality]||1)), duration:duration(project) };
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
export function forgetMedia(id){ trackCache.delete(id); decodeCache.delete(id); }
const decodeCache=new Map();
async function decodeAudio(media){
  if(decodeCache.has(media.id)) return decodeCache.get(media.id);
  const p=(async()=>{ try{ const buf=await media.blob.arrayBuffer(); const ctx=new OfflineAudioContext(2,1,48000); return await ctx.decodeAudioData(buf); }catch{ return null; } })();
  decodeCache.set(media.id,p); return p;
}
export async function mixAudio(project,getMedia,total){
  const jobs=[];
  if(project.originalAudio) for(const s of segments(project)){ const c=s.clip; if(c.kind==='video'&&!c.muted&&(c.volume??1)>0) jobs.push({kind:'clip',s}); }
  for(const a of project.audio) if((a.volume??1)>0&&a.start<total) jobs.push({kind:'music',a});
  if(!jobs.length) return null;
  const ctx=new OfflineAudioContext(2,Math.max(1,Math.ceil(total*48000)),48000);
  let any=false;
  for(const j of jobs){
    const m=getMedia(j.kind==='clip'?j.s.clip.mediaId:j.a.mediaId); if(!m?.blob) continue;
    const buf=await decodeAudio(m); if(!buf) continue;
    const src=ctx.createBufferSource(), g=ctx.createGain(); src.buffer=buf; src.connect(g); g.connect(ctx.destination);
    if(j.kind==='clip'){
      const c=j.s.clip, sp=c.speed||1, v=c.volume??1; src.playbackRate.value=sp;
      g.gain.setValueAtTime(c.fadeIn>0?0:v, j.s.start);
      if(c.fadeIn>0) g.gain.linearRampToValueAtTime(v, j.s.start+c.fadeIn);
      if(c.fadeOut>0){ g.gain.setValueAtTime(v, Math.max(j.s.start, j.s.end-c.fadeOut)); g.gain.linearRampToValueAtTime(0, j.s.end); }
      src.start(j.s.start, c.in); src.stop(Math.min(total,j.s.end));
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

/**
 * @param opts {project, getMedia, presets, onProgress(fraction, label), signal, mode:'auto'|'seek'}
 * @returns {blob, info}
 */
export async function exportVideo({project, getMedia, presets, onProgress=()=>{}, signal, mode='auto'}){
  const plan=exportPlan(project), {W,H,fps}=plan, total=plan.duration;
  if(!project.clips.length||total<=0) throw Error('Chưa có clip nào trên timeline.');
  if(typeof VideoEncoder==='undefined') throw Error('Trình duyệt này chưa hỗ trợ WebCodecs. Hãy dùng Chrome hoặc Edge bản mới trên máy tính.');
  const vcfg=await pickVideoCodec(W,H,fps,plan.bitrate);
  if(!vcfg) throw Error(`Thiết bị không mã hóa được H.264 ở ${W}×${H} ${fps}fps. Hãy giảm độ phân giải hoặc FPS.`);
  const abortCheck=()=>{ if(signal?.aborted) throw new DOMException('Đã hủy xuất video.','AbortError'); };

  onProgress(0,'Đang trộn âm thanh…');
  const mixed=await mixAudio(project,getMedia,total); abortCheck();
  const acodec=mixed?await pickAudioCodec():null;
  if(mixed&&!acodec) throw Error('Trình duyệt không mã hóa được âm thanh (AAC/Opus).');

  const muxer=new Mp4Muxer({video:{width:W,height:H,fps,timescale:fps*1000}, audio:acodec?{codec:acodec.name,sampleRate:48000,channels:2}:null});
  let encErr=null;
  const venc=new VideoEncoder({output:(c,m)=>muxer.addVideoChunk(c,m), error:e=>encErr=e});
  venc.configure(vcfg);
  const comp=new Compositor(); comp.presets=presets;
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H;
  const ctx=canvas.getContext('2d',{alpha:false});
  const frameDur=1e6/fps, totalFrames=Math.max(1,Math.round(total*fps)), gop=fps*2;
  let k=0;
  const emit=async()=>{
    if(encErr) throw encErr; abortCheck();
    const f=new VideoFrame(canvas,{timestamp:Math.round(k*frameDur),duration:Math.round(frameDur)});
    venc.encode(f,{keyFrame:k%gop===0}); f.close(); k++;
    if(venc.encodeQueueSize>8) await new Promise(r=>{ const tick=()=>venc.encodeQueueSize<=4||encErr?r():setTimeout(tick,4); tick(); });
    onProgress(.05+.85*k/totalFrames, `Đang dựng khung ${k}/${totalFrames}`);
  };
  const frameTime=i=>(i+.5)/fps; // sample at frame centres
  const video=document.createElement('video'); video.muted=true; video.playsInline=true; video.preload='auto'; video.preservesPitch=false;
  const usedModes=new Set();
  try{
    for(const seg of segments(project)){
      const endK=Math.min(totalFrames,Math.round(seg.end*fps));
      if(k>=endK) continue;
      const m=getMedia(seg.clip.mediaId);
      if(!m?.url) throw Error(`Clip "${m?.name||seg.clip.mediaId}" thiếu tệp gốc. Hãy liên kết lại trước khi xuất.`);
      if(seg.clip.kind==='image'){
        const bmp=await createImageBitmap(m.blob);
        while(k<endK){ comp.compose(ctx,W,H,project,seg,frameTime(k),bmp,bmp.width,bmp.height); await emit(); }
        bmp.close(); continue;
      }
      const c=seg.clip;
      const seek=async()=>{
        usedModes.add('seek');
        if(video.src!==m.url){ video.src=m.url; await waitEvent(video,'loadeddata'); }
        const sw=video.videoWidth, sh=video.videoHeight;
        while(k<endK){ await seekTo(video,sourceTime(seg,frameTime(k))); comp.compose(ctx,W,H,project,seg,frameTime(k),video,sw,sh); await emit(); }
      };
      const track=mode==='seek'?null:await trackFor(m);
      if(!track){ await seek(); continue; }
      // Frame-exact path: decode every frame and show, for each output frame, the
      // latest decoded frame whose time is not after it (what <video> would show).
      usedModes.add('decode');
      const rseg={...seg, clip:{...c, geo:{...c.geo, rotate:(c.geo.rotate||0)+track.rotation}}};
      const st=i=>sourceTime(seg,frameTime(i));
      let prev=null;
      const show=async f=>{ comp.compose(ctx,W,H,project,rseg,frameTime(k),f,f.displayWidth,f.displayHeight); await emit(); };
      try{
        await decodeRange(track, st(k), c.out, async f=>{
          const pts=f.timestamp/1e6;
          while(k<endK&&st(k)<pts-1e-4) await show(prev||f);
          prev?.close(); prev=f;
          return k>=endK;
        }, signal);
        if(!prev) throw Error('Không giải mã được khung nào của clip.');
        while(k<endK) await show(prev);
      } finally { prev?.close(); }
    }
    while(k<totalFrames){ comp.compose(ctx,W,H,project,null,frameTime(k)); await emit(); }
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
    return {blob, info:{width:W,height:H,fps,frames:k,duration:k/fps,videoCodec:vcfg.codec,audioCodec:acodec?.name||null,bitrate:plan.bitrate,modes:[...usedModes]}};
  } finally {
    try{ if(venc.state!=='closed') venc.close(); }catch{}
    trackCache.clear(); // release the demuxed file buffers
    video.removeAttribute('src'); video.load();
  }
}

// Single frame at export resolution (PNG), drawn with the export compositor.
export async function captureFrame({project,getMedia,presets,t}){
  const [W,H]=outputSize(project.canvas.ratio, project.export.short);
  const seg=segments(project).find(s=>t>=s.start&&t<s.end); if(!seg) throw Error('Không có clip tại vị trí này.');
  const m=getMedia(seg.clip.mediaId); if(!m?.url) throw Error('Thiếu tệp gốc.');
  const comp=new Compositor(); comp.presets=presets;
  const canvas=document.createElement('canvas'); canvas.width=W; canvas.height=H; const ctx=canvas.getContext('2d');
  if(seg.clip.kind==='image'){ const b=await createImageBitmap(m.blob); comp.compose(ctx,W,H,project,seg,t,b,b.width,b.height); b.close(); }
  else { const v=document.createElement('video'); v.muted=true; v.src=m.url; await waitEvent(v,'loadeddata'); await seekTo(v,sourceTime(seg,t)); comp.compose(ctx,W,H,project,seg,t,v,v.videoWidth,v.videoHeight); v.removeAttribute('src'); v.load(); }
  return await new Promise(r=>canvas.toBlob(r,'image/png'));
}
export { fadeAt };
