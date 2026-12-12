// The board and the dressing room: two numbers that give every result a
// consequence.
//
//   save.board  = { confidence, delta, verdict }  confidence 0-100
//   save.morale = 0-100                           the players' mood
//   save.sacked = { md, position, why } or null
//
// The board sets a target from how strong the club is, then judges every
// result against what the squad should get from that fixture (expected
// points). Beat the odds and confidence rises; lose games you should win and
// it falls. At 0 you are sacked. At the end of the season the target counts:
// miss it badly and you are out too.
//
// Morale moves with results (and this week's news, events.js) and is worth
// up to 8% more or fewer goals in a match.

import { allClubIds } from '../data.js';
import { bestEleven, rating } from './squad.js';
import { baseGoals } from './engine.js';
import { derby, HOME_EDGE } from './home.js';
import { table, MATCHDAYS, seasonLabel, ordinal } from './season.js';
import { addCareer } from './career.js';

export const START_CONFIDENCE = 60;
export const START_MORALE = 60;

// The target comes from how good the squad really is: its rank among the 20
// best elevens, plus two places of slack (12 games is a short season).
// The strongest squad must finish in the top three; the weakest four just
// have to stay up.
let ranks = null;

export function target(clubId) {
  ranks ??= allClubIds()
    .map((id) => ({ id, r: rating(bestEleven(id)) }))
    .sort((a, b) => b.r - a.r)
    .map((x) => x.id);
  const place = Math.min(17, ranks.indexOf(clubId) + 3);
  if (place >= 17) return { place, short: 'survival', long: 'stay out of the bottom three' };
  return { place, short: `top ${place}`, long: `finish ${ordinal(place)} or better` };
}

export const confidence = (save) => save.board?.confidence ?? START_CONFIDENCE;
export const morale = (save) => save.morale ?? START_MORALE;

// 0 -> 0.92, 50 -> 1.0, 100 -> 1.08 (multiplies your expected goals)
export const moraleBoost = (save) => 0.92 + morale(save) * 0.0016;

export function moraleWord(value) {
  if (value >= 80) return 'Superb';
  if (value >= 60) return 'Good';
  if (value >= 40) return 'Okay';
  if (value >= 20) return 'Low';
  return 'Rock bottom';
}

// Move the two numbers, keeping them in range.
export function nudge(save, { board = 0, morale: mood = 0 } = {}) {
  save.board = { ...save.board, confidence: clamp(confidence(save) + board, 0, 100) };
  save.morale = clamp(morale(save) + mood, 0, 100);
}

// Points a club should expect from a fixture: win/draw chances from the two
// sides' expected goals (Poisson), using each squad's best eleven.
export function expectedPoints(home, away, clubId) {
  const goals = baseGoals(rating(bestEleven(home)), rating(bestEleven(away)), derby(home, away) ? 0 : HOME_EDGE);
  const [mine, theirs] = clubId === home ? [goals.home, goals.away] : [goals.away, goals.home];
  let win = 0;
  let draw = 0;
  for (let a = 0; a <= 8; a++) {
    for (let b = 0; b <= 8; b++) {
      const p = poisson(mine, a) * poisson(theirs, b);
      if (a > b) win += p;
      else if (a === b) draw += p;
    }
  }
  return 3 * win + draw;
}

// After the final whistle (live.js), once the matchday is in the table.
// Returns lines for the match feed: [{ type: 'board' or 'sacked', text }].
export function afterMatchday(save, fixture) {
  const mine = fixture.home === save.clubId;
  const [us, them] = mine ? [fixture.hg, fixture.ag] : [fixture.ag, fixture.hg];
  const points = us > them ? 3 : us === them ? 1 : 0;
  const goal = target(save.clubId);
  const standings = table(save.season);
  const position = standings.findIndex((r) => r.id === save.clubId) + 1;
  const lines = [];

  // the result against the odds, then where you stand against the target
  let delta = Math.round((points - expectedPoints(fixture.home, fixture.away, save.clubId)) * 7);
  if (save.season.played >= 4) {
    if (position > goal.place + 4) delta -= 3;
    else if (position <= goal.place) delta += 2;
  }
  // a derby counts one and a half times, for the board and the dressing room
  const isDerby = Boolean(derby(fixture.home, fixture.away));
  const weight = isDerby ? 1.5 : 1;
  delta = Math.round(delta * weight);
  const verdict = boardVerdict(delta);
  nudge(save, { board: delta, morale: Math.round((points === 3 ? 8 : points === 1 ? 1 : -8) * weight) });
  // morale drifts back towards normal, so one result doesn't decide a season
  save.morale = Math.round(save.morale + (55 - save.morale) * 0.1);
  save.board = { ...save.board, delta, verdict };

  lines.push({ type: 'board', text: `Board ${signed(delta)}: ${verdict}${isDerby ? ' Derby day!' : ''}` });

  // the season is over: did you do what they asked?
  if (save.season.played >= MATCHDAYS) {
    const met = position <= goal.place;
    if (met) nudge(save, { board: 15 });
    const out = !met && (position > goal.place + 4 || confidence(save) < 25);
    save.board.seasonVerdict = met
      ? `Target met: ${goal.short}. New contract!`
      : out ? `Target missed: ${goal.short}. You're out.`
        : `Target missed: ${goal.short}. Last chance.`;
    lines.push({ type: out ? 'sacked' : 'board', text: save.board.seasonVerdict });
    record(save, standings, position, goal, met, out);
    if (out) save.sacked = { md: save.season.played, position, why: 'season' };
  } else if (confidence(save) <= 0) {
    lines.push({ type: 'sacked', text: 'The board has seen enough. You are sacked.' });
    record(save, standings, position, goal, false, true);
    save.sacked = { md: save.season.played, position, why: 'results' };
  } else if (confidence(save) < 25) {
    lines.push({ type: 'board', text: 'One more bad run and you are out.' });
  }
  return lines;
}

function record(save, standings, position, goal, met, sacked) {
  const me = standings[position - 1];
  addCareer({
    clubId: save.clubId,
    season: seasonLabel(save.season),
    place: position,
    pts: me.pts, w: me.w, d: me.d, l: me.l, gf: me.gf, ga: me.ga,
    target: goal.place,
    targetShort: goal.short,
    met,
    sacked,
    md: save.season.played,
  });
}

function boardVerdict(delta) {
  if (delta >= 8) return 'Delighted.';
  if (delta >= 3) return 'Pleased.';
  if (delta > -3) return 'Satisfied.';
  if (delta > -8) return 'Concerned.';
  return 'Furious.';
}

const signed = (n) => (n > 0 ? `+${n}` : String(n));

function poisson(mean, k) {
  let p = Math.exp(-mean);
  for (let i = 1; i <= k; i++) p *= mean / i;
  return p;
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
