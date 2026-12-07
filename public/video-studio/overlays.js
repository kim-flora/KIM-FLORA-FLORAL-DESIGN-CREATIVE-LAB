// Overlay layers drawn above the video and below the text: the rotating icon
// wheel (CapCut "旋转图标" technique) and image stickers / logos.
import { uid } from './ids.js';

const clamp01=v=>Math.max(0,Math.min(1,v));
const easeOut=v=>1-(1-v)**3;
const easeBack=(v,c=1.4)=>1+(c+1)*(v-1)**3+c*(v-1)**2;

export function newWheel(t0, icons=[]){
  return { id:uid('o'), kind:'wheel', start:t0, end:t0+4, icons, cx:.5, cy:.62, radius:.3, size:.14,
    half:'top', beats:[], dir:1, opacity:.95, pop:true, blur:true };
}
export function newSticker(t0, mediaId){
  return { id:uid('o'), kind:'image', start:t0, end:t0+3, mediaId, x:.82, y:.12, w:.22, angle:0, opacity:1, anim:'pop' };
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
export const overlayMedia = overlays => (overlays||[]).flatMap(o=>o.kind==='wheel'?o.icons:[o.mediaId]).filter(Boolean);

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
function drawSticker(ctx,W,H,o,t,assets){
  const img=assets?.get(o.mediaId); if(!img) return;
  const local=t-o.start, out=clamp01((o.end-t)/.3);
  let s=1,a=1,dy=0;
  if(o.anim==='pop'){ s=Math.max(0,easeBack(clamp01(local/.4))); a=clamp01(local/.15); }
  if(o.anim==='fade') a=easeOut(clamp01(local/.5));
  if(o.anim==='float'){ a=easeOut(clamp01(local/.5)); dy=Math.sin(local*2.2)*H*.008; }
  const w=o.w*W, h=w*img.height/img.width;
  ctx.save(); ctx.globalAlpha=a*out*(o.opacity??1); ctx.translate(o.x*W,o.y*H+dy); ctx.rotate((o.angle||0)*Math.PI/180); ctx.scale(s,s);
  ctx.drawImage(img,-w/2,-h/2,w,h); ctx.restore();
}
export function drawOverlays(ctx,W,H,overlays,t,assets){
  for(const o of overlays||[]){
    if(t<o.start||t>=o.end) continue;
    if(o.kind==='wheel') drawWheel(ctx,W,H,o,t,assets); else drawSticker(ctx,W,H,o,t,assets);
  }
}
