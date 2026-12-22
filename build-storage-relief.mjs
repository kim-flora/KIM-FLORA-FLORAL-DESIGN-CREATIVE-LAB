// Lets storage-relief.js clear legacy moodboard images from the Studio state,
// after it has stored and verified a copy in IndexedDB. The listener runs inside
// the Studio script so the in-memory state and its saved copy stay in step.
export function addStorageRelief(script) {
  const anchor = "    window.addEventListener('studio:load-saved-palette', event => {";
  if (!script.includes(anchor)) throw Error('Missing saved palette listener');
  return script.replace(anchor, () => `    window.addEventListener('studio:archive-legacy-moodboard', event => {
      const request = event.detail;
      const board = state.designMoodboard;
      if (!board || !Array.isArray(board.images) || !board.images.length) return;
      if (JSON.stringify(board) !== request.archivedJson) return;
      state.designMoodboard = {...board, images: [], archivedImages: request.archiveKey};
      try { persist(); request.done = true; }
      catch { state.designMoodboard = board; }
    });
` + anchor);
}
