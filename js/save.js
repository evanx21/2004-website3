// The saved game: one JSON object in localStorage.
//   { version: 3, clubId, colour, season, lastMatch,
//     squadState, xi, tactics, prep }
// season is described in game/season.js; squadState, xi, tactics and prep in
// game/club.js. lastMatch is the user's latest result
// ({ md, home, away, hg, ag, scorers, injuries }), kept for the press room.

import { newSeason } from './game/season.js';
import { DEFAULT_TACTICS } from './game/tactics.js';

const KEY = 'ttfc-save';

export function loadSave() {
  let save = null;
  try {
    save = JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
  // older saves: a Stage 2 save only had the club, a Stage 3 save had no
  // squad or tactics yet
  if (save?.clubId && (!save.season || !save.tactics)) {
    save = { ...newGame(save.clubId, save.colour), ...save, version: 3 };
    writeSave(save);
  }
  return save;
}

// A new job (or a new season at the same club): fresh legs, empty table.
export function newGame(clubId, colour, seasonNumber = 1, tactics = DEFAULT_TACTICS) {
  return {
    version: 3,
    clubId,
    colour,
    season: newSeason(seasonNumber, clubId),
    lastMatch: null,
    squadState: {},
    xi: [],
    tactics: { ...tactics },
    prep: null,
  };
}

export function writeSave(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private browsing with storage blocked: the game works until you close the tab
  }
}
