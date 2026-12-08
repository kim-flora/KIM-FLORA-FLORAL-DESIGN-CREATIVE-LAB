// Video color engine. The tone and color math is a GPU port of
// public/floral-adjust.js (applyAdjustments) so a setting looks the same in
// Photo Studio and Video Studio. Preview and export both render through this
// file; no CSS filter is used for color.
import { hslRanges } from '/floral-adjust.js';

export const toneKeys = ['light','contrast','highlights','shadows','whites','blacks','gamma'];
export const colorKeys = ['temp','tint','vibrance','sat'];
export const detailKeys = ['clarity','sharpen'];
// Frame effects: drawn by the compositor over the graded clip (not in the shader).
export const effectKeys = ['vignette','letterbox'];
// Beauty (0..100): natural skin smoothing, skin brightening, bigger eyes (needs face detection).
export const beautyKeys = ['skinSmooth','skinBright','eyeBig'];
export const sliderKeys = [...toneKeys, ...colorKeys, ...detailKeys, ...effectKeys, ...beautyKeys];
export const sliderLabels = {
  light:'Phơi sáng', contrast:'Tương phản', highlights:'Vùng sáng', shadows:'Vùng tối', whites:'Điểm trắng', blacks:'Điểm đen', gamma:'Gamma',
  temp:'Nhiệt độ màu (−lạnh / +ấm)', tint:'Tint (−xanh lá / +hồng tím)', vibrance:'Độ rực thông minh', sat:'Bão hòa',
  clarity:'Độ trong (clarity)', sharpen:'Độ nét',
  vignette:'Tối góc (vignette)', letterbox:'Viền điện ảnh (khung đen trên/dưới)',
  skinSmooth:'Mịn da', skinBright:'Sáng da', eyeBig:'Mắt to'
};
export { hslRanges };

const linearCurve = () => [[0,0],[255,255]];
export function emptyAdjust(){
  const a = {}; for (const k of sliderKeys) a[k] = 0;
  a.hsl = {}; for (const [key] of hslRanges) a.hsl[key] = {h:0,s:0,l:0};
  a.curves = {master:linearCurve(), r:linearCurve(), g:linearCurve(), b:linearCurve()};
  return a;
}
export const emptyColor = () => ({presetId:null, intensity:100, adj:emptyAdjust()});

// Presets are starting points in the same units as the Photo Studio sliders.
// They never touch geometry, and every value can be refined afterwards.
const P = (id,name,note,v,hsl={}) => ({id,name,note,values:v,hsl});
export const builtInPresets = [
  // Retuned 07/12 at the user's request ("mờ như chụp điện thoại dỏm"): most presets pulled highlights
  // down, which left the white/grey backgrounds of floral shots at ~205 and the image looked hazy and
  // samey. Now every look keeps a real white point (~235-250) and black point, and each has its own character.
  P('douyin-white','Douyin Natural White','Trắng trong, sạch, không ám vàng; màu hoa tươi.',
    {light:8,contrast:10,shadows:6,whites:14,blacks:-8,temp:-6,vibrance:14,clarity:10,sharpen:8,highlights:-6},{orange:{h:0,s:-6,l:4},yellow:{h:0,s:-15,l:0}}),
  P('douyin-dark','Douyin Soft Dark','Nền tối sâu, hoa rực, có chiều sâu.',
    {light:-8,contrast:18,highlights:-4,shadows:-14,whites:18,blacks:-16,temp:-4,vibrance:16,clarity:12,vignette:18},{orange:{h:0,s:0,l:6}}),
  {...P('pastel-airy','Hoa Pastel Douyin','Trong, màu dịu hơi cổ điển, trắng trung tính không ám vàng, bóng hơi lạnh.',
    {light:6,contrast:8,shadows:2,whites:18,temp:-5,vibrance:6,sat:-16,clarity:8,vignette:10},{orange:{h:0,s:-6,l:4},yellow:{h:0,s:-25,l:0},green:{h:0,s:-22,l:-4}}), curves:{master:[[0,24],[50,50],[128,128],[200,210],[255,252]],r:[[0,0],[64,59],[255,255]],g:[[0,2],[64,65],[255,255]],b:[[0,10],[64,71],[192,193],[255,255]]}},
  P('true-color','True Color','Giữ màu thật, chỉ làm trong và rõ hơn.',
    {contrast:8,whites:14,blacks:-6,vibrance:6,clarity:6}),
  P('korean-soft','Korean Soft','Sáng, mềm, nhẹ nhàng mà không xám.',
    {light:12,contrast:-4,shadows:16,whites:16,blacks:4,sat:-6,temp:-4,tint:3,clarity:-4,vibrance:6},{orange:{h:0,s:-4,l:6}}),
  P('clean-product','Clean Product','Nền trắng sạch, sản phẩm nét rõ.',
    {light:8,contrast:12,whites:16,blacks:-8,temp:-6,vibrance:8,clarity:8,sharpen:14}),
  P('fine-art','Fine Art','Trầm, giảm màu, tương phản sâu, tối góc nhẹ.',
    {light:-6,contrast:14,highlights:-6,shadows:-8,whites:8,blacks:-10,sat:-24,temp:2,clarity:14,vignette:16},{green:{h:0,s:-15,l:-4}}),
  P('soft-pastel','Soft Pastel','Rất sáng, màu phấn dịu.',
    {light:14,contrast:-8,whites:18,blacks:10,sat:-20,vibrance:10,tint:5,temp:-3}),
  {...P('cinematic-neutral','Cinematic Neutral','Tương phản điện ảnh, bóng xanh ngọc nhẹ, da ấm.',
    {contrast:16,shadows:-6,whites:12,blacks:-12,sat:-10,vibrance:6,clarity:10,vignette:12},{orange:{h:0,s:4,l:2},blue:{h:0,s:8,l:0}}), curves:{master:[[0,0],[255,255]],r:[[0,0],[64,58],[192,196],[255,255]],g:[[0,0],[64,64],[255,255]],b:[[0,0],[64,72],[192,190],[255,255]]}},
  P('dark-background','Dark Background','Nền tối hẳn, chủ thể nổi bật.',
    {light:-10,contrast:20,shadows:-16,whites:16,blacks:-20,vibrance:14,clarity:12,vignette:24}),
  P('christmas','Christmas','Đỏ và xanh lá đậm, sạch, ấm nhẹ.',
    {contrast:14,whites:14,blacks:-8,temp:4,vibrance:10,clarity:8},{red:{h:0,s:18,l:-2},green:{h:0,s:14,l:-6}}),
  // Cinematic film look, fitted to a CapCut reference grade (brightness 5, contrast 5, clarity 15,
  // shadows -5, temp -5, vignette 10, teal-orange filter 80, Dunkirk filter 60, cinematic frame 30).
  // Fitted on matching before/after frames: darker mids, highlights held back, lower saturation,
  // cyan-green shadows and warm-yellow highlights (split tone in the R/B curves), corner darkening, bars.
  {...P('cine-film','Điện ảnh (Cinematic Film)','Tông phim: trầm, giảm bão hòa, bóng xanh ngọc, sáng ngả vàng, tối góc và viền đen trên/dưới.',
    {light:3,contrast:9,shadows:-17,whites:-53,gamma:-45,temp:9,tint:-12,sat:-40,clarity:10,vignette:38,letterbox:30}),
    curves:{master:[[0,0],[255,255]],r:[[0,0],[64,55],[192,204],[255,255]],g:[[0,0],[255,255]],b:[[0,0],[64,69],[192,183],[255,255]]}},
  P('nail-closeup','Nail Close-up','Cận cảnh nail: sáng, nét bề mặt, da tay đều màu.',
    {light:6,contrast:8,whites:14,blacks:-6,temp:-4,vibrance:8,clarity:10,sharpen:18},{orange:{h:0,s:-6,l:6}})
];

// Effective settings = preset × intensity + user adjustments.
export function effectiveSettings(color, presets = builtInPresets){
  const out = emptyAdjust(), adj = color?.adj || emptyAdjust();
  const preset = presets.find(p => p.id === color?.presetId);
  const k = preset ? Math.max(0, Math.min(100, color.intensity ?? 100)) / 100 : 0;
  for (const key of sliderKeys) out[key] = (preset?.values[key] || 0) * k + (adj[key] || 0);
  for (const [key] of hslRanges) for (const c of ['h','s','l'])
    out.hsl[key][c] = (preset?.hsl?.[key]?.[c] || 0) * k + (adj.hsl?.[key]?.[c] || 0);
  out.curves = adj.curves || out.curves;
  return out;
}
export function isNeutral(s){
  if (sliderKeys.some(k => s[k])) return false;
  if (Object.values(s.hsl).some(v => v.h || v.s || v.l)) return false;
  return Object.values(s.curves).every(isIdentityCurve);
}
export const isIdentityCurve = pts => pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 255 && pts[1][1] === 255;

// Monotone cubic (Fritsch–Carlson) so curves never overshoot between anchors.
export function curveTable(points){
  const pts = [...points].sort((a,b) => a[0]-b[0]);
  const n = pts.length, t = new Float32Array(256);
  if (n < 2) { for (let i=0;i<256;i++) t[i]=i; return t; }
  const xs = pts.map(p=>p[0]), ys = pts.map(p=>p[1]), d = [], m = new Array(n);
  for (let i=0;i<n-1;i++) d.push((ys[i+1]-ys[i]) / Math.max(1e-6, xs[i+1]-xs[i]));
  m[0] = d[0]; m[n-1] = d[n-2];
  for (let i=1;i<n-1;i++) m[i] = d[i-1]*d[i] <= 0 ? 0 : (d[i-1]+d[i])/2;
  for (let i=0;i<n-1;i++) {
    if (!d[i]) { m[i]=m[i+1]=0; continue; }
    const a = m[i]/d[i], b = m[i+1]/d[i], s = a*a+b*b;
    if (s > 9) { const r = 3/Math.sqrt(s); m[i]=r*a*d[i]; m[i+1]=r*b*d[i]; }
  }
  for (let x=0;x<256;x++){
    let y;
    if (x <= xs[0]) y = ys[0]; else if (x >= xs[n-1]) y = ys[n-1];
    else {
      let i = 0; while (x > xs[i+1]) i++;
      const h = xs[i+1]-xs[i], u = (x-xs[i])/h, u2=u*u, u3=u2*u;
      y = (2*u3-3*u2+1)*ys[i] + (u3-2*u2+u)*h*m[i] + (-2*u3+3*u2)*ys[i+1] + (u3-u2)*h*m[i+1];
    }
    t[x] = Math.max(0, Math.min(255, y));
  }
  return t;
}
function lutBytes(curves){
  const master = curveTable(curves.master), ch = [curveTable(curves.r), curveTable(curves.g), curveTable(curves.b)];
  const out = new Uint8Array(256*4);
  for (let i=0;i<256;i++){
    const m = master[i], lo = Math.floor(m), f = m-lo, hi = Math.min(255, lo+1);
    for (let c=0;c<3;c++) out[i*4+c] = Math.round(ch[c][lo]*(1-f) + ch[c][hi]*f);
    out[i*4+3] = 255;
  }
  return out;
}

const VERT = `#version 300 es
in vec2 p; out vec2 o;
void main(){ o = (p*0.5+0.5); gl_Position = vec4(p,0.,1.); }`;

const FRAG = `#version 300 es
precision highp float;
in vec2 o; out vec4 outColor;
uniform sampler2D src; uniform sampler2D lut;
uniform vec2 outSize; uniform vec2 srcSize;
uniform mat3 toSrc;            // output pixel -> source uv (0..1)
uniform vec4 crop;             // x,y,w,h in source uv
uniform float bypass;          // 1 = no grading (before view)
uniform float splitX;          // output x (0..1) left of which grading is off; <0 disables
uniform float gain, contr, satur, warm, tint, hi, sh, wh, bl, vib, clar, sharp, gammaExp;
uniform float basic, useLut, hslOn;
uniform vec3 hslAdj[8]; uniform float hslCenter[8];
uniform float fineR, coarseR;
uniform float smoothAmt, skinBright, skinR;  // beauty: 0..1, 0..1, blur radius in source px
uniform vec4 eyes[4];
uniform float keyOn, keySim, keySmooth, keySpill; uniform vec2 keyCC;   // chroma key (green/blue screen)                        // output px centre (xy), radius px (z), strength (w)

vec4 tap(vec2 uv){ return textureLod(src, crop.xy + clamp(uv,0.,1.)*crop.zw, 0.); }
vec4 tapL(vec2 uv,float l){ return textureLod(src, crop.xy + clamp(uv,0.,1.)*crop.zw, l); }
float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 rgb2hsl(vec3 c){
  float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), l=(mx+mn)*.5, d=mx-mn;
  if(d<=0.) return vec3(0.,0.,l);
  float s=d/(1.-abs(2.*l-1.)), h;
  if(mx==c.r) h=mod((c.g-c.b)/d,6.); else if(mx==c.g) h=(c.b-c.r)/d+2.; else h=(c.r-c.g)/d+4.;
  h*=60.; if(h<0.) h+=360.;
  return vec3(h,s,l);
}
vec3 hsl2rgb(vec3 v){
  float h=v.x,s=v.y,l=v.z,c=(1.-abs(2.*l-1.))*s,x=c*(1.-abs(mod(h/60.,2.)-1.)),m=l-c*.5; vec3 r;
  if(h<60.) r=vec3(c,x,0); else if(h<120.) r=vec3(x,c,0); else if(h<180.) r=vec3(0,c,x);
  else if(h<240.) r=vec3(0,x,c); else if(h<300.) r=vec3(x,0,c); else r=vec3(c,0,x);
  return r+m;
}
// Skin likelihood from YCbCr chroma (works for light to dark skin; also catches peach petals).
float skinMask(vec3 c){
  float y=dot(c,vec3(.299,.587,.114)), cb=.5-.1687*c.r-.3313*c.g+.5*c.b, cr=.5+.5*c.r-.4187*c.g-.0813*c.b;
  return smoothstep(.12,.22,y)*smoothstep(.515,.545,cr)*(1.-smoothstep(.665,.70,cr))*smoothstep(.355,.385,cb)*(1.-smoothstep(.505,.53,cb));
}
vec2 cbcr(vec3 c){ return vec2(.5-.1687*c.r-.3313*c.g+.5*c.b, .5+.5*c.r-.4187*c.g-.0813*c.b); }
// Chroma key: transparent where the source chroma is close to the key colour, soft edge over keySmooth.
float keyAlpha(vec3 c){ return keyOn>.5 ? smoothstep(keySim, keySim+keySmooth, distance(cbcr(c), keyCC)) : 1.; }
void main(){
  vec2 px = vec2(o.x, 1.-o.y) * outSize;
  bool beauty = !(bypass>.5 || (splitX>=0. && o.x<splitX));
  // Bigger eyes: magnify a disc around each eye (strongest at the centre, none at the rim).
  if(beauty) for(int i=0;i<4;i++){ vec4 e=eyes[i]; if(e.z>0.){ vec2 d=px-e.xy; float r=length(d)/e.z; if(r<1.){ float k=e.w*(1.-r*r); px=e.xy+d*(1.-k); } } }
  vec3 q = toSrc * vec3(px, 1.);
  vec2 uv = q.xy;
  if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.){ outColor=vec4(0.); return; }
  vec4 base = tap(uv);
  float ka = keyAlpha(base.rgb);
  if(!beauty){ outColor=vec4(base.rgb,ka); return; }
  if(smoothAmt>0.||skinBright>0.){
    float m=skinMask(base.rgb);
    if(m>0.){
      // Edge-preserving (bilateral) average over two rings: smooths pores and blotches, keeps
      // eyes, lips, hair and outlines. Some fine texture is always kept so skin does not look plastic.
      vec2 t1=skinR/srcSize/crop.zw; vec3 acc=base.rgb; float wsum=1.;
      for(int i=0;i<12;i++){ float a=float(i)*.5236; vec2 d=vec2(cos(a),sin(a));
        for(int j=1;j<=2;j++){ vec3 s=tap(uv+d*t1*float(j)*.5).rgb; vec3 df=s-base.rgb; float w=exp(-dot(df,df)*70.)*(j==1?1.:.7); acc+=s*w; wsum+=w; } }
      vec3 bil=acc/wsum;
      base.rgb=mix(base.rgb,bil,clamp(smoothAmt*m*.85,0.,1.));
      // Brighten skin gently (screen-like lift, more in mid tones than in highlights).
      base.rgb+=skinBright*m*.22*(1.-base.rgb)*base.rgb*2.;
    }
  }
  vec3 c = base.rgb*255.;
  float lum0 = luma(c);
  vec2 tx = 1./srcSize/crop.zw;
  if(basic>.5){
    c.r*=1.+.24*warm; c.b*=1.-.24*warm;
    float l0=luma(c);
    c = 128.+((vec3(l0)+(c-vec3(l0))*satur)*gain-128.)*contr;
  }
  if(tint!=0.){ c*=vec3(1.+.12*tint,1.-.16*tint,1.+.12*tint); }
  if(hi!=0.||sh!=0.||wh!=0.||bl!=0.){
    float l=clamp(luma(c)/255.,0.,1.);
    float shW=(1.-l)*(1.-l), hiW=l*l, blW=pow(1.-l,4.), whW=pow(l,4.);
    float delta=96.*(sh*shW*(sh>0.?1.:.8)+hi*hiW*(hi>0.?.7:1.))+70.*(wh*whW+bl*blW);
    c+=delta;
  }
  if(clar!=0.||sharp!=0.){
    // Gaussian-like 7x7 kernel (the 3-pass box blur of the photo engine at radius 1);
    // the coarse blur samples a prefiltered mip level so wide radii stay smooth.
    float b2=luma(c), mid=1.-abs(b2/127.5-1.), d=0.;
    float K[7]=float[7](1.,3.,6.,7.,6.,3.,1.);
    if(sharp!=0.){
      float s=0.;
      for(int i=0;i<7;i++) for(int j=0;j<7;j++) s+=K[i]*K[j]*luma(tapL(uv+vec2(float(i-3),float(j-3))*tx*fineR,0.).rgb);
      d+=sharp*1.6*(lum0-s/729.*255.);
    }
    if(clar!=0.){
      float s=0., lod=max(0.,log2(coarseR)-.5);
      for(int i=0;i<7;i++) for(int j=0;j<7;j++) s+=K[i]*K[j]*luma(tapL(uv+vec2(float(i-3),float(j-3))*tx*coarseR,lod).rgb);
      d+=clar*.9*mid*(lum0-s/729.*255.);
    }
    c+=d;
  }
  if(vib!=0.){
    float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), s=mx>0.?(mx-mn)/mx:0.;
    float amt=vib*(vib>0.?pow(max(0.,1.-s),1.4)*1.1:1.);
    float l2=luma(c); c=vec3(l2)+(c-vec3(l2))*(1.+amt);
  }
  if(hslOn>.5){
    vec3 v=rgb2hsl(clamp(c,0.,255.)/255.);
    if(v.y>.02){
      float dh=0.,ds=0.,dl=0.;
      for(int i=0;i<8;i++){
        float dist=abs(v.x-hslCenter[i]); if(dist>180.) dist=360.-dist;
        float w=max(0.,1.-dist/38.); if(w<=0.) continue;
        float ww=w*w*(3.-2.*w);
        dh+=hslAdj[i].x*ww*.3; ds+=hslAdj[i].y*ww/100.; dl+=hslAdj[i].z*ww/100.;
      }
      float pres=min(1.,v.y*3.);
      v.x=mod(v.x+dh*pres+360.,360.);
      v.y=clamp(v.y*(1.+ds),0.,1.);
      v.z=clamp(v.z+dl*.35*pres*4.*v.z*(1.-v.z),0.,1.);
      c=hsl2rgb(v)*255.;
    }
  }
  c=clamp(c,0.,255.);
  if(gammaExp!=1.) c=255.*pow(c/255.,vec3(gammaExp));
  if(useLut>.5){
    vec3 f=c/255.*(255./256.)+.5/256.;
    c=vec3(texture(lut,vec2(f.r,.5)).r,texture(lut,vec2(f.g,.5)).g,texture(lut,vec2(f.b,.5)).b)*255.;
  }
  if(keyOn>.5&&keySpill>0.){
    // Spill suppression: pull the key colour's chroma out of edges and reflections, keep brightness.
    vec3 f=c/255.; float y=dot(f,vec3(.299,.587,.114)); vec2 v=cbcr(f)-.5, kd=normalize(keyCC-.5+1e-5);
    float pr=dot(v,kd), w=1.-smoothstep(keySim, keySim+keySmooth+.25, distance(cbcr(base.rgb),keyCC));
    if(pr>0.) v-=kd*pr*keySpill*max(w,.35);
    c=clamp(vec3(y+1.402*v.y, y-.344136*v.x-.714136*v.y, y+1.772*v.x),0.,1.)*255.;
  }
  outColor=vec4(c/255.,ka);
}`;

function hexRgb(h){ const m=/^#?([0-9a-f]{6})$/i.exec(h||''); const n=m?parseInt(m[1],16):0x00b140; return [(n>>16&255)/255,(n>>8&255)/255,(n&255)/255]; }
// Clip/PiP chroma key settings, or null when off.
export const keyOf = o => o?.key?.on ? o.key : null;
export function newKey(){ return {on:true,color:'#00b140',sim:40,smooth:20,spill:50}; }

function compile(gl,type,src){
  const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error('Shader: '+gl.getShaderInfoLog(s));
  return s;
}

// Geometry of a clip inside the output frame.
// fit: 'fit' (contain) | 'fill' (cover); scale multiplies; x,y offset in output fractions;
// rotate 0/90/180/270 plus angle (free degrees); crop {x,y,w,h} in source fractions; flipH/flipV.
export function sourceMatrix(outW,outH,srcW,srcH,geo={}){
  const rot = ((geo.rotate||0)%360+360)%360, swap = rot===90||rot===270;
  const cw = (geo.crop?.w ?? 1)*srcW, ch = (geo.crop?.h ?? 1)*srcH;
  const vw = swap?ch:cw, vh = swap?cw:ch;
  const fit = geo.fit==='fit' ? Math.min(outW/vw,outH/vh) : Math.max(outW/vw,outH/vh);
  const s = fit*(geo.scale||1);
  const dw = vw*s, dh = vh*s;
  const cx = outW/2 + (geo.x||0)*outW, cy = outH/2 + (geo.y||0)*outH;
  // Inverse: output px -> centered -> unrotate -> normalized uv in cropped source.
  // Free angle (keyframes) adds to the 90° steps; framing still follows the 90° steps.
  const a = -(rot+(geo.angle||0))*Math.PI/180, cos=Math.cos(a), sin=Math.sin(a);
  const sx = (geo.flipH?-1:1)/(swap?dh:dw), sy = (geo.flipV?-1:1)/(swap?dw:dh);
  // uv = S * R * (p - c) + 0.5
  const m00=sx*cos, m01=-sx*sin, m10=sy*sin, m11=sy*cos;
  const tx = .5 - (m00*cx + m01*cy), ty = .5 - (m10*cx + m11*cy);
  // column-major mat3 for WebGL
  return new Float32Array([m00,m10,0, m01,m11,0, tx,ty,1]);
}

export class ColorRenderer {
  constructor(){
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl2',{premultipliedAlpha:false,preserveDrawingBuffer:true,alpha:true,antialias:false});
    if(!gl) throw Error('Trình duyệt này chưa hỗ trợ WebGL2, chưa thể chỉnh màu video.');
    this.gl = gl;
    const prog = gl.createProgram();
    gl.attachShader(prog,compile(gl,gl.VERTEX_SHADER,VERT));
    gl.attachShader(prog,compile(gl,gl.FRAGMENT_SHADER,FRAG));
    gl.linkProgram(prog);
    if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
    this.prog = prog; gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog,'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
    this.u = {};
    for(const n of ['keyOn','keySim','keySmooth','keySpill','keyCC','smoothAmt','skinBright','skinR','eyes','src','lut','outSize','srcSize','toSrc','crop','bypass','splitX','gain','contr','satur','warm','tint','hi','sh','wh','bl','vib','clar','sharp','gammaExp','basic','useLut','hslOn','hslAdj','hslCenter','fineR','coarseR'])
      this.u[n] = gl.getUniformLocation(prog,n);
    this.tex = this.texture(); this.lutTex = this.texture();
    gl.uniform1i(this.u.src,0); gl.uniform1i(this.u.lut,1);
    gl.uniform1fv(this.u.hslCenter,new Float32Array(hslRanges.map(r=>r[2])));
    this.lutKey = '';
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  }
  texture(){
    const gl=this.gl, t=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,t);
    for(const [k,v] of [[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D,k,v);
    return t;
  }
  // source: HTMLVideoElement | HTMLImageElement | ImageBitmap | canvas | VideoFrame
  render(source, srcW, srcH, outW, outH, settings, geo={}, view={}, extras={}){
    const gl=this.gl, u=this.u, s=settings;
    if(this.canvas.width!==outW||this.canvas.height!==outH){ this.canvas.width=outW; this.canvas.height=outH; }
    gl.viewport(0,0,outW,outH); gl.clearColor(0,0,0,0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D,this.tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    const curvesOn = !Object.values(s.curves).every(isIdentityCurve);
    if(curvesOn){
      const key = JSON.stringify(s.curves);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,this.lutTex);
      if(key!==this.lutKey){ gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,1,0,gl.RGBA,gl.UNSIGNED_BYTE,lutBytes(s.curves)); this.lutKey=key; }
    }
    gl.uniform2f(u.outSize,outW,outH); gl.uniform2f(u.srcSize,srcW,srcH);
    gl.uniformMatrix3fv(u.toSrc,false,sourceMatrix(outW,outH,srcW,srcH,geo));
    const c=geo.crop||{x:0,y:0,w:1,h:1}; gl.uniform4f(u.crop,c.x,c.y,c.w,c.h);
    { const k=extras.key; gl.uniform1f(u.keyOn,k?1:0);
      if(k){ const [r,g,b]=hexRgb(k.color||'#00b140'); gl.uniform2f(u.keyCC,.5-.1687*r-.3313*g+.5*b,.5+.5*r-.4187*g-.0813*b);
        gl.uniform1f(u.keySim,.02+.28*(k.sim??40)/100); gl.uniform1f(u.keySmooth,.005+.2*(k.smooth??20)/100); gl.uniform1f(u.keySpill,(k.spill??50)/100); } }
    gl.uniform1f(u.bypass,view.bypass?1:0); gl.uniform1f(u.splitX,view.split??-1);
    gl.uniform1f(u.basic,(s.light||s.contrast||s.temp||s.sat)?1:0);
    gl.uniform1f(u.gain,2**((s.light||0)/65)); gl.uniform1f(u.contr,2**((s.contrast||0)/65));
    gl.uniform1f(u.satur,1+(s.sat||0)/100); gl.uniform1f(u.warm,(s.temp||0)/100);
    gl.uniform1f(u.tint,(s.tint||0)/100);
    gl.uniform1f(u.hi,(s.highlights||0)/100); gl.uniform1f(u.sh,(s.shadows||0)/100);
    gl.uniform1f(u.wh,(s.whites||0)/100); gl.uniform1f(u.bl,(s.blacks||0)/100);
    gl.uniform1f(u.vib,(s.vibrance||0)/100); gl.uniform1f(u.clar,(s.clarity||0)/100); gl.uniform1f(u.sharp,(s.sharpen||0)/100);
    gl.uniform1f(u.gammaExp,2**(-(s.gamma||0)/100));
    gl.uniform1f(u.smoothAmt,Math.max(0,(s.skinSmooth||0)/100)); gl.uniform1f(u.skinBright,Math.max(0,(s.skinBright||0)/100));
    { const e=new Float32Array(16); (extras.eyes||[]).slice(0,4).forEach((v,i)=>e.set([v.x,v.y,v.r,v.k],i*4)); gl.uniform4fv(u.eyes,e); }
    // Blur radii follow the photo engine: relative to the source long side.
    const long=Math.max(srcW*c.w,srcH*c.h);
    // A 3-pass box of radius r has sigma ≈ sqrt(r(r+1)); the 7x7 kernel has sigma √2 per step.
    const step=r=>Math.sqrt(r*(r+1))/Math.SQRT2;
    gl.uniform1f(u.skinR,Math.max(2,long/120));
    gl.uniform1f(u.fineR,step(Math.max(1,Math.round(long/1400)))); gl.uniform1f(u.coarseR,step(Math.max(2,Math.round(long/70))));
    if(s.clarity){ gl.activeTexture(gl.TEXTURE0); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); }
    else { gl.activeTexture(gl.TEXTURE0); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); }
    const adj=hslRanges.map(([k])=>s.hsl[k]||{h:0,s:0,l:0});
    gl.uniform1f(u.hslOn,adj.some(v=>v.h||v.s||v.l)?1:0);
    gl.uniform3fv(u.hslAdj,new Float32Array(adj.flatMap(v=>[v.h||0,v.s||0,v.l||0])));
    gl.uniform1f(u.useLut,curvesOn?1:0);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    return this.canvas;
  }
}
