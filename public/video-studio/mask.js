// Shape masks (CapCut "Mặt nạ") for clips and picture-in-picture layers.
// A mask lives in the layer's own box: x/y offset the shape centre from the box centre
// (fractions of the box), w/h size it, angle rotates it, feather softens the edge,
// invert keeps the outside instead, round rounds the rectangle's corners.
export const maskKinds = {
  none:'Không', linear:'Tuyến tính', mirror:'Gương (dải)', circle:'Tròn / elip', rect:'Chữ nhật', heart:'Trái tim', star:'Ngôi sao'
};
export function newMask(kind){
  return { kind, x:0, y:0, w:kind==='mirror'?.4:.7, h:kind==='mirror'?.4:kind==='rect'?.6:.7, angle:0, feather:kind==='linear'||kind==='mirror'?20:8, invert:false, round:kind==='rect'?10:0 };
}
export const maskOn = m => !!m && m.kind && m.kind!=='none';

function shapePath(x,m,bw,bh){
  const w=Math.max(1,m.w*bw), h=Math.max(1,m.h*bh), L=4*Math.hypot(bw,bh);
  x.beginPath();
  switch(m.kind){
    case 'linear': x.rect(-L,0,2*L,L); break;                       // keeps the side below the line
    case 'mirror': x.rect(-L,-h/2,2*L,h); break;                     // band of height h around the line
    case 'circle': x.ellipse(0,0,w/2,h/2,0,0,Math.PI*2); break;
    case 'rect': { const r=Math.min(w,h)/2*Math.min(1,(m.round||0)/100); x.roundRect?x.roundRect(-w/2,-h/2,w,h,r):x.rect(-w/2,-h/2,w,h); break; }
    case 'heart': {
      const sx=w/2, sy=h/2; x.moveTo(0,sy*.95);
      x.bezierCurveTo(-sx*1.15,sy*.15,-sx*1.05,-sy*.95,0,-sy*.45);
      x.bezierCurveTo(sx*1.05,-sy*.95,sx*1.15,sy*.15,0,sy*.95); x.closePath(); break;
    }
    case 'star': {
      for(let i=0;i<10;i++){ const a=-Math.PI/2+i*Math.PI/5, r=i%2?.42:1; x.lineTo(Math.cos(a)*w/2*r,Math.sin(a)*h/2*r); }
      x.closePath(); break;
    }
  }
}
// Draw the mask (white = keep, transparent = hide) for a box of size bw×bh centred at (cx,cy),
// rotated by rot (radians), into canvas `buf` sized W×H. Feather is in output pixels.
export function drawMask(buf,W,H,cx,cy,bw,bh,rot,m){
  if(buf.width!==W||buf.height!==H){ buf.width=W; buf.height=H; }
  const x=buf.getContext('2d'); x.setTransform(1,0,0,1,0,0); x.globalCompositeOperation='source-over'; x.filter='none'; x.clearRect(0,0,W,H);
  const f=Math.max(0,(m.feather||0)/100)*.25*Math.min(bw,bh);
  if(m.invert){ x.fillStyle='#fff'; x.fillRect(0,0,W,H); x.globalCompositeOperation='destination-out'; }
  if(f>.5) x.filter=`blur(${f.toFixed(1)}px)`;
  x.translate(cx,cy); x.rotate(rot); x.translate(m.x*bw,m.y*bh); x.rotate((m.angle||0)*Math.PI/180);
  x.fillStyle='#fff'; shapePath(x,m,bw,bh); x.fill();
  x.setTransform(1,0,0,1,0,0); x.filter='none'; x.globalCompositeOperation='source-over';
  return buf;
}
// Outline of the mask shape for the on-canvas guide (no feather).
export function strokeMask(ctx,cx,cy,bw,bh,rot,m){
  ctx.save(); ctx.translate(cx,cy); ctx.rotate(rot); ctx.translate(m.x*bw,m.y*bh); ctx.rotate((m.angle||0)*Math.PI/180);
  if(m.kind==='linear'||m.kind==='mirror'){
    const L=Math.hypot(bw,bh), h=m.kind==='mirror'?m.h*bh/2:0;
    ctx.beginPath(); for(const y of m.kind==='mirror'?[-h,h]:[0]){ ctx.moveTo(-L,y); ctx.lineTo(L,y); }
  } else shapePath(ctx,m,bw,bh);
  ctx.lineWidth=2; ctx.setLineDash([8,6]); ctx.strokeStyle='#ffd34d'; ctx.stroke(); ctx.restore();
}
// Blend modes for overlay layers (CapCut "Hòa trộn") → canvas composite operations.
export const blendModes = {
  'source-over':'Bình thường', multiply:'Nhân (tối)', screen:'Màn hình (sáng)', overlay:'Lớp phủ', 'soft-light':'Ánh sáng dịu',
  'hard-light':'Ánh sáng gắt', darken:'Tối hơn', lighten:'Sáng hơn', 'color-dodge':'Làm sáng màu', 'color-burn':'Làm tối màu',
  lighter:'Cộng (phát sáng)', difference:'Khác biệt', exclusion:'Loại trừ', luminosity:'Độ sáng', color:'Màu sắc'
};
