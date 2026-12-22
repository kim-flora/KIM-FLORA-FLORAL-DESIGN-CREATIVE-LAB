// Sample data that shipped with the Studio (12 imported flowers, a bridal recipe,
// a sample client and brief, an untouched bouquet template on the Moodboard) was
// saved into every browser as if it were the owner's own. Remove only entries that
// are still exactly the samples. A copy goes to IndexedDB first (kim-flora-archive,
// which the online backup includes) and is read back before anything is removed.
const STUDIO_KEY = 'kim_flora_lab_v1';
const DB = 'kim-flora-archive', STORE = 'legacy';
export const SAMPLE_INVENTORY = [
      { id: 'inv-1', sku: 'FL-ROS-01', name: 'Hoa hồng Juliet (David Austin)', category: 'Hoa chính', unit: 'Cành', cost: 48000, stock: 36, minStock: 12, supplier: 'Dalat Hasfarm' },
      { id: 'inv-2', sku: 'FL-RAN-02', name: 'Mao lương Ranunculus Cam Đất', category: 'Hoa chính', unit: 'Cành', cost: 42000, stock: 24, minStock: 10, supplier: 'Lâm Đồng Flora' },
      { id: 'inv-3', sku: 'FL-DAH-03', name: 'Thược dược Dahlia Đỏ Rượu', category: 'Hoa chính', unit: 'Cành', cost: 55000, stock: 18, minStock: 8, supplier: 'Nhập Hà Lan' },
      { id: 'inv-4', sku: 'FL-ROS-04', name: 'Hồng Kem Dâu Ecuador', category: 'Hoa chính', unit: 'Cành', cost: 38000, stock: 45, minStock: 15, supplier: 'Dalat Hasfarm' },
      { id: 'inv-5', sku: 'FL-SWP-05', name: 'Đậu thơm Sweet Pea Phấn', category: 'Hoa phụ', unit: 'Cành', cost: 32000, stock: 14, minStock: 10, supplier: 'Nhập Nhật' },
      { id: 'inv-6', sku: 'FL-COS-06', name: 'Cúc Bướm Cosmos Trắng', category: 'Hoa phụ', unit: 'Bó (10c)', cost: 65000, stock: 8, minStock: 4, supplier: 'Đà Lạt Farm' },
      { id: 'inv-7', sku: 'FL-AST-07', name: 'Hoa Thanh Liễu / Waxflower', category: 'Hoa phụ', unit: 'Bó', cost: 85000, stock: 6, minStock: 3, supplier: 'Dalat Hasfarm' },
      { id: 'inv-8', sku: 'LF-EUC-08', name: 'Lá Bạc Eucalyptus Xám Xanh', category: 'Lá & Cành', unit: 'Bó', cost: 75000, stock: 12, minStock: 5, supplier: 'Lâm Đồng Flora' },
      { id: 'inv-9', sku: 'LF-FER-09', name: 'Lá Dương Xỉ / Asparagus', category: 'Lá & Cành', unit: 'Bó', cost: 45000, stock: 10, minStock: 4, supplier: 'Chợ Hồ Thị Kỷ' },
      { id: 'inv-10', sku: 'HG-RIB-10', name: 'Ruy băng Lụa Tơ Tằm Terracotta', category: 'Phụ liệu & Bình', unit: 'Cuộn (3m)', cost: 95000, stock: 5, minStock: 3, supplier: 'Kim Silk' },
      { id: 'inv-11', sku: 'HG-VAS-11', name: 'Bình Gốm Matte Ceramic Thấp', category: 'Phụ liệu & Bình', unit: 'Cái', cost: 240000, stock: 4, minStock: 2, supplier: 'Bát Tràng Studio' },
      { id: 'inv-12', sku: 'HG-OAS-12', name: 'Xốp Cắm Hoa Oasis MaxLife', category: 'Phụ liệu & Bình', unit: 'Viên', cost: 22000, stock: 40, minStock: 15, supplier: 'Bao Bì Hoa SG' }
    ];
export const SAMPLE_RECIPE = {name: 'Bó hoa cưới Terracotta Juliet', items: [
  {invId: 'inv-1', qty: 7}, {invId: 'inv-2', qty: 6}, {invId: 'inv-4', qty: 5},
  {invId: 'inv-5', qty: 4}, {invId: 'inv-8', qty: 2}, {invId: 'inv-10', qty: 1}]};
export const SAMPLE_CLIENT = 'Lễ Cưới Minh & Linh';
export const SAMPLE_BRIEF = 'Tông màu đất ấm áp (Terracotta, Kem bơ, Hồng phấn) cân bằng bởi sắc xanh xám Eucalyptus. Bố cục bất đối xứng tự nhiên.';
const BOUQUET_NOTES = ['HOA CHÍNH & HOA PHỤ:\n- Hoa chủ đạo:\n- Hoa phụ:\n- Lá đệm:',
  'GIẤY GÓI, RUY BĂNG & GIÁ:\n- Giấy gói / Tông màu:\n- Ruy băng:\n- Dịp tặng / Ngân sách:'];
const OLD_BOARD = ['CONCEPT: TERRACOTTA GARDEN', 'Điểm nhấn: Hồng Juliet + Ranunculus cam đất.\nLá Eucalyptus tạo độ bay tự do bên trái.'];

const FIELDS = ['id', 'sku', 'name', 'category', 'unit', 'cost', 'stock', 'minStock', 'supplier'];
const sameItem = (a, b) => FIELDS.every(key => a?.[key] === b[key]) &&
  Object.keys(a).every(key => FIELDS.includes(key));
const sameLines = (a, b) => Array.isArray(a) && a.length === b.length &&
  a.every((line, i) => line?.invId === b[i].invId && Number(line.qty) === b[i].qty);

// Ids of untouched template items: the bouquet template (title, colour strip and its
// two blank notes, placed together) and the old built-in "Terracotta Garden" board.
function sampleBoardIds(items) {
  if (!Array.isArray(items)) return [];
  const ids = [];
  for (const title of items) {
    if (title?.type !== 'text' || !String(title.text).startsWith('CONCEPT BÓ HOA · ')) continue;
    const near = (item, dx, dy, dz) => item.x === title.x + dx && item.y === title.y + dy && item.z === title.z + dz;
    const strip = items.find(item => item?.type === 'palette' && near(item, 0, 56, 1));
    const notes = [items.find(item => item?.type === 'note' && item.text === BOUQUET_NOTES[0] && near(item, 0, 164, 2)),
      items.find(item => item?.type === 'note' && item.text === BOUQUET_NOTES[1] && near(item, 258, 164, 3))];
    if (strip && notes.every(Boolean)) ids.push(title.id, strip.id, ...notes.map(note => note.id));
  }
  for (const [index, text] of OLD_BOARD.entries()) {
    const item = items.find(entry => entry?.id === 'mb-' + (index + 1) && entry.text === text);
    if (item) ids.push(item.id);
  }
  return ids;
}

export function findSampleData(saved) {
  if (!saved || typeof saved !== 'object') return null;
  const recipe = saved.recipe?.name === SAMPLE_RECIPE.name && sameLines(saved.recipe.items, SAMPLE_RECIPE.items);
  // An ingredient still used by a recipe or a production record stays.
  const used = new Set();
  const lines = [...(recipe ? [] : saved.recipe?.items ?? []), ...(saved.savedRecipes ?? []).flatMap(r => r?.items ?? r?.recipe?.items ?? [])];
  for (const line of lines) if (line?.invId) used.add(line.invId);
  for (const entry of saved.productionLog ?? []) for (const line of entry?.lines ?? entry?.items ?? []) if (line?.id || line?.invId) used.add(line.id ?? line.invId);
  const inventory = (Array.isArray(saved.inventory) ? saved.inventory : [])
    .filter(item => !used.has(item?.id) && SAMPLE_INVENTORY.some(sample => sameItem(item, sample)))
    .map(item => item.id);
  const found = {
    inventory, recipe,
    client: saved.projectClient === SAMPLE_CLIENT,
    brief: saved.projectBrief === SAMPLE_BRIEF,
    board: sampleBoardIds(saved.moodboardItems)
  };
  return found.inventory.length || found.recipe || found.client || found.brief || found.board.length ? found : null;
}

const request = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
function open() {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
  return request(r);
}

async function clean() {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(STUDIO_KEY) ?? 'null'); } catch { return; }
  const found = findSampleData(saved);
  if (!found) return;
  const copy = JSON.stringify({
    inventory: saved.inventory.filter(item => found.inventory.includes(item.id)),
    recipe: found.recipe ? saved.recipe : undefined,
    projectClient: found.client ? saved.projectClient : undefined,
    projectBrief: found.brief ? saved.projectBrief : undefined,
    moodboardItems: saved.moodboardItems?.filter(item => found.board.includes(item?.id))
  });
  const key = 'sample-data:' + new Date().toISOString();
  const db = await open();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({source: STUDIO_KEY, archivedAt: new Date().toISOString(), json: copy}, key);
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error); });
    const check = await request(db.transaction(STORE).objectStore(STORE).get(key));
    if (check?.json !== copy) return;
  } finally { db.close(); }
  window.dispatchEvent(new CustomEvent('studio:remove-sample-data', {detail: {found, key, copy}}));
}

window.addEventListener('studio:ready', () => { clean().catch(() => {}); }, {once: true});
