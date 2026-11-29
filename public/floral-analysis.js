// Measured image analysis for the photo editor: histogram, exposure, colour cast,
// sharpness, resolution and dominant colours of the image as currently edited.
const pct=n=>(n*100).toLocaleString('vi-VN',{maximumFractionDigits:1})+'%';
const num=(n,d=0)=>n.toLocaleString('vi-VN',{maximumFractionDigits:d,minimumFractionDigits:d});
const hex=(r,g,b)=>'#'+[r,g,b].map(v=>Math.round(v).toString(16).padStart(2,'0')).join('').toUpperCase();

function srgbToLinear(v){v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}
function lab(r,g,b){
  const R=srgbToLinear(r),G=srgbToLinear(g),B=srgbToLinear(b);
  const f=t=>t>216/24389?Math.cbrt(t):(24389/27*t+16)/116;
  const x=f((R*.4124+G*.3576+B*.1805)/.95047),y=f(R*.2126+G*.7152+B*.0722),z=f((R*.0193+G*.1192+B*.9505)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
}

export function measureImage(data,width,height){
  const hist={r:new Uint32Array(256),g:new Uint32Array(256),b:new Uint32Array(256),l:new Uint32Array(256)};
  const gray=new Float32Array(width*height);
  let count=0,sumL=0,sumL2=0,sumSat=0,sumA=0,sumB=0,clipHi=0,clipLo=0;
  const samples=[];
  const stride=Math.max(1,Math.floor(width*height/12000));
  for(let p=0,i=0;p<width*height;p++,i+=4){
    if(data[i+3]<128){gray[p]=-1;continue;}
    const r=data[i],g=data[i+1],b=data[i+2];
    const y=.2126*r+.7152*g+.0722*b;
    gray[p]=y;
    hist.r[r]++;hist.g[g]++;hist.b[b]++;hist.l[Math.round(y)]++;
    count++;sumL+=y;sumL2+=y*y;
    const max=Math.max(r,g,b),min=Math.min(r,g,b);
    sumSat+=max?(max-min)/max:0;
    if(max>=250)clipHi++;
    if(max<=5)clipLo++;
    if(p%stride===0){
      const [,A,B]=lab(r,g,b);
      // Colour cast is judged on near-neutral tones only, where a cast is visible.
      if(max-min<60&&y>40&&y<235){sumA+=A;sumB+=B;samples.neutral=(samples.neutral||0)+1;}
      samples.push([r,g,b]);
    }
  }
  if(!count)return null;
  const mean=sumL/count,sd=Math.sqrt(Math.max(0,sumL2/count-mean*mean));
  // Sharpness: variance of the Laplacian on luminance (higher means finer edges).
  let lapSum=0,lap2=0,lapN=0;
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const p=y*width+x,c=gray[p];
    if(c<0||gray[p-1]<0||gray[p+1]<0||gray[p-width]<0||gray[p+width]<0)continue;
    const v=gray[p-1]+gray[p+1]+gray[p-width]+gray[p+width]-4*c;
    lapSum+=v;lap2+=v*v;lapN++;
  }
  const lapMean=lapN?lapSum/lapN:0,sharp=lapN?lap2/lapN-lapMean*lapMean:0;
  const neutral=samples.neutral||0;
  return {hist,count,mean:mean/255,contrast:sd/255,saturation:sumSat/count,clipHi:clipHi/count,clipLo:clipLo/count,
    castA:neutral?sumA/neutral:0,castB:neutral?sumB/neutral:0,neutral,sharp,colors:dominant(samples,6)};
}

// k-means++ in Lab space on a pixel sample; returns colours with their share.
function dominant(samples,k){
  if(!samples.length)return [];
  const pts=samples.map(([r,g,b])=>({rgb:[r,g,b],lab:lab(r,g,b)}));
  const d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
  let seed=1;const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646;
  const centers=[pts[Math.floor(rand()*pts.length)].lab.slice()];
  while(centers.length<Math.min(k,pts.length)){
    const dist=pts.map(p=>Math.min(...centers.map(c=>d2(p.lab,c))));
    let t=rand()*dist.reduce((a,b)=>a+b,0),i=0;
    while(i<dist.length-1&&(t-=dist[i])>0)i++;
    centers.push(pts[i].lab.slice());
  }
  let assign=new Array(pts.length).fill(0);
  for(let iter=0;iter<12;iter++){
    assign=pts.map(p=>{let best=0,bd=Infinity;centers.forEach((c,j)=>{const d=d2(p.lab,c);if(d<bd){bd=d;best=j;}});return best;});
    const sums=centers.map(()=>[0,0,0,0]);
    pts.forEach((p,i)=>{const s=sums[assign[i]];s[0]+=p.lab[0];s[1]+=p.lab[1];s[2]+=p.lab[2];s[3]++;});
    sums.forEach((s,j)=>{if(s[3])centers[j]=[s[0]/s[3],s[1]/s[3],s[2]/s[3]];});
  }
  const groups=centers.map(()=>({n:0,r:0,g:0,b:0}));
  pts.forEach((p,i)=>{const g=groups[assign[i]];g.n++;g.r+=p.rgb[0];g.g+=p.rgb[1];g.b+=p.rgb[2];});
  return groups.filter(g=>g.n).map(g=>({hex:hex(g.r/g.n,g.g/g.n,g.b/g.n),share:g.n/pts.length})).sort((a,b)=>b.share-a.share);
}

function drawHistogram(canvas,hist){
  const w=canvas.width,h=canvas.height,c=canvas.getContext('2d');
  c.clearRect(0,0,w,h);
  let peak=1;for(const ch of ['r','g','b'])for(let i=2;i<254;i++)peak=Math.max(peak,hist[ch][i]);
  const plot=(arr,color)=>{
    c.beginPath();c.moveTo(0,h);
    for(let i=0;i<256;i++)c.lineTo(i/255*w,h-Math.min(1,arr[i]/peak)*h);
    c.lineTo(w,h);c.closePath();c.fillStyle=color;c.fill();
  };
  c.globalCompositeOperation='lighter';
  plot(hist.r,'rgba(230,70,70,.75)');plot(hist.g,'rgba(70,200,90,.75)');plot(hist.b,'rgba(70,120,240,.75)');
  c.globalCompositeOperation='source-over';
  c.strokeStyle='rgba(255,255,255,.12)';c.lineWidth=1;
  for(const x of [.25,.5,.75]){c.beginPath();c.moveTo(Math.round(x*w)+.5,0);c.lineTo(Math.round(x*w)+.5,h);c.stroke();}
}

export function analysisPanel({render,size,onAuto}){
  const box=document.createElement('section');box.className='ps-analysis';
  box.innerHTML=`<h4>Biểu đồ màu (Histogram)</h4>
  <canvas class="ps-histogram" width="512" height="160" aria-label="Biểu đồ phân bố độ sáng theo kênh đỏ, lục, lam"></canvas>
  <div class="ps-histo-scale"><span>Tối</span><span>Trung tính</span><span>Sáng</span></div>
  <h4>Phơi sáng</h4><dl class="ps-metrics exposure"></dl>
  <h4>Màu sắc</h4><dl class="ps-metrics color"></dl>
  <h4>Chi tiết &amp; kích thước</h4><dl class="ps-metrics detail"></dl>
  <h4>Màu chủ đạo</h4><ul class="ps-dominant"></ul>
  <h4>Nhận định</h4><ul class="ps-findings"></ul>
  <div class="ps-row"><button type="button" class="accent ps-auto">✦ Tự động cân chỉnh</button></div>`;
  const histogram=box.querySelector('canvas'),empty=document.createElement('p');
  empty.className='ps-empty-note';empty.textContent='Chưa có ảnh.';box.prepend(empty);
  box.querySelector('.ps-auto').onclick=onAuto;
  const rows=(dl,items)=>{dl.replaceChildren(...items.flatMap(([k,v,warn])=>{
    const dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=k;dd.textContent=v;if(warn)dd.className='warn';return [dt,dd];}));};
  let timer=0,visible=false;
  function refresh(){
    clearTimeout(timer);
    if(!visible)return;
    timer=setTimeout(()=>{
      const source=render();
      for(const el of box.children)if(el!==empty)el.hidden=!source;
      empty.hidden=!!source;
      if(!source)return;
      const m=measureImage(source.getContext('2d').getImageData(0,0,source.width,source.height).data,source.width,source.height);
      if(!m)return;
      drawHistogram(histogram,m.hist);
      const exposure=m.mean<.28?'Thiếu sáng':m.mean>.72?'Dư sáng':'Cân bằng';
      rows(box.querySelector('.exposure'),[
        ['Độ sáng trung bình',pct(m.mean)+' · '+exposure,exposure!=='Cân bằng'],
        ['Tương phản (độ lệch)',pct(m.contrast)+(m.contrast<.14?' · Phẳng':m.contrast>.3?' · Gắt':' · Vừa'),m.contrast<.14||m.contrast>.3],
        ['Cháy sáng',pct(m.clipHi),m.clipHi>.02],
        ['Mất chi tiết tối',pct(m.clipLo),m.clipLo>.02]
      ]);
      const warm=m.castB>4?'Ấm (vàng)':m.castB<-4?'Lạnh (xanh lam)':'Trung tính';
      const tint=m.castA>4?'Hồng/tím':m.castA<-4?'Xanh lục':'Trung tính';
      rows(box.querySelector('.color'),[
        ['Độ bão hòa trung bình',pct(m.saturation)+(m.saturation<.18?' · Nhạt':m.saturation>.6?' · Rất rực':''),m.saturation>.6],
        ['Nhiệt độ vùng trung tính',m.neutral?warm+' · b* '+num(m.castB,1):'Không đủ vùng trung tính',Math.abs(m.castB)>8],
        ['Sắc thái vùng trung tính',m.neutral?tint+' · a* '+num(m.castA,1):'—',Math.abs(m.castA)>6]
      ]);
      const {w,h}=size();
      const sharpLabel=m.sharp<60?'Mềm / mờ':m.sharp<250?'Vừa':'Sắc nét';
      rows(box.querySelector('.detail'),[
        ['Độ nét biên',num(m.sharp)+' · '+sharpLabel,m.sharp<60],
        ['Kích thước',w+' × '+h+' px · '+num(w*h/1e6,1)+' MP'],
        ['In tối đa ở 300 dpi',num(w/300*2.54,1)+' × '+num(h/300*2.54,1)+' cm'],
        ['Tỷ lệ khung',ratio(w,h)]
      ]);
      const list=box.querySelector('.ps-dominant');
      list.replaceChildren(...m.colors.map(c=>{
        const li=document.createElement('li'),sw=document.createElement('span'),t=document.createElement('code'),s=document.createElement('small');
        sw.style.background=c.hex;t.textContent=c.hex;s.textContent=pct(c.share);
        li.title='Sao chép '+c.hex;li.onclick=()=>navigator.clipboard?.writeText(c.hex).catch(()=>{});
        li.append(sw,t,s);return li;
      }));
      const findings=[];
      if(m.clipHi>.02)findings.push('Vùng sáng bị cháy '+pct(m.clipHi)+': giảm Vùng sáng hoặc Điểm trắng.');
      if(m.clipLo>.02)findings.push('Vùng tối mất chi tiết '+pct(m.clipLo)+': tăng Vùng tối hoặc Điểm đen.');
      if(exposure==='Thiếu sáng')findings.push('Ảnh tối: tăng Sáng / tối hoặc Vùng tối.');
      if(exposure==='Dư sáng')findings.push('Ảnh sáng quá: giảm Sáng / tối hoặc Vùng sáng.');
      if(m.contrast<.14)findings.push('Tương phản thấp: tăng Tương phản hoặc Độ trong.');
      if(m.neutral&&Math.abs(m.castB)>8)findings.push('Ám '+(m.castB>0?'vàng':'xanh lam')+': chỉnh Nhiệt độ màu về '+(m.castB>0?'âm':'dương')+'.');
      if(m.neutral&&Math.abs(m.castA)>6)findings.push('Ám '+(m.castA>0?'hồng':'xanh lục')+': chỉnh Sắc thái về '+(m.castA>0?'âm':'dương')+'.');
      if(m.sharp<60)findings.push('Biên ảnh mềm: thử Làm nét 20–40.');
      if(Math.max(w,h)<1600)findings.push('Độ phân giải thấp cho in ấn; phù hợp màn hình.');
      const ul=box.querySelector('.ps-findings');
      ul.replaceChildren(...(findings.length?findings:['Phơi sáng, màu và độ nét nằm trong ngưỡng cân bằng.']).map(t=>Object.assign(document.createElement('li'),{textContent:t})));
    },160);
  }
  function ratio(w,h){
    const r=w/h,known=[[1,'1:1'],[4/3,'4:3'],[3/4,'3:4'],[3/2,'3:2'],[2/3,'2:3'],[16/9,'16:9'],[9/16,'9:16'],[4/5,'4:5'],[5/4,'5:4']];
    const hit=known.find(([v])=>Math.abs(v-r)<.01);return hit?hit[1]:num(r,2)+':1';
  }
  return {element:box,refresh,show(on){visible=on;if(on)refresh();}};
}
