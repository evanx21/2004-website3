// Promotion and relegation. At the end of a season the bottom three of the
// Super League go down and the top three of the Second Division come up.
// The new line-up goes into the next season's save (save.divisions), so a
// relegated club, yours too, plays the next season in the Second Division.

import { tierOf } from '../data.js';
import { table } from './season.js';

export const MOVE = 3;

// the seasons of both divisions: { super, second } (either may be missing)
function byTier(save) {
  const seasons = { super: null, second: null };
  for (const season of [save.season, save.other]) {
    if (!season) continue;
    const first = season.rounds[0][0].home;
    seasons[tierOf(first) === 2 ? 'second' : 'super'] = season;
  }
  return seasons;
}

// Who goes up and who goes down, from the final tables.
//   { up: [ids], down: [ids] } (empty when there is no Second Division)
export function whoMoves(save) {
  const { super: top, second } = byTier(save);
  if (!top || !second) return { up: [], down: [] };
  return {
    down: table(top, top.rounds.length).slice(-MOVE).map((r) => r.id),
    up: table(second, second.rounds.length).slice(0, MOVE).map((r) => r.id),
  };
}

// Promotion is decided by completed results. Never advance the calendar here.
export function nextDivisions(save) {
  const { super: top, second } = byTier(save);
  if (!top || !second || top.played < top.rounds.length || second.played < second.rounds.length) return save.divisions;
  const { up, down } = whoMoves(save);
  return {
    super: [...save.divisions.super.filter((id) => !down.includes(id)), ...up],
    second: [...save.divisions.second.filter((id) => !up.includes(id)), ...down],
  };
}
