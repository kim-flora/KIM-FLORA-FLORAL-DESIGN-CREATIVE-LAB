// Copies of backup snapshots this browser has already uploaded or downloaded,
// kept so opening the Studio does not download them again (several MB each).
// Not user data: entries are rebuilt from the online backup when missing.
const DB = 'kim-flora-sync-cache', STORE = 'snapshots';
const done = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
function open() {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
  return done(r);
}
async function use(mode, action) {
  const db = await open();
  try {
    const tx = db.transaction(STORE, mode);
    const result = await action(tx.objectStore(STORE));
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error); });
    return result;
  } finally { db.close(); }
}
const valid = id => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id);
export async function cachedSnapshot(id) {
  if (!valid(id)) return null;
  try { return (await use('readonly', store => done(store.get(id)))) ?? null; } catch { return null; }
}
export async function rememberSnapshot(id, snapshot) {
  if (!valid(id) || !snapshot) return;
  try { await use('readwrite', store => done(store.put(snapshot, id))); } catch {}
}
// Keep only the snapshots the next sync can need: this browser's checkpoint and the shared head.
export async function keepSnapshots(ids) {
  const keep = new Set(ids.filter(valid));
  try {
    await use('readwrite', async store => {
      for (const key of await done(store.getAllKeys())) if (!keep.has(key)) store.delete(key);
    });
  } catch {}
}
