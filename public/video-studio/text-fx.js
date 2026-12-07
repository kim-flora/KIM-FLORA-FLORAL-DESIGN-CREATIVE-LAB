// Animated text for Video Studio: one-click templates and the renderer used by
// both preview and export. Sizes are fractions of the frame height.
import { uid } from './ids.js';

const fonts = { inter:"'Inter', Arial, sans-serif", serif:"'Playfair Display', Georgia, serif", hand:"'Dancing Script', 'Patrick Hand', cursive", marker:"'Patrick Hand', 'Dancing Script', cursive", system:"Arial, Helvetica, sans-serif" };
export const fontFaces = ['Dancing Script','Patrick Hand'];
export const fontNames = { inter:'Inter (hiện đại)', serif:'Playfair (sang trọng)', hand:'Dancing Script (viết tay)', marker:'Patrick Hand (bút dạ)', system:'Arial' };

export const textAnimations = {
  none:'Đứng yên', fade:'Hiện dần', rise:'Trượt lên nhẹ', typewriter:'Gõ chữ', words:'Nảy từng từ', slide:'Trượt từ trái',
  zoom:'Phóng bật', blur:'Hiện từ mờ', marquee:'Chạy ngang liên tục', karaoke:'Tô màu theo lời', wave:'Sóng chữ',
  shimmer:'Ánh kim lấp lánh', neon:'Neon phát sáng', title2:'Tiêu đề 2 tầng (dòng 1 nhỏ)', flyword:'Chữ bay ánh sáng', slideblur:'Trượt nhòe + gạch chân',
  knockout:'Chữ lồng video → tách màn', handwrite:'Viết tay từng nét', wall:'Màn chữ rơi kín khung (sau chủ thể)'
};
// Effects that use the accent colour.
export const usesAccent = new Set(['words','karaoke','wave','neon','flyword','slideblur','wall']);

export const textTemplates = [
  // Opening / ending (片头片尾 reference) and doodle vlog handwriting.
  // 满屏弹幕 reference: rows of the same words drop in one after another and fill the frame behind the person.
  {id:'text-wall', name:'Màn chữ sau chủ thể', sample:'Cái này cũng làm được sao', font:'inter', weight:900, size:.072, color:'#FF7A2F', accent:'#2F6BFF', anim:'wall', y:.5, dur:4, behind:true},
  {id:'knockout', name:'Chữ lồng video (mở đầu)', sample:'KIM FLORA', font:'inter', weight:900, size:.16, color:'#000000', anim:'knockout', y:.5, dur:3.5},
  {id:'handwrite', name:'Chữ viết tay', sample:'Vlog cắm hoa', font:'hand', weight:700, size:.11, color:'#ffffff', shadow:true, anim:'handwrite', y:.45, dur:4},
  {id:'cta', name:'Kêu gọi theo dõi', sample:'Nhớ thả tim & theo dõi Kim Flora nhé ♥', font:'inter', weight:700, size:.036, color:'#1A2621', bg:'#ffffffee', anim:'zoom', y:.68},
  // Cinematic set (modelled on the OpenFilm-style reference): write your own words, the motion stays.
  {id:'cine-title', name:'Tiêu đề 2 tầng', sample:'Bó hoa dành tặng\nNGƯỜI THƯƠNG', font:'inter', weight:800, size:.07, color:'#1A2621', shadow:false, anim:'title2', y:.2},
  {id:'cine-fly', name:'Chữ bay ánh sáng', sample:'Mỗi bông hoa là một lời chúc', font:'inter', weight:800, size:.056, color:'#FFF7EC', accent:'#FFC78A', shadow:true, anim:'flyword', y:.45},
  {id:'cine-slide', name:'Trượt nhòe', sample:'KIM FLORA', font:'inter', weight:800, size:.072, color:'#1A2621', accent:'#A65A42', anim:'slideblur', y:.2, spacing:.02},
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
  outline:false, shadow:true, align:'center', anim:'fade', spacing:0, behind:false };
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
// Box around a text block (px), for selecting and dragging it on the preview.
export function textBox(ctx,W,H,x){
  const px=Math.max(6,Math.round((x.size||.045)*H)), lh=px*1.28;
  ctx.save(); ctx.font=`${x.weight||600} ${px}px ${fonts[x.font]||fonts.inter}`;
  if('letterSpacing' in ctx) ctx.letterSpacing=`${(x.spacing||0)*px}px`;
  if(x.anim==='wall'||x.anim==='marquee'){ ctx.restore(); return {cx:W/2,cy:x.y*H,w:W,h:x.anim==='wall'?H:lh*1.3}; }
  const room=x.align==='left'?1-x.x:x.align==='right'?x.x:2*Math.min(x.x,1-x.x);
  const lines=wrapLines(ctx,String(x.text||' '),Math.max(.3,Math.min(.92,room*.96))*W), w=Math.max(px,...lines.map(l=>ctx.measureText(l).width));
  ctx.restore();
  const h=lh*lines.length, cx=x.align==='left'?x.x*W+w/2:x.align==='right'?x.x*W-w/2:x.x*W;
  return {cx,cy:x.y*H,w:w+px*.4,h:h+px*.2};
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

  if(anim==='title2'){ drawTitle2(ctx,W,H,x,age,outA,px); ctx.restore(); return; }
  if(anim==='wall'){ drawWall(ctx,W,H,x,age,outA,px); ctx.restore(); return; }
  if(anim==='knockout'){ drawKnockout(ctx,W,H,x,age,dur,px); ctx.restore(); return; }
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
  if(anim==='handwrite'){
    // Lines are written one after another, left to right, with a pen tip leading.
    const totalW=widths.reduce((a,b)=>a+b,0), write=Math.min(dur*.75,Math.max(.8,totalW/W*1.6));
    let budget=easeIn2(clamp01(age/write))*totalW;
    lines.forEach((l,i)=>{ const w=Math.min(widths[i],Math.max(0,budget)); budget-=widths[i]; if(w<=0) return;
      const x0=startX(i), y=top+i*lh;
      ctx.save(); ctx.beginPath(); ctx.rect(x0-px*.3,y-lh*.8,w+px*.3,lh*1.6); ctx.clip(); drawLine(ctx,x,px,age,l,x0,y); ctx.restore();
      if(w<widths[i]){ ctx.save(); ctx.globalAlpha=outA*.9; ctx.fillStyle=x.color||'#fff'; ctx.shadowColor='rgba(255,255,255,.8)'; ctx.shadowBlur=px*.25;
        ctx.beginPath(); ctx.arc(x0+w,y+Math.sin(age*40)*px*.18,Math.max(2,px*.06),0,Math.PI*2); ctx.fill(); ctx.restore(); }
    });
    ctx.restore(); return;
  }
  if(anim==='flyword'){
    let wi=0;
    lines.forEach((l,i)=>{ let off=0;
      for(const w of l.split(' ')){
        const appear=.1+wi*.2, k=clamp01((age-appear)/.55); wi++;
        const ww=ctx.measureText(w).width, sp=ctx.measureText(' ').width;
        if(k>0){
          // Each word flies in from the camera: large, blurred and transparent, then lands.
          const e=easeOut(k), s=1+(1-e)*1.6, wx=startX(i)+off+ww/2, wy=top+i*lh;
          ctx.save(); ctx.globalAlpha=outA*clamp01(k*1.8);
          if(e<.98) ctx.filter=`blur(${((1-e)*px*.3).toFixed(1)}px)`;
          ctx.translate(wx,wy); ctx.scale(s,s); ctx.translate(-wx,-wy);
          drawLine(ctx,{...x,shadow:true},px,age,w,startX(i)+off,wy);
          ctx.restore();
          // A light streak sweeps across the word as it lands.
          const sweep=clamp01((age-appear-.2)/.5);
          if(sweep>0&&sweep<1){
            ctx.save(); ctx.globalAlpha=outA*Math.sin(sweep*Math.PI)*.9; ctx.globalCompositeOperation='lighter';
            const sx=startX(i)+off-ww*.3+sweep*ww*1.6, g=ctx.createLinearGradient(sx-px*1.2,0,sx+px*1.2,0);
            const c=x.accent||'#FFC78A'; g.addColorStop(0,'rgba(0,0,0,0)'); g.addColorStop(.5,c); g.addColorStop(1,'rgba(0,0,0,0)');
            ctx.fillStyle=g; ctx.filter=`blur(${(px*.15).toFixed(1)}px)`; ctx.fillRect(sx-px*1.2,wy-px*.12,px*2.4,px*.24); ctx.restore();
          }
        }
        off+=ww+sp;
      }
    });
    ctx.restore(); return;
  }
  if(anim==='slideblur'){
    const k=clamp01(age/.6), e=1-Math.pow(1-k,4), dxs=-(1-e)*W*.55;
    // Motion trail while moving, then an accent underline draws in.
    for(let g=3;g>=1;g--){ if(e>.97) break; ctx.save(); ctx.globalAlpha=outA*.16*(4-g)/3; ctx.translate(dxs-g*W*.05*(1-e),0);
      lines.forEach((l,i)=>drawLine(ctx,x,px,age,l,startX(i),top+i*lh,true)); ctx.restore(); }
    ctx.save(); ctx.globalAlpha=outA; ctx.translate(dxs,0); lines.forEach((l,i)=>drawLine(ctx,x,px,age,l,startX(i),top+i*lh)); ctx.restore();
    const u=clamp01((age-.55)/.45); if(u>0){ const lw=Math.max(...widths), i0=widths.indexOf(lw), ux=startX(i0), uy=top+(lines.length-1)*lh+px*.72;
      ctx.save(); ctx.globalAlpha=outA; ctx.fillStyle=x.accent||'#A65A42'; ctx.fillRect(ux,uy,lw*easeOut(u),Math.max(2,px*.08)); ctx.restore(); }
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
const easeIn2=v=>v<.5?2*v*v:1-(-2*v+2)**2/2;
// Opening title: the video shows only through the letters on a solid screen; the
// letters close in, hold, then the screen splits top/bottom to reveal the video.
let koC=null;
function drawKnockout(ctx,W,H,x,age,dur,px){
  koC??=document.createElement('canvas'); if(koC.width!==W||koC.height!==H){ koC.width=W; koC.height=H; }
  const m=koC.getContext('2d'); m.setTransform(1,0,0,1,0,0); m.clearRect(0,0,W,H);
  m.fillStyle=x.color||'#000'; m.fillRect(0,0,W,H);
  const text=String(x.text).replace(/\s*\n\s*/g,' ');
  m.font=`${x.weight||900} ${px}px ${fonts[x.font]||fonts.inter}`; m.textAlign='center'; m.textBaseline='middle';
  const close=easeOut(clamp01(age/1.1)), spread=(1-close)*.9;
  if('letterSpacing' in m) m.letterSpacing=`${(spread+(x.spacing||0))*px}px`;
  let tw=m.measureText(text).width, fpx=px; if(tw>W*.94){ fpx=Math.floor(px*W*.94/tw); m.font=`${x.weight||900} ${fpx}px ${fonts[x.font]||fonts.inter}`; }
  const splitStart=Math.max(1.4,dur-1.1), sp=easeIn2(clamp01((age-splitStart)/.9)), grow=1+.15*clamp01((age-1.1)/Math.max(.1,splitStart-1.1))+.25*sp;
  m.save(); m.translate(W/2,x.y*H); m.scale(grow,grow); m.globalCompositeOperation='destination-out'; m.fillText(text,0,0); m.restore();
  if(sp<=0){ ctx.drawImage(koC,0,0); return; }
  const cut=x.y*H, off=sp*H*.6;
  ctx.drawImage(koC,0,0,W,cut,0,-off,W,cut);
  ctx.drawImage(koC,0,cut,W,H-cut,0,cut+off,W,H-cut);
}
// Small label line on top, big title below (first line of the text is the label).
function drawTitle2(ctx,W,H,x,age,outA,px){
  const [label,...rest]=String(x.text).split('\n'), title=rest.join(' ').trim()||label, hasLabel=rest.length>0;
  // Shrink the title to fit the frame (it never wraps).
  ctx.font=`${x.weight||800} ${px}px ${fonts[x.font]||fonts.inter}`; if('letterSpacing' in ctx) ctx.letterSpacing=`${(x.spacing||0)*px}px`;
  const tw=ctx.measureText(title).width; if(tw>W*.9) px=Math.max(8,Math.floor(px*W*.9/tw));
  const lpx=Math.round(px*.42), cx=x.x*W, cy=x.y*H, align=x.align||'center';
  ctx.textAlign=align; ctx.textBaseline='middle';
  if(hasLabel){
    const k=easeOut(clamp01(age/.45));
    ctx.save(); ctx.globalAlpha=outA*k; ctx.font=`500 ${lpx}px ${fonts[x.font]||fonts.inter}`;
    if('letterSpacing' in ctx) ctx.letterSpacing=`${lpx*.2}px`;
    ctx.fillStyle=x.color||'#1A2621'; ctx.fillText(label,cx,cy-px*.95-(1-k)*px*.35); ctx.restore();
  }
  const k=clamp01((age-.12)/.6), e=easeOut(k), s=1.14-.14*e;
  ctx.save(); ctx.globalAlpha=outA*clamp01(k*1.6);
  ctx.font=`${x.weight||800} ${px}px ${fonts[x.font]||fonts.inter}`;
  if('letterSpacing' in ctx) ctx.letterSpacing=`${(.16*(1-e)+(x.spacing||0))*px}px`;
  if(e<.98) ctx.filter=`blur(${((1-e)*px*.22).toFixed(1)}px)`;
  ctx.translate(cx,cy); ctx.scale(s,s); ctx.translate(-cx,-cy);
  if(x.shadow){ ctx.shadowColor='rgba(0,0,0,.45)'; ctx.shadowBlur=px*.2; }
  paintStyle(ctx,x,px,age); ctx.fillText(title,cx,cy); ctx.restore();
}
function paintStyle(ctx,x,px,age){
  if(x.gradient==='gold'){
    const p=((age*.45)%1.6)-.3, g=ctx.createLinearGradient(0,0,ctx.canvas.width,0);
    g.addColorStop(0,'#B8862B'); g.addColorStop(clamp01(p-.12),'#D4A64A'); g.addColorStop(clamp01(p),'#FFF4CF'); g.addColorStop(clamp01(p+.12),'#D4A64A'); g.addColorStop(1,'#9C6F1E');
    ctx.fillStyle=g;
  } else ctx.fillStyle=x.color||'#fff';
}
// Rows of the same words, alternating two colours with a thick white outline; each row
// drops in from above 0.09 s after the previous one, then drifts sideways (alternate
// directions) with a gentle wave. y is the centre of the block, so rows can fill the frame.
function drawWall(ctx,W,H,x,age,outA,px){
  const line=String(x.text).replace(/\s*\n\s*/g,' ').trim(), lh=px*1.32, rows=Math.max(1,Math.ceil(H/lh)+1);
  const unit=line+'   ', uw=Math.max(1,ctx.measureText(unit).width), top=x.y*H-(rows*lh)/2+lh/2;
  ctx.lineJoin='round';
  for(let i=0;i<rows;i++){
    const t=age-i*.09; if(t<=0) continue;
    const e=Math.min(1,t/.35), drop=(1-easeBack(Math.min(1,e)))*-lh*1.4, a=Math.min(1,t/.12)*outA;
    if(a<=0) continue;
    const dir=i%2?1:-1, shift=(i*.37*uw+dir*age*W*.05)%uw, x0=-uw+((shift%uw)+uw)%uw;
    const y=top+i*lh+drop+Math.sin(age*3.2+i*.9)*px*.05;
    ctx.globalAlpha=a;
    for(let gx=x0;gx<W+uw;gx+=uw){
      ctx.save(); ctx.translate(gx,y); ctx.rotate(Math.sin(age*2.4+i+gx*.004)*.02);
      ctx.shadowColor='rgba(0,0,0,.35)'; ctx.shadowBlur=px*.15; ctx.shadowOffsetY=px*.06;
      ctx.lineWidth=Math.max(3,px*.17); ctx.strokeStyle='#ffffff'; ctx.strokeText(unit,0,0);
      ctx.shadowColor='transparent'; ctx.fillStyle=i%2?(x.accent||'#2F6BFF'):(x.color||'#FF7A2F'); ctx.fillText(unit,0,0);
      ctx.restore();
    }
  }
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
