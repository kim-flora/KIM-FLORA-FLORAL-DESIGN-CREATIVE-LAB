// Local storage for Video Studio: its own IndexedDB database, separate from every
// existing Creative Lab store. Media files are kept as Blobs (never base64).
// Never upgrades an existing database, so a Creative Lab tab still running older code can
// never block this one (an upgrade waits until every other tab closes its connection).
// The main database is opened at whatever version it already has (1, or 2 for anyone who
// opened the 07/12 build); its stores are created only when the database is brand new.
// Subject cut-outs live in their own database.
const DB='kim-flora-video-studio', MASK_DB='kim-flora-video-masks';
const MAIN_STORES=['projects','media','presets'];
let dbp, mdbp;
function open(name,stores){
  const p=new Promise((res,rej)=>{
    const r=indexedDB.open(name);
    r.onupgradeneeded=()=>{ const d=r.result; for(const s of stores) if(!d.objectStoreNames.contains(s)) d.createObjectStore(s,{keyPath:'id'}); };
    r.onsuccess=()=>{ const d=r.result; d.onversionchange=()=>{ d.close(); if(name===DB) dbp=null; else mdbp=null; };
      if(stores.some(s=>!d.objectStoreNames.contains(s))){ d.close(); rej(Error('Kho dữ liệu video thiếu phần cần thiết. Hãy tải lại trang.')); return; }
      res(d); };
    r.onerror=()=>rej(r.error||Error('Không mở được kho dữ liệu của trình duyệt.'));
    r.onblocked=()=>{}; // only possible while another tab creates the same new database; open continues when it finishes
  });
  // A failed open must not stick: the next call tries again.
  p.catch(()=>{ if(name===DB&&dbp===p) dbp=null; if(name===MASK_DB&&mdbp===p) mdbp=null; });
  return p;
}
const db=()=>dbp??=open(DB,MAIN_STORES);
const mdb=()=>mdbp??=open(MASK_DB,['masks']);
function tx(store,mode,fn,get=db){
  return get().then(d=>new Promise((res,rej)=>{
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
  return tx('masks','readwrite',async s=>{ for(const k of await req(s.getAllKeys())) if(!used.has(k)) s.delete(k); },mdb).catch(()=>{});
}
export const getMask=id=>tx('masks','readonly',async(s,set)=>set(await req(s.get(id))),mdb);
export const putMask=rec=>tx('masks','readwrite',s=>{ s.put(rec); },mdb);
export const deleteMask=id=>tx('masks','readwrite',s=>{ s.delete(id); },mdb);
export const listPresets=()=>tx('presets','readonly',async(s,set)=>set(await req(s.getAll())));
export const putPreset=p=>tx('presets','readwrite',s=>{ s.put(p); });
export const deletePreset=id=>tx('presets','readwrite',s=>{ s.delete(id); });

export async function storageInfo(){
  try{ const e=await navigator.storage.estimate(); return {used:e.usage||0, quota:e.quota||0, persisted:await navigator.storage.persisted?.()}; }catch{ return null; }
}
export async function requestPersist(){ try{ return await navigator.storage.persist?.(); }catch{ return false; } }
