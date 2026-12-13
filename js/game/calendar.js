// The week between matchdays (P110), Monday to Sunday with the match on
// Saturday. It lives in the save:
//   save.cal = { md, day, plan, att, def, log }
//     md   - the matchday this week leads up to (season.played)
//     day  - today, 0 = Monday ... 5 = Saturday (match day)
//     plan - the training session for Monday to Friday (keys of SESSIONS)
//     att, def - sharpness built up in training this week (points)
//     log  - what happened: [{ day, text, type }], newest last
// CONTINUE jumps to the next key day: Monday (plan the week), Wednesday
// (this week's news), Friday (team and tactics) and Saturday (the match).
// Each day it skips over is trained (or rested), which moves fitness,
// sharpness, growth and, now and then, puts someone on the treatment table.
// Sunday is the rest day after the match (endOfWeek, at full time).

import { getSquad } from '../data.js';
import { userFixture } from './season.js';
import { addGrowth } from './club.js';
import { thisWeek } from './events.js';
import { shortName } from './squad.js';
import { has } from './boardroom.js';
import { learn } from './dressing.js';

export const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const MATCH_DAY = 5;
const KEY_DAYS = [0, 2, 4, MATCH_DAY];

// One training session for the whole squad.
//   fit  - fitness on top of the normal day's recovery
//   att, def - sharpness points for Saturday (1 point = 1% more goals for
//              us / fewer for them, up to SHARP_CAP)
//   grow - growth points for every fit player (see club.js addGrowth)
//   risk - chance that someone picks up a knock
export const SESSIONS = {
  rest: { code: 'REST', name: 'Rest day', fit: 1, att: 0, def: 0, grow: 0, risk: 0, blurb: 'Feet up. Legs recover.' },
  light: { code: 'LITE', name: 'Light session', fit: -1, att: 1, def: 1, grow: 1, risk: 0.01, blurb: 'Walk through the shape.' },
  attack: { code: 'ATT', name: 'Attacking drills', fit: -3, att: 4, def: 0, grow: 2, risk: 0.04, blurb: 'Finishing and runs. Tiring.' },
  defend: { code: 'DEF', name: 'Defending drills', fit: -3, att: 0, def: 4, grow: 2, risk: 0.04, blurb: 'Shape and tackling. Tiring.' },
  fitness: { code: 'FIT', name: 'Fitness work', fit: -4, att: 0, def: 0, grow: 4, risk: 0.03, blurb: 'Hard running. Players grow.' },
  // learn the formation you play (familiarity, dressing.js)
  tactics: { code: 'TAC', name: 'Tactics drills', fit: -1, att: 1, def: 1, grow: 0, risk: 0.01, fam: 5, blurb: 'Drill the shape you play.' },
};
export const SESSION_ORDER = ['rest', 'light', 'attack', 'defend', 'fitness', 'tactics'];

// Each player's own training load, on top of the squad's plan (set on his
// page, P130). It stays until you change it.
//   save.loads = { "Pedri": "rest", "Fermín": "extra" }  (normal = not listed)
//   rest  - sits out every session: a rest day's fitness, no growth, and he
//           can't get hurt in training
//   extra - stays on after every session: 2 more fitness a day, 2 more
//           growth, and twice as likely to be the one who picks up a knock
export const LOADS = {
  rest: { code: 'REST', label: 'Rest', note: 'Rests: +fitness, no growth, no knocks.' },
  normal: { code: 'NORMAL', label: 'Normal', note: 'Trains with the squad.' },
  extra: { code: 'EXTRA', label: 'Extra', note: 'Extra: -fitness, +growth, 2x knocks.' },
};
export const LOAD_ORDER = ['rest', 'normal', 'extra'];
const EXTRA_FIT = -2;
const EXTRA_GROW = 2;

export const loadOf = (save, name) => save.loads?.[name] ?? 'normal';

export function setLoad(save, name, load) {
  save.loads ??= {};
  if (load === 'normal' || !LOADS[load]) delete save.loads[name];
  else save.loads[name] = load;
}

// one player's day: the session, changed by his own load
function dayFor(session, load) {
  if (load === 'rest') return { fit: SESSIONS.rest.fit, grow: 0, knock: 0 };
  if (load === 'extra') return { fit: session.fit + EXTRA_FIT, grow: session.grow + EXTRA_GROW, knock: 2 };
  return { fit: session.fit, grow: session.grow, knock: 1 };
}
const DEFAULT_PLAN = ['light', 'attack', 'rest', 'defend', 'light'];
export const SHARP_CAP = 8;

// What a day of normal life gives back: 12% of what's missing, so tired
// players recover faster. With the default plan a player who starts every
// week settles around 71 on matchday (as before the calendar), a week of
// rest brings him to ~89, and a week of hard drills grinds him to ~57.
// A new gym (boardroom.js) makes it 15%.
const dayRecovery = (fitness, save) => (100 - fitness) * (has(save, 'gym') ? 0.15 : 0.12);
const LOWEST = 30;

// This week, made (or moved on to the new matchday) when first asked for.
export function calendar(save) {
  const md = save.season.played;
  if (save.cal?.md !== md) {
    save.cal = { md, day: 0, plan: save.cal?.plan ?? [...DEFAULT_PLAN], att: 0, def: 0, log: save.cal?.next ?? [] };
  }
  return save.cal;
}

// The session planned for a day (Saturday and Sunday have none).
export const sessionOn = (cal, day) => (day < MATCH_DAY ? SESSIONS[cal.plan[day]] : null);

// A day can be changed until it has been trained: today and later.
export const canChange = (cal, day) => day >= cal.day && day < MATCH_DAY;

export function cycleSession(save, day) {
  const cal = calendar(save);
  if (!canChange(cal, day)) return;
  const i = SESSION_ORDER.indexOf(cal.plan[day]);
  cal.plan[day] = SESSION_ORDER[(i + 1) % SESSION_ORDER.length];
  cal.planned = true;
}

export function nextKeyDay(cal) {
  return KEY_DAYS.find((d) => d > cal.day) ?? null;
}

// Why CONTINUE can't move on yet (or null if it can).
export function blocker(save) {
  const cal = calendar(save);
  if (cal.day === MATCH_DAY) return 'match';
  if (cal.day === 2 && thisWeek(save)?.choice === null) return 'news';
  return null;
}

// Train every day from today up to the next key day, then move to it.
export function advance(save) {
  const cal = calendar(save);
  if (blocker(save)) return;
  const to = nextKeyDay(cal);
  for (let day = cal.day; day < to; day++) train(save, day);
  cal.day = to;
}

function train(save, day) {
  const cal = save.cal;
  const session = sessionOn(cal, day);
  const state = (save.squadState ??= {});
  const squad = getSquad(save.clubId);
  const get = (name) => (state[name] ??= { fitness: 100, out: 0 });

  for (const p of squad) {
    const s = get(p.name);
    const mine = dayFor(session, loadOf(save, p.name));
    s.fitness = clamp(Math.round(s.fitness + dayRecovery(s.fitness, save) + mine.fit), LOWEST, 100);
    if (s.out === 0 && mine.grow) {
      const up = addGrowth(save, p.name, mine.grow);
      if (up) log(cal, day, `${shortName(p.name)} is improving: ${up.from} ▶ ${up.to}.`, 'good');
    }
  }
  cal.att += session.att;
  cal.def += session.def;
  if (session.fam) learn(save, save.tactics?.formation ?? '4-3-3', session.fam);

  // a knock in training: more likely for tired legs (half as likely with
  // a medical centre). Resting players are safe; extra work doubles the odds.
  if (Math.random() < session.risk * (has(save, 'medical') ? 0.5 : 1)) {
    const fit = squad.filter((p) => get(p.name).out === 0 && loadOf(save, p.name) !== 'rest');
    const weights = fit.map((p) => (130 - get(p.name).fitness) * dayFor(session, loadOf(save, p.name)).knock);
    let pick = Math.random() * weights.reduce((a, b) => a + b, 0);
    const victim = fit.find((_, i) => (pick -= weights[i]) < 0) ?? fit[0];
    if (victim) {
      const weeks = Math.random() < 0.25 ? 2 : 1;
      get(victim.name).out = weeks;
      log(cal, day, `${shortName(victim.name)} hurt in training: out ${weeks} week${weeks > 1 ? 's' : ''}.`, 'bad');
    }
  }
}

function log(cal, day, text, type) {
  cal.log = [...cal.log, { day, text, type }].slice(-6);
}

// Saturday's edge from the week's training, as fractions (0.04 = 4%).
export function sharpness(save) {
  const cal = calendar(save);
  return { att: Math.min(SHARP_CAP, cal.att) / 100, def: Math.min(SHARP_CAP, cal.def) / 100 };
}

// What the rest of the plan would do, without the luck: sharpness and the
// average fitness of the eleven by Saturday.
export function forecast(save, eleven) {
  const cal = calendar(save);
  let att = cal.att;
  let def = cal.def;
  let risk = 0;
  const fitness = eleven.map((p) => p.fitness ?? 100);
  for (let day = cal.day; day < MATCH_DAY; day++) {
    const session = sessionOn(cal, day);
    att += session.att;
    def += session.def;
    risk = 1 - (1 - risk) * (1 - session.risk);
    fitness.forEach((f, i) => {
      const mine = dayFor(session, loadOf(save, eleven[i].name));
      fitness[i] = clamp(f + dayRecovery(f, save) + mine.fit, LOWEST, 100);
    });
  }
  const avg = fitness.reduce((a, b) => a + b, 0) / Math.max(1, fitness.length);
  return {
    att: Math.min(SHARP_CAP, att),
    def: Math.min(SHARP_CAP, def),
    fitness: Math.round(avg),
    risk: risk < 0.06 ? 'LOW' : risk < 0.13 ? 'MEDIUM' : 'HIGH',
  };
}

// Full time: Sunday is a rest day, and the next week starts on Monday with
// the same plan. Anything worth saying (growth) is kept for next week's log.
export function endOfWeek(save, lines = []) {
  const state = (save.squadState ??= {});
  for (const s of Object.values(state)) {
    s.fitness = clamp(Math.round(s.fitness + dayRecovery(s.fitness, save) + SESSIONS.rest.fit), LOWEST, 100);
  }
  const plan = save.cal?.plan ?? [...DEFAULT_PLAN];
  save.cal = { md: -1, day: 0, plan, att: 0, def: 0, log: [], next: lines.map((text) => ({ day: 6, text, type: 'good' })) };
}

// The user's fixture this week (for the calendar strip)
export function weekFixture(save) {
  return userFixture(save.season, save.clubId);
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
