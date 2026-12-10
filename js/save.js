// The saved game: one JSON object in localStorage.
// Stage 2 only stores the club; the season gets added later.

const KEY = 'ttfc-save';

export function loadSave() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private browsing with storage blocked: the game works until you close the tab
  }
}
