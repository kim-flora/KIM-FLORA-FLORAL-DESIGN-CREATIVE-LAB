// Animated text for Video Studio: one-click templates and the renderer used by
// both preview and export. Sizes are fractions of the frame height.
import { uid } from './ids.js';

const fonts = { inter:"'Inter', Arial, sans-serif", serif:"'Playfair Display', Georgia, serif", system:"Arial, Helvetica, sans-serif" };
export const fontNames = { inter:'Inter (hiện đại)', serif:'Playfair (sang trọng)', system:'Arial' };

export const textAnimations = {
  none:'Đứng yên', fade:'Hiện dần', rise:'Trượt lên nhẹ', typewriter:'Gõ chữ', words:'Nảy từng từ', slide:'Trượt từ trái',
  zoom:'Phóng bật', blur:'Hiện từ mờ', marquee:'Chạy ngang liên tục', karaoke:'Tô màu theo lời', wave:'Sóng chữ',
  shimmer:'Ánh kim lấp lánh', neon:'Neon phát sáng'
};
// Effects that use the accent colour.
export const usesAccent = new Set(['words','karaoke','wave','neon']);

export const textTemplates = [
  {id:'title-lux', name:'Tiêu đề sang', sample:'Bộ sưu tập mùa đông', font:'serif', weight:600, size:.062, color:'#ffffff', shadow:true, spacing:.04, anim:'rise', y:.2},
  {id:'word-pop', name:'Nảy từng từ', sample:'Hoa tươi mỗi ngày', font:'inter', weight:800, size:.058, color:'#ffffff', accent:'#FFD166', outline:true, anim:'words', y:.74},
  {id:'marquee', name:'Chữ chạy ngang', sample:'Đặt hoa: 09xx xxx xxx · Giao nhanh trong 2 giờ · Kim Flora', font:'inter', weight:700, size:.04, color:'#ffffff', band:'#A65A42e6', anim:'marquee', y:.9, dur:6},
  {id:'typewriter', name:'Gõ chữ', sample:'Cách gói bó hoa tròn', font:'inter', weight:600, size:.044, color:'#ffffff', bg:'#1A2621cc', anim:'typewriter', y:.8},
  {id:'karaoke', name:'Karaoke', sample:'Gói giấy Hàn Quốc 2 lớp', font:'inter', weight:800, size:.05, color:'#ffffff', accent:'#FFD166', outline:true, anim:'karaoke', y:.8},
  {id:'gold', name:'Ánh kim', sample:'Kim Flora', font:'serif', weight:700, size:.075, gradient:'gold', shadow:true, spacing:.02, anim:'shimmer', y:.5},
  {id:'neon', name:'Neon hồng', sample:'Valentine', font:'inter', weight:800, size:.06, color:'#FFF0F6', accent:'#FF4FA3', anim:'neon', y:.4},
  {id:'wave', name:'Sóng chữ', sample:'Ngọt ngào như hoa', font:'inter', weight:700, size:.052, color:'#FFE4EC', accent:'#ffffff', shadow:true, anim:'wave', y:.3},
  {id:'sale', name:'Giá / ưu đãi', sample:'GIẢM 20%', font:'inter', weight:800, size:.065, color:'#ffffff', bg:'#E5484Df2', anim:'zoom', y:.62},
  {id:'slide', name:'Trượt vào', sample:'Bước 1: Sơ chế hoa', font:'inter', weight:700, size:.05, color:'#ffffff', shadow:true, anim:'slide', y:.22, x:.07, align:'left'},
  {id:'blur-in', name:'Hiện từ mờ', sample:'Dịu dàng', font:'serif', weight:500, size:.06, color:'#ffffff', shadow:true, anim:'blur', y:.5},
  {id:'subtitle', name:'Phụ đề gọn', sample:'Cắt chéo gốc hoa 45 độ', font:'inter', weight:500, size:.036, color:'#ffffff', bg:'#000000a6', anim:'fade', y:.86}
];
const base = { text:'Nhập nội dung', x:.5, y:.82, size:.045, font:'inter', weight:600, color:'#ffffff', accent:'#FFD166', bg:'', band:'', gradient:'',
  outline:false, shadow:true, align:'center', anim:'fade', spacing:0 };
export function newText(t0=0, templateId){
  const tpl=textTemplates.find(x=>x.id===templateId);
  const {id:_i, name:_n, sample, dur=3, ...style}=tpl||{};
  return {...base, ...style, id:uid('t'), template:tpl?.id||null, text:sample||base.text, start:t0, end:t0+dur};
}
// Restyle an existing text, keeping its words, timing and position choice only if the template has none.
export function applyTemplate(t, templateId){
  const tpl=textTemplates.find(x=>x.id===templateId); if(!tpl) return;
  const {id:_i, name:_n, sample:_s, dur:_d, ...style}=tpl;
  Object.assign(t, {...base, ...style, text:t.text, start:t.start, end:t.end, id:t.id, template:tpl.id});
}

// Word wrap that keeps Vietnamese words whole and breaks only over-long words.
export function wrapLines(ctx,text,maxW){
  const out=[];
  for(const para of text.split('\n')){
    let line='';
    for(const word of para.split(/\s+/).filter(Boolean)){
      const next=line?line+' '+word:word;
      if(ctx.measureText(next).width<=maxW){ line=next; continue; }
      if(line) out.push(line);
      if(ctx.measureText(word).width<=maxW){ line=word; continue; }
      let part=''; for(const ch of word){ if(ctx.measureText(part+ch).width>maxW&&part){ out.push(part); part=ch; } else part+=ch; } line=part;
    }
    out.push(line);
  }
  return out;
}
const clamp01=v=>Math.max(0,Math.min(1,v));
const easeOut=v=>1-(1-v)**3;
const easeBack=v=>{ const c=1.70158; return 1+(c+1)*(v-1)**3+c*(v-1)**2; };
function roundRect(ctx,x,y,w,h,r){ ctx.beginPath(); ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r); ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath(); }

export function drawTexts(ctx,W,H,texts,t){
  for(const x of texts){ if(t>=x.start&&t<x.end&&String(x.text||'').trim()) drawText(ctx,W,H,x,t); }
}
function drawText(ctx,W,H,x,t){
  const age=t-x.start, left=x.end-t, dur=Math.max(.1,x.end-x.start);
  const anim=x.anim||'fade', px=Math.max(6,Math.round((x.size||.045)*H));
  const inK=clamp01(age/.45), outA=anim==='marquee'||anim==='none'?1:clamp01(left/.35);
  ctx.save();
  ctx.font=`${x.weight||600} ${px}px ${fonts[x.font]||fonts.inter}`;
  ctx.textBaseline='middle'; ctx.textAlign='left';
  if('letterSpacing' in ctx) ctx.letterSpacing=`${(x.spacing||0)*px}px`;
  const lh=px*1.28;

  // ---- marquee: one line moving right-to-left across the frame ----
  if(anim==='marquee'){
    const line=String(x.text).replace(/\s*\n\s*/g,' · '), w=ctx.measureText(line).width, y=x.y*H;
    const travel=W+w, pos=W-(age/dur)*travel;
    if(x.band){ ctx.fillStyle=x.band; ctx.fillRect(0,y-lh*.62,W,lh*1.24); }
    drawLine(ctx,x,px,age,line,pos,y); ctx.restore(); return;
  }

  const room=x.align==='left'?1-x.x:x.align==='right'?x.x:2*Math.min(x.x,1-x.x);
  const maxW=Math.max(.3,Math.min(.92,room*.96))*W;
  const lines=wrapLines(ctx,String(x.text),maxW);
  const total=lh*lines.length, top=x.y*H-total/2+lh/2;
  const widths=lines.map(l=>ctx.measureText(l).width);
  const startX=i=>x.align==='left'?x.x*W:x.align==='right'?x.x*W-widths[i]:x.x*W-widths[i]/2;

  // Whole-block transforms
  let alpha=outA, dx=0, dy=0, scale=1, blur=0;
  if(anim==='fade'||anim==='typewriter'||anim==='karaoke'||anim==='wave'||anim==='shimmer'||anim==='neon') alpha*=anim==='typewriter'?1:inK;
  if(anim==='rise'){ const e=easeOut(clamp01(age/.5)); alpha*=e; dy=(1-e)*H*.035; }
  if(anim==='slide'){ const e=easeOut(clamp01(age/.55)); alpha*=clamp01(age/.25); dx=-(1-e)*W*.6; }
  if(anim==='zoom'){ const k=clamp01(age/.45); scale=Math.max(.05,easeBack(k)); alpha*=clamp01(age/.15); }
  if(anim==='blur'){ const e=easeOut(clamp01(age/.7)); alpha*=e; blur=(1-e)*px*.35; }
  if(anim==='words'){ alpha=outA; }
  ctx.globalAlpha=alpha;
  if(blur>.3) ctx.filter=`blur(${blur.toFixed(1)}px)`;
  const cx=x.x*W, cy=x.y*H;
  if(scale!==1){ ctx.translate(cx,cy); ctx.scale(scale,scale); ctx.translate(-cx,-cy); }
  ctx.translate(dx,dy);

  // Box behind the whole block
  if(x.bg){
    const pad=px*.38, maxw=Math.max(...widths), bx=x.align==='left'?x.x*W:x.align==='right'?x.x*W-maxw:x.x*W-maxw/2;
    ctx.save(); ctx.fillStyle=x.bg; roundRect(ctx,bx-pad,top-lh/2-pad*.25,maxw+pad*2,total+pad*.5,px*.22); ctx.fill(); ctx.restore();
  }
  if(x.band){ ctx.save(); ctx.fillStyle=x.band; ctx.fillRect(0,top-lh*.62,W,total+lh*.24); ctx.restore(); }

  // Per-character / per-word effects
  const chars=lines.map(l=>[...l]), totalChars=chars.reduce((n,c)=>n+c.length,0);
  if(anim==='typewriter'){
    const speed=Math.min(dur*.6,Math.max(.4,totalChars*.055)), shown=Math.floor(totalChars*clamp01(age/speed));
    let n=0;
    lines.forEach((l,i)=>{ const c=chars[i], take=Math.max(0,Math.min(c.length,shown-n)); n+=c.length;
      const part=c.slice(0,take).join(''); if(part) drawLine(ctx,x,px,age,part,startX(i),top+i*lh);
      if(take<c.length&&take>=0&&shown-(n-c.length)>=0&&shown<totalChars&&Math.floor(age*2.5)%2===0){
        const cw=ctx.measureText(part).width; ctx.fillStyle=x.color; ctx.fillRect(startX(i)+cw+px*.05,top+i*lh-px*.45,Math.max(2,px*.07),px*.9);
      }
    });
    ctx.restore(); return;
  }
  if(anim==='words'){
    let wi=0;
    lines.forEach((l,i)=>{
      const words=l.split(' '); let off=0;
      for(const w of words){
        const appear=wi*.13, k=clamp01((age-appear)/.32); wi++;
        const ww=ctx.measureText(w).width, sp=ctx.measureText(' ').width;
        if(k>0){
          const s=easeBack(k), wx=startX(i)+off+ww/2, wy=top+i*lh;
          ctx.save(); ctx.globalAlpha=alpha*clamp01(k*2); ctx.translate(wx,wy); ctx.scale(s,s); ctx.translate(-wx,-wy);
          const fresh=age-appear<.6;
          drawLine(ctx,{...x,color:fresh&&x.accent?x.accent:x.color},px,age,w,startX(i)+off,wy); ctx.restore();
        }
        off+=ww+sp;
      }
    });
    ctx.restore(); return;
  }
  if(anim==='wave'){
    lines.forEach((l,i)=>{ let off=0; chars[i].forEach((ch,j)=>{ const yy=top+i*lh+Math.sin(age*5-j*.55)*px*.13;
      drawLine(ctx,x,px,age,ch,startX(i)+off,yy); off+=ctx.measureText(ch).width; }); });
    ctx.restore(); return;
  }
  lines.forEach((l,i)=>drawLine(ctx,x,px,age,l,startX(i),top+i*lh));
  if(anim==='karaoke'&&x.accent){
    // Fill the accent colour across the words in reading order.
    const frac=clamp01(age/(dur*.85)); let budget=frac*widths.reduce((a,b)=>a+b,0);
    lines.forEach((l,i)=>{ const w=Math.min(widths[i],Math.max(0,budget)); budget-=widths[i]; if(w<=0) return;
      ctx.save(); ctx.beginPath(); ctx.rect(startX(i)-2,top+i*lh-lh/2,w+2,lh); ctx.clip();
      drawLine(ctx,{...x,color:x.accent,outline:false,shadow:false},px,age,l,startX(i),top+i*lh,true); ctx.restore(); });
  }
  ctx.restore();
}
function paintStyle(ctx,x,px,age){
  if(x.gradient==='gold'){
    const p=((age*.45)%1.6)-.3, g=ctx.createLinearGradient(0,0,ctx.canvas.width,0);
    g.addColorStop(0,'#B8862B'); g.addColorStop(clamp01(p-.12),'#D4A64A'); g.addColorStop(clamp01(p),'#FFF4CF'); g.addColorStop(clamp01(p+.12),'#D4A64A'); g.addColorStop(1,'#9C6F1E');
    ctx.fillStyle=g;
  } else ctx.fillStyle=x.color||'#fff';
}
function drawLine(ctx,x,px,age,text,lx,ly,noFx){
  ctx.save();
  if(!noFx&&x.anim==='neon'){
    const glow=px*(.35+.15*Math.sin(age*4));
    ctx.shadowColor=x.accent||'#FF4FA3'; ctx.shadowBlur=glow; ctx.fillStyle=x.color; ctx.fillText(text,lx,ly); ctx.fillText(text,lx,ly);
    ctx.shadowBlur=glow*.4; ctx.fillText(text,lx,ly); ctx.restore(); return;
  }
  if(!noFx&&x.shadow){
    // A soft dark halo first, so light text stays readable on bright petals and paper.
    ctx.save(); ctx.shadowColor='rgba(0,0,0,.55)'; ctx.shadowBlur=px*.35; ctx.fillStyle='rgba(0,0,0,.01)';
    ctx.fillText(text,lx,ly); ctx.fillText(text,lx,ly); ctx.restore();
    ctx.shadowColor='rgba(0,0,0,.5)'; ctx.shadowBlur=px*.12; ctx.shadowOffsetY=px*.04;
  }
  if(!noFx&&x.outline){ ctx.lineWidth=Math.max(2,px*.12); ctx.strokeStyle='rgba(0,0,0,.85)'; ctx.lineJoin='round'; ctx.strokeText(text,lx,ly); }
  if(!noFx&&x.gradient==='gold'){ ctx.lineWidth=Math.max(1,px*.05); ctx.strokeStyle='rgba(70,45,5,.6)'; ctx.lineJoin='round'; ctx.strokeText(text,lx,ly); }
  paintStyle(ctx,x,px,age); ctx.fillText(text,lx,ly);
  ctx.restore();
}
