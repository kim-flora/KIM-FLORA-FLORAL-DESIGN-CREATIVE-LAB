// Browser storage for the Studio (localStorage) holds about 5 MB per site. Images
// kept by the retired "Moodboard nghiên cứu" panel fill most of it, and no tool
// reads them any more. Move them, unchanged, into IndexedDB, which is also part
// of the online backup. The images stay in localStorage until the copy is
// written and read back identical.
const STUDIO_KEY = 'kim_flora_lab_v1';
const DB = 'kim-flora-archive', STORE = 'legacy';

const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
function open() {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
  return request(r);
}
async function digest(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

async function relieve() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STUDIO_KEY) ?? 'null'); } catch { return; }
  const board = saved?.designMoodboard;
  if (!board || !Array.isArray(board.images) || !board.images.length) return;
  const archivedJson = JSON.stringify(board);
  // Content-addressed key: a later, different copy never replaces an earlier one.
  const archiveKey = 'designMoodboard:' + await digest(archivedJson);
  const db = await open();
  try {
    const record = {source: STUDIO_KEY + '.designMoodboard', archivedAt: new Date().toISOString(), json: archivedJson};
    const tx = db.transaction(STORE, 'readwrite');
    const existing = await request(tx.objectStore(STORE).get(archiveKey));
    if (existing?.json !== archivedJson) tx.objectStore(STORE).put(record, archiveKey);
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error); });
    const check = await request(db.transaction(STORE).objectStore(STORE).get(archiveKey));
    if (check?.json !== archivedJson) return;
  } finally { db.close(); }
  const detail = {archivedJson, archiveKey, done: false};
  window.dispatchEvent(new CustomEvent('studio:archive-legacy-moodboard', {detail}));
}

window.addEventListener('studio:ready', () => { relieve().catch(() => {}); }, {once: true});
