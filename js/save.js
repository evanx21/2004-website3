// The saved game: one JSON object in localStorage.
//   { version: 3, clubId, colour, season, lastMatch,
//     squadState, xi, tactics, prep, board, morale, sacked, week, seen, cal,
//     moves, contracts, wages, boardroom, familiar, room, divisions, other }
// season is described in game/season.js; squadState, xi, tactics and prep in
// game/club.js; board, morale and sacked in game/board.js; week and seen in
// game/events.js; cal (the week's days and training) in game/calendar.js;
// moves in data.js; contracts and wages in game/contracts.js; boardroom in game/boardroom.js; familiar and room in game/dressing.js. lastMatch is the user's latest result
// ({ md, home, away, hg, ag, scorers, injuries }), kept for the press room.
// divisions = which clubs are in the Super League and the Second Division
// this season (data.js); other = the season of the division you are not in,
// played a round at a time beside yours (game/season.js).

import { newSeason, playRound, MATCHDAYS } from './game/season.js';
import { DEFAULT_TACTICS } from './game/tactics.js';
import { START_CONFIDENCE, START_MORALE } from './game/board.js';
import { setMoves, setDivisions, startingDivisions, tierOf, allClubIds, secondClubIds } from './data.js';

const KEY = 'ttfc-save';

export function loadSave() {
  let save = null;
  try {
    save = JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
  setDivisions(save?.divisions); // before anything asks who plays where
  // older saves: a Stage 2 save only had the club, a Stage 3 save had no
  // squad or tactics yet
  if (save?.clubId && (!save.season || !save.tactics)) {
    save = { ...newGame(save.clubId, save.colour), ...save, version: 3 };
    writeSave(save);
  }
  // a save from when a season was 12 matchdays: keep what's been played and
  // fill the rest of the 38 from a new fixture list (not during a match)
  if (save?.season && !save.live && save.season.rounds.length < MATCHDAYS) {
    const fresh = newSeason(save.season.number, save.clubId).rounds;
    save.season.rounds = [...save.season.rounds.slice(0, save.season.played), ...fresh.slice(save.season.played)];
    writeSave(save);
  }
  // a save from before the Second Division: the clubs.json line-up, and the
  // other division caught up to the same matchday
  if (save?.season && (!save.divisions || (!save.divisions.second?.length && secondClubIds().length))) {
    save.divisions = save.divisions?.super?.length
      ? { super: save.divisions.super, second: secondClubIds() } // filled in by data.js
      : startingDivisions();
    save.other = otherSeason(save.season.number, save.clubId);
    for (let md = 0; save.other && md < save.season.played; md++) playRound(save.other);
    writeSave(save);
  }
  setMoves(save?.moves); // who has left and joined (data.js)
  return save;
}

// the season of the division the club is not in (null if there is none)
function otherSeason(number, clubId) {
  const ids = tierOf(clubId) === 2 ? allClubIds() : secondClubIds();
  return ids.length >= 4 ? newSeason(number, null, ids) : null;
}

// Only the manager's desk changes on a mid-season appointment (game/jobs.js).
// Keep club defaults separate from drawing a fresh season's fixtures.
export function clubState(clubId, colour, tactics = DEFAULT_TACTICS, carry = {}) {
  return {
    version: 3,
    clubId,
    colour,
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

// New career, or the summer after the final matchday.
export function newGame(clubId, colour, seasonNumber = 1, tactics = DEFAULT_TACTICS, carry = {}) {
  const divisions = carry.divisions ?? startingDivisions();
  setDivisions(divisions); // so the fixtures are for the club's own division
  return {
    ...clubState(clubId, colour, tactics, carry),
    divisions,
    season: newSeason(seasonNumber, clubId),
    other: otherSeason(seasonNumber, clubId),
  };
}

export function writeSave(save, explicit = false) {
  setDivisions(save?.divisions);
  setMoves(save?.moves);
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
    if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent('ttfc:save',
      { detail: { live: !!save.live, explicit } }));
    return true;
  } catch {
    if (typeof document !== 'undefined') document.dispatchEvent(new Event('ttfc:save-error'));
    return false;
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
