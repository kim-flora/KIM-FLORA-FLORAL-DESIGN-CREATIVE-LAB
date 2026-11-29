// Subject detection for one-click background removal. A border color model handles
// studio and plain backdrops; the on-device segmentation model handles busy scenes.
const surface=(w,h)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,w),height:Math.max(1,h)});
const dist2=(d,i,c)=>(d[i]-c[0])**2+(d[i+1]-c[1])**2+(d[i+2]-c[2])**2;

function borderModel(d,w,h){
  const band=Math.max(2,Math.round(Math.min(w,h)*.012)),samples=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    if(x>=band&&y>=band&&x<w-band&&y<h-band)continue;
    const i=(y*w+x)*4;if(d[i+3]>8)samples.push(i);
  }
  if(!samples.length)return null;
  // k-means with k=3 on border colors.
  let centers=[0,.5,.99].map(t=>{const i=samples[Math.floor(t*(samples.length-1))];return [d[i],d[i+1],d[i+2]];});
  const label=new Uint8Array(samples.length);
  for(let iter=0;iter<8;iter++){
    const sum=centers.map(()=>[0,0,0,0]);
    samples.forEach((i,k)=>{let best=0,bd=Infinity;centers.forEach((c,j)=>{const v=dist2(d,i,c);if(v<bd){bd=v;best=j;}});label[k]=best;const s=sum[best];s[0]+=d[i];s[1]+=d[i+1];s[2]+=d[i+2];s[3]++;});
    centers=sum.map((s,j)=>s[3]?[s[0]/s[3],s[1]/s[3],s[2]/s[3]]:centers[j]);
  }
  const spread=centers.map(()=>[0,0]);
  samples.forEach((i,k)=>{const j=label[k];spread[j][0]+=dist2(d,i,centers[j]);spread[j][1]++;});
  const clusters=centers.map((c,j)=>({c,n:spread[j][1],sd:Math.sqrt(spread[j][0]/Math.max(1,spread[j][1]))}))
    .filter(k=>k.n>samples.length*.06);
  const tol=k=>Math.max(22,Math.min(70,k.sd*2.6+14));
  let near=0;
  for(const i of samples)if(clusters.some(k=>dist2(d,i,k.c)<=tol(k)**2*.5))near++;
  return {clusters,tol,uniform:near/samples.length};
}
function floodBackground(d,w,h,model){
  const n=w*h,bg=new Uint8Array(n),queue=new Int32Array(n);let tail=0;
  const like=(i,f=1)=>model.clusters.some(k=>dist2(d,i*4,k.c)<=(model.tol(k)*f)**2);
  const push=i=>{if(!bg[i]&&(d[i*4+3]<8||like(i))){bg[i]=1;queue[tail++]=i;}};
  for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}
  for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
  for(let k=0;k<tail;k++){const i=queue[k],x=i%w;if(x)push(i-1);if(x+1<w)push(i+1);if(i>=w)push(i-w);if(i<n-w)push(i+w);}
  // Enclosed gaps between stems and petals that match the backdrop closely.
  const seen=new Uint8Array(n);
  for(let s=0;s<n;s++){
    if(bg[s]||seen[s]||!like(s,.55))continue;
    let t=0;queue[t++]=s;seen[s]=1;
    for(let k=0;k<t;k++){const i=queue[k],x=i%w;
      for(const j of [x?i-1:-1,x+1<w?i+1:-1,i-w,i+w])if(j>=0&&j<n&&!bg[j]&&!seen[j]&&like(j,.55)){seen[j]=1;queue[t++]=j;}}
    if(t>n*.0004)for(let k=0;k<t;k++)bg[queue[k]]=1;
  }
  return bg;
}
// Keep the main subject: drop small specks and fill tiny holes.
function clean(fg,w,h,keep=.015){
  const n=w*h,comp=new Int32Array(n).fill(-1),sizes=[],queue=new Int32Array(n);
  for(let s=0;s<n;s++){
    if(!fg[s]||comp[s]>=0)continue;
    const id=sizes.length;let t=0;queue[t++]=s;comp[s]=id;
    for(let k=0;k<t;k++){const i=queue[k],x=i%w;
      for(const j of [x?i-1:-1,x+1<w?i+1:-1,i-w,i+w])if(j>=0&&j<n&&fg[j]&&comp[j]<0){comp[j]=id;queue[t++]=j;}}
    sizes.push(t);
  }
  const biggest=Math.max(0,...sizes);
  for(let i=0;i<n;i++)if(fg[i]&&sizes[comp[i]]<Math.max(12,biggest*keep))fg[i]=0;
  const hole=new Uint8Array(n);
  for(let s=0;s<n;s++){
    if(fg[s]||hole[s])continue;
    let t=0,edge=false;queue[t++]=s;hole[s]=1;
    for(let k=0;k<t;k++){const i=queue[k],x=i%w;if(!x||x===w-1||i<w||i>=n-w)edge=true;
      for(const j of [x?i-1:-1,x+1<w?i+1:-1,i-w,i+w])if(j>=0&&j<n&&!fg[j]&&!hole[j]){hole[j]=1;queue[t++]=j;}}
    if(!edge&&t<n*.0003)for(let k=0;k<t;k++)fg[queue[k]]=1;
  }
  return fg;
}
async function aiMask(img,w,h,isCurrent){
  const {infer}=await import('./floral-smart-mask.js');
  const W=img.naturalWidth,H=img.naturalHeight,mx=W*.04,my=H*.04;
  const loop=[{x:mx,y:my},{x:W-mx,y:my},{x:W-mx,y:H-my},{x:mx,y:H-my}];
  const result=await infer(img,loop,isCurrent);
  const out=surface(w,h),c=out.getContext('2d');
  c.drawImage(result.mask,result.x*w/W,result.y*h/H,result.mask.width*w/W,result.mask.height*h/H);
  const a=c.getImageData(0,0,w,h).data,fg=new Uint8Array(w*h);
  for(let i=0;i<fg.length;i++)fg[i]=a[i*4+3]>110?1:0;
  return fg;
}
export async function detectSubject(img,isCurrent=()=>true,report=()=>{}){
  const W=img.naturalWidth,H=img.naturalHeight,scale=Math.min(1,720/Math.max(W,H));
  const w=Math.max(1,Math.round(W*scale)),h=Math.max(1,Math.round(H*scale));
  const small=surface(w,h).getContext('2d',{willReadFrequently:true});small.drawImage(img,0,0,w,h);
  const d=small.getImageData(0,0,w,h).data;
  const model=borderModel(d,w,h);
  let fg=null,method='border';
  if(model&&model.clusters.length&&model.uniform>=.72){
    const bg=floodBackground(d,w,h,model);
    fg=new Uint8Array(w*h);let count=0;for(let i=0;i<fg.length;i++){fg[i]=bg[i]?0:1;count+=fg[i];}
    if(count<fg.length*.02||count>fg.length*.97)fg=null;
  }
  if(!fg){
    method='ai';report('AI đang nhận diện chủ thể…');
    try{fg=await aiMask(img,w,h,isCurrent);}
    catch(error){
      if(error?.name==='AbortError')throw error;
      if(!model)throw error;
      const bg=floodBackground(d,w,h,model);fg=new Uint8Array(w*h);
      for(let i=0;i<fg.length;i++)fg[i]=bg[i]?0:1;method='border';
    }
  }
  if(!isCurrent())throw new DOMException('Selection changed','AbortError');
  clean(fg,w,h,method==='ai'?.25:.015);
  let count=0;for(const v of fg)count+=v;
  if(count<fg.length*.01)throw Error('Chưa tìm thấy chủ thể rõ ràng. Hãy dùng công cụ AI khoanh hoặc Chọn nhanh.');
  // Upscale with smoothing, then snap edges to image colors.
  const tile=surface(w,h),tc=tile.getContext('2d'),f=tc.createImageData(w,h);
  for(let i=0;i<fg.length;i++)if(fg[i])f.data.set([16,167,144,255],i*4);
  tc.putImageData(f,0,0);
  const mask=surface(W,H),mc=mask.getContext('2d',{willReadFrequently:true});
  mc.imageSmoothingEnabled=true;mc.imageSmoothingQuality='high';mc.drawImage(tile,0,0,W,H);
  const {refine}=await import('./floral-smart-mask.js');
  if(!isCurrent())throw new DOMException('Selection changed','AbortError');
  report('Đang làm mịn đường viền…');
  await new Promise(r=>requestAnimationFrame(r));
  refine(img,mask);
  return {mask,method};
}
