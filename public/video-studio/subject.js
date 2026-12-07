// Subject cut-out for video (CapCut "Tách chủ thể"): one alpha matte per sampled
// frame, made with the same subject tools as Photo Studio —
//  • plain / studio backdrop → border colour model (fast, exact edges);
//  • busy scene → on-device MagicTouch segmentation, tracked from frame to frame
//    by prompting each frame with the box around the previous matte.
// Mattes are kept per media file (display orientation, ≤ 360 px long side),
// sampled at FPS frames per second, stored gzip-compressed in IndexedDB.
import * as Store from './store.js';
import { demuxVideo, DecodeReader } from './mp4-demux.js';

export const FPS = 10;
const LONG = 360;
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,w),height:Math.max(1,h)});

async function gzip(u8){ const s=new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip')); return new Blob([await new Response(s).arrayBuffer()]); }
async function gunzip(blob){ const s=blob.stream().pipeThrough(new DecompressionStream('gzip')); return new Uint8Array(await new Response(s).arrayBuffer()); }

// Wraps a canvas so the Photo Studio helpers (which read naturalWidth) accept it.
const asImage=c=>{ Object.defineProperty(c,'naturalWidth',{value:c.width,configurable:true}); Object.defineProperty(c,'naturalHeight',{value:c.height,configurable:true}); return c; };

// Sequential frame source in display orientation.
async function frameSource(media,signal){
  const track=await demuxVideo(media.blob).catch(()=>null);
  if(track){
    let reader=null;
    return { async at(st){ reader??=new DecodeReader(track,st,signal); const f=await reader.frameAt(st); return {img:f.img,w:f.w,h:f.h,rot:f.rot||0}; }, close(){ reader?.close(); } };
  }
  const v=document.createElement('video'); v.muted=true; v.playsInline=true; v.preload='auto'; v.src=media.url;
  await new Promise((res,rej)=>{ v.onloadeddata=res; v.onerror=()=>rej(Error('Không đọc được video.')); });
  return { async at(st){ await new Promise(r=>{ v.onseeked=r; v.currentTime=st; }); return {img:v,w:v.videoWidth,h:v.videoHeight,rot:0}; }, close(){ v.removeAttribute('src'); v.load(); } };
}
function toCanvas(f,maxSide){
  const swap=f.rot%180!==0, dw=swap?f.h:f.w, dh=swap?f.w:f.h, k=Math.min(1,maxSide/Math.max(dw,dh));
  const c=canvas(Math.round(dw*k),Math.round(dh*k)), x=c.getContext('2d');
  x.translate(c.width/2,c.height/2); x.rotate(f.rot*Math.PI/180);
  const w=(swap?c.height:c.width), h=(swap?c.width:c.height); x.drawImage(f.img,-w/2,-h/2,w,h);
  return c;
}
// Alpha of a full-frame mask canvas, resampled to the stored size.
function alphaOf(mask,w,h){
  const c=canvas(w,h), x=c.getContext('2d',{willReadFrequently:true}); x.imageSmoothingQuality='high'; x.drawImage(mask,0,0,w,h);
  const d=x.getImageData(0,0,w,h).data, a=new Uint8Array(w*h); for(let i=0;i<a.length;i++) a[i]=d[i*4+3]; return a;
}
function boxOf(a,w,h){
  let l=w,t=h,r=-1,b=-1,n=0;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) if(a[y*w+x]>127){ n++; if(x<l)l=x; if(x>r)r=x; if(y<t)t=y; if(y>b)b=y; }
  return n<w*h*.002?null:{l,t,r,b};
}

export class Subjects {
  constructor(getMedia,onChange){ this.getMedia=getMedia; this.onChange=onChange; this.sets=new Map(); this.loading=new Map(); this.cache=new Map(); this.jobs=new Map(); }
  // Loaded matte set for a media file, or undefined while it loads (then onChange fires).
  set(mediaId){
    if(this.sets.has(mediaId)) return this.sets.get(mediaId);
    if(!this.loading.has(mediaId)) this.loading.set(mediaId,(async()=>{
      try{ const rec=await Store.getMask(mediaId); if(!rec){ this.sets.set(mediaId,null); return; }
        const all=await gunzip(rec.data), n=rec.w*rec.h, frames=new Map();
        rec.index.forEach((k,j)=>frames.set(k,all.subarray(j*n,(j+1)*n)));
        this.sets.set(mediaId,{w:rec.w,h:rec.h,fps:rec.fps,frames,method:rec.method}); this.onChange?.();
      }catch{ this.sets.set(mediaId,null); }
    })());
    return undefined;
  }
  covers(mediaId,a,b){ const s=this.set(mediaId); if(!s) return 0; let have=0,all=0; for(let k=Math.ceil(a*s.fps);k<=Math.floor(b*s.fps);k++){ all++; if(s.frames.has(k)) have++; } return all?have/all:0; }
  frameCanvas(s,mediaId,k){
    const key=mediaId+'#'+k; let c=this.cache.get(key); if(c) return c;
    const a=s.frames.get(k); if(!a) return null;
    c=canvas(s.w,s.h); const x=c.getContext('2d'), img=x.createImageData(s.w,s.h);
    for(let i=0;i<a.length;i++){ const j=i*4; img.data[j]=img.data[j+1]=img.data[j+2]=255; img.data[j+3]=a[i]; }
    x.putImageData(img,0,0);
    this.cache.set(key,c); if(this.cache.size>24) this.cache.delete(this.cache.keys().next().value);
    return c;
  }
  // Matte at a source time: the two nearest samples blended, so motion does not step.
  mask(mediaId,st){
    const s=this.set(mediaId); if(!s) return null;
    const f=st*s.fps, k0=Math.floor(f), k1=k0+1, u=f-k0;
    const a=this.frameCanvas(s,mediaId,k0), b=this.frameCanvas(s,mediaId,k1);
    if(!a&&!b) return null; if(!b||u<.02) return a||b; if(!a||u>.98) return b;
    const out=this.blend??=canvas(s.w,s.h); if(out.width!==s.w||out.height!==s.h){ out.width=s.w; out.height=s.h; }
    const x=out.getContext('2d'); x.globalCompositeOperation='source-over'; x.clearRect(0,0,s.w,s.h);
    x.globalAlpha=1-u; x.drawImage(a,0,0); x.globalCompositeOperation='lighter'; x.globalAlpha=u; x.drawImage(b,0,0);
    x.globalAlpha=1; x.globalCompositeOperation='source-over';
    return out;
  }
  progress(mediaId){ return this.jobs.get(mediaId)?.progress??null; }
  cancel(mediaId){ this.jobs.get(mediaId)?.ctrl.abort(); }
  async clear(mediaId){ this.cancel(mediaId); await Store.deleteMask(mediaId).catch(()=>{}); this.sets.set(mediaId,null); this.dropCache(mediaId); this.onChange?.(); }
  dropCache(mediaId){ for(const k of [...this.cache.keys()]) if(k.startsWith(mediaId+'#')) this.cache.delete(k); }
  /**
   * Builds mattes for source range [a,b] of a video. loop: optional polygon (points in
   * display-orientation, normalised 0..1) drawn around the subject on the first frame.
   */
  async process(media,a,b,{loop=null,onProgress=()=>{}}={}){
    if(this.jobs.has(media.id)) throw Error('Đang tách chủ thể cho tệp này.');
    const ctrl=new AbortController(), job={ctrl,progress:0}; this.jobs.set(media.id,job);
    const isCurrent=()=>!ctrl.signal.aborted;
    const {detectSubject}=await import('/floral-subject.js');
    const src=await frameSource(media,ctrl.signal);
    if(this.set(media.id)===undefined) await this.loading.get(media.id);
    const old=this.sets.get(media.id);
    const first=Math.max(0,Math.ceil(a*FPS)), last=Math.max(first,Math.floor(Math.min(b,(media.duration||b)-.02)*FPS));
    let w=0,h=0,frames=new Map(),method=null,last_a=null,box=null;
    try{
      for(let k=first;k<=last;k++){
        if(ctrl.signal.aborted) throw new DOMException('Đã dừng tách chủ thể.','AbortError');
        const f=await src.at(k/FPS), img=asImage(toCanvas(f,720));
        if(!w){ const s=Math.min(1,LONG/Math.max(img.width,img.height)); w=Math.round(img.width*s); h=Math.round(img.height*s); }
        let mask=null;
        try{
          if(k===first&&loop){
            const {infer}=await import('/floral-smart-mask.js');
            const r=await infer(img,loop.map(p=>({x:p.x*img.width,y:p.y*img.height})),isCurrent); mask=canvas(img.width,img.height); mask.getContext('2d').drawImage(r.mask,r.x,r.y); method='ai';
          } else if(method==='ai'&&box){
            const {infer}=await import('/floral-smart-mask.js'); const sx=img.width/w, sy=img.height/h, mx=(box.r-box.l)*.18+4, my=(box.b-box.t)*.18+4;
            const L=Math.max(0,(box.l-mx)*sx), T=Math.max(0,(box.t-my)*sy), R=Math.min(img.width,(box.r+mx)*sx), B=Math.min(img.height,(box.b+my)*sy);
            const r=await infer(img,[{x:L,y:T},{x:R,y:T},{x:R,y:B},{x:L,y:B}],isCurrent); mask=canvas(img.width,img.height); mask.getContext('2d').drawImage(r.mask,r.x,r.y);
          } else {
            const r=await detectSubject(img,isCurrent); mask=r.mask; method??=r.method; if(r.method==='ai') method='ai';
          }
        }catch(e){ if(e?.name==='AbortError') throw e; mask=null; }
        const al=mask?alphaOf(mask,w,h):last_a; // keep the previous matte when a frame fails
        if(al){ frames.set(k,al); last_a=al; box=boxOf(al,w,h)||box; }
        job.progress=(k-first+1)/(last-first+1); onProgress(job.progress,k-first+1,last-first+1);
      }
      if(!frames.size) throw Error('Chưa tìm thấy chủ thể rõ ràng. Hãy thử “Khoanh chủ thể”.');
      // Merge with mattes already made for other parts of the same file (same size only).
      if(old&&old.w===w&&old.h===h) for(const [k,v] of old.frames) if(!frames.has(k)) frames.set(k,v);
      const index=[...frames.keys()].sort((x,y)=>x-y), n=w*h, all=new Uint8Array(index.length*n);
      index.forEach((k,j)=>all.set(frames.get(k),j*n));
      await Store.putMask({id:media.id,mediaId:media.id,w,h,fps:FPS,index,method,data:await gzip(all),updated:new Date().toISOString()});
      this.sets.set(media.id,{w,h,fps:FPS,frames,method}); this.dropCache(media.id); this.onChange?.();
      return {frames:frames.size,method};
    } finally { src.close(); this.jobs.delete(media.id); }
  }
}

// Affine transform (ctx.setTransform order) that maps a display-orientation matte
// of size mw×mh onto the output frame the same way the colour renderer maps the clip.
export function maskTransform(m,mw,mh,crop){
  const m00=m[0], m10=m[1], m01=m[3], m11=m[4], tx=m[6], ty=m[7];
  const det=m00*m11-m01*m10; if(Math.abs(det)<1e-12) return null;
  const i00=m11/det, i01=-m01/det, i10=-m10/det, i11=m00/det;
  const c=crop||{x:0,y:0,w:1,h:1}, dx=1/(mw*c.w), dy=1/(mh*c.h), gx=-c.x/c.w-tx, gy=-c.y/c.h-ty;
  return [i00*dx, i10*dx, i01*dy, i11*dy, i00*gx+i01*gy, i10*gx+i11*gy];
}
