// The user's club between matches: fitness, injuries, the team sheet,
// tactics and the matchday checklist. All of it lives in the save:
//   save.squadState = { "Bukayo Saka": { fitness: 84, out: 0 }, ... }
//                     (out = matchdays left injured; missing = fresh and fit)
//   save.xi         = 11 names in slot order, or [] to let the game pick
//   save.tactics    = { formation, mentality, pressing, tempo }
//   save.prep       = { md, xi, tactics } - what you've done for matchday md

import { pickEleven, benchFor } from './squad.js';
import { DEFAULT_TACTICS, tacticEffect } from './tactics.js';

const MATCH_COST = 24; // fitness a player loses over 90 minutes
const LOWEST = 30;

// Fitness back before the next matchday: tired players recover faster, so
// someone who starts every week settles around 71 (about 6 rating points
// down) instead of running to zero, and a week off brings him back to ~88.
const recovery = (fitness) => 8 + (100 - fitness) * 0.3;

export function condition(save) {
  return (name) => ({
    fitness: save.squadState?.[name]?.fitness ?? 100,
    out: save.squadState?.[name]?.out ?? 0,
  });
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
export function afterMatch(save, result, side) {
  const state = save.squadState ?? {};
  const get = (name) => (state[name] ??= { fitness: 100, out: 0 });

  // anyone already injured is a matchday closer to coming back
  for (const s of Object.values(state)) if (s.out > 0) s.out -= 1;

  const extra = tacticEffect(tacticsOf(save)).tire;
  for (const { name, minutes } of result.played[side]) {
    const s = get(name);
    const cost = (MATCH_COST + extra + (Math.random() * 6 - 3)) * (minutes / 90);
    s.fitness = Math.max(LOWEST, Math.round(s.fitness - cost));
  }

  for (const { name, weeks } of result.injuries[side]) get(name).out = weeks;

  // a week of rest for everybody
  for (const s of Object.values(state)) s.fitness = Math.min(100, Math.round(s.fitness + recovery(s.fitness)));

  save.squadState = state;
}
