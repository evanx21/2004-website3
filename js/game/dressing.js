// The dressing room: what makes a strong squad play badly under a bad
// manager. Two things, both in the save:
//
// 1. Familiarity - how well the players know each formation, 0-100.
//      save.familiar = { "4-3-3": 60, "3-5-2": 30, ... }
//    A new squad knows the formation it starts in (60) and little else (30).
//    Every match played in a formation teaches it (+10); the ones not used
//    fade (-3, never below 20). TACTICS training days (calendar.js) add +5.
//    Change the shape every week and the players never learn any of it:
//      20 -> 12% fewer goals for you and 12% more for them
//      60 -> no change    100 -> 4% better at both ends
//
// 2. The players' heads.
//    Stars (the club's five best) expect to start. Each match one of them
//    is left out (fit, but not in the XI) adds to his bench count
//    (squadState[name].benched); starting him clears it.
//      2 in a row: unhappy, the dressing room loses 2 morale a week
//      4 in a row: he wants out (and a bid for him gets likelier, events.js)
//    Morale below 35 for three matchdays in a row and you have LOST THE
//    DRESSING ROOM: the players stop running for you (12% fewer goals,
//    10% more against) until morale is back to 45.
//      save.room = { low: matchdays in a row below 35, lost: true/false }

import { getSquad } from '../data.js';
import { shortName } from './squad.js';
import { morale, nudge } from './board.js';

export const STARS = 5;
const START_KNOWN = 60;
const UNKNOWN = 30;
const FLOOR = 20;

// ---------- familiarity ----------

export function familiarity(save, formation) {
  return save.familiar?.[formation] ?? (save.familiar ? UNKNOWN : formation === save.tactics?.formation ? START_KNOWN : UNKNOWN);
}

// make the map on first use: the formation in use now is the one they know
// (P330 calls this before changing the shape)
export function known(save) {
  save.familiar ??= { [save.tactics?.formation ?? '4-3-3']: START_KNOWN };
  return save.familiar;
}

export function learn(save, formation, points) {
  const map = known(save);
  map[formation] = Math.min(100, (map[formation] ?? UNKNOWN) + points);
}

// multiplies your xG (own) and theirs (opp)
export function familiarEffect(value) {
  const step = value < 60 ? 0.003 : 0.001;
  const k = (value - 60) * step;
  return { own: 1 + k, opp: 1 - k };
}

// ---------- the players ----------

// the club's five best (growth counts)
export function stars(save) {
  const plus = (name) => save.squadState?.[name]?.plus ?? 0;
  return getSquad(save.clubId)
    .map((p) => ({ name: p.name, rating: p.rating + plus(p.name) }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, STARS)
    .map((p) => p.name)
    // signings you promised a starting role (transfers.js) expect one too
    .concat(getSquad(save.clubId)
      .filter((p) => ['star', 'first'].includes(save.promises?.[p.name]))
      .map((p) => p.name))
    .filter((name, i, all) => all.indexOf(name) === i);
}

export const benched = (save, name) => save.squadState?.[name]?.benched ?? 0;

// stars unhappy about the bench: [{ name, benched, wantsOut }]
export function unhappy(save) {
  return stars(save)
    .map((name) => ({ name, benched: benched(save, name) }))
    .filter((p) => p.benched >= 2)
    .map((p) => ({ ...p, wantsOut: p.benched >= 4 }));
}

export const roomLost = (save) => Boolean(save.room?.lost);

// what a lost dressing room does to a match
export const roomEffect = (save) => (roomLost(save) ? { own: 0.88, opp: 1.1 } : { own: 1, opp: 1 });

// ---------- full time ----------

// After the board's verdict (live.js). started: the names in the XI at
// kick-off; formation: the shape you kicked off in.
// Returns feed lines [{ type, text }].
export function dressingWeek(save, started, formation) {
  const lines = [];

  // the shape: the one played is learned, the rest fade
  const map = known(save);
  for (const key of Object.keys(map)) if (key !== formation) map[key] = Math.max(FLOOR, map[key] - 3);
  learn(save, formation, 10);

  // the stars and the bench
  const xi = new Set(started);
  const state = (save.squadState ??= {});
  for (const name of stars(save)) {
    const s = (state[name] ??= { fitness: 100, out: 0 });
    if (xi.has(name)) {
      s.benched = 0;
    } else if (!(s.out > 0)) {
      s.benched = (s.benched ?? 0) + 1;
      const p = shortName(name);
      if (s.benched === 2) lines.push({ type: 'board', text: `${p} is unhappy: 2 games on the bench.` });
      if (s.benched === 4) {
        nudge(save, { morale: -4 });
        lines.push({ type: 'sacked', text: `${p} demands a transfer! Morale -4.` });
      }
    }
  }
  const sulking = unhappy(save).length;
  if (sulking) nudge(save, { morale: -2 * sulking });

  // the dressing room as a whole
  const room = (save.room ??= { low: 0, lost: false });
  room.low = morale(save) < 35 ? room.low + 1 : 0;
  if (!room.lost && room.low >= 3) {
    room.lost = true;
    nudge(save, { board: -6 });
    lines.push({ type: 'sacked', text: 'You have lost the dressing room! Board -6.' });
  } else if (room.lost && morale(save) >= 45) {
    room.lost = false;
    lines.push({ type: 'board', text: 'The players are back behind you.' });
  } else if (room.lost) {
    lines.push({ type: 'sacked', text: 'The dressing room is still lost.' });
  }
  return lines;
}
