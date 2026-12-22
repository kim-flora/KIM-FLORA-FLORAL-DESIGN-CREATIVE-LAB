    // Recolouring the florist's own photo. Each pixel belongs to the source colour it
    // is perceptually closest to (CIE Lab), edited or not, so a dark tabletop stays with
    // the brown it resembles instead of being pulled toward an edited olive. The edit
    // moves hue and chroma by the source→target difference and remaps lightness so
    // shading inside petals and folds is kept, and blends softly at colour borders.
    function recolorLabFromRgb(r,g,b){
      const lin=c=>{c/=255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);};
      const R=lin(r),G=lin(g),B=lin(b);
      const f=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116;
      const fx=f((R*0.4124564+G*0.3575761+B*0.1804375)/0.95047);
      const fy=f(R*0.2126729+G*0.7151522+B*0.0721750);
      const fz=f((R*0.0193339+G*0.1191920+B*0.9503041)/1.08883);
      return [116*fy-16,500*(fx-fy),200*(fy-fz)];
    }
    function recolorRgbFromLab(L,a,b){
      const fy=(L+16)/116,fx=fy+a/500,fz=fy-b/200;
      const inv=t=>{const c=t*t*t;return c>0.008856?c:(t-16/116)/7.787;};
      const X=inv(fx)*0.95047,Y=inv(fy),Z=inv(fz)*1.08883;
      const out=[X*3.2404542-Y*1.5371385-Z*0.4985314,-X*0.9692660+Y*1.8760108+Z*0.0415560,X*0.0556434-Y*0.2040259+Z*1.0572252];
      return out.map(c=>{c=c<=0.0031308?12.92*c:1.055*Math.pow(Math.max(0,c),1/2.4)-0.055;return Math.max(0,Math.min(255,c*255));});
    }
    // sources: [{rgb:[r,g,b], target:[r,g,b] | null}]; radius: the "Phạm vi màu" slider (12–145).
    function recolorPhotoPixels(data,sources,radius){
      const list=sources.map(s=>{
        const lab=recolorLabFromRgb(...s.rgb);
        const edited=s.target&&s.target.some((v,j)=>v!==s.rgb[j]);
        return {lab,target:edited?recolorLabFromRgb(...s.target):null};
      });
      if(!list.some(s=>s.target))return null;
      const limit=radius*0.45;               // ΔE: 5 at the narrowest, 65 at the widest
      const out=new Uint8ClampedArray(data);
      const cache=new Map();
      for(let i=0;i<data.length;i+=4){
        if(data[i+3]===0)continue;
        const key=(data[i]<<16)|(data[i+1]<<8)|data[i+2];
        let rgb=cache.get(key);
        if(rgb===undefined){
          rgb=null;
          const [L,a,b]=recolorLabFromRgb(data[i],data[i+1],data[i+2]);
          let d1=Infinity,d2=Infinity,best=null;
          for(const s of list){
            const d=Math.hypot(L-s.lab[0],a-s.lab[1],b-s.lab[2]);
            if(d<d1){d2=d1;d1=d;best=s;}else if(d<d2)d2=d;
          }
          if(best?.target&&d1<limit){
            const smooth=t=>t*t*(3-2*t);
            const w=smooth(1-d1/limit)*smooth(Math.min(1,(d2-d1)/6));
            if(w>0.004){
              const [sl,sa,sb]=best.lab,[tl,ta,tb]=best.target;
              const dev=L-sl;
              const L2=tl+dev*(dev>0?(100-tl)/Math.max(1,100-sl):tl/Math.max(1,sl));
              const n=recolorRgbFromLab(L2,a+ta-sa,b+tb-sb);
              rgb=[data[i]+(n[0]-data[i])*w,data[i+1]+(n[1]-data[i+1])*w,data[i+2]+(n[2]-data[i+2])*w];
            }
          }
          cache.set(key,rgb);
        }
        if(rgb){out[i]=rgb[0];out[i+1]=rgb[1];out[i+2]=rgb[2];}
      }
      return out;
    }
