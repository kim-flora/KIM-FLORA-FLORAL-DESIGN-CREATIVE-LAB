// Paint, text and image layers drawn above the photo and its object layers.
// Coordinates are stored in original-photo pixels so crops, rotations and flips
// move these layers together with the photo.
export const fonts={
  'Playfair Display':'Playfair Display, Georgia, serif',
  'Inter':'Inter, system-ui, sans-serif',
  'Georgia':'Georgia, serif',
  'Times New Roman':'"Times New Roman", serif',
  'Courier New':'"Courier New", monospace',
  'Chữ viết tay':'"Segoe Script","Brush Script MT","Snell Roundhand",cursive'
};
export const overlayBlendModes={
  'source-over':'Bình thường',multiply:'Nhân tối',screen:'Hòa sáng',overlay:'Tăng tương phản',
  'soft-light':'Ánh sáng mềm',darken:'Lấy màu tối hơn',lighten:'Lấy màu sáng hơn',color:'Màu sắc'
};
const kindNames={paint:'Lớp vẽ',text:'Văn bản',image:'Ảnh chèn'};
const surface=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,w),height:Math.max(1,h)});
const measure=surface(1,1).getContext('2d');
const uid=()=>crypto.randomUUID().slice(0,12);
const blendOf=o=>Object.hasOwn(overlayBlendModes,o.blend)?o.blend:'source-over';
const alphaOf=o=>Number.isFinite(o.opacity)?Math.max(0,Math.min(1,o.opacity/100)):1;
function fontOf(o){
  return (o.italic?'italic ':'')+(o.bold?'700 ':'400 ')+Math.max(1,o.size||48)+'px '+(fonts[o.font]||fonts['Playfair Display']);
}
function textBox(o){
  measure.font=fontOf(o);
  const lines=String(o.text??'').split('\n'),size=Math.max(1,o.size||48),lh=size*1.22;
  const width=Math.max(size*.3,...lines.map(line=>measure.measureText(line).width));
  const left=o.align==='center'?-width/2:o.align==='right'?-width:0;
  return {lines,lh,width,height:lh*lines.length,left};
}
// Local frame: anchor at (x,y), then compensation for the photo transform at creation,
// then the layer's own rotation and scale.
function frame(o){
  const f=o.fix||[1,0,0,1];
  return new DOMMatrix().translate(o.x||0,o.y||0).multiply(new DOMMatrix([f[0],f[1],f[2],f[3],0,0]))
    .rotate(o.angle||0).scale(o.scale||1);
}
function localBox(o,assets){
  if(o.kind==='text'){const b=textBox(o);return {x:b.left,y:0,w:b.width,h:b.height};}
  if(o.kind==='image'){const a=assets.get(o.asset);const w=a?.img.naturalWidth||100,h=a?.img.naturalHeight||100;return {x:-w/2,y:-h/2,w,h};}
  return null;
}
function strokePath(c,st){
  const pts=st.pts;if(!pts?.length)return;
  c.lineWidth=st.size;c.lineCap=c.lineJoin='round';
  c.strokeStyle=c.fillStyle=st.color||'#000';
  c.globalAlpha=st.opacity??1;
  c.globalCompositeOperation=st.mode==='erase'?'destination-out':'source-over';
  if(pts.length<=2){c.beginPath();c.arc(pts[0],pts[1],st.size/2,0,2*Math.PI);c.fill();return;}
  c.beginPath();c.moveTo(pts[0],pts[1]);
  for(let i=2;i<pts.length-2;i+=2){
    const mx=(pts[i]+pts[i+2])/2,my=(pts[i+1]+pts[i+3])/2;
    c.quadraticCurveTo(pts[i],pts[i+1],mx,my);
  }
  c.lineTo(pts.at(-2),pts.at(-1));c.stroke();
}
// Draws strokes into a separate surface so eraser strokes only affect their own layer.
function strokesLayer(target,matrix,strokes,offset){
  const layer=surface(target.width,target.height),c=layer.getContext('2d');
  c.setTransform(matrix);if(offset)c.translate(offset[0],offset[1]);
  for(const st of strokes){c.save();strokePath(c,st);c.restore();}
  return layer;
}
export function eraseBase(target,matrix,strokes){
  if(!strokes?.length)return;
  const c=target.getContext('2d');c.save();c.setTransform(matrix);
  for(const st of strokes){c.save();strokePath(c,{...st,mode:'erase'});c.restore();}
  c.restore();
}
export function drawOverlays(target,matrix,s,assets,skip){
  const c=target.getContext('2d');
  for(const o of s.overlays||[]){
    if(!o.visible||o.id===skip)continue;
    c.save();c.globalAlpha=alphaOf(o);c.globalCompositeOperation=blendOf(o);
    if(o.kind==='paint'){
      c.resetTransform();c.drawImage(strokesLayer(target,matrix,o.strokes||[],[o.dx||0,o.dy||0]),0,0);
    }else if(o.kind==='text'){
      const m=matrix.multiply(frame(o)),b=textBox(o);
      c.setTransform(m);c.font=fontOf(o);c.textBaseline='top';c.textAlign=o.align||'left';
      if(o.shadow){c.shadowColor='rgba(0,0,0,.45)';c.shadowBlur=(o.size||48)*.18;c.shadowOffsetY=(o.size||48)*.06;}
      if(o.spacing&&'letterSpacing' in c)c.letterSpacing=o.spacing+'px';
      if(o.outline){c.lineWidth=Math.max(1,(o.size||48)*.06);c.strokeStyle=o.outlineColor||'#FFFFFF';c.lineJoin='round';
        b.lines.forEach((line,i)=>c.strokeText(line,0,i*b.lh));}
      c.fillStyle=o.color||'#1A2621';
      b.lines.forEach((line,i)=>c.fillText(line,0,i*b.lh));
    }else if(o.kind==='image'){
      const a=assets.get(o.asset);if(a){
        c.setTransform(matrix.multiply(frame(o)));
        const w=a.img.naturalWidth,h=a.img.naturalHeight;c.drawImage(a.img,-w/2,-h/2,w,h);
      }
    }
    c.restore();
  }
}
// Outline of the selected text or image layer for the editing overlay.
export function outlineOverlay(c,matrix,o,assets){
  const box=localBox(o,assets);if(!box)return;
  const m=matrix.multiply(frame(o));
  const pts=[[box.x,box.y],[box.x+box.w,box.y],[box.x+box.w,box.y+box.h],[box.x,box.y+box.h]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m));
  c.save();c.resetTransform();c.lineWidth=1.5;c.setLineDash([6,4]);c.strokeStyle='#4CC2FF';
  c.beginPath();pts.forEach(p=>c.lineTo(p.x,p.y));c.closePath();c.stroke();
  c.setLineDash([]);c.fillStyle='#fff';
  for(const p of pts){c.fillRect(p.x-3.5,p.y-3.5,7,7);c.strokeRect(p.x-3.5,p.y-3.5,7,7);}
  c.restore();
}
export function hitOverlay(s,p,assets){
  for(const o of [...(s.overlays||[])].reverse()){
    if(!o.visible||o.locked)continue;
    const box=localBox(o,assets);if(!box)continue;
    const v=new DOMPoint(p.x,p.y).matrixTransform(frame(o).inverse()),pad=6/(o.scale||1);
    if(v.x>=box.x-pad&&v.x<=box.x+box.w+pad&&v.y>=box.y-pad&&v.y<=box.y+box.h+pad)return o;
  }
  return null;
}
export function newOverlay(kind,s,extra){
  const count=(s.overlays||[]).filter(o=>o.kind===kind).length+1;
  // Keep text and images upright in the current view of a rotated or flipped photo.
  const inv=new DOMMatrix(s.m).inverse();
  const o={id:uid(),kind,name:kindNames[kind]+' '+count,visible:true,opacity:100,blend:'source-over',
    fix:kind==='paint'?undefined:[inv.a,inv.b,inv.c,inv.d],...extra};
  (s.overlays??=[]).push(o);return o;
}
export function nameOf(kind){return kindNames[kind]||'Lớp';}
export function loadFonts(o,done){
  if(o?.kind!=='text'||!document.fonts?.load)return;
  document.fonts.load(fontOf(o),o.text||'A').then(list=>{if(list.length)done();}).catch(()=>{});
}
