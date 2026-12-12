// The saved game: one JSON object in localStorage.
//   { version: 3, clubId, colour, season, lastMatch,
//     squadState, xi, tactics, prep, board, morale, sacked, week, seen, cal,
//     moves, contracts, wages, boardroom, familiar, room }
// season is described in game/season.js; squadState, xi, tactics and prep in
// game/club.js; board, morale and sacked in game/board.js; week and seen in
// game/events.js; cal (the week's days and training) in game/calendar.js;
// moves in data.js; contracts and wages in game/contracts.js; boardroom in game/boardroom.js; familiar and room in game/dressing.js. lastMatch is the user's latest result
// ({ md, home, away, hg, ag, scorers, injuries }), kept for the press room.

import { newSeason } from './game/season.js';
import { DEFAULT_TACTICS } from './game/tactics.js';
import { START_CONFIDENCE, START_MORALE } from './game/board.js';
import { setMoves } from './data.js';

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
  setMoves(save?.moves); // who has left and joined (data.js)
  return save;
}

// A new job (or a new season at the same club): fresh legs, empty table.
// carry = { confidence, morale, moves, contracts, wages, cal, boardroom, familiar } from last
// season at the same club.
export function newGame(clubId, colour, seasonNumber = 1, tactics = DEFAULT_TACTICS, carry = {}) {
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
    board: { confidence: carry.confidence ?? START_CONFIDENCE },
    morale: carry.morale ?? START_MORALE,
    sacked: null,
    week: null,
    seen: [],
    moves: carry.moves ?? [],
    contracts: carry.contracts ?? null,
    wages: carry.wages ?? null,
    cal: carry.cal ?? null,
    boardroom: carry.boardroom ?? null,
    familiar: carry.familiar ?? { [tactics.formation]: 60 }, // game/dressing.js
    room: null,
  };
}

export function writeSave(save) {
  setMoves(save?.moves);
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    // private browsing with storage blocked: the game works until you close the tab
  }
}

// The title screen (P100 with the logo and CONTINUE). SAVE & EXIT turns it
// on; CONTINUE or taking a new job turns it off. Kept apart from the save,
// so it survives closing the page.
const TITLE = 'ttfc-title';

export function atTitle() {
  try {
    return localStorage.getItem(TITLE) === '1';
  } catch {
    return false;
  }
}

export function showTitle(on) {
  try {
    if (on) localStorage.setItem(TITLE, '1');
    else localStorage.removeItem(TITLE);
  } catch {
    // storage blocked: the office just stays on screen
  }
}
