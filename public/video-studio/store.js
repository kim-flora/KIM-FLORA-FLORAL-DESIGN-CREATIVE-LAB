// Local storage for Video Studio: its own IndexedDB database, separate from every
// existing Creative Lab store. Media files are kept as Blobs (never base64).
// v2 (07/12): adds the 'masks' store for subject cut-outs; existing stores are left untouched.
const DB='kim-flora-video-studio', VERSION=2;
let dbp;
function db(){
  dbp??=new Promise((res,rej)=>{
    const r=indexedDB.open(DB,VERSION);
    r.onupgradeneeded=()=>{ const d=r.result;
      if(!d.objectStoreNames.contains('projects')) d.createObjectStore('projects',{keyPath:'id'});
      if(!d.objectStoreNames.contains('media')) d.createObjectStore('media',{keyPath:'id'});
      if(!d.objectStoreNames.contains('presets')) d.createObjectStore('presets',{keyPath:'id'});
      if(!d.objectStoreNames.contains('masks')) d.createObjectStore('masks',{keyPath:'id'});
    };
    // Let a newer tab upgrade the database instead of being blocked by this one.
    r.onsuccess=()=>{ const d=r.result; d.onversionchange=()=>{ d.close(); dbp=null; }; res(d); }; r.onerror=()=>rej(r.error); r.onblocked=()=>rej(Error('Hãy đóng các tab Creative Lab khác rồi mở lại Video Studio.'));
  });
  return dbp;
}
function tx(store,mode,fn){
  return db().then(d=>new Promise((res,rej)=>{
    const t=d.transaction(store,mode), s=t.objectStore(store); let out;
    Promise.resolve(fn(s,v=>out=v)).catch(rej);
    t.oncomplete=()=>res(out); t.onerror=()=>rej(t.error||Error('Lỗi lưu dữ liệu')); t.onabort=()=>rej(t.error||Error('Lưu bị hủy (có thể do hết dung lượng).'));
  }));
}
const req=r=>new Promise((res,rej)=>{ r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); });

export const listProjects=()=>tx('projects','readonly',async(s,set)=>set((await req(s.getAll())).sort((a,b)=>b.updated.localeCompare(a.updated))));
export const getProject=id=>tx('projects','readonly',async(s,set)=>set(await req(s.get(id))));
// Optimistic concurrency: the stored rev must equal the rev this edit started from.
export function saveProject(project, baseRev){
  return tx('projects','readwrite',async(s,set)=>{
    const cur=await req(s.get(project.id));
    if(cur&&baseRev!==undefined&&cur.rev!==baseRev){ const e=Error('Dự án đã được sửa ở tab khác.'); e.conflict=cur; throw e; }
    const next={...project, rev:(cur?.rev||0)+1, updated:new Date().toISOString()};
    s.put(next); set(next);
  });
}
export const deleteProject=id=>tx('projects','readwrite',s=>{ s.delete(id); });

export const putMedia=rec=>tx('media','readwrite',s=>{ s.put(rec); });
export const getMedia=id=>tx('media','readonly',async(s,set)=>set(await req(s.get(id))));
// Removes media no project references any more.
export async function pruneMedia(){
  const projects=await listProjects(), used=new Set(projects.flatMap(p=>p.mediaIds||[]));
  await tx('media','readwrite',async s=>{ for(const k of await req(s.getAllKeys())) if(!used.has(k)) s.delete(k); });
  // Subject cut-outs belong to a media file (record id = media id).
  return tx('masks','readwrite',async s=>{ for(const k of await req(s.getAllKeys())) if(!used.has(k)) s.delete(k); });
}
export const getMask=id=>tx('masks','readonly',async(s,set)=>set(await req(s.get(id))));
export const putMask=rec=>tx('masks','readwrite',s=>{ s.put(rec); });
export const deleteMask=id=>tx('masks','readwrite',s=>{ s.delete(id); });
export const listPresets=()=>tx('presets','readonly',async(s,set)=>set(await req(s.getAll())));
export const putPreset=p=>tx('presets','readwrite',s=>{ s.put(p); });
export const deletePreset=id=>tx('presets','readwrite',s=>{ s.delete(id); });

export async function storageInfo(){
  try{ const e=await navigator.storage.estimate(); return {used:e.usage||0, quota:e.quota||0, persisted:await navigator.storage.persisted?.()}; }catch{ return null; }
}
export async function requestPersist(){ try{ return await navigator.storage.persist?.(); }catch{ return false; } }
