// Face landmarks for "Mắt to" (bigger eyes), detected on the device with MediaPipe
// FaceLandmarker — the same runtime Photo Studio already ships in /selection-ai.
// The model file is fetched at build time; if it is missing the feature reports
// "unavailable" and the editor keeps working without it.
let lm=null, loading=null, state='idle', listeners=new Set();
export const faceState=()=>state;
export function onFaceState(f){ listeners.add(f); return ()=>listeners.delete(f); }
const set=s=>{ state=s; listeners.forEach(f=>{ try{ f(s); }catch{} }); };

function load(){
  if(loading) return loading;
  set('loading');
  loading=(async()=>{
    try{
      const {FaceLandmarker,FilesetResolver}=await import('/selection-ai/vision.mjs');
      const files=await FilesetResolver.forVisionTasks('/selection-ai/wasm');
      const opts=delegate=>({baseOptions:{modelAssetPath:'/selection-ai/face_landmarker.task',delegate},runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.5});
      try{ lm=await FaceLandmarker.createFromOptions(files,opts('GPU')); }catch{ lm=await FaceLandmarker.createFromOptions(files,opts('CPU')); }
      set('ready');
    }catch(e){ console.warn('Face landmarks unavailable',e); set('unavailable'); }
  })();
  return loading;
}

const mid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
// Eyes per face, normalised to the image: {x, y, w} (w = eye width as a share of image width).
function eyesOf(L){
  const eye=(c,i0,i1)=>{ const ctr=L[c]||mid(L[i0],L[i1]); return {x:ctr.x,y:ctr.y,w:Math.hypot(L[i0].x-L[i1].x,L[i0].y-L[i1].y)}; };
  return [eye(468,33,133),eye(473,362,263)];
}

export class Faces {
  constructor(onReady){ this.cache=new Map(); this.onReady=onReady; }
  /** Eyes for one frame, or null when not known yet (detection model loading) or no face. */
  eyes(key,img){
    if(state==='unavailable') return null;
    if(this.cache.has(key)) return this.cache.get(key);
    if(state!=='ready'){ load().then(()=>this.onReady?.()); return null; }
    let out=null;
    try{ const r=lm.detect(img); out=(r.faceLandmarks||[]).map(eyesOf).flat(); if(!out.length) out=null; }catch{ out=null; }
    this.cache.set(key,out); if(this.cache.size>600) this.cache.delete(this.cache.keys().next().value);
    return out;
  }
  /** Load ahead of export so frames are not drawn before the model is ready. */
  async ready(){ if(state==='unavailable') return false; await load(); return state==='ready'; }
}
