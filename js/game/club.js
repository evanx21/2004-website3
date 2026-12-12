// The user's club between matches: fitness, injuries, the team sheet,
// tactics and the matchday checklist. All of it lives in the save:
//   save.squadState = { "Bukayo Saka": { fitness: 84, out: 0, grow: 12, plus: 1 }, ... }
//                     (out = matchdays left injured; missing = fresh and fit;
//                      grow = growth points, plus = rating points gained)
//   save.xi         = 11 names in slot order, or [] to let the game pick
//   save.tactics    = { formation, mentality, pressing, tempo }
//   save.prep       = { md, xi, tactics } - what you've done for matchday md

import { pickEleven, benchFor, shortName } from './squad.js';
import { getSquad } from '../data.js';
import { DEFAULT_TACTICS, tacticEffect } from './tactics.js';
import { has } from './boardroom.js';

const MATCH_COST = 24; // fitness a player loses over 90 minutes
const LOWEST = 30;
// Recovery between matches happens day by day on the calendar (calendar.js).

export function condition(save) {
  return (name) => ({
    fitness: save.squadState?.[name]?.fitness ?? 100,
    out: save.squadState?.[name]?.out ?? 0,
    plus: save.squadState?.[name]?.plus ?? 0,
  });
}

// ---------- growth ----------
// Training (calendar.js) and minutes on the pitch earn growth points. Enough
// of them and the player's rating goes up by one. Better players need more,
// and nobody gains more than MAX_PLUS in total.
const MAX_PLUS = 4;
const needed = (rating) => 24 + Math.max(0, rating - 75) * 2;

// Returns { from, to } when the player goes up a point, else null.
export function addGrowth(save, name, points) {
  const state = (save.squadState ??= {});
  const s = (state[name] ??= { fitness: 100, out: 0 });
  const player = getSquad(save.clubId).find((p) => p.name === name);
  if (!player || (s.plus ?? 0) >= MAX_PLUS) return null;
  s.grow = (s.grow ?? 0) + points;
  const from = player.rating + (s.plus ?? 0);
  if (s.grow < needed(from)) return null;
  s.grow = 0;
  s.plus = (s.plus ?? 0) + 1;
  return { from, to: from + 1 };
}

export function tacticsOf(save) {
  return { ...DEFAULT_TACTICS, ...save.tactics };
}

// Today's eleven: the saved team sheet, with injured or missing players
// replaced by the best one available.
export function userEleven(save) {
  return pickEleven(save.clubId, tacticsOf(save).formation, condition(save), save.xi ?? []);
}

export function userBench(save, eleven = userEleven(save)) {
  return benchFor(save.clubId, eleven, condition(save));
}

// A new formation: keep the same eleven where possible, each in the new
// slot that suits him best. Returns the new team sheet (names in slot order).
export function reslot(save, formation) {
  const current = new Set(userEleven(save).map((p) => p.name));
  return pickEleven(save.clubId, formation, condition(save), [], current).map((p) => p.name);
}

// Players who are injured, and players who are tired, right now.
export function squadNews(save) {
  const state = Object.entries(save.squadState ?? {});
  return {
    injured: state.filter(([, s]) => s.out > 0).map(([name, s]) => ({ name, out: s.out })),
    tired: state.filter(([, s]) => s.out === 0 && s.fitness < 75).map(([name, s]) => ({ name, fitness: s.fitness })),
  };
}

// ---------- matchday checklist ----------

export function prep(save) {
  const md = save.season.played;
  return save.prep?.md === md ? save.prep : { md, xi: false, tactics: false };
}

export function markPrep(save, step) {
  save.prep = { ...prep(save), [step]: true };
}

// ---------- after the final whistle ----------

// result.played[side] = [{ name, minutes }], result.injuries[side] = [{ name, weeks }]
// Returns news lines (players who grew from playing).
export function afterMatch(save, result, side) {
  const state = save.squadState ?? {};
  const get = (name) => (state[name] ??= { fitness: 100, out: 0 });

  // anyone already injured is a matchday closer to coming back (and with a
  // medical centre, one in three a week closer still)
  const medical = has(save, 'medical');
  for (const s of Object.values(state)) {
    if (s.out > 0) s.out -= 1;
    if (medical && s.out > 0 && Math.random() < 0.35) s.out -= 1;
  }

  const extra = tacticEffect(tacticsOf(save)).tire;
  save.squadState = state;
  const lines = [];
  for (const { name, minutes } of result.played[side]) {
    const s = get(name);
    const cost = (MATCH_COST + extra + (Math.random() * 6 - 3)) * (minutes / 90);
    s.fitness = Math.max(LOWEST, Math.round(s.fitness - cost));
    // playing is the best training: up to 4 growth points for 90 minutes
    const up = addGrowth(save, name, Math.round((minutes / 90) * 4));
    if (up) lines.push(`${shortName(name)} is improving: ${up.from} ▶ ${up.to}.`);
  }

  for (const { name, weeks } of result.injuries[side]) get(name).out = weeks;
  return lines;
}
