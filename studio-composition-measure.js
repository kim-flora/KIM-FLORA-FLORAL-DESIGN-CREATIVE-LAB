function measureStudioComposition(data,w,h,guides={}){
  const colors=flowerLeafSamples(data,w,h,1);
  const key=(r,g,b)=>(r<<16)|(g<<8)|b;
  const foreground=new Set(colors.map(c=>key(...c)));
  const mask=new Uint8Array(w*h),rows=new Array(h).fill(0),cols=new Array(w).fill(0);
  // Estimate floral detail at a neighbourhood scale. Smooth pedestal faces
  // may differ from the wall in colour but have little interior detail.
  const initial=new Uint8Array(w*h), texture=new Float32Array(w*h);
  let rawCount=0;
  for(let p=0;p<w*h;p++){
    const i=4*p;
    if(data[i+3]>=128 && foreground.has(key(data[i],data[i+1],data[i+2]))){initial[p]=1;rawCount++;}
  }
  const radius=Math.max(2,Math.round(Math.min(w,h)*.045));
  const stride=w+1,integral=new Float64Array(stride*(h+1));
  let detailed=0;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=y*w+x;
    let local=0;
    if(initial[p]&&x>0&&y>0&&initial[p-1]&&initial[p-w]){
      for(let c=0;c<3;c++)local+=Math.min(48,Math.abs(data[4*p+c]-data[4*(p-1)+c]))+Math.min(48,Math.abs(data[4*p+c]-data[4*(p-w)+c]));
      local/=6;
    }
    texture[p]=local;
    const seed=local>7?1:0;
    detailed+=seed;
    const j=(y+1)*stride+x+1;
    integral[j]=seed+integral[j-1]+integral[j-stride]-integral[j-stride-1];
  }
  function density(x,y,r){
    const l=Math.max(0,x-r),t=Math.max(0,y-r),rr=Math.min(w,x+r+1),bb=Math.min(h,y+r+1);
    return (integral[bb*stride+rr]-integral[t*stride+rr]-integral[bb*stride+l]+integral[t*stride+l])/((rr-l)*(bb-t));
  }
  // Look for a sustained pair of vertical material edges below the flower mass.
  // Limit subtraction to the space between the two edges; keep trailing stems outside.
  const supports=[];
  for(let x=2;x<w-2;x++){
    let start=0,hits=0,miss=0;
    for(let y=Math.floor(h*.52);y<=h;y++){
      const i=4*(y*w+x);
      const jump=y<h?Math.max(...[0,1,2].map(c=>Math.abs(data[i-8+c]-data[i+8+c]))):0;
      if(jump>28){if(!hits)start=y;hits++;miss=0;}
      else if(++miss>2||y===h){
        if(hits>=h*.12 && y>h*.73)supports.push({x,top:start,end:y-miss,length:hits});
        hits=0;miss=0;
      }
    }
  }
  let vessel=null,best=0;
  for(const l of supports)for(const r of supports){
    const span=r.x-l.x,top=Math.max(l.top,r.top),end=Math.min(l.end,r.end);
    if(span<w*.09||span>w*.5||end-top<h*.12||Math.abs(l.end-r.end)>h*.09)continue;
    const score=(end-top)*Math.sqrt(span)*(1-Math.abs(l.top-r.top)/h);
    if(score>best){best=score;vessel={l:l.x,r:r.x,top,end};}
  }
  const box=guides.box;
  const refine=detailed>Math.max(20,rawCount*.06);
  let n=0,sx=0,sy=0,xx=0,yy=0,xy=0,left=0;
  const zones=new Map();
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=y*w+x,i=4*p;
    if(!initial[p])continue;
    if(box && (x/w<Math.min(box.x1,box.x2)||x/w>Math.max(box.x1,box.x2)||y/h<Math.min(box.y1,box.y2)||y/h>Math.max(box.y1,box.y2)))continue;
    if(vessel && y>=vessel.top && y<=vessel.end+3 && x>=vessel.l-2 && x<=vessel.r+2)continue;
    if(refine && density(x,y,radius)<.075 && density(x,y,2*radius)<.13)continue;
    mask[p]=1;rows[y]++;cols[x]++;n++;sx+=x;sy+=y;xx+=x*x;yy+=y*y;xy+=x*y;
    if(x<w/2)left++;
    const id=Math.floor(y/6)*Math.ceil(w/6)+Math.floor(x/6);
    const z=zones.get(id)||{x:0,y:0,count:0,strength:0};
    const j=4*(y*w+Math.min(w-1,x+2)),k=4*(Math.min(h-1,y+2)*w+x);
    let edge=0;
    for(let c=0;c<3;c++)edge+=Math.abs(data[i+c]-data[j+c])+Math.abs(data[i+c]-data[k+c]);
    z.strength+=(texture[p]+Math.min(edge/6,30))*(.25+density(x,y,2*radius));z.count++;z.x+=x;z.y+=y;zones.set(id,z);
  }
  const result={silhouettePoly:[],primaryFocal:null,secondaryFocal:null,flow:null};
  if(n<Math.max(12,w*h*.008)||n>w*h*.94)return result;
  const trim=(bins)=>{
    let a=0,b=bins.length-1,lo=0,hi=0;
    while(lo+bins[a]<=n*.012)lo+=bins[a++];
    while(hi+bins[b]<=n*.012)hi+=bins[b--];
    return [a,b];
  };
  const [x0,x1]=trim(cols),[y0,y1]=trim(rows);
  const width=x1-x0+1,height=y1-y0+1,rightEdge=[],leftEdge=[],bands=[0,0,0];
  let pairs=0,occupied=0;
  for(let y=y0;y<=y1;y++){
    let lo=w,hi=-1;
    for(let x=x0;x<=x1;x++)if(mask[y*w+x]){
      occupied++;if(mask[y*w+x0+x1-x])pairs++;
      lo=Math.min(x,lo);hi=Math.max(x,hi);
      bands[Math.min(2,Math.floor(3*(y-y0)/height))]++;
    }
    if(hi>=lo){leftEdge.push({x:lo/w,y:y/h});rightEdge.push({x:(hi+1)/w,y:y/h});}
  }
  result.silhouettePoly=leftEdge.concat(rightEdge.reverse());
  const ratio=height/width,fill=occupied/(width*height),mirror=pairs/Math.max(1,occupied);
  const mx=sx/n,my=sy/n,a=xx/n-mx*mx,b=yy/n-my*my,c=xy/n-mx*my;
  const anis=Math.hypot(a-b,2*c)/Math.max(1,a+b),angle=.5*Math.atan2(2*c,a-b);
  const dx=Math.cos(angle),dy=Math.sin(angle);
  if(anis>.45){
    const along=[];
    for(let p=0;p<mask.length;p++)if(mask[p])along.push((p%w-mx)*dx+(Math.floor(p/w)-my)*dy);
    along.sort((a,b)=>a-b);
    const low=along[Math.floor(.08*n)],high=along[Math.floor(.92*n)];
    result.flow={startX:(mx+low*dx)/w,startY:(my+low*dy)/h,midX:mx/w,midY:my/h,endX:(mx+high*dx)/w,endY:(my+high*dy)/h};
  }
  const scores=[...zones.values()].filter(z=>z.count>=5).map(z=>({cx:z.x/z.count/w,cy:z.y/z.count/h,score:z.strength/z.count*Math.sqrt(z.count/36)})).sort((a,b)=>b.score-a.score);
  // A local contrast maximum by itself often selects a twig. Pool over nearby
  // occupied cells so a coherent head of flowers can outweigh an isolated edge.
  const occupiedZones=[...zones.values()];
  for(const z of scores){
    let mass=0,detail=0;
    for(const cell of occupiedZones){
      const dist=Math.hypot(cell.x/cell.count-z.cx*w,cell.y/cell.count-z.cy*h);
      const weight=Math.exp(-dist*dist/(2*Math.pow(Math.max(4,Math.min(width,height)*.09),2)));
      mass+=weight*cell.count;detail+=weight*cell.strength;
    }
    z.score=.25*z.score+.75*detail/Math.sqrt(Math.max(1,mass))/9;
  }
  scores.sort((a,b)=>b.score-a.score);
  const peak=scores[0],baseline=scores[Math.floor(scores.length/2)]?.score||0;
  if(peak&&peak.score>Math.max(12,baseline*1.45)){
    result.primaryFocal=peak;result.secondaryFocal=scores.find(z=>z.score>Math.max(peak.score*.77,baseline*1.45)&&Math.hypot(z.cx-peak.cx,z.cy-peak.cy)>.24);
  }
  // Trace actual mask boundaries, including interior openings.
  result.boundary=[];
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const p=y*w+x;
    if(!mask[p])continue;
    if(x===0||x===w-1||y===0||y===h-1||!mask[p-1]||!mask[p+1]||!mask[p-w]||!mask[p+w])result.boundary.push([x/w,y/h]);
  }
  if(guides.focal){
    const f=guides.focal;result.primaryFocal={cx:f.x1,cy:f.y1};result.secondaryFocal=null;
  }
  if(guides.flow){
    const f=guides.flow;
    result.flow={startX:f.x1,startY:f.y1,midX:(f.x1+f.x2)/2,midY:(f.y1+f.y2)/2,endX:f.x2,endY:f.y2};
  }
  return result;
}