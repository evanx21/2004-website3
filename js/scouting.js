// P200 always starts a new career. Capture the board's opening demands
// before loadSave() applies an existing career's moves and promotions.
import { everyClubId, getSquad, divisionOf, allPlayerNames } from './data.js';
import { clubRank, target } from './game/board.js';

const reports = new Map();
const album = new Map();

export function prepareScouting() {
  // An original card keeps its number after a transfer or departure.
  [...allPlayerNames()].sort().forEach((name, i) => album.set(name, i + 1));
  for (const id of everyClubId()) {
    const rank = clubRank(id) + 1;
    const size = divisionOf(id).length;
    const player = [...getSquad(id)].sort((a, b) => b.rating - a.rating)[0];
    // A guide to squad strength within THIS division, not a gameplay setting.
    const difficulty = rank <= 6 ? 'Easy' : rank <= 14 ? 'Medium' : 'Hard';
    reports.set(id, { rank, size, player, difficulty, goal: target(id) });
  }
}

export const scoutingReport = (id) => reports.get(id);
export const albumNumber = (name) => String(album.get(name) ?? 'YTH').padStart(3, '0');
