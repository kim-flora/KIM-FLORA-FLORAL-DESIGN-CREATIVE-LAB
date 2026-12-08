// Timeline model, frame compositor and preview player.
// The same compose() draws every preview and every exported frame.
import { ColorRenderer, effectiveSettings, emptyColor, isNeutral, sourceMatrix, keyOf } from './color.js';
import { drawMask, maskOn } from './mask.js';
import { maskTransform } from './subject.js';
import { uid } from './ids.js';
import { drawTexts, newText, textAnimations, wrapLines } from './text-fx.js';
import { drawOverlays } from './overlays.js';
import { denoisedNow } from './audio-fx.js';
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
    targetDuration:null, originalAudio:true, mediaIds:[], clips:[], audio:[], texts:[], overlays:[] };
}
export function newClip(media){
  const isImage=media.type==='image';
  return { id:uid('c'), mediaId:media.id, kind:isImage?'image':'video', in:0, out:isImage?3:(media.duration||0),
    hold:3, speed:1, volume:1, muted:false, fadeIn:0, fadeOut:0,
    geo:{fit:'fill', scale:1, x:0, y:0, rotate:0, angle:0, flipH:false, flipV:false, crop:null}, keys:[],
    transition:{type:'none', dur:.6}, color:emptyColor() };
}

// ---------- transitions ----------
export const transitions = {
  none:'Không (cắt thẳng)', 'speed-ramp':'Tốc độ mượt', crossfade:'Hòa tan', white:'Chớp trắng', black:'Qua màu đen', 'slide-left':'Trượt sang trái',
  'slide-up':'Trượt lên', 'push-left':'Đẩy sang trái', 'wipe-left':'Quét ngang', 'wipe-down':'Quét dọc', 'zoom-in':'Phóng vào',
  'zoom-out':'Thu nhỏ', blur:'Nhòe mờ', circle:'Mở vòng tròn', spin:'Xoáy nhẹ'
};
const smooth=v=>v*v*(3-2*v);
// Length of the overlap into clip i (0 for the first clip and for a hard cut).
function transLen(c, prevLen, len){
  const tr=c.transition; if(!tr||tr.type==='none') return 0;
  return Math.max(0,Math.min(tr.dur||.6, prevLen*.5, len*.5));
}

// Timeline length of a clip in seconds.
export const clipLength = c => c.kind==='video' ? Math.max(0,(c.out-c.in)/(c.speed||1)) : Math.max(.1,c.hold||3);
// Clips play in order; a transition overlaps a clip with the end of the previous one.
export function segments(project){
  let t=0, prevLen=0; return project.clips.map((c,i)=>{
    const len=clipLength(c), tr=i?transLen(c,prevLen,len):0, start=Math.max(0,t-tr);
    const seg={clip:c,index:i,start,end:start+len,trans:tr,rampIn:tr&&c.transition?.type==='speed-ramp'?tr:0,rampOut:0}; t=seg.end; prevLen=len; return seg;
  }).map((s,i,a)=>(s.rampOut=a[i+1]?.rampIn||0,s));
}
// Speed-ramp time warp: the outgoing clip accelerates into the cut and the
// incoming one starts fast and settles. Endpoints are unchanged, so clip
// content and length stay the same; peak speed is K× at the cut.
const RAMP_K=3.5;
function warpLocal(seg,local){
  const len=seg.end-seg.start, a=seg.rampIn, b=seg.rampOut, K=RAMP_K;
  if(a>0&&local<a){ const x=Math.max(0,local/a); return a*(x+(K-1)*x*(1-x)**2); }
  if(b>0&&local>len-b){ const v=Math.min(1,(local-(len-b))/b); return len-b+b*(v-(K-1)*(1-v)*v*v); }
  return local;
}
// Playback rate the preview <video> should use at t (speed × warp slope).
export function rateAt(seg,t){
  const l=t-seg.start, d=.01, w=(warpLocal(seg,l+d)-warpLocal(seg,l))/d;
  return Math.max(.1,Math.min(16,(seg.clip.speed||1)*w));
}
export const duration = p => segments(p).reduce((m,s)=>Math.max(m,s.end),0);
// Up to two clips visible at t (outgoing first). Past the end, the last clip.
export function activeSegments(project,t){
  const segs=segments(project); if(!segs.length) return [];
  const on=segs.filter(s=>t>=s.start&&t<s.end);
  return on.length?on.slice(-2):(t>=segs[segs.length-1].end-1e-6?[segs[segs.length-1]]:[segs[0]]);
}
export function segmentAt(project,t){ const a=activeSegments(project,t); return a[a.length-1]||null; }
// Source time shown for timeline time t (clamped inside the clip).
export function sourceTime(seg,t){
  const c=seg.clip; if(c.kind!=='video') return c.in||0;
  return Math.min(c.out-1/120, Math.max(c.in, c.in+warpLocal(seg,t-seg.start)*(c.speed||1)));
}
// Dip-to-black fades set on the clip itself (separate from transitions).
export function fadeAt(seg,t){
  const c=seg.clip, a=t-seg.start, b=seg.end-t;
  let f=1; if(c.fadeIn>0) f=Math.min(f,a/c.fadeIn); if(c.fadeOut>0) f=Math.min(f,b/c.fadeOut);
  return Math.max(0,Math.min(1,f));
}
// Audio gain of a clip at t: its own fades plus the crossfade of transitions.
export function audioGainAt(segs,seg,t){
  let g=fadeAt(seg,t);
  if(seg.trans>0) g*=Math.min(1,(t-seg.start)/seg.trans);
  const next=segs[seg.index+1]; if(next&&next.trans>0&&t>next.start) g*=Math.max(0,1-(t-next.start)/next.trans);
  return Math.max(0,Math.min(1,g))*(seg.clip.volume??1);
}
export function splitClip(project, clipId, t){
  const segs=segments(project), i=segs.findIndex(s=>s.clip.id===clipId); if(i<0) return false;
  const s=segs[i], c=s.clip; if(t<=s.start+.05||t>=s.end-.05) return false;
  const b=structuredClone(c); b.id=uid('c'); const local=t-s.start;
  if(c.kind==='video'){ const st=sourceTime(s,t); c.out=st; b.in=st; }
  else { c.hold=local; b.hold=s.end-t; }
  // Keep motion continuous: each half gets the keyframes on its side, re-timed.
  if(c.keys?.length){ const mid=geoAt(c,local); c.keys=[...c.keys.filter(k=>k.t<local),{t:local,...pick(mid)}];
    b.keys=[{t:0,...pick(mid)},...b.keys.filter(k=>k.t>local).map(k=>({...k,t:k.t-local}))]; }
  c.fadeOut=0; b.fadeIn=0; b.transition={type:'none',dur:c.transition?.dur||.6};
  project.clips.splice(i+1,0,b); return b.id;
}

// ---------- keyframes ----------
export const keyFields=['scale','x','y','angle'];
const pick=g=>Object.fromEntries(keyFields.map(k=>[k,g[k]??(k==='scale'?1:0)]));
// Geometry of a clip at clip-local time (seconds from its start), keyframes eased in and out.
export function geoAt(c,local){
  const g=c.geo, keys=c.keys; if(!keys?.length) return g;
  const ks=[...keys].sort((a,b)=>a.t-b.t);
  let v;
  if(local<=ks[0].t) v=ks[0]; else if(local>=ks[ks.length-1].t) v=ks[ks.length-1];
  else { const i=ks.findIndex(k=>k.t>local), a=ks[i-1], b=ks[i], u=smooth((local-a.t)/Math.max(1e-6,b.t-a.t));
    v=Object.fromEntries(keyFields.map(k=>[k,(a[k]??0)+((b[k]??0)-(a[k]??0))*u])); }
  return {...g, ...pick(v)};
}
export const motionPresets = {
  'zoom-in':{name:'Zoom vào chậm', keys:len=>[{t:0,scale:1,x:0,y:0,angle:0},{t:len,scale:1.18,x:0,y:0,angle:0}]},
  'zoom-out':{name:'Zoom ra', keys:len=>[{t:0,scale:1.2,x:0,y:0,angle:0},{t:len,scale:1,x:0,y:0,angle:0}]},
  'pan-right':{name:'Lướt trái → phải', keys:len=>[{t:0,scale:1.15,x:-.06,y:0,angle:0},{t:len,scale:1.15,x:.06,y:0,angle:0}]},
  'pan-up':{name:'Lướt dưới → trên', keys:len=>[{t:0,scale:1.15,x:0,y:.06,angle:0},{t:len,scale:1.15,x:0,y:-.06,angle:0}]},
  'zoom-detail':{name:'Zoom vào chi tiết giữa', keys:len=>[{t:0,scale:1,x:0,y:0,angle:0},{t:len*.6,scale:1.35,x:0,y:0,angle:0},{t:len,scale:1.35,x:0,y:0,angle:0}]},
  'tilt':{name:'Xoay nhẹ + zoom', keys:len=>[{t:0,scale:1.08,x:0,y:0,angle:-2},{t:len,scale:1.16,x:0,y:0,angle:2}]}
};

// ---------- compositor ----------
// layers: [{seg, src, sw, sh, rot}] with the outgoing clip first during a transition.
export class Compositor {
  constructor(){ this.color=new ColorRenderer(); this.presets=null; this.assets=null; this.small=document.createElement('canvas'); this.bufs=[document.createElement('canvas'),document.createElement('canvas')]; }
  drawLayer(ctx,W,H,project,L,t,view){
    const bg=project.canvas.bg||'black';
    ctx.fillStyle=bg==='blur'||bg==='black'?'#000':bg; ctx.fillRect(0,0,W,H);
    if(!L?.src||!L.sw||!L.sh) return;
    const c=L.seg.clip, geo0=geoAt(c,t-L.seg.start), geo=L.rot?{...geo0,rotate:(geo0.rotate||0)+L.rot}:geo0;
    if(bg==='blur'){
      // Low-resolution blurred backdrop of the raw frame; it only fills empty borders.
      const s=this.small, k=Math.max(W,H)/160; s.width=Math.max(2,Math.round(W/k)); s.height=Math.max(2,Math.round(H/k));
      const sc=s.getContext('2d'), swap=((geo.rotate||0)%180)!==0, vw=swap?L.sh:L.sw, vh=swap?L.sw:L.sh, cover=Math.max(s.width/vw,s.height/vh);
      sc.save(); sc.filter='blur(4px)'; sc.translate(s.width/2,s.height/2); sc.rotate((geo.rotate||0)*Math.PI/180);
      sc.drawImage(L.src,-L.sw*cover/2,-L.sh*cover/2,L.sw*cover,L.sh*cover); sc.restore();
      ctx.imageSmoothingQuality='high'; ctx.drawImage(s,-W*.05,-H*.05,W*1.1,H*1.1);
      ctx.fillStyle='rgba(0,0,0,.18)'; ctx.fillRect(0,0,W,H);
    }
    const settings=effectiveSettings(c.color, this.presets||undefined);
    const eyes=settings.eyeBig>0&&!view.bypass?this.eyesFor(W,H,L,t,geo0,settings.eyeBig):null;
    const img=this.color.render(L.src,L.sw,L.sh,W,H,settings,geo,view,{eyes,key:keyOf(c)});
    if(maskOn(c.mask)){
      // Shape mask: the hidden part shows the canvas background (black / colour / blurred copy).
      const b=this.layerBuf??=document.createElement('canvas'); if(b.width!==W||b.height!==H){ b.width=W; b.height=H; }
      const x=b.getContext('2d'); x.globalCompositeOperation='copy'; x.drawImage(img,0,0);
      const box=boxOf(W,H,L.sw,L.sh,L.rot,geo0);
      if(box){ x.globalCompositeOperation='destination-in'; x.drawImage(drawMask(this.maskBuf??=document.createElement('canvas'),W,H,box.cx,box.cy,box.bw,box.bh,box.rot,c.mask),0,0); }
      x.globalCompositeOperation='source-over'; ctx.drawImage(b,0,0);
    } else ctx.drawImage(img,0,0);
    if(!view.bypass) drawFrameFx(ctx,W,H,settings);
    const f=fadeAt(L.seg,t); if(f<1){ ctx.fillStyle=`rgba(0,0,0,${1-f})`; ctx.fillRect(0,0,W,H); }
  }
  // Eye centres/radii in output pixels for "Mắt to", from on-device face landmarks.
  eyesFor(W,H,L,t,geo0,amount){
    if(!this.faces) return null;
    const c=L.seg.clip, st=sourceTime(L.seg,t), rot=((L.rot||0)%360+360)%360, swap=rot%180!==0;
    const dw=swap?L.sh:L.sw, dh=swap?L.sw:L.sh;
    let img=L.src;
    if(rot){ const b=this.rotBuf??=document.createElement('canvas'); const k=Math.min(1,640/Math.max(dw,dh)); b.width=Math.round(dw*k); b.height=Math.round(dh*k);
      const x=b.getContext('2d'); x.setTransform(1,0,0,1,0,0); x.translate(b.width/2,b.height/2); x.rotate(rot*Math.PI/180);
      const w=swap?b.height:b.width, h=swap?b.width:b.height; x.drawImage(L.src,-w/2,-h/2,w,h); img=b; }
    const found=this.faces.eyes(c.mediaId+'@'+Math.round(st*30),img); if(!found) return null;
    const T=maskTransform(sourceMatrix(W,H,dw,dh,geo0),dw,dh,geo0.crop); if(!T) return null;
    const k=Math.min(1,(amount||0)/100)*.32, sc=Math.hypot(T[0],T[1]);
    return found.map(e=>{ const X=e.x*dw, Y=e.y*dh; return {x:T[0]*X+T[2]*Y+T[4], y:T[1]*X+T[3]*Y+T[5], r:Math.max(4,e.w*dw*sc*1.05), k}; });
  }
  // PiP with a chroma key and/or shape mask, prepared at its on-screen size w×h (null = draw as is).
  pipPrep(o,frame,w,h){
    const key=keyOf(o), mask=maskOn(o.mask)?o.mask:null; if(!key&&!mask) return null;
    w=Math.max(2,Math.round(w)); h=Math.max(2,Math.round(h));
    const b=this.pipBuf??=document.createElement('canvas'); if(b.width!==w||b.height!==h){ b.width=w; b.height=h; }
    const x=b.getContext('2d'); x.globalCompositeOperation='copy';
    x.drawImage(this.color.render(frame.src,frame.sw,frame.sh,w,h,this.neutral??=effectiveSettings(emptyColor()),{fit:'fill',rotate:frame.rot||0},{},{key}),0,0);
    if(mask){ x.globalCompositeOperation='destination-in'; x.drawImage(drawMask(this.maskBuf2??=document.createElement('canvas'),w,h,w/2,h/2,w,h,0,mask),0,0); }
    x.globalCompositeOperation='source-over'; return b;
  }
  // Adjustment layer: re-grade the frame composed so far with the layer's colour settings.
  grade(ctx,W,H,o,view){
    if(view.bypass) return;
    const s=effectiveSettings(o.color, this.presets||undefined); if(isNeutral(s)) return;
    ctx.drawImage(this.color.render(ctx.canvas,W,H,W,H,s,{fit:'fill'},view),0,0);
    drawFrameFx(ctx,W,H,s);
  }
  // Subject matte of the clip on screen, mapped to output pixels (in this.cutBuf, white + alpha).
  subjectMask(W,H,L,t){
    const c=L.seg.clip; if(!this.masks||c.kind!=='video') return null;
    const m=this.masks(c.mediaId,sourceTime(L.seg,t)); if(!m) return null;
    const geo=geoAt(c,t-L.seg.start), T=maskTransform(sourceMatrix(W,H,m.width,m.height,geo),m.width,m.height,geo.crop); if(!T) return null;
    const b=this.cutBuf??=document.createElement('canvas'); if(b.width!==W||b.height!==H){ b.width=W; b.height=H; }
    const x=b.getContext('2d'); x.setTransform(1,0,0,1,0,0); x.globalCompositeOperation='source-over'; x.clearRect(0,0,W,H);
    const cr=geo.crop||{x:0,y:0,w:1,h:1}, sx=cr.x*m.width, sy=cr.y*m.height, sw=cr.w*m.width, sh=cr.h*m.height;
    x.imageSmoothingQuality='high'; x.setTransform(...T); x.drawImage(m,sx,sy,sw,sh,sx,sy,sw,sh); x.setTransform(1,0,0,1,0,0);
    return b;
  }
  subjectCut(ctx,W,H,L,t){
    const b=this.subjectMask(W,H,L,t); if(!b) return null;
    const x=b.getContext('2d'); x.globalCompositeOperation='source-in'; x.drawImage(ctx.canvas,0,0); x.globalCompositeOperation='source-over';
    return b;
  }
  // pips: Map overlayId → {src,sw,sh,rot} for video picture-in-picture layers.
  compose(ctx,W,H,project,layers,t,view={},pips=null){
    ctx.save(); ctx.globalAlpha=1; ctx.filter='none';
    if(!layers?.length){ ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H); }
    else if(layers.length===1||!layers[1].seg.trans) this.drawLayer(ctx,W,H,project,layers[layers.length-1],t,view);
    else {
      const [A,B]=layers, buf=this.bufs.map(b=>{ if(b.width!==W||b.height!==H){ b.width=W; b.height=H; } return b.getContext('2d'); });
      this.drawLayer(buf[0],W,H,project,A,t,view); this.drawLayer(buf[1],W,H,project,B,t,view);
      const q=Math.max(0,Math.min(1,(t-B.seg.start)/B.seg.trans));
      blend(ctx,W,H,buf[0].canvas,buf[1].canvas,smooth(q),B.seg.clip.transition.type,q);
    }
    drawOverlays(ctx,W,H,project.overlays,t,this.assets,{grade:o=>this.grade(ctx,W,H,o,view),pip:o=>pips?.get(o.id),prep:(o,f,w,h)=>this.pipPrep(o,f,w,h)});
    // "Chữ sau chủ thể": behind-texts first, then the subject cut out of the frame so far, then the rest.
    const texts=project.texts||[], main=!layers?.length?null:layers.length===1||!layers[1].seg.trans?layers[layers.length-1]:null;
    const behind=texts.filter(x=>x.behind&&t>=x.start&&t<x.end&&String(x.text||'').trim());
    if(view.showMask&&main){ const m=this.subjectMask(W,H,main,t); if(m){ const b=this.cutBuf; const x=b.getContext('2d'); x.globalCompositeOperation='source-in'; x.fillStyle='rgba(18,165,148,.55)'; x.fillRect(0,0,W,H); x.globalCompositeOperation='source-over'; ctx.drawImage(b,0,0); } }
    if(behind.length){
      const cut=main&&!view.bypass?this.subjectCut(ctx,W,H,main,t):null;
      drawTexts(ctx,W,H,behind,t); if(cut) ctx.drawImage(cut,0,0);
      drawTexts(ctx,W,H,texts.filter(x=>!x.behind),t);
    } else drawTexts(ctx,W,H,texts,t);
    ctx.restore();
  }
}
// On-screen box of a clip's picture (centre, size, rotation in output px) — what a mask is placed in.
export function boxOf(W,H,sw,sh,rot0,geo){
  const rot=((rot0||0)%360+360)%360, swap=rot%180!==0, dw=swap?sh:sw, dh=swap?sw:sh;
  const T=maskTransform(sourceMatrix(W,H,dw,dh,geo),dw,dh,geo.crop); if(!T) return null;
  const c=geo.crop||{x:0,y:0,w:1,h:1}, X=(c.x+c.w/2)*dw, Y=(c.y+c.h/2)*dh;
  return { cx:T[0]*X+T[2]*Y+T[4], cy:T[1]*X+T[3]*Y+T[5], bw:Math.hypot(T[0],T[1])*c.w*dw, bh:Math.hypot(T[2],T[3])*c.h*dh, rot:Math.atan2(T[1],T[0]) };
}
// Vignette multiplies the frame by 1 - k·smoothramp(r) where r is the elliptical distance
// (centre 0, corners 1); letterbox draws black bars, each 0.3·H·v/100 tall (v=30 → 9 %).
export function drawFrameFx(ctx,W,H,s){
  const v=Math.max(-100,Math.min(100,s.vignette||0)), lb=Math.max(0,Math.min(100,s.letterbox||0));
  if(v){
    ctx.save(); ctx.translate(W/2,H/2); ctx.scale(W/2,H/2);
    const g=ctx.createRadialGradient(0,0,0,0,0,Math.SQRT2), k=Math.abs(v)/100*.8, col=v>0?'0,0,0':'255,255,255';
    for(let i=0;i<=10;i++){ const r=i/10, a=k*Math.max(0,(r-.35)/.65)**2; g.addColorStop(r,`rgba(${col},${a.toFixed(4)})`); }
    ctx.fillStyle=g; ctx.fillRect(-1,-1,2,2); ctx.restore();
  }
  if(lb){ const h=Math.round(H*.3*lb/100); ctx.fillStyle='#000'; ctx.fillRect(0,0,W,h); ctx.fillRect(0,H-h,W,h); }
}
function blend(ctx,W,H,a,b,p,type,q=p){
  const at=(img,x=0,y=0,s=1,alpha=1)=>{ ctx.save(); ctx.globalAlpha=alpha; ctx.translate(W/2+x,H/2+y); ctx.scale(s,s); ctx.drawImage(img,-W/2,-H/2,W,H); ctx.restore(); };
  ctx.fillStyle='#000'; ctx.fillRect(0,0,W,H);
  // Radial zoom blur: a few progressively larger, fainter copies.
  const zoom=(img,s,strength,alpha=1)=>{ at(img,0,0,s,alpha); for(let i=1;i<=4&&strength>.02;i++) at(img,0,0,s*(1+i*.045*strength),alpha*.32/i); };
  switch(type){
    case 'speed-ramp': {
      if(q<.5){ const u=q/.5; zoom(a,1+.45*u*u,u); }
      else { const u=(q-.5)/.5; zoom(b,1.45-.45*(1-(1-u)**3),1-u); }
      const flash=Math.max(0,1-Math.abs(q-.5)*5)*.35; if(flash>0){ ctx.fillStyle=`rgba(255,255,255,${flash})`; ctx.fillRect(0,0,W,H); }
      break; }
    case 'white': case 'black': { const col=type==='white'?'255,255,255':'0,0,0';
      if(p<.5){ at(a); ctx.fillStyle=`rgba(${col},${p*2})`; } else { at(b); ctx.fillStyle=`rgba(${col},${(1-p)*2})`; } ctx.fillRect(0,0,W,H); break; }
    case 'slide-left': at(a); at(b,(1-p)*W); break;
    case 'slide-up': at(a); at(b,0,(1-p)*H); break;
    case 'push-left': at(a,-p*W); at(b,(1-p)*W); break;
    case 'wipe-left': at(a); ctx.save(); ctx.beginPath(); ctx.rect((1-p)*W,0,p*W+1,H); ctx.clip(); at(b); ctx.restore(); break;
    case 'wipe-down': at(a); ctx.save(); ctx.beginPath(); ctx.rect(0,0,W,p*H+1); ctx.clip(); at(b); ctx.restore(); break;
    case 'zoom-in': at(b); at(a,0,0,1+p*.6,1-p); break;
    case 'zoom-out': at(a,0,0,1-p*.25,1); at(b,0,0,1.25-p*.25,p); break;
    case 'blur': { const m=Math.max(W,H)/45; ctx.save(); ctx.filter=`blur(${(p*m).toFixed(1)}px)`; at(a); ctx.filter=`blur(${((1-p)*m).toFixed(1)}px)`; at(b,0,0,1,p); ctx.restore(); break; }
    case 'circle': at(a); ctx.save(); ctx.beginPath(); ctx.arc(W/2,H/2,p*Math.hypot(W,H)/2+1,0,Math.PI*2); ctx.clip(); at(b); ctx.restore(); break;
    case 'spin': { ctx.save(); ctx.translate(W/2,H/2); ctx.rotate((p<.5?p:p-1)*.35); ctx.translate(-W/2,-H/2);
      const s=1.2; if(p<.5) at(a,0,0,s); else at(b,0,0,s); ctx.restore(); ctx.save(); ctx.globalAlpha=Math.max(0,1-Math.abs(p-.5)*4)*.6; ctx.fillStyle='#fff'; ctx.fillRect(0,0,W,H); ctx.restore(); break; }
    default: at(a); at(b,0,0,1,p); // crossfade
  }
}

// ---------- preview player ----------
// Two <video> slots per media file, so a clip can transition into another part
// of the same file. Music plays through <audio> elements.
export class Player {
  constructor({canvas, getProject, getMedia, onTime, onState, compositor}){
    Object.assign(this,{canvas,getProject,getMedia,onTime,onState,compositor});
    this.ctx=canvas.getContext('2d'); this.t=0; this.playing=false; this.view={};
    this.els=new Map(); this.music=new Map(); this.raf=0;
  }
  element(media,slot=0){
    const key=media.id+'#'+(media.type==='image'?0:slot);
    let el=this.els.get(key);
    if(!el){
      el=document.createElement(media.type==='image'?'img':'video');
      if(el.tagName==='VIDEO'){ el.preload='auto'; el.playsInline=true; el.preservesPitch=false; el.muted=true; this.watchSeek(el); }
      else el.addEventListener('load',()=>this.draw());
      el.src=media.url; this.els.set(key,el);
    }
    return el;
  }
  // Scrubbing sends many seeks; while one is running only the latest target is
  // kept and applied when it finishes, so the preview follows the mouse instead of
  // queueing stale frames.
  watchSeek(el){
    el.addEventListener('seeked',()=>{ const w=el._want; el._want=null;
      if(w!=null&&Math.abs(el.currentTime-w)>1/240){ el.currentTime=w; return; }
      if(!this.playing) this.draw(); });
    el.addEventListener('loadeddata',()=>{ if(!this.playing) this.draw(); });
  }
  seekEl(el,st){ if(el.seeking){ el._want=st; return true; } if(Math.abs(el.currentTime-st)>1/240){ el.currentTime=st; return true; } return false; }
  segElement(seg){ const m=this.getMedia(seg.clip.mediaId); return m?.url?this.element(m,seg.index%2):null; }
  // Each video PiP layer gets its own <video>, so the same file can be both a clip and a PiP.
  pipElement(o){
    const m=this.getMedia(o.mediaId); if(!m?.url||o.isImage) return null;
    const key='pip#'+o.id; let el=this.els.get(key);
    if(!el){ el=document.createElement('video'); el.preload='auto'; el.playsInline=true; el.muted=true; this.watchSeek(el);
      el.src=m.url; this.els.set(key,el); }
    return el;
  }
  prunePips(){ const p=this.getProject(), ids=new Set((p?.overlays||[]).map(o=>'pip#'+o.id)); for(const [k,el] of [...this.els]) if(k.startsWith('pip#')&&!ids.has(k)){ el.pause(); el.removeAttribute('src'); el.load(); this.els.delete(k); } }
  activePips(){ const p=this.getProject(); return (p?.overlays||[]).filter(o=>o.kind==='pip'&&!o.isImage&&this.t>=o.start&&this.t<o.end); }
  pipTime(o){ const el=this.pipElement(o), dur=el?.duration||Infinity; return Math.min(Math.max(0,(o.in||0)+(this.t-o.start)),Math.max(0,dur-.04)); }
  pipFrames(){
    const out=new Map();
    for(const o of this.activePips()){ const el=this.pipElement(o); if(el&&el.readyState>=2) out.set(o.id,{src:el,sw:el.videoWidth,sh:el.videoHeight}); }
    return out;
  }
  release(mediaId){ const pipKeys=new Set((this.getProject()?.overlays||[]).filter(o=>o.mediaId===mediaId).map(o=>'pip#'+o.id));
    for(const [k,el] of [...this.els]) if(k.startsWith(mediaId+'#')||pipKeys.has(k)){ el.pause?.(); el.removeAttribute('src'); el.load?.(); this.els.delete(k); } }
  size(){ return [this.canvas.width,this.canvas.height]; }
  layers(){
    const p=this.getProject(), out=[];
    for(const seg of activeSegments(p,this.t)){
      const el=this.segElement(seg); if(!el){ out.push({seg,missing:true}); continue; }
      const ready=el.tagName==='IMG'?el.complete&&el.naturalWidth:el.readyState>=2;
      if(ready) out.push({seg,src:el,sw:el.videoWidth||el.naturalWidth,sh:el.videoHeight||el.naturalHeight});
    }
    return out;
  }
  draw(){
    const p=this.getProject(); if(!p) return;
    const [W,H]=this.size(), layers=this.layers();
    this.compositor.compose(this.ctx,W,H,p,layers.filter(l=>!l.missing),this.t,this.view,this.pipFrames());
    this.afterDraw?.(this.ctx,W,H);
    if(layers.some(l=>l.missing)){ const c=this.ctx; c.fillStyle='#fff'; c.font=`${Math.round(H/30)}px Inter, Arial`; c.textAlign='center'; c.fillText('Thiếu tệp gốc – hãy liên kết lại',W/2,H/2); }
  }
  seek(t){
    const p=this.getProject(); if(!p) return; this.t=Math.max(0,Math.min(t,Math.max(0,duration(p)-1e-3)));
    let waiting=false;
    for(const seg of activeSegments(p,this.t)){
      const el=this.segElement(seg); if(el?.tagName!=='VIDEO') continue;
      if(this.seekEl(el,sourceTime(seg,this.t))) waiting=true;
    }
    for(const o of this.activePips()){ const el=this.pipElement(o); if(!el) continue; if(this.seekEl(el,this.pipTime(o))) waiting=true; }
    if(!waiting) this.draw();
    if(this.playing) this.syncMusic(true);
    this.onTime?.(this.t);
  }
  play(){
    const p=this.getProject(); if(!p?.clips.length) return;
    if(this.t>=duration(p)-.05) this.t=0;
    this.playing=true; this.onState?.(true); this.clock=performance.now(); this.loop();
  }
  pause(){
    this.playing=false; cancelAnimationFrame(this.raf);
    for(const el of this.els.values()) el.pause?.();
    for(const a of this.music.values()) a.pause();
    this.dnStop(); this.onState?.(false); this.draw();
  }
  toggle(){ this.playing?this.pause():this.play(); }
  // Playback clock. While one plain video clip is on screen the timeline follows
  // that video's own clock (no drift, no corrective seeks, so no stutter). During
  // transitions, speed ramps, stills and titles it runs on wall time and the
  // videos are nudged towards it with small playback-rate changes; only a large
  // gap causes a seek. The next clip is cued in advance so cuts do not hitch.
  loop(){
    if(!this.playing) return;
    const p=this.getProject(), total=duration(p), now=performance.now(), dt=Math.min(.1,(now-this.clock)/1000); this.clock=now;
    const segs=segments(p), act=activeSegments(p,this.t), used=new Set();
    let stall=false, master=null; this.dnWanted=[];
    for(const seg of act){
      const el=this.segElement(seg); if(el?.tagName!=='VIDEO') continue; used.add(el);
      const c=seg.clip, st=sourceTime(seg,this.t);
      el.muted=c.kind!=='video'||c.muted||!p.originalAudio;
      el.volume=Math.max(0,Math.min(1,audioGainAt(segs,seg,this.t)));
      if(c.kind!=='video'){ if(!el.paused) el.pause(); if(Math.abs(el.currentTime-st)>.02) this.seekEl(el,st); continue; }
      const rate=rateAt(seg,this.t);
      if(!el.muted&&c.denoise>0){ const buf=denoisedNow(this.getMedia(c.mediaId),c.denoise); if(buf){ this.dnWanted.push({key:'c'+seg.index+':'+c.id,buf,st,rate,gain:el.volume}); el.muted=true; } }
      // Clip runs to the end of its file: hold the last frame until the cut.
      if(el.ended&&st>=c.out-.1) continue;
      if(el.paused){ if(Math.abs(el.currentTime-st)>.04) this.seekEl(el,st); el.playbackRate=rate; el.play().catch(()=>{}); if(el.readyState<2||el.seeking) stall=true; continue; }
      if(el.seeking){ stall=true; continue; }
      const drift=el.currentTime-st;
      if(Math.abs(drift)>.5){ this.seekEl(el,st); stall=true; continue; }
      const plain=act.length===1&&!seg.rampIn&&!seg.rampOut;
      // Small drift: speed up or slow down a little instead of seeking.
      const want=plain?rate:rate*(1-Math.max(-.12,Math.min(.12,drift*.8)));
      if(Math.abs(el.playbackRate-want)>.005) el.playbackRate=want;
      if(el.readyState<2) stall=true; else if(plain) master={seg,el};
    }
    for(const o of this.activePips()){
      const el=this.pipElement(o); if(!el) continue; used.add(el); const st=this.pipTime(o);
      el.muted=!!o.muted||!((o.volume??1)>0); el.volume=Math.max(0,Math.min(1,o.volume??1));
      if(!el.muted&&o.denoise>0){ const buf=denoisedNow(this.getMedia(o.mediaId),o.denoise); if(buf){ this.dnWanted.push({key:'p'+o.id,buf,st,rate:1,gain:el.volume}); el.muted=true; } }
      if(el.ended||st>=(el.duration||Infinity)-.05){ if(!el.paused) el.pause(); continue; }
      if(el.paused){ if(Math.abs(el.currentTime-st)>.04) this.seekEl(el,st); el.play().catch(()=>{}); if(el.readyState<2||el.seeking) stall=true; continue; }
      if(el.seeking){ stall=true; continue; }
      const drift=el.currentTime-st;
      if(Math.abs(drift)>.5){ this.seekEl(el,st); stall=true; continue; }
      const want=1-Math.max(-.12,Math.min(.12,drift*.8)); if(Math.abs(el.playbackRate-want)>.005) el.playbackRate=want;
    }
    // Cue the next clip (paused, on its first frame) shortly before the cut.
    const last=act[act.length-1], next=last&&segs[last.index+1];
    if(next&&next.start-this.t<1.2&&next.clip.kind==='video'){
      const el=this.segElement(next);
      if(el?.tagName==='VIDEO'&&!used.has(el)){ used.add(el); if(!el.paused) el.pause(); const st=sourceTime(next,next.start); if(Math.abs(el.currentTime-st)>.04) this.seekEl(el,st); }
    }
    for(const el of this.els.values()) if(!used.has(el)&&!el.paused) el.pause?.();
    if(master){
      const c=master.seg.clip, tv=master.seg.start+(master.el.currentTime-c.in)/(c.speed||1);
      // Follow the video clock; a jump means the element is not where we think, so fall back.
      if(tv>=this.t-.05&&tv<=this.t+dt+.3) this.t=Math.max(this.t,tv); else if(!stall) this.t+=dt;
    } else if(!stall) this.t+=dt;
    // Stop on the last frame (not past it), so the preview does not go black at the end.
    if(this.t>=total-1e-4){ this.t=Math.max(0,total-1e-3); this.pause(); this.onTime?.(this.t); return; }
    this.syncMusic(false); this.dnSync(stall?[]:this.dnWanted); this.draw(); this.onTime?.(this.t);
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
      const buf=a.denoise>0?denoisedNow(m,a.denoise):null; el.muted=!!buf;
      if(buf) (this.dnWanted??=[]).push({key:'a'+a.id,buf,st:want,rate:1,gain:el.volume});
      if(el.paused) el.play().catch(()=>{});
    }
    for(const [id,el] of this.music) if(!p.audio.some(a=>a.id===id)){ el.pause(); this.music.delete(id); }
  }
  // Noise-reduced sound plays from processed buffers through Web Audio while the
  // media elements stay muted; a source restarts when it drifts more than 0.12 s.
  dnSync(wanted){
    if(!wanted.length&&!this.dn?.size) return;
    const ac=this.actx??=new AudioContext(); if(ac.state==='suspended') ac.resume().catch(()=>{});
    this.dn??=new Map(); const seen=new Set();
    for(const w of wanted){
      seen.add(w.key); let n=this.dn.get(w.key);
      const pos=n?n.srcStart+(ac.currentTime-n.ctxStart)*n.rate:0;
      if(!n||n.buf!==w.buf||Math.abs(n.rate-w.rate)>.01||Math.abs(pos-w.st)>.12){
        if(n) try{ n.node.stop(); }catch{}
        const gain=n?.gain||ac.createGain(); if(!n) gain.connect(ac.destination);
        const node=ac.createBufferSource(); node.buffer=w.buf; node.playbackRate.value=w.rate; node.connect(gain);
        if(w.st<w.buf.duration) node.start(0,Math.max(0,w.st));
        n={node,gain,ctxStart:ac.currentTime,srcStart:w.st,rate:w.rate,buf:w.buf}; this.dn.set(w.key,n);
      }
      n.gain.gain.value=w.gain;
    }
    for(const [k,n] of this.dn) if(!seen.has(k)){ try{ n.node.stop(); }catch{} n.gain.disconnect(); this.dn.delete(k); }
  }
  dnStop(){ for(const n of this.dn?.values()||[]){ try{ n.node.stop(); }catch{} n.gain.disconnect(); } this.dn?.clear(); }
  dispose(){ this.pause(); this.actx?.close().catch(()=>{}); for(const [k,el] of [...this.els]){ el.pause?.(); el.removeAttribute('src'); el.load?.(); } this.els.clear(); for(const a of this.music.values()){ a.pause(); a.removeAttribute('src'); } this.music.clear(); }
}
