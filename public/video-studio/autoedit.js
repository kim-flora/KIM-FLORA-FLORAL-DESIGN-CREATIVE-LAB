// "Tự dựng" (auto edit, level 1 of the spec): rule-based, runs on this device, no API.
// It measures each clip (sharpness, exposure, colour, motion, loudness) on sampled frames,
// builds a structured plan (hook → process in source order → reveal) and turns the plan
// into ordinary timeline items, so everything stays editable and undoable.
// It does NOT understand what is in the picture: "finished product" and "must keep" come
// from the user's marks (default: the last clip is the finished product).

import { autoTone } from '/floral-adjust.js';

export const AUTO_VERSION = 1;
export const autoThemes = { tutorial:'Hướng dẫn cắm / gói hoa', product:'Giới thiệu thành phẩm', process:'Quá trình làm', vlog:'Vlog', nail:'Nailbox' };
export const autoStyles = {
  doodle:'Doodle Vlog Intro (viền vẽ tay + sticker)', reveal:'Floral Reveal (chi tiết → toàn cảnh)', making:'Floral Making Process',
  minimal:'Editorial / Tối giản sản phẩm', nail:'Nail Showcase'
};
export const autoLooks = { white:'Trắng tự nhiên (Douyin Natural White)', dark:'Nền tối nhẹ (Douyin Soft Dark)', pastel:'Pastel dịu', true:'Màu thật (True Color)' };
const lookPreset = { white:'douyin-white', dark:'douyin-dark', pastel:'pastel-airy', true:'true-color' };
export function defaultAutoParams(){
  return { duration:15, theme:'tutorial', style:'doodle', fx:'medium', look:'white', text:true, music:true, keepSound:true, pace:'normal', light:0, skinBright:0, roles:{} };
}

// ---------------- analysis ----------------
const SW = 96;                                // analysis width (px)
function frameStats(ctx,w,h,prev){
  const d=ctx.getImageData(0,0,w,h).data, n=w*h, L=new Float32Array(n);
  let sum=0, sat=0, hi=0, lo=0;
  for(let i=0,j=0;j<n;i+=4,j++){
    const r=d[i],g=d[i+1],b=d[i+2], l=.299*r+.587*g+.114*b; L[j]=l; sum+=l;
    const mx=Math.max(r,g,b), mn=Math.min(r,g,b); sat+=mx?(mx-mn)/mx:0; if(l>248) hi++; if(l<8) lo++;
  }
  let lap=0;                                   // variance of the Laplacian = sharpness
  for(let y=1;y<h-1;y++) for(let x=1;x<w-1;x++){ const k=y*w+x, v=4*L[k]-L[k-1]-L[k+1]-L[k-w]-L[k+w]; lap+=v*v; }
  let motion=0; if(prev) { for(let j=0;j<n;j+=2) motion+=Math.abs(L[j]-prev[j]); motion/=n/2; }
  return { luma:sum/n, sharp:lap/((w-2)*(h-2)), sat:sat/n, clip:(hi+lo)/n, motion, L };
}
function seekTo(v,t){ return new Promise(res=>{ const done=()=>{ v.removeEventListener('seeked',done); res(); }; v.addEventListener('seeked',done); v.currentTime=t; setTimeout(done,1500); }); }

// Sampled metrics for one media item. Video: every `step` s; image: one sample.
export async function analyzeMedia(m,{step=.5,signal,onProgress}={}){
  if(m.type==='image'){
    const img=new Image(); img.src=m.url; await img.decode();
    const h=Math.max(2,Math.round(SW*img.naturalHeight/img.naturalWidth)), c=Object.assign(document.createElement('canvas'),{width:SW,height:h}), x=c.getContext('2d',{willReadFrequently:true});
    x.drawImage(img,0,0,SW,h); const s=frameStats(x,SW,h,null);
    return { v:AUTO_VERSION, step:0, samples:[{t:0,luma:s.luma,sharp:s.sharp,sat:s.sat,clip:s.clip,motion:0}], audio:null, tone:autoTone(x,SW,h) };
  }
  const v=document.createElement('video'); v.muted=true; v.preload='auto'; v.src=m.url; v.playsInline=true;
  await new Promise((res,rej)=>{ v.onloadeddata=res; v.onerror=()=>rej(Error('decode')); setTimeout(res,8000); });
  const dur=v.duration||m.duration||0, h=Math.max(2,Math.round(SW*(v.videoHeight||16)/(v.videoWidth||9)));
  const c=Object.assign(document.createElement('canvas'),{width:SW,height:h}), x=c.getContext('2d',{willReadFrequently:true});
  const samples=[]; let prev=null;
  const st=Math.max(step,dur/240);           // at most ~240 samples per clip
  for(let t=Math.min(.05,dur/2);t<dur-.05;t+=st){
    if(signal?.aborted) throw Error('abort');
    await seekTo(v,t); x.drawImage(v,0,0,SW,h); const s=frameStats(x,SW,h,prev); prev=s.L;
    samples.push({t:+t.toFixed(3),luma:s.luma,sharp:s.sharp,sat:s.sat,clip:s.clip,motion:s.motion});
    onProgress?.(t/dur);
  }
  // Colour/exposure suggestion from the sharpest well-exposed frame (same algorithm as Photo Studio "Tự động").
  let tone=null;
  if(samples.length){ const b=samples.reduce((a,s)=>s.sharp*(1-s.clip)>a.sharp*(1-a.clip)?s:a); await seekTo(v,b.t); x.drawImage(v,0,0,SW,h); tone=autoTone(x,SW,h); }
  v.removeAttribute('src'); v.load();
  return { v:AUTO_VERSION, step:st, samples, audio:await loudness(m,dur).catch(()=>null), tone };
}
// RMS loudness every 0.25 s (null when the file has no decodable audio or is too large).
async function loudness(m,dur){
  if(!dur||dur>900||(m.size&&m.size>400e6)) return null;
  if(!m.blob?.arrayBuffer) return null;            // the page CSP blocks fetch(blob:), read the stored file instead
  const buf=await m.blob.arrayBuffer();
  const ac=new OfflineAudioContext(1,1,22050), a=await ac.decodeAudioData(buf);
  const ch=a.getChannelData(0), hop=Math.round(a.sampleRate*.25), out=[];
  for(let i=0;i<ch.length;i+=hop){ let s=0; const e=Math.min(ch.length,i+hop); for(let k=i;k<e;k++) s+=ch[k]*ch[k]; out.push(+Math.sqrt(s/Math.max(1,e-i)).toFixed(4)); }
  return out;
}

// ---------------- scoring ----------------
// Per-sample quality 0..1: sharp, well exposed, colourful, steady (not shaking, not frozen).
function scores(an){
  const S=an.samples; if(!S.length) return [];
  const sharpMax=Math.max(...S.map(s=>s.sharp))||1;
  return S.map(s=>{
    const sharp=Math.sqrt(s.sharp/sharpMax);
    const expo=1-Math.min(1,Math.abs(s.luma-135)/110)-Math.min(.5,s.clip*3);
    const steady=s.motion<1.5?.6:s.motion<14?1:Math.max(0,1-(s.motion-14)/20);
    return Math.max(0,.45*sharp+.25*expo+.15*Math.min(1,s.sat*2.5)+.15*steady);
  });
}
// Best window of length len (source s) within [a,b]; returns {in,out,score}.
function bestWindow(an,sc,len,a,b){
  const S=an.samples; a=Math.max(0,a); if(b-a<=len||S.length<2) return {in:a,out:Math.min(b,a+len),score:avg(sc)};
  let best=null;
  for(let i=0;i<S.length;i++){
    const t0=S[i].t; if(t0<a||t0+len>b) continue;
    let s=0,n=0; for(let j=i;j<S.length&&S[j].t<t0+len;j++){ s+=sc[j]; n++; }
    const v=n?s/n:0; if(!best||v>best.score) best={in:t0,out:t0+len,score:v};
  }
  return best||{in:a,out:a+len,score:0};
}
const avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;

// ---------------- planning ----------------
// items: [{id,name,type,duration,analysis}] in library order (= order of the real process).
// Returns a structured plan (validated, versioned) — never code.
export function planEdit(items,P){
  const notes=[], roles=P.roles||{};
  const usable=items.filter(m=>m.type!=='audio'&&roles[m.id]!=='skip'&&(m.type==='image'||m.duration>.3));
  if(!usable.length) return {error:'Chưa có clip hoặc ảnh để dựng.'};
  const T=clamp(+P.duration||15,3,180);
  let product=usable.find(m=>roles[m.id]==='product')||usable[usable.length-1];
  if(!usable.some(m=>roles[m.id]==='product')) notes.push(`Coi "${product.name}" (clip cuối) là cảnh thành phẩm. Đổi ở cột "Vai trò" nếu không đúng.`);
  const process=usable.filter(m=>m!==product);
  const pace=P.pace==='fast'?.75:P.pace==='slow'?1.35:1;
  const minShot=1.1*pace, shot=(P.style==='minimal'?3:2.2)*pace;
  const len=m=>m.type==='image'?Infinity:Math.max(.2,m.duration-.12);   // keep clear of the last frame (decoders may never deliver it)
  const segs=[];
  // Hook and reveal from the finished-product clip.
  const pan=product.analysis||{samples:[]}, psc=scores(pan), pL=len(product);
  const hookLen=Math.min(T*.18,2.2), revealLen=Math.min(T*.25,3.5);
  if(product.type==='image'){ segs.push({mediaId:product.id,role:'hook',hold:hookLen}); }
  else {
    const rv=bestWindow(pan,psc,Math.min(revealLen,pL),pL*.4,pL), hk=bestWindow(pan,psc,Math.min(hookLen,pL),0,rv.in>hookLen?rv.in:pL);
    segs.push({mediaId:product.id,role:'hook',in:hk.in,out:hk.out});
    segs.reveal={mediaId:product.id,role:'reveal',in:rv.in,out:rv.out};
  }
  // Process: source order, windows spread along each clip so steps stay in sequence.
  let budget=Math.max(0,T-hookLen-revealLen);
  const src=process.length?process:(product.type==='image'?[]:[{...product,_cap:segs.reveal?.in}]);
  if(!process.length&&product.type!=='image') notes.push('Chỉ có 1 clip: phần quá trình lấy từ đầu clip, mở đầu và kết thúc lấy đoạn đẹp nhất.');
  const must=src.filter(m=>roles[m.id]==='keep');
  const weight=m=>(roles[m.id]==='keep'?2:1)*Math.sqrt(Math.min(len(m)===Infinity?3:len(m),60));
  let pick=src;
  if(budget/src.length<minShot){                       // not enough time for every clip: keep the best (and the "must keep" ones)
    const n=Math.max(must.length,Math.floor(budget/minShot));
    const ranked=[...src].sort((a,b)=>(roles[b.id]==='keep')-(roles[a.id]==='keep')||avg(scores(b.analysis||{samples:[]}))-avg(scores(a.analysis||{samples:[]})));
    const keep=new Set(ranked.slice(0,Math.max(1,n))); pick=src.filter(m=>keep.has(m));
    notes.push(`Thời lượng ngắn nên bỏ bớt ${src.length-pick.length} clip ít nét/thiếu sáng hơn.`);
  }
  const W=pick.reduce((s,m)=>s+weight(m),0);
  for(const m of pick){
    const a=budget*weight(m)/W;
    if(m.type==='image'){ segs.push({mediaId:m.id,role:'process',hold:+Math.max(minShot,a).toFixed(2)}); continue; }
    const an=m.analysis||{samples:[]}, sc=scores(an), L=Math.min(len(m),m._cap??Infinity);
    const k=Math.max(1,Math.min(Math.round(a/shot),6)), each=a/k;
    // Long clips with little time: speed up (keeps more of the action visible), but never past 2×.
    const speed=P.fx!=='light'&&L>each*k*5&&roles[m.id]!=='keep'?(L>each*k*10?2:1.5):1;
    for(let i=0;i<k;i++){
      const lo=L*i/k, hi=L*(i+1)/k, w=bestWindow(an,sc,Math.min(each*speed,hi-lo),lo,hi);
      segs.push({mediaId:m.id,role:'process',in:+w.in.toFixed(2),out:+w.out.toFixed(2),speed,step:i===0?pick.indexOf(m)+1:null});
    }
    if(an.samples.length&&avg(sc)<.35) notes.push(`"${m.name}" khá mờ hoặc thiếu sáng; đã chọn đoạn rõ nhất có được.`);
  }
  if(segs.reveal) segs.push(segs.reveal);
  else segs.push({mediaId:product.id,role:'reveal',hold:revealLen});
  // Transitions and motion by effect level.
  const fx=P.fx, plan={v:AUTO_VERSION,params:{...P},T,segments:[],texts:[],overlays:[],notes};
  segs.forEach((s,i)=>{
    const tr=i===0?'none':s.role==='reveal'?(fx==='light'?'crossfade':'zoom-in'):fx==='heavy'?['slide-left','zoom-in','blur','push-left'][i%4]:fx==='medium'&&i%3===0?'crossfade':'none';
    const motion=s.role==='reveal'?'zoom-in':s.role==='hook'&&fx!=='light'&&P.style!=='doodle'?'zoom-detail':fx==='heavy'&&s.role==='process'&&i%2?'pan-up':null;
    plan.segments.push({...s,transition:tr,motion});
  });
  // Texts (Vietnamese, editable afterwards).
  if(P.text){
    const title={tutorial:'Cách gói bó hoa',product:'Bó hoa mới của Kim Flora',process:'Quá trình làm một bó hoa',vlog:'Vlog cắm hoa',nail:'Nailbox mới'}[P.theme]||'Kim Flora';
    plan.texts.push({role:'title',template:P.style==='doodle'?'handwrite':P.style==='minimal'?'title-lux':'cine-title',text:P.style==='doodle'?title:title,at:'hook'});
    if(P.theme==='tutorial'&&pick.length>=2) plan.texts.push({role:'steps',template:'slide'});
    plan.texts.push({role:'cta',template:'cta',text:'Nhớ thả tim & theo dõi Kim Flora nhé ♥',at:'reveal'});
  }
  if(P.style==='doodle') plan.overlays.push({role:'doodle'});
  if(P.style==='doodle'||P.fx==='heavy') plan.overlays.push({role:'stickers',ids:P.theme==='nail'?['sparkles','hearts','bow']:['sakura','sparkles','sprig','daisy','hearts']});
  if(P.style==='reveal'&&fx!=='light') plan.overlays.push({role:'outro'});
  plan.look=lookPreset[P.look]||'douyin-white';
  return plan;
}

// ---------------- doodle contour (from one frame) ----------------
// Foreground = pixels whose colour differs from the frame border (Otsu threshold), largest blob
// near the centre, outer boundary traced and simplified. Returns points in frame-normalised
// coordinates, or null when no clear subject (caller falls back to a hand-drawn frame).
export function contourFromFrame(src,sw,sh){
  const w=120, h=Math.max(2,Math.round(w*sh/sw)), c=Object.assign(document.createElement('canvas'),{width:w,height:h}), x=c.getContext('2d',{willReadFrequently:true});
  x.drawImage(src,0,0,w,h); const d=x.getImageData(0,0,w,h).data;
  const px=i=>[d[i*4],d[i*4+1],d[i*4+2]];
  const border=[]; for(let i=0;i<w;i++){ border.push(px(i),px((h-1)*w+i)); } for(let j=0;j<h;j++){ border.push(px(j*w),px(j*w+w-1)); }
  const mean=[0,1,2].map(k=>avg(border.map(p=>p[k])));
  const dist=new Float32Array(w*h); for(let i=0;i<w*h;i++){ const p=px(i); dist[i]=Math.hypot(p[0]-mean[0],p[1]-mean[1],p[2]-mean[2]); }
  const hist=new Array(64).fill(0), mx=Math.max(...dist)||1; dist.forEach(v=>hist[Math.min(63,Math.floor(v/mx*64))]++);
  let tot=w*h, sumAll=hist.reduce((s,v,i)=>s+v*i,0), wB=0, sB=0, best=0, th=10;
  for(let i=0;i<64;i++){ wB+=hist[i]; if(!wB||wB===tot) continue; sB+=i*hist[i]; const mB=sB/wB, mF=(sumAll-sB)/(tot-wB), v=wB*(tot-wB)*(mB-mF)**2; if(v>best){ best=v; th=i; } }
  const fg=new Uint8Array(w*h); for(let i=0;i<w*h;i++) fg[i]=dist[i]>(th+.5)/64*mx?1:0;
  // Closing (dilate ×3, erode ×3) joins petals, leaves and gaps into one silhouette; then majority smoothing.
  const morph=(on)=>{ const o=fg.slice(); for(let y=1;y<h-1;y++) for(let x2=1;x2<w-1;x2++){ let any=0, all=1; for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ const v=o[(y+a)*w+x2+b]; any|=v; all&=v; } fg[y*w+x2]=on?any:all; } };
  for(let i=0;i<3;i++) morph(true); for(let i=0;i<3;i++) morph(false);
  for(let it=0;it<2;it++){ const o=fg.slice(); for(let y=1;y<h-1;y++) for(let x2=1;x2<w-1;x2++){ let s=0; for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++) s+=o[(y+a)*w+x2+b]; fg[y*w+x2]=s>=5?1:0; } }
  // largest component, weighted toward the centre
  const lab=new Int32Array(w*h).fill(-1); let bestC=-1, bestScore=0, bestArea=0, comp=0;
  for(let i=0;i<w*h;i++){ if(!fg[i]||lab[i]>=0) continue; const q=[i]; lab[i]=comp; let area=0, cx=0, cy=0;
    while(q.length){ const k=q.pop(); area++; cx+=k%w; cy+=(k/w)|0; for(const n of [k-1,k+1,k-w,k+w]){ if(n<0||n>=w*h||lab[n]>=0||!fg[n]) continue; if((n%w===0&&k%w===w-1)||(k%w===0&&n%w===w-1)) continue; lab[n]=comp; q.push(n); } }
    const dc=Math.hypot(cx/area/w-.5,cy/area/h-.5), s=area*(1.2-dc); if(s>bestScore){ bestScore=s; bestC=comp; bestArea=area; } comp++; }
  if(bestC<0||bestArea<w*h*.04||bestArea>w*h*.85) return null;
  // Moore boundary tracing
  const inC=(x2,y)=>x2>=0&&y>=0&&x2<w&&y<h&&lab[y*w+x2]===bestC;
  let s0=-1; for(let i=0;i<w*h&&s0<0;i++) if(lab[i]===bestC) s0=i;
  const dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]], pts=[];
  let cx=s0%w, cy=(s0/w)|0, dir=6, guard=0;
  do{ pts.push([cx,cy]); let found=false;
    for(let k=0;k<8;k++){ const nd=(dir+6+k)%8, nx=cx+dirs[nd][0], ny=cy+dirs[nd][1]; if(inC(nx,ny)){ cx=nx; cy=ny; dir=nd; found=true; break; } }
    if(!found) break;
  } while((cx!==s0%w||cy!==((s0/w)|0))&&++guard<w*h*2);
  if(pts.length<12) return null;
  // light smoothing (moving average) before simplifying, so the stroke reads as hand-drawn, not pixel steps
  const sm=pts.map((_,i)=>{ let a=0,b=0; for(let k=-3;k<=3;k++){ const q=pts[(i+k+pts.length)%pts.length]; a+=q[0]; b+=q[1]; } return [a/7,b/7]; });
  const simple=rdp(sm,1.6);
  // push the line slightly outward from the blob centre so it hugs the outside
  const mx2=avg(sm.map(p=>p[0])), my2=avg(sm.map(p=>p[1]));
  return simple.map(([a,b])=>{ const dx=a-mx2, dy=b-my2, L=Math.hypot(dx,dy)||1; return [(a+dx/L*2)/w,(b+dy/L*2)/h]; }).concat([[(simple[0][0]+(simple[0][0]-mx2)/(Math.hypot(simple[0][0]-mx2,simple[0][1]-my2)||1)*2)/w,(simple[0][1]+(simple[0][1]-my2)/(Math.hypot(simple[0][0]-mx2,simple[0][1]-my2)||1)*2)/h]]);
}
function rdp(p,eps){
  if(p.length<3) return p;
  const [a,b]=[p[0],p[p.length-1]]; let idx=0, dm=0;
  for(let i=1;i<p.length-1;i++){ const d=Math.abs((b[1]-a[1])*p[i][0]-(b[0]-a[0])*p[i][1]+b[0]*a[1]-b[1]*a[0])/(Math.hypot(b[0]-a[0],b[1]-a[1])||1); if(d>dm){ dm=d; idx=i; } }
  return dm>eps?rdp(p.slice(0,idx+1),eps).slice(0,-1).concat(rdp(p.slice(idx),eps)):[a,b];
}
// Wobbly hand-drawn frame used when no subject outline was found.
export function fallbackFrame(){
  const pts=[]; for(let i=0;i<=48;i++){ const a=i/48*Math.PI*2-Math.PI/2, r=1+.03*Math.sin(i*1.7); pts.push([.5+Math.cos(a)*.34*r,.47+Math.sin(a)*.27*r]); }
  return pts;
}

// ---------------- Vietnamese edit commands ----------------
// Each recognised phrase changes plan parameters; unknown parts are reported back, never guessed.
export function parseCommand(text,P){
  const s=' '+String(text||'').toLowerCase().normalize('NFC')+' ', next={...P,roles:{...P.roles}}, done=[];
  const hit=(re,fn,label)=>{ if(re.test(s)){ fn(); done.push(label); return true; } return false; };
  const m=s.match(/(\d{1,3})\s*(giây|s\b|sec)/); if(m){ next.duration=clamp(+m[1],3,180); done.push(`thời lượng ${next.duration} giây`); }
  hit(/(bỏ|không|tắt|xóa|xoá)\s*(hết\s*)?chữ/,()=>next.text=false,'bỏ chữ') || hit(/(thêm|có|hiện)\s*chữ/,()=>next.text=true,'thêm chữ');
  hit(/(bỏ|không|tắt)\s*nhạc/,()=>next.music=false,'bỏ nhạc') || hit(/(thêm|có)\s*nhạc/,()=>next.music=true,'thêm nhạc');
  hit(/(tắt|bỏ)\s*tiếng\s*(gốc|thật)/,()=>next.keepSound=false,'tắt tiếng gốc') || hit(/giữ\s*tiếng\s*(gốc|thật)/,()=>next.keepSound=true,'giữ tiếng gốc');
  hit(/da( tay)?\s*sáng\s*hơn/,()=>next.skinBright=Math.min(60,(next.skinBright||0)+20),'da sáng hơn');
  hit(/da( tay)?\s*(tối|đậm)\s*hơn/,()=>next.skinBright=Math.max(0,(next.skinBright||0)-20),'da bớt sáng');
  if(!/da( tay)?\s*sáng/.test(s)) hit(/(video|clip|ảnh|hình)?\s*sáng\s*hơn/,()=>next.light=(next.light||0)+8,'sáng hơn');
  if(!/da( tay)?\s*(tối|đậm)/.test(s)) hit(/tối\s*hơn/,()=>next.light=(next.light||0)-8,'tối hơn');
  hit(/(bỏ|không|tắt)\s*(vẽ\s*)?(viền|doodle)/,()=>next.style=next.style==='doodle'?'reveal':next.style,'bỏ vẽ viền')
    || hit(/(vẽ\s*viền|doodle)/,()=>next.style='doodle','mở đầu vẽ viền');
  hit(/(ít|nhẹ|bỏ)\s*hiệu\s*ứng/,()=>next.fx='light','ít hiệu ứng') || hit(/nhiều\s*hiệu\s*ứng/,()=>next.fx='heavy','nhiều hiệu ứng');
  hit(/nhanh\s*hơn|dồn\s*dập/,()=>next.pace='fast','nhịp nhanh hơn') || hit(/chậm\s*(hơn|lại)|thong\s*thả/,()=>next.pace='slow','nhịp chậm hơn');
  hit(/(tông|nền)\s*tối|soft\s*dark/,()=>next.look='dark','tông nền tối') || hit(/pastel/,()=>next.look='pastel','tông pastel')
    || hit(/(trắng|tự nhiên)/,()=>next.look='white','tông trắng tự nhiên') || hit(/màu\s*thật/,()=>next.look='true','màu thật');
  const keepScene=s.match(/giữ\s*(cảnh|đoạn)\s*([^,.;]+)/);
  const unknown=keepScene?[`"giữ ${keepScene[1]} ${keepScene[2].trim()}": chưa nhận ra cảnh theo nội dung hình. Hãy đặt vai trò "Phải giữ" cho clip đó trong danh sách.`]:[];
  return {params:next,done,unknown};
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
