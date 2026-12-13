// The match engine, one minute at a time.
//
//   const match = createMatch(homeId, awayId, options);
//   stepMatch(match);            // plays the next minute, returns its events
//   substitute / changeTactics / teamTalk(match, side, ...)  // the manager
//   matchResult(match)           // once match.done
//
// The match is a plain JSON object, so P302 can save it after every minute
// and carry on after a page refresh. playMatch() runs a whole match at once
// for the other games of the matchday.
//
// How a minute works:
//   1. Each side's strength = average rating of the players on the pitch.
//      Ratings drop as players tire during the game (energy), so fresh subs help.
//   2. The strength gap turns into expected goals (xG), multiplied by tactics
//      (tactics.js), a recent team talk, and red cards.
//   3. Each side gets a small chance to score (xG / 90), a bigger chance of a
//      near miss, a small chance of a card and of an injury.
//   4. Who scores is a weighted random pick: forwards most, keepers never.
//
// options.home / options.away (all optional):
//   { eleven, bench, tactics, manual, style, boost }
//   manual = the user makes the subs
//   style  = how this club plays (scout.js); the other side's tactics can
//            hit or miss its weak spot
//   boost  = multiplies this side's xG (the user's morale and this week's
//            news, see board.js and events.js)
//   travel = energy lost on the way to an away game (game/home.js)
//   familiar = { formation: 0-100 } how well they know each shape, and
//   room = { own, opp } a lost dressing room (both game/dressing.js; the
//   user's side only)
// options.weather: the matchday weather report (game/weather.js). It changes
// the goals and tiredness for everyone, and punishes some tactics.
// options.homeEdge: how many rating points the home side is worth extra
// (default HOME_EDGE; 0 in a derby). options.derby: the derby's name, or
// null. options.venue: the stadium. options.intro: extra lines for the feed
// after the kick-off line.

import { bestEleven, benchFor, shortName, onTheDay } from './squad.js';
import { tacticEffect } from './tactics.js';
import { matchup, coachLine } from './scout.js';
import { goalFactor, drainFactor, weatherEdge } from './weather.js';
import { HOME_EDGE } from './home.js';
import { familiarEffect } from './dressing.js';

const GOALS = 1.3; // each side's expected goals when evenly matched
const MINUTES = 90;
const MAX_SUBS = 5;
const TALK_LENGTH = 15;   // minutes a team talk lasts
const TALK_GAP = 20;      // minutes before the next one
// After a chance the game settles for a minute, and after a goal there is a
// kick-off. QUIET_BOOST makes up for those quiet minutes in the goal rate.
const QUIET_BOOST = 1.25;

// ---------- setting up ----------

export function createMatch(homeId, awayId, options = {}) {
  const clock = matchClock();
  const match = {
    homeId,
    awayId,
    clock,   // "1" ... "45+2", "HT", "46" ... "90+4", "FT"
    t: 0,    // the next step of the clock to play
    done: false,
    quietUntil: -1,
    score: { home: 0, away: 0 },
    possession: { home: 0, away: 0 },
    events: [], // { t, minute, side, type, text, player }
    sides: {
      home: newSide(homeId, options.home),
      away: newSide(awayId, options.away),
    },
    weather: options.weather ?? null,
    goalFactor: goalFactor(options.weather),
    drain: drainFactor(options.weather),
    homeEdge: options.homeEdge ?? HOME_EDGE,
    derby: options.derby ?? null,
  };
  // "Kick-off at Old Trafford: drizzle, 10°C."
  const w = options.weather;
  const where = options.venue ? ` at ${options.venue}` : w ? ` in ${w.place}` : '';
  addEvent(match, 0, null, 'info', `Kick-off${where}${w ? `: ${w.sky.toLowerCase()}, ${w.temp}°C.` : '!'}`);
  for (const line of options.intro ?? []) addEvent(match, 0, null, 'info', line);
  return match;
}

// A player on the pitch carries his energy for this match (starts at his
// fitness). A bench player carries his fitness.
function newSide(clubId, o = {}) {
  const tired = o.travel ?? 0;
  const eleven = (o.eleven ?? bestEleven(clubId)).map((p) => ({ ...p, energy: (p.fitness ?? 100) - tired }));
  const bench = (o.bench ?? benchFor(clubId, eleven)).map((p) => ({ ...p, fitness: p.fitness ?? 100 }));
  return {
    eleven,
    bench,
    tactics: o.tactics ?? null,
    manual: Boolean(o.manual),
    style: o.style ?? null,
    boost: o.boost ?? 1,
    sharp: o.sharp ?? { att: 0, def: 0 }, // the week's training (calendar.js)
    familiar: o.familiar ?? null,
    room: o.room ?? { own: 1, opp: 1 },
    booked: [],
    sentOff: [],
    subsUsed: 0,
    fouls: 0,
    minutes: {},
    positions: Object.fromEntries([...eleven, ...bench].map((p) => [p.name, p.pos])), // for stats.js
    scorers: [],
    injuries: [],
    talk: null, // { until, own, opp, calm }
    lastTalk: -99,
  };
}

const other = (side) => (side === 'home' ? 'away' : 'home');
const onPitch = (s) => s.eleven.filter((p) => !s.sentOff.includes(p.name));

// how good a player is right now: today's rating minus what he has run off
const liveRating = (p) => p.rating - Math.max(0, (p.fitness ?? 100) - p.energy) * 0.2;
const average = (s) => {
  const list = onPitch(s);
  return list.reduce((sum, p) => sum + liveRating(p), 0) / list.length;
};

// ---------- expected goals right now ----------

// Goals each side would expect from the ratings alone. Every rating point of
// difference is worth about 5% more (or fewer) goals, and the home side
// counts as `edge` points better (game/home.js). The board uses this too,
// to judge your results against what the squad should manage.
export function baseGoals(homeRating, awayRating, edge = HOME_EDGE) {
  const diff = homeRating + edge - awayRating;
  return {
    home: clamp(GOALS * Math.exp(diff * 0.05), 0.25, 3.5),
    away: clamp(GOALS * Math.exp(-diff * 0.05), 0.25, 3.5),
  };
}

export function expectedGoals(match, side) {
  const us = match.sides[side];
  const them = match.sides[other(side)];
  const base = baseGoals(average(match.sides.home), average(match.sides.away), match.homeEdge ?? HOME_EDGE)[side];

  const ours = tacticEffect(us.tactics ?? undefined);
  const theirs = tacticEffect(them.tactics ?? undefined);
  const talk = (s, key) => (s.talk && match.t <= s.talk.until ? s.talk[key] : 1);
  // your tactics against their style, and theirs against yours
  const edge = matchup(us.tactics, them.style).own * matchup(them.tactics, us.style).opp;

  // sharpness from the week's training: ours up front, theirs at the back
  const sharp = (1 + (us.sharp?.att ?? 0)) * (1 - (them.sharp?.def ?? 0));
  // how well each side knows the shape it is in now, and whether the
  // players are still playing for their manager (dressing.js)
  const head = (s, key) => (s.familiar ? familiarEffect(s.familiar[s.tactics?.formation] ?? 30)[key] : 1) * (s.room?.[key] ?? 1);

  return base * ours.own * theirs.opp * edge * (us.boost ?? 1) * sharp * weatherEdge(us.tactics, match.weather) *
    head(us, 'own') * head(them, 'opp') *
    talk(us, 'own') * talk(them, 'opp') *
    0.7 ** us.sentOff.length * 1.15 ** them.sentOff.length *
    match.goalFactor;
}

// ---------- one minute ----------

export function stepMatch(match) {
  if (match.done) return [];
  const t = match.t;
  const minute = match.clock[t];
  const before = match.events.length;

  if (minute === 'HT') {
    const first = (side) => match.events.filter((e) => e.type === 'goal' && e.side === side).length;
    addEvent(match, t, null, 'info', `Half-time: ${first('home')}-${first('away')}.`);
    // the user's assistant has a word about the other side's style
    for (const side of ['home', 'away']) {
      const us = match.sides[side];
      const line = us.manual && coachLine(us.tactics, match.sides[other(side)].style);
      if (line) addEvent(match, t, side, 'coach', line);
    }
  } else if (minute === 'FT') {
    addEvent(match, t, null, 'info', `Full-time: ${match.score.home}-${match.score.away}.`);
    match.done = true;
  } else {
    for (const side of ['home', 'away']) playMinute(match, side, t);
  }

  match.t += 1;
  return match.events.slice(before);
}

function playMinute(match, side, t) {
  const us = match.sides[side];
  const them = match.sides[other(side)];
  const minute = match.clock[t];

  // everyone on the pitch plays the minute and gets a little more tired
  const extra = tacticEffect(us.tactics ?? undefined).tire;
  for (const p of onPitch(us)) {
    us.minutes[p.name] = (us.minutes[p.name] ?? 0) + 1;
    const drain = (p.pos === 'GK' ? 0.08 : 0.24) * (1 + extra / 24) * (match.drain ?? 1);
    p.energy = Math.max(20, p.energy - drain);
  }

  const perMinute = (expectedGoals(match, side) * QUIET_BOOST) / MINUTES;
  const quiet = t <= match.quietUntil;

  if (!quiet && Math.random() < perMinute) {
    match.quietUntil = t + 2;
    match.score[side] += 1;
    const scorer = pick(onPitch(us), (p) => SCORE_WEIGHT[p.pos] * Math.max(1, p.rating - 60));
    const helper = Math.random() < 0.75
      ? pick(onPitch(us).filter((p) => p !== scorer), (p) => ASSIST_WEIGHT[p.pos])
      : null;
    const assist = helper ? ` Assist: ${shortName(helper.name)}.` : '';
    addEvent(match, t, side, 'goal',
      `${fill(GOAL_LINES, { p: shortName(scorer.name) })} ${match.score.home}-${match.score.away}.${assist}`,
      shortName(scorer.name));
    us.scorers.push({ name: scorer.name, minute, assist: helper?.name ?? null });
  } else if (!quiet && Math.random() < perMinute * 4) {
    match.quietUntil = t + 1;
    const shooter = pick(onPitch(us), (p) => (p.pos === 'GK' ? 0 : SCORE_WEIGHT[p.pos] + 0.5));
    const chance = CHANCE_LINES[Math.floor(Math.random() * CHANCE_LINES.length)];
    addEvent(match, t, side, 'chance', formatLine(chance, {
      p: shortName(shooter.name),
      gk: shortName(onPitch(them).find((p) => p.pos === 'GK')?.name ?? them.eleven[0].name),
    }));
    match.events.at(-1).saved = chance.includes('{gk}');
  }

  injuries(match, side, t);
  cards(match, side, t);
  if (!us.manual) computerSubs(match, side, t);
}

// per match: about 1 in 60 when fresh, 1 in 20 for a player who is out on his feet
function injuries(match, side, t) {
  const us = match.sides[side];
  for (const p of onPitch(us)) {
    const risk = (0.016 + Math.max(0, 72 - p.energy) * 0.002) / MINUTES;
    if (Math.random() >= risk) continue;
    us.injuries.push({ name: p.name, weeks: 1 + Math.floor(Math.random() * 3) });
    // the bench player who would do best in that position comes on
    const sub = us.subsUsed < MAX_SUBS ? bestFor(us, p.pos) : null;
    if (sub) {
      swap(match, t, side, p, sub, 'injury');
    } else {
      addEvent(match, t, side, 'injury', `${shortName(p.name)} is hurt but plays on.`);
    }
    return; // one injury a minute is plenty
  }
}

function cards(match, side, t) {
  const us = match.sides[side];
  const calm = us.talk && t <= us.talk.until && us.talk.calm;
  // derbies are fiercer: half as many cards again
  // Use the same draw for ordinary fouls and their rarer, cardable subset.
  // This leaves the card probabilities and all later draws unchanged.
  const incident = Math.random();
  const intensity = (calm ? 0.5 : 1) * (match.derby ? 1.5 : 1);
  if (incident < 0.115 * intensity) us.fouls = (us.fouls ?? 0) + 1;
  if (incident >= 0.018 * intensity) return;

  const fouler = pick(onPitch(us), (p) => FOUL_WEIGHT[p.pos]);
  const second = us.booked.includes(fouler.name);
  // a booked player usually gets away with a warning
  if (second && Math.random() < 0.7) return;
  if (second || Math.random() < 0.025) {
    us.sentOff.push(fouler.name);
    addEvent(match, t, side, 'red', second
      ? `Second yellow! ${shortName(fouler.name)} is off.`
      : `RED CARD! ${shortName(fouler.name)} is sent off.`);
  } else {
    us.booked.push(fouler.name);
    addEvent(match, t, side, 'yellow', fill(YELLOW_LINES, { p: shortName(fouler.name) }));
  }
}

// The computer's manager: up to three changes between 58' and 85',
// taking off whoever looks most tired.
function computerSubs(match, side, t) {
  const us = match.sides[side];
  const n = parseInt(match.clock[t], 10);
  if (match.clock[t].includes('+') || n < 58 || n > 85 || us.subsUsed >= 3) return;
  if (Math.random() >= 0.06) return;
  const tired = onPitch(us).filter((p) => p.pos !== 'GK').sort((a, b) => a.energy - b.energy)[0];
  const sub = tired && bestFor(us, tired.pos);
  if (!sub) return;
  swap(match, t, side, tired, sub);
}

// ---------- the manager's touchline ----------

// The minute a change happens: the last one played.
const now = (match) => Math.max(0, match.t - 1);

export function subsLeft(match, side) {
  return MAX_SUBS - match.sides[side].subsUsed;
}

export function substitute(match, side, offName, onName) {
  const us = match.sides[side];
  const off = onPitch(us).find((p) => p.name === offName);
  const on = us.bench.find((p) => p.name === onName);
  if (!off || !on || us.subsUsed >= MAX_SUBS || match.done) return false;
  swap(match, now(match), side, off, on);
  return true;
}

export function changeTactics(match, side, tactics) {
  match.sides[side].tactics = { ...tactics };
}

export const TALKS = {
  encourage: { label: 'ENCOURAGE', says: 'Keep believing, lads!', note: 'A lift. Works best when behind.' },
  demand: { label: 'DEMAND MORE', says: 'That is not good enough!', note: 'Big lift or heads drop. Risky.' },
  calm: { label: 'STAY CALM', says: 'Keep your shape. No silly fouls.', note: 'Harder to score against you.' },
  praise: { label: 'PRAISE', says: 'Brilliant work. More of the same!', note: 'Keeps a winning team going.' },
};

// When can the next talk happen? Returns minutes to wait (0 = now).
export function talkWait(match, side) {
  return Math.max(0, match.sides[side].lastTalk + TALK_GAP - match.t);
}

// What a talk does depends on the score: shouting at a winning team is odd,
// praising a losing one is odder.
export function teamTalk(match, side, kind) {
  const us = match.sides[side];
  if (talkWait(match, side) > 0 || match.done || !TALKS[kind]) return null;
  const lead = match.score[side] - match.score[other(side)];
  let effect;
  let reaction;

  if (kind === 'encourage') {
    effect = { own: lead < 0 ? 1.15 : 1.07, opp: 1 };
    reaction = 'The players respond.';
  } else if (kind === 'demand') {
    const works = Math.random() < (lead <= 0 ? 0.65 : 0.35);
    effect = works ? { own: 1.22, opp: 1.03 } : { own: 0.9, opp: 1.05 };
    reaction = works ? 'They look fired up!' : 'Heads drop. That backfired.';
  } else if (kind === 'calm') {
    effect = { own: 0.95, opp: lead > 0 ? 0.85 : 0.92, calm: true };
    reaction = 'The team settles down.';
  } else {
    const works = lead > 0;
    effect = works ? { own: 1.06, opp: 0.95 } : { own: 1, opp: 1 };
    reaction = works ? 'Smiles all round.' : 'The players look confused.';
  }

  us.talk = { until: match.t + TALK_LENGTH, ...effect };
  us.lastTalk = match.t;
  addEvent(match, now(match), side, 'talk', `Manager: "${TALKS[kind].says}" ${reaction}`);
  return reaction;
}

// ---------- results ----------

export function matchResult(match) {
  const side = (key) => match.sides[key];
  const played = (s) => Object.entries(s.minutes).map(([name, minutes]) => ({ name, pos: s.positions?.[name] ?? 'MF', minutes: Math.min(90, minutes) }));
  return {
    hg: match.score.home,
    ag: match.score.away,
    clock: match.clock,
    events: match.events,
    scorers: { home: side('home').scorers, away: side('away').scorers },
    // who played and for how long, and who got hurt (for fitness in club.js)
    played: { home: played(side('home')), away: played(side('away')) },
    injuries: { home: side('home').injuries, away: side('away').injuries },
  };
}

// A whole match in one go (the other games of the matchday, and tests).
export function playMatch(homeId, awayId, options = {}) {
  const match = createMatch(homeId, awayId, options);
  while (!match.done) stepMatch(match);
  return matchResult(match);
}

// ---------- helpers ----------

function addEvent(match, t, side, type, text, player = null, details = {}) {
  match.events.push({ t, minute: match.clock[t], side, type, text, player, ...details });
}

// the bench player who would do best in a position (keepers for keepers)
function bestFor(us, pos) {
  const fits = us.bench.filter((p) => (p.pos === 'GK') === (pos === 'GK'));
  return fits.sort((a, b) => enter(b, pos).rating - enter(a, pos).rating)[0] ?? null;
}

// a bench player walking on: today's rating in that position, full energy
function enter(benchPlayer, pos) {
  const fitness = benchPlayer.fitness ?? 100;
  return { ...onTheDay(benchPlayer, pos, () => ({ fitness, out: 0 })), energy: fitness };
}

function swap(match, t, side, off, benchPlayer, type = 'sub') {
  const us = match.sides[side];
  const i = us.eleven.indexOf(off);
  us.eleven[i] = enter(benchPlayer, off.pos);
  us.bench = us.bench.filter((p) => p !== benchPlayer);
  us.subsUsed += 1;

  // Keep both names for the fourth official's board, independent of the commentary.
  const text = type === 'injury'
    ? `${shortName(off.name)} limps off injured. ${shortName(benchPlayer.name)} comes on.`
    : `Change: ${shortName(benchPlayer.name)} on for ${shortName(off.name)}.`;
  addEvent(match, t, side, type, text, null, { off: off.name, on: benchPlayer.name });
}

// "1" ... "45", "45+1" ... stoppage, "HT", "46" ... "90", "90+1" ..., "FT"
function matchClock() {
  const clock = [];
  for (let m = 1; m <= 45; m++) clock.push(String(m));
  const firstAdded = 1 + Math.floor(Math.random() * 3);   // 1-3 minutes
  for (let m = 1; m <= firstAdded; m++) clock.push(`45+${m}`);
  clock.push('HT');
  for (let m = 46; m <= 90; m++) clock.push(String(m));
  const secondAdded = 2 + Math.floor(Math.random() * 4);  // 2-5 minutes
  for (let m = 1; m <= secondAdded; m++) clock.push(`90+${m}`);
  clock.push('FT');
  return clock;
}

// who is likely to do what, by position
const SCORE_WEIGHT = { GK: 0, DF: 1, MF: 3, FW: 6 };
const ASSIST_WEIGHT = { GK: 0.2, DF: 1.5, MF: 4, FW: 3 };
const FOUL_WEIGHT = { GK: 0.2, DF: 4, MF: 3, FW: 1 };

const GOAL_LINES = [
  'GOAL! {p} fires it in!',
  'GOAL! {p} heads home!',
  'GOAL! {p} slots it in!',
  'GOAL! {p} from close range!',
  'GOAL! {p} curls one in!',
];
const CHANCE_LINES = [
  '{p} shoots just wide.',
  '{gk} saves from {p}.',
  '{p} hits the post!',
  '{p} heads over the bar.',
  '{p} is denied by {gk}.',
  '{p} drags it wide.',
];
const YELLOW_LINES = [
  'Yellow card for {p}.',
  '{p} goes into the book.',
  '{p} booked for a late one.',
];

// weighted random choice: weightOf(item) says how likely each item is
function pick(items, weightOf) {
  const weights = items.map(weightOf);
  let roll = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll < 0) return items[i];
  }
  return items.at(-1);
}

function fill(lines, values) {
  const line = lines[Math.floor(Math.random() * lines.length)];
  return formatLine(line, values);
}

function formatLine(line, values) {
  // "Vini Jr." at the end of a sentence would give "Jr.."
  return line.replace(/\{(\w+)\}/g, (_, key) => values[key]).replace(/\.\./g, '.');
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
