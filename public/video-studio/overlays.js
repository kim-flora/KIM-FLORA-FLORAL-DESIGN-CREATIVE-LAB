// Overlay layers drawn above the video and below the text: the rotating icon
// wheel (CapCut "旋转图标" technique) and image stickers / logos.
import { uid } from './ids.js';
import { emptyColor } from './color.js';
import { stickerList, stickerGroups, stickerCanvas } from './stickers.js';

const clamp01=v=>Math.max(0,Math.min(1,v));
const easeOut=v=>1-(1-v)**3;
const easeBack=(v,c=1.4)=>1+(c+1)*(v-1)**3+c*(v-1)**2;

export function newWheel(t0, icons=[]){
  return { id:uid('o'), kind:'wheel', start:t0, end:t0+4, icons, cx:.5, cy:.62, radius:.3, size:.14,
    half:'top', beats:[], dir:1, opacity:.95, pop:true, blur:true };
}
export function newSticker(t0, mediaId, builtin){
  return { id:uid('o'), kind:'image', start:t0, end:t0+3, mediaId:mediaId||null, builtin:builtin||null, x:.82, y:.12, w:.22, angle:0, opacity:1, anim:'pop', move:null };
}
export function newDoodle(t0){
  return { id:uid('o'), kind:'doodle', start:t0, end:t0+4, strokes:[], color:'#ffffff', width:.008, drawDur:1.5, wobble:true, glow:true };
}
export function newOutro(t0,end){
  return { id:uid('o'), kind:'outro', start:t0, end, cy:.38, radius:.3, ring:'#ffffff', bg:'#000000', inDur:.8 };
}
// Adjustment layer (CapCut "Điều chỉnh" layer): grades everything drawn below it
// (video and earlier layers) for its time range.
export function newAdjust(t0,end){
  return { id:uid('o'), kind:'adjust', start:t0, end:Math.max(t0+.5,end), color:emptyColor() };
}
// Picture-in-picture layer: a video or image placed over the main video.
export function newPip(t0,media,end){
  const isImage=media.type==='image', len=isImage?4:Math.max(.5,media.duration||4);
  return { id:uid('o'), kind:'pip', start:t0, end:Math.min(t0+len,end??t0+len), mediaId:media.id, isImage, in:0,
    x:.5, y:.4, w:.5, angle:0, opacity:1, round:4, border:false, anim:'fade', volume:1, muted:false, denoise:0 };
}
export const pipAnims = { none:'Không', fade:'Hiện dần', pop:'Bật ra', slide:'Trượt lên' };
// Motion presets for stickers: from (x,y) to the end point over the clip.
export const stickerMoves = { none:'Không di chuyển', 'ltr':'Trái → phải', 'rtl':'Phải → trái', 'up':'Dưới → lên', 'down':'Trên → xuống' };
export function applyMove(o,kind){
  if(kind==='none'){ o.move=null; return; }
  const y=o.y, x=o.x, m={ltr:[-.15,y,1.15,y],rtl:[1.15,y,-.15,y],up:[x,1.1,x,-.1],down:[x,-.1,x,1.1]}[kind];
  o.move={kind,x0:m[0],y0:m[1],x1:m[2],y1:m[3]};
}
export const stickerAnims = { none:'Đứng yên', pop:'Bật ra', fade:'Hiện dần', float:'Bồng bềnh' };

// Image cache shared by preview and export. get() returns a drawable or null
// (and starts loading); onLoad is called when a new image becomes available.
export class Assets {
  constructor(getMedia,onLoad){ this.getMedia=getMedia; this.onLoad=onLoad; this.map=new Map(); }
  get(id){
    const hit=this.map.get(id); if(hit) return hit.img||null;
    const m=this.getMedia(id); if(!m?.blob) return null;
    const entry={img:null}; this.map.set(id,entry);
    createImageBitmap(m.blob).then(b=>{ entry.img=b; this.onLoad?.(); }).catch(()=>{});
    return null;
  }
  async preload(ids){ await Promise.all([...new Set(ids)].map(async id=>{ if(this.map.get(id)?.img) return; const m=this.getMedia(id); if(!m?.blob) return;
    try{ this.map.set(id,{img:await createImageBitmap(m.blob)}); }catch{} })); }
  forget(id){ const e=this.map.get(id); e?.img?.close?.(); this.map.delete(id); }
  clear(){ for(const e of this.map.values()) e.img?.close?.(); this.map.clear(); }
}
export const overlayMedia = overlays => (overlays||[]).flatMap(o=>o.kind==='wheel'?o.icons:o.kind==='image'||(o.kind==='pip'&&o.isImage)?[o.mediaId]:[]).filter(Boolean);

// ---- built-in hand-drawn stickers (original vector drawings, no third-party art) ----
const firstSet = { flower:['Hoa 5 cánh','flowers'], tulip:['Tulip','flowers'], leaf:['Lá','flowers'], heart:['Tim','love'], star:['Sao lấp lánh','love'], cloud:['Mây','cute'], sun:['Mặt trời','cute'], plane:['Máy bay giấy','cute'] };
const allStickers = { ...firstSet, ...stickerList };
export const builtinStickers = Object.fromEntries(Object.entries(allStickers).map(([k,[l]])=>[k,l]));
// [groupId, label, [ids]] for the sticker library and picker.
export const builtinGroups = stickerGroups.map(([g,l])=>[g,l,Object.keys(allStickers).filter(k=>allStickers[k][1]===g)]);
const stickerCache=new Map();
export function builtinCanvas(name){
  if(stickerCache.has(name)) return stickerCache.get(name);
  if(!(name in firstSet)){ const c=stickerCanvas(name); if(c){ stickerCache.set(name,c); return c; } }
  const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d');
  g.lineJoin=g.lineCap='round'; g.translate(128,128);
  const ink=(fill,stroke='#ffffff',w=10)=>{ g.fillStyle=fill; g.fill(); g.lineWidth=w; g.strokeStyle=stroke; g.stroke(); };
  const P=(f)=>{ g.beginPath(); f(); };
  switch(name){
    case 'flower':
      for(let i=0;i<5;i++){ g.save(); g.rotate(i*Math.PI*2/5); P(()=>g.ellipse(0,-58,34,52,0,0,7)); ink('#F7A1B5'); g.restore(); }
      P(()=>g.arc(0,0,30,0,7)); ink('#FFD166'); break;
    case 'tulip':
      P(()=>{ g.moveTo(0,10); g.quadraticCurveTo(-8,70,0,118); }); g.lineWidth=12; g.strokeStyle='#4E9A5B'; g.stroke();
      P(()=>{ g.moveTo(-58,-70); g.quadraticCurveTo(-70,20,0,24); g.quadraticCurveTo(70,20,58,-70); g.lineTo(30,-30); g.lineTo(0,-82); g.lineTo(-30,-30); g.closePath(); }); ink('#F26B8A'); break;
    case 'leaf':
      P(()=>{ g.moveTo(-80,80); g.quadraticCurveTo(-90,-60,80,-90); g.quadraticCurveTo(60,60,-80,80); }); ink('#7BC47F');
      P(()=>{ g.moveTo(-70,70); g.quadraticCurveTo(0,-10,64,-76); }); g.lineWidth=6; g.strokeStyle='#ffffff'; g.stroke(); break;
    case 'heart':
      P(()=>{ g.moveTo(0,80); g.bezierCurveTo(-120,0,-70,-100,0,-40); g.bezierCurveTo(70,-100,120,0,0,80); }); ink('#FF5C7A'); break;
    case 'star':
      P(()=>{ for(let i=0;i<8;i++){ const r=i%2?28:100, a=i*Math.PI/4-Math.PI/2; g.lineTo(r*Math.cos(a),r*Math.sin(a)); } g.closePath(); }); ink('#FFE27A'); break;
    case 'cloud':
      P(()=>{ g.arc(-50,10,42,Math.PI*.5,Math.PI*1.5); g.arc(-10,-30,50,Math.PI,0); g.arc(52,0,44,Math.PI*1.3,Math.PI*.5); g.closePath(); }); ink('#FFFFFF','#9CC9F0'); break;
    case 'sun':
      for(let i=0;i<10;i++){ g.save(); g.rotate(i*Math.PI/5); P(()=>{ g.moveTo(0,-72); g.lineTo(0,-108); }); g.lineWidth=12; g.strokeStyle='#FFB347'; g.stroke(); g.restore(); }
      P(()=>g.arc(0,0,58,0,7)); ink('#FFD166'); break;
    case 'plane':
      P(()=>{ g.moveTo(-100,10); g.lineTo(100,-70); g.lineTo(-20,40); g.closePath(); }); ink('#D9ECFF','#ffffff');
      P(()=>{ g.moveTo(-20,40); g.lineTo(100,-70); g.lineTo(20,80); g.closePath(); }); ink('#B5D8F7','#ffffff'); break;
  }
  stickerCache.set(name,c); return c;
}

// Rotation of the wheel at local time: each beat snaps one step with a little bounce.
export function wheelRotation(o,local){
  const n=Math.max(1,o.icons.length), step=Math.PI*2/n, snap=.34;
  let r=0; for(const b of o.beats||[]) if(local>b) r+=easeBack(clamp01((local-b)/snap),1.2)*step;
  return r*(o.dir||1);
}
function drawIcon(ctx,img,x,y,size,alpha){
  const k=size/Math.max(img.width,img.height), w=img.width*k, h=img.height*k;
  ctx.globalAlpha=alpha; ctx.drawImage(img,x-w/2,y-h/2,w,h);
}
function drawWheel(ctx,W,H,o,t,assets){
  const local=t-o.start, n=o.icons.length; if(!n) return;
  const cx=o.cx*W, cy=o.cy*H, R=o.radius*W, S=o.size*W, base=-Math.PI/2;
  const fadeOut=clamp01((o.end-t)/.3), rot=wheelRotation(o,local), prev=wheelRotation(o,local-1/30), vel=rot-prev;
  const ghosts=o.blur&&Math.abs(vel)>.01?[[.5,.28],[1,.14]]:[];
  for(let i=0;i<n;i++){
    const img=assets?.get(o.icons[i]); if(!img) continue;
    const pop=o.pop?easeBack(clamp01((local-i*.045)/.38)):1; if(pop<=0) continue;
    const draw=(r,a)=>{
      const ang=base+i*Math.PI*2/n+r, x=cx+R*Math.cos(ang), y=cy+R*Math.sin(ang);
      let vis=1;
      if(o.half==='top') vis=clamp01((cy-y)/(S*.6)+.35);
      else if(o.half==='bottom') vis=clamp01((y-cy)/(S*.6)+.35);
      if(vis<=0) return;
      drawIcon(ctx,img,x,y,S*pop*(.55+.45*vis),a*vis*o.opacity*fadeOut);
    };
    ctx.save(); for(const [f,a] of ghosts) draw(rot-vel*f*2,a); draw(rot,1); ctx.restore();
  }
}
// Where a layer sits on the frame at time t (centre, size in px), for selecting and dragging
// it on the preview. Layers that cover the whole frame (doodle, ending, adjustment) have none.
export function overlayBox(o,t,W,H,assets,media){
  if(o.kind==='wheel'){ const r=(o.radius||.3)*W+(o.size||.14)*W/2; return {cx:o.cx*W,cy:o.cy*H,w:r*2,h:r*2}; }
  if(o.kind==='pip'){ const m=media?.(o.mediaId), w=o.w*W, h=w*((m?.height||9)/(m?.width||16)); return {cx:o.x*W,cy:o.y*H,w,h}; }
  if(o.kind==='image'){
    const img=o.builtin?builtinCanvas(o.builtin):assets?.get(o.mediaId), w=o.w*W, h=img?w*img.height/img.width:w;
    let px=o.x, py=o.y; if(o.move){ const u=clamp01((t-o.start)/Math.max(.1,o.end-o.start)), e=u*u*(3-2*u); px=o.move.x0+(o.move.x1-o.move.x0)*e; py=o.move.y0+(o.move.y1-o.move.y0)*e; }
    return {cx:px*W,cy:py*H,w,h};
  }
  return null;
}
function drawSticker(ctx,W,H,o,t,assets){
  const img=o.builtin?builtinCanvas(o.builtin):assets?.get(o.mediaId); if(!img) return;
  const local=t-o.start, out=clamp01((o.end-t)/.3);
  let s=1,a=1,dy=0;
  if(o.anim==='pop'){ s=Math.max(0,easeBack(clamp01(local/.4))); a=clamp01(local/.15); }
  if(o.anim==='fade') a=easeOut(clamp01(local/.5));
  if(o.anim==='float'){ a=easeOut(clamp01(local/.5)); dy=Math.sin(local*2.2)*H*.008; }
  const w=o.w*W, h=w*img.height/img.width;
  let px=o.x, py=o.y;
  if(o.move){ const u=clamp01(local/Math.max(.1,o.end-o.start)), e=u*u*(3-2*u); px=o.move.x0+(o.move.x1-o.move.x0)*e; py=o.move.y0+(o.move.y1-o.move.y0)*e; dy+=Math.sin(local*12)*H*.004; }
  ctx.save(); ctx.globalAlpha=a*out*(o.opacity??1); ctx.translate(px*W,py*H+dy); ctx.rotate((o.angle||0)*Math.PI/180); ctx.scale(s,s);
  ctx.drawImage(img,-w/2,-h/2,w,h); ctx.restore();
}
// ---- hand-drawn doodle strokes, revealed in the order and direction they were drawn ----
function noise(i,seed){ const x=Math.sin(i*12.9898+seed*78.233)*43758.5453; return x-Math.floor(x)-.5; }
function drawDoodle(ctx,W,H,o,t){
  const local=t-o.start, strokes=o.strokes||[]; if(!strokes.length) return;
  const lens=strokes.map(s=>{ let L=0; for(let i=1;i<s.pts.length;i++) L+=Math.hypot((s.pts[i][0]-s.pts[i-1][0])*W,(s.pts[i][1]-s.pts[i-1][1])*H); return L; });
  const total=lens.reduce((a,b)=>a+b,0), k=1-(1-clamp01(local/Math.max(.1,o.drawDur||1.5)))**2;
  let budget=total*k; const out=clamp01((o.end-t)/.3), seed=o.wobble?Math.floor(t*8):0, jit=o.wobble?Math.max(1,W*.0018):0;
  ctx.save(); ctx.globalAlpha=out; ctx.lineCap=ctx.lineJoin='round';
  if(o.glow){ ctx.shadowColor='rgba(255,255,255,.55)'; ctx.shadowBlur=W*.006; }
  strokes.forEach((s,si)=>{
    if(budget<=0) return;
    const w=(s.w||o.width||.008)*W; ctx.lineWidth=w; ctx.strokeStyle=s.color||o.color||'#fff';
    ctx.beginPath(); let left=budget, prev=null;
    for(let i=0;i<s.pts.length;i++){
      let x=s.pts[i][0]*W+noise(i+si*97,seed)*jit, y=s.pts[i][1]*H+noise(i+si*97+31,seed)*jit;
      if(prev){ const d=Math.hypot(x-prev[0],y-prev[1]); if(d>left){ const f=left/d; x=prev[0]+(x-prev[0])*f; y=prev[1]+(y-prev[1])*f; ctx.lineTo(x,y); left=0; break; } left-=d; ctx.lineTo(x,y); }
      else ctx.moveTo(x,y);
      prev=[x,y];
    }
    if(s.pts.length===1){ ctx.lineTo(prev[0]+.1,prev[1]); }
    ctx.stroke(); budget-=lens[si];
  });
  ctx.restore();
}
// ---- ending card: the frame shrinks into a ringed circle ----
let snapC=null;
function snapCanvas(W,H){ snapC??=document.createElement('canvas'); if(snapC.width!==W||snapC.height!==H){ snapC.width=W; snapC.height=H; } else snapC.getContext('2d').clearRect(0,0,W,H); return snapC; }
function drawOutro(ctx,W,H,o,t){
  const local=t-o.start, p=easeOut(clamp01(local/Math.max(.1,o.inDur||.8)));
  const snap=snapCanvas(W,H); snap.getContext('2d').drawImage(ctx.canvas,0,0);
  const R=o.radius*W, cx=W/2, cy=o.cy*H, big=Math.hypot(W,H)/2+2, r=big+(R-big)*p;
  const s=1-.45*p; // the frame shrinks to 55% while the circle closes in
  ctx.save(); ctx.fillStyle=o.bg||'#000'; ctx.fillRect(0,0,W,H);
  ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.save(); ctx.clip();
  const sw=W*s, sh=H*s; ctx.drawImage(snap,cx-sw/2,cy-sh/2,sw,sh); ctx.restore();
  if(p>.02){ ctx.lineWidth=Math.max(2,W*.012); ctx.strokeStyle=o.ring||'#fff'; ctx.globalAlpha=p; ctx.stroke(); }
  ctx.restore();
}
// Rounded-rectangle path (radius in px).
function rrect(ctx,x,y,w,h,r){ r=Math.max(0,Math.min(r,w/2,h/2)); ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }
function drawPip(ctx,W,H,o,t,frame,env={}){
  if(!frame?.src||!frame.sw||!frame.sh) return;
  const local=t-o.start, outA=clamp01((o.end-t)/.3), rot=((frame.rot||0)%180)!==0;
  const fw=rot?frame.sh:frame.sw, fh=rot?frame.sw:frame.sh, w=o.w*W, h=w*fh/fw;
  let a=o.opacity??1, s=1, dy=0;
  if(o.anim==='fade') a*=easeOut(clamp01(local/.5))*outA;
  else if(o.anim==='pop'){ s=Math.max(0,easeBack(clamp01(local/.4))); a*=clamp01(local/.15)*outA; }
  else if(o.anim==='slide'){ const u=easeOut(clamp01(local/.5)); dy=(1-u)*H*.12; a*=u*outA; }
  if(a<=0||s<=0) return;
  ctx.save(); ctx.globalAlpha=a; ctx.translate(o.x*W,o.y*H+dy); ctx.rotate((o.angle||0)*Math.PI/180); ctx.scale(s,s);
  const r=(o.round||0)/100*Math.min(w,h);
  ctx.save(); rrect(ctx,-w/2,-h/2,w,h,r); ctx.clip();
  if(o.blend&&o.blend!=='source-over') ctx.globalCompositeOperation=o.blend;
  const prepped=env.prep?.(o,frame,w*s,h*s);
  if(prepped) ctx.drawImage(prepped,-w/2,-h/2,w,h);
  else if(frame.rot){ ctx.rotate(frame.rot*Math.PI/180); ctx.drawImage(frame.src,-(rot?h:w)/2,-(rot?w:h)/2,rot?h:w,rot?w:h); }
  else ctx.drawImage(frame.src,-w/2,-h/2,w,h);
  ctx.restore();
  if(o.border){ rrect(ctx,-w/2,-h/2,w,h,r); ctx.lineWidth=Math.max(2,W*.006); ctx.strokeStyle=o.borderColor||'#ffffff'; ctx.stroke(); }
  ctx.restore();
}
// env: {grade(o) — re-grade the frame drawn so far (adjustment layer), pip(o) — frame for a PiP layer}
export function drawOverlays(ctx,W,H,overlays,t,assets,env={}){
  const on=(overlays||[]).filter(o=>t>=o.start&&t<o.end);
  for(const o of on){
    if(o.kind==='adjust') env.grade?.(o);
    else if(o.kind==='pip') drawPip(ctx,W,H,o,t,o.isImage?(()=>{ const img=assets?.get(o.mediaId); return img?{src:img,sw:img.width,sh:img.height}:null; })():env.pip?.(o),env);
    else if(o.kind==='wheel') drawWheel(ctx,W,H,o,t,assets);
    else if(o.kind==='doodle') drawDoodle(ctx,W,H,o,t);
    else if(o.kind==='image') drawSticker(ctx,W,H,o,t,assets);
  }
  // The ending card reframes the whole picture (video and the layers on it) into the circle; text stays outside.
  for(const o of on) if(o.kind==='outro') drawOutro(ctx,W,H,o,t);
}
