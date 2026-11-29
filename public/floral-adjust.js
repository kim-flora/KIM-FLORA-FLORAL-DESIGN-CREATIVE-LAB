// Global tone and color adjustments. The original four controls keep their
// previous math so earlier saved projects render exactly as before.
export const basicKeys=['light','contrast','temp','sat'];
export const extraKeys=['highlights','shadows','whites','blacks','tint','vibrance','clarity','sharpen','dehaze'];
export const hslRanges=[
  ['red','Đỏ',0,'#E5484D'],['orange','Cam',30,'#F76B15'],['yellow','Vàng',60,'#FFC53D'],['green','Xanh lá',120,'#46A758'],
  ['aqua','Xanh ngọc',180,'#12A594'],['blue','Xanh dương',225,'#3E63DD'],['purple','Tím',275,'#8E4EC6'],['magenta','Hồng tím',320,'#D6409F']
];
const hslActive=s=>!!s.hsl&&Object.values(s.hsl).some(v=>v&&(v.h||v.s||v.l));
export function hasAdjustments(s){
  return basicKeys.some(k=>s[k])||extraKeys.some(k=>s[k])||hslActive(s);
}
// Separable box blur on a single channel, three passes approximate a gaussian.
function blurChannel(src,w,h,r){
  r=Math.max(1,Math.round(r));
  let a=Float32Array.from(src),b=new Float32Array(src.length);
  for(let pass=0;pass<3;pass++){
    for(let y=0;y<h;y++){
      const row=y*w;let sum=0;
      for(let x=-r;x<=r;x++)sum+=a[row+Math.min(w-1,Math.max(0,x))];
      for(let x=0;x<w;x++){
        b[row+x]=sum/(2*r+1);
        sum+=a[row+Math.min(w-1,x+r+1)]-a[row+Math.max(0,x-r)];
      }
    }
    for(let x=0;x<w;x++){
      let sum=0;
      for(let y=-r;y<=r;y++)sum+=b[Math.min(h-1,Math.max(0,y))*w+x];
      for(let y=0;y<h;y++){
        a[y*w+x]=sum/(2*r+1);
        sum+=b[Math.min(h-1,y+r+1)*w+x]-b[Math.max(0,y-r)*w+x];
      }
    }
  }
  return a;
}
function rgbToHsl(r,g,b){
  const max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2,d=max-min;
  if(!d)return [0,0,l];
  const s=d/(1-Math.abs(2*l-1));
  let h=max===r?((g-b)/d)%6:max===g?(b-r)/d+2:(r-g)/d+4;
  h*=60;if(h<0)h+=360;
  return [h,s,l];
}
function hslToRgb(h,s,l){
  const c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h/60)%2-1)),m=l-c/2;
  const [r,g,b]=h<60?[c,x,0]:h<120?[x,c,0]:h<180?[0,c,x]:h<240?[0,x,c]:h<300?[x,0,c]:[c,0,x];
  return [r+m,g+m,b+m];
}
export function applyAdjustments(ctx,w,h,s){
  const frame=ctx.getImageData(0,0,w,h),p=frame.data,n=w*h;
  const gain=2**((s.light||0)/65),contrast=2**((s.contrast||0)/65),saturation=1+(s.sat||0)/100,warm=(s.temp||0)/100;
  const basic=basicKeys.some(k=>s[k]);
  const hi=(s.highlights||0)/100,sh=(s.shadows||0)/100,wh=(s.whites||0)/100,bl=(s.blacks||0)/100;
  const tint=(s.tint||0)/100,vib=(s.vibrance||0)/100,dehaze=(s.dehaze||0)/100;
  const clarity=(s.clarity||0)/100,sharpen=(s.sharpen||0)/100;
  const hsl=hslActive(s)?hslRanges.map(([key,,center])=>[center,s.hsl[key]||{}]).filter(([,v])=>v.h||v.s||v.l):null;
  // Luminance detail layers for clarity and sharpening.
  let lum,fine,coarse;
  if(clarity||sharpen){
    lum=new Float32Array(n);
    for(let i=0;i<n;i++){const j=i*4;lum[i]=.2126*p[j]+.7152*p[j+1]+.0722*p[j+2];}
    if(sharpen)fine=blurChannel(lum,w,h,Math.max(1,Math.max(w,h)/1400));
    if(clarity)coarse=blurChannel(lum,w,h,Math.max(2,Math.max(w,h)/70));
  }
  // Dehaze lifts contrast around the image's darkest tones.
  let haze=0;
  if(dehaze){
    const hist=new Uint32Array(256);
    for(let i=0;i<p.length;i+=16)hist[Math.min(p[i],p[i+1],p[i+2])]++;
    let count=0,total=hist.reduce((a,b)=>a+b,0);
    for(let v=0;v<256;v++){count+=hist[v];if(count>=total*.02){haze=v;break;}}
  }
  for(let i=0;i<n;i++){
    const j=i*4;if(!p[j+3])continue;
    let r=p[j],g=p[j+1],b=p[j+2];
    if(basic){
      r*=1+.24*warm;b*=1-.24*warm;
      const l0=.2126*r+.7152*g+.0722*b;
      r=128+((l0+(r-l0)*saturation)*gain-128)*contrast;
      g=128+((l0+(g-l0)*saturation)*gain-128)*contrast;
      b=128+((l0+(b-l0)*saturation)*gain-128)*contrast;
    }
    if(tint){r*=1+.12*tint;g*=1-.16*tint;b*=1+.12*tint;}
    if(dehaze){
      const k=dehaze>0?dehaze*haze*.9:dehaze*40;
      const scale=255/Math.max(1,255-k);
      r=(r-k)*scale;g=(g-k)*scale;b=(b-k)*scale;
      const l1=.2126*r+.7152*g+.0722*b,boost=1+dehaze*.25;
      r=l1+(r-l1)*boost;g=l1+(g-l1)*boost;b=l1+(b-l1)*boost;
    }
    if(hi||sh||wh||bl){
      const l=Math.max(0,Math.min(1,(.2126*r+.7152*g+.0722*b)/255));
      const shadowW=(1-l)**2,highW=l*l,blackW=(1-l)**4,whiteW=l**4;
      const delta=96*(sh*shadowW*(sh>0?1:.8)+hi*highW*(hi>0?.7:1))+70*(wh*whiteW+bl*blackW);
      r+=delta;g+=delta;b+=delta;
    }
    if(lum){
      const base=.2126*r+.7152*g+.0722*b,mid=1-Math.abs(base/127.5-1);
      let d=0;
      if(fine)d+=sharpen*1.6*(lum[i]-fine[i]);
      if(coarse)d+=clarity*.9*mid*(lum[i]-coarse[i]);
      r+=d;g+=d;b+=d;
    }
    if(vib){
      const max=Math.max(r,g,b),min=Math.min(r,g,b),sat=max>0?(max-min)/max:0;
      const amt=vib*(vib>0?(1-sat)**1.4*1.1:1);
      const l2=.2126*r+.7152*g+.0722*b;
      r=l2+(r-l2)*(1+amt);g=l2+(g-l2)*(1+amt);b=l2+(b-l2)*(1+amt);
    }
    if(hsl){
      let [H,S,L]=rgbToHsl(Math.max(0,Math.min(255,r))/255,Math.max(0,Math.min(255,g))/255,Math.max(0,Math.min(255,b))/255);
      if(S>.02){
        let dh=0,ds=0,dl=0;
        for(const [center,v] of hsl){
          let dist=Math.abs(H-center);if(dist>180)dist=360-dist;
          const wgt=Math.max(0,1-dist/38);if(!wgt)continue;
          const ww=wgt*wgt*(3-2*wgt);
          dh+=(v.h||0)*ww*.3;ds+=(v.s||0)*ww/100;dl+=(v.l||0)*ww/100;
        }
        const presence=Math.min(1,S*3);
        H=(H+dh*presence+360)%360;
        S=Math.max(0,Math.min(1,S*(1+ds)));
        L=Math.max(0,Math.min(1,L+dl*.35*presence*4*L*(1-L)));
        [r,g,b]=hslToRgb(H,S,L).map(v=>v*255);
      }
    }
    p[j]=r;p[j+1]=g;p[j+2]=b;
  }
  ctx.putImageData(frame,0,0);
}
// Auto tone: stretch the luminance range and neutralize a color cast.
export function autoTone(ctx,w,h){
  const d=ctx.getImageData(0,0,w,h).data,hist=new Uint32Array(256);
  let rs=0,gs=0,bs=0,count=0;
  for(let i=0;i<d.length;i+=16){
    if(!d[i+3])continue;
    const l=Math.round(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2]);hist[l]++;
    rs+=d[i];gs+=d[i+1];bs+=d[i+2];count++;
  }
  if(!count)return null;
  const pct=q=>{let c=0;for(let v=0;v<256;v++){c+=hist[v];if(c>=count*q)return v;}return 255;};
  const low=pct(.01),mid=pct(.5),high=pct(.99);
  const span=Math.max(40,high-low);
  const contrast=Math.round(Math.max(-30,Math.min(45,65*Math.log2(235/span))));
  const light=Math.round(Math.max(-40,Math.min(40,65*Math.log2(118/Math.max(20,mid)))*.6));
  const warmth=(bs-rs)/count;
  const temp=Math.round(Math.max(-35,Math.min(35,warmth/255*100*1.4)));
  return {light,contrast,temp,highlights:high>245?-25:0,shadows:low<12?20:0,vibrance:15};
}
