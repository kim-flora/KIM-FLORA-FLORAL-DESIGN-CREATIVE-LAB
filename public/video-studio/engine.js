// Timeline model, frame compositor and preview player.
// The same compose() draws every preview and every exported frame.
import { ColorRenderer, effectiveSettings, emptyColor } from './color.js';
import { uid } from './ids.js';
import { drawTexts, newText, textAnimations, wrapLines } from './text-fx.js';
export { uid, drawTexts, newText, textAnimations, wrapLines };

export const ratios = {'9:16':[9,16],'4:5':[4,5],'1:1':[1,1],'16:9':[16,9]};
export function outputSize(ratio, shortSide){
  const [a,b]=ratios[ratio]||ratios['9:16'];
  const even=v=>Math.max(2,Math.round(v/2)*2);
  return a<=b ? [even(shortSide), even(shortSide*b/a)] : [even(shortSide*a/b), even(shortSide)];
}

export function newProject(name='Video mới'){
  const now=new Date().toISOString();
  return { id:uid('vp'), schema:1, rev:0, name, created:now, updated:now,
    canvas:{ratio:'9:16', bg:'black'}, export:{short:1080, fps:30, quality:'high'},
    targetDuration:null, originalAudio:true, mediaIds:[], clips:[], audio:[], texts:[] };
}
export function newClip(media, at=0){
  const isImage=media.type==='image';
  return { id:uid('c'), mediaId:media.id, kind:isImage?'image':'video', in:0, out:isImage?3:(media.duration||0),
    hold:3, speed:1, volume:1, muted:false, fadeIn:0, fadeOut:0,
    geo:{fit:'fill', scale:1, x:0, y:0, rotate:0, flipH:false, flipV:false}, color:emptyColor() };
}
// Timeline length of a clip in seconds.
export const clipLength = c => c.kind==='video' ? Math.max(0,(c.out-c.in)/(c.speed||1)) : Math.max(.1,c.hold||3);
export function segments(project){
  let t=0; return project.clips.map(c=>{ const len=clipLength(c), seg={clip:c,start:t,end:t+len}; t+=len; return seg; });
}
export const duration = p => segments(p).reduce((m,s)=>Math.max(m,s.end),0);
export function segmentAt(project,t){
  const segs=segments(project); if(!segs.length) return null;
  return segs.find(s=>t>=s.start&&t<s.end) || (t>=segs[segs.length-1].end-1e-6?segs[segs.length-1]:segs[0]);
}
// Source time shown for timeline time t (clamped inside the clip).
export function sourceTime(seg,t){
  const c=seg.clip; if(c.kind!=='video') return c.in||0;
  return Math.min(c.out-1/120, Math.max(c.in, c.in+(t-seg.start)*(c.speed||1)));
}
export function fadeAt(seg,t){
  const c=seg.clip, a=t-seg.start, b=seg.end-t;
  let f=1; if(c.fadeIn>0) f=Math.min(f,a/c.fadeIn); if(c.fadeOut>0) f=Math.min(f,b/c.fadeOut);
  return Math.max(0,Math.min(1,f));
}
export function splitClip(project, clipId, t){
  const segs=segments(project), i=segs.findIndex(s=>s.clip.id===clipId); if(i<0) return false;
  const s=segs[i], c=s.clip; if(t<=s.start+.05||t>=s.end-.05) return false;
  const b=structuredClone(c); b.id=uid('c');
  if(c.kind==='video'){ const st=sourceTime(s,t); c.out=st; b.in=st; }
  else { c.hold=t-s.start; b.hold=s.end-t; }
  c.fadeOut=0; b.fadeIn=0;
  project.clips.splice(i+1,0,b); return b.id;
}

export class Compositor {
  constructor(){ this.color=new ColorRenderer(); this.presets=null; this.small=document.createElement('canvas'); }
  // src: drawable showing the right frame; sw/sh its pixel size.
  compose(ctx,W,H,project,seg,t,src,sw,sh,view={}){
    const bg=project.canvas.bg||'black';
    ctx.save(); ctx.globalAlpha=1; ctx.filter='none';
    ctx.fillStyle=bg==='blur'||bg==='black'?'#000':bg; ctx.fillRect(0,0,W,H);
    if(seg&&src&&sw&&sh){
      if(bg==='blur'){
        // Low-resolution blurred backdrop of the raw frame; it only fills empty borders.
        const s=this.small, k=Math.max(W,H)/160; s.width=Math.max(2,Math.round(W/k)); s.height=Math.max(2,Math.round(H/k));
        const sc=s.getContext('2d'), cover=Math.max(s.width/sw,s.height/sh);
        sc.filter='blur(4px)'; sc.drawImage(src,(s.width-sw*cover)/2,(s.height-sh*cover)/2,sw*cover,sh*cover);
        ctx.imageSmoothingQuality='high'; ctx.drawImage(s,-W*.05,-H*.05,W*1.1,H*1.1);
        ctx.fillStyle='rgba(0,0,0,.18)'; ctx.fillRect(0,0,W,H);
      }
      const settings=effectiveSettings(seg.clip.color, this.presets||undefined);
      const out=this.color.render(src,sw,sh,W,H,settings,seg.clip.geo,view);
      ctx.drawImage(out,0,0);
      const f=fadeAt(seg,t); if(f<1){ ctx.fillStyle=`rgba(0,0,0,${1-f})`; ctx.fillRect(0,0,W,H); }
    }
    drawTexts(ctx,W,H,project.texts,t);
    ctx.restore();
  }
}

// ---------- Preview player ----------
// One hidden <video> per media file; music plays through <audio> elements.
export class Player {
  constructor({canvas, getProject, getMedia, onTime, onState, compositor}){
    Object.assign(this,{canvas,getProject,getMedia,onTime,onState,compositor});
    this.ctx=canvas.getContext('2d'); this.t=0; this.playing=false; this.view={};
    this.els=new Map(); this.music=new Map(); this.raf=0; this.pending=null;
  }
  element(media){
    let el=this.els.get(media.id);
    if(!el){
      el=document.createElement(media.type==='image'?'img':'video');
      if(el.tagName==='VIDEO'){ el.preload='auto'; el.playsInline=true; el.preservesPitch=false; el.addEventListener('seeked',()=>{ if(!this.playing) this.draw(); }); el.addEventListener('loadeddata',()=>{ if(!this.playing) this.draw(); }); }
      else el.addEventListener('load',()=>this.draw());
      el.src=media.url; this.els.set(media.id,el);
    }
    return el;
  }
  release(mediaId){ const el=this.els.get(mediaId); if(el){ el.pause?.(); el.removeAttribute('src'); el.load?.(); this.els.delete(mediaId); } }
  size(){ return [this.canvas.width,this.canvas.height]; }
  draw(){
    const p=this.getProject(); if(!p) return;
    const [W,H]=this.size(), seg=segmentAt(p,this.t);
    if(!seg){ this.compositor.compose(this.ctx,W,H,p,null,this.t); return; }
    const m=this.getMedia(seg.clip.mediaId);
    if(!m||!m.url){ this.compositor.compose(this.ctx,W,H,p,null,this.t); this.ctx.fillStyle='#fff'; this.ctx.font=`${Math.round(H/30)}px Inter, Arial`; this.ctx.textAlign='center'; this.ctx.fillText('Thiếu tệp gốc – hãy liên kết lại',W/2,H/2); return; }
    const el=this.element(m);
    const ready=el.tagName==='IMG'?el.complete&&el.naturalWidth:el.readyState>=2;
    if(!ready) return;
    const sw=el.videoWidth||el.naturalWidth, sh=el.videoHeight||el.naturalHeight;
    this.compositor.compose(this.ctx,W,H,p,seg,this.t,el,sw,sh,this.view);
  }
  seek(t){
    const p=this.getProject(); if(!p) return; this.t=Math.max(0,Math.min(t,Math.max(0,duration(p)-1e-3)));
    const seg=segmentAt(p,this.t);
    if(seg){ const m=this.getMedia(seg.clip.mediaId); if(m?.url){ const el=this.element(m); if(el.tagName==='VIDEO'){ const st=sourceTime(seg,this.t); if(Math.abs(el.currentTime-st)>1/240) el.currentTime=st; else this.draw(); } else this.draw(); } else this.draw(); }
    else this.draw();
    if(this.playing) this.syncMusic(true);
    this.onTime?.(this.t);
  }
  play(){
    const p=this.getProject(); if(!p.clips.length) return;
    if(this.t>=duration(p)-.05) this.t=0;
    this.playing=true; this.onState?.(true); this.active=null; this.clock=performance.now(); this.loop();
  }
  pause(){
    this.playing=false; cancelAnimationFrame(this.raf);
    for(const el of this.els.values()) el.pause?.();
    for(const a of this.music.values()) a.pause();
    this.onState?.(false); this.draw();
  }
  toggle(){ this.playing?this.pause():this.play(); }
  loop(){
    if(!this.playing) return;
    const p=this.getProject(), total=duration(p), now=performance.now(), dt=(now-this.clock)/1000; this.clock=now;
    const seg=segmentAt(p,this.t); if(!seg){ this.pause(); return; }
    const c=seg.clip, m=this.getMedia(c.mediaId), el=m?.url?this.element(m):null;
    if(this.active!==seg.clip.id){
      for(const [id,e] of this.els) if(e!==el) e.pause?.();
      this.active=seg.clip.id;
      if(el?.tagName==='VIDEO'&&c.kind==='video'){ el.playbackRate=c.speed||1; el.currentTime=sourceTime(seg,this.t); el.play().catch(()=>{}); }
      else if(el?.tagName==='VIDEO'){ el.pause(); el.currentTime=c.in; } // freeze frame
    }
    if(el?.tagName==='VIDEO'&&c.kind==='video'){
      el.muted=c.muted||!p.originalAudio; el.volume=Math.max(0,Math.min(1,(c.volume??1)*fadeAt(seg,this.t)));
      if(el.playbackRate!==(c.speed||1)) el.playbackRate=c.speed||1;
      if(!el.paused&&!el.seeking) this.t=seg.start+(el.currentTime-c.in)/(c.speed||1);
      if(el.currentTime>=c.out-1/60||el.ended) this.t=seg.end;
    } else this.t+=dt;
    if(this.t>=seg.end-1e-4){
      el?.pause?.(); this.t=seg.end; this.active=null;
      if(this.t>=total-1e-4){ this.t=total; this.pause(); this.onTime?.(this.t); return; }
    }
    this.syncMusic(false); this.draw(); this.onTime?.(this.t);
    this.raf=requestAnimationFrame(()=>this.loop());
  }
  syncMusic(force){
    const p=this.getProject();
    for(const a of p.audio){
      const m=this.getMedia(a.mediaId); if(!m?.url) continue;
      let el=this.music.get(a.id);
      if(!el){ el=new Audio(); el.preload='auto'; el.src=m.url; this.music.set(a.id,el); }
      const end=a.start+(a.out-a.in), on=this.playing&&this.t>=a.start&&this.t<end;
      if(!on){ if(!el.paused) el.pause(); continue; }
      const want=a.in+(this.t-a.start);
      if(force||el.paused||Math.abs(el.currentTime-want)>.25) el.currentTime=want;
      const f=Math.min(1,a.fadeIn>0?(this.t-a.start)/a.fadeIn:1,a.fadeOut>0?(end-this.t)/a.fadeOut:1);
      el.volume=Math.max(0,Math.min(1,(a.volume??1)*f));
      if(el.paused) el.play().catch(()=>{});
    }
    for(const [id,el] of this.music) if(!p.audio.some(a=>a.id===id)){ el.pause(); this.music.delete(id); }
  }
  dispose(){ this.pause(); for(const id of [...this.els.keys()]) this.release(id); for(const a of this.music.values()){ a.pause(); a.removeAttribute('src'); } this.music.clear(); }
}
