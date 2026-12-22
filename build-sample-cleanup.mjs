// Lets sample-cleanup.js remove the shipped sample data from the Studio state once
// a verified copy is in IndexedDB. Each part is removed only if the in-memory state
// still holds exactly what was copied, so an edit made meanwhile is never lost.
export function addSampleCleanup(script) {
  const anchor = "    window.addEventListener('studio:load-saved-palette', event => {";
  if (!script.includes(anchor)) throw Error('Missing saved palette listener');
  return script.replace(anchor, () => `    window.addEventListener('studio:remove-sample-data', event => {
      const {found, copy} = event.detail;
      const kept = JSON.parse(copy);
      const previous = state;
      const next = {...state};
      const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const removeIds = new Set(found.inventory.filter(id => sameJson(state.inventory.find(item => item.id === id), kept.inventory.find(item => item.id === id))));
      if (removeIds.size) next.inventory = state.inventory.filter(item => !removeIds.has(item.id));
      if (found.recipe && sameJson(state.recipe, kept.recipe)) next.recipe = structuredClone(DEFAULT_STATE.recipe);
      if (found.client && state.projectClient === kept.projectClient) next.projectClient = '';
      if (found.brief && state.projectBrief === kept.projectBrief) next.projectBrief = '';
      const boardIds = new Set(found.board.filter(id => sameJson(state.moodboardItems.find(item => item.id === id), kept.moodboardItems.find(item => item.id === id))));
      if (boardIds.size) next.moodboardItems = state.moodboardItems.filter(item => !boardIds.has(item.id));
      state = next;
      try { persist(); } catch { state = previous; return; }
      renderInventory(); renderRecipe(); renderProjectsArchive(); renderMoodboard();
    });
` + anchor);
}
