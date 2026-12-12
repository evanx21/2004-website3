// The boardroom (P170): ask the board for more. One request a week.
//
//   save.boardroom = {
//     asked:   "season/md" of the last request (one a week)
//     refused: requests turned down in a row (each makes the next harder)
//     got:     { funds: season, wages: season } - money once a season
//     built:   { gym: 0 } - facilities: weeks left to build, 0 = open
//     reply:   { key, ok, text } - the board's last answer
//   }
//
// The board says yes more often when it trusts you, when the team is in
// form, when you are above their target, and when the club is rich (the
// strongest squads have the deepest pockets). The page shows all four as
// bars, and the chance for each request, so you can pick your moment:
// ask after a good run, not after a hiding.
//
// Facilities stay with the club for as long as you are there:
//   gym      players recover 25% faster between matches (calendar.js)
//   medical  half the knocks in training, and injuries heal quicker
//   academy  the kids who replace leavers come through 5 points better
//
// Results also pay: every win puts prize money in the transfer kitty.

import { confidence, target, nudge } from './board.js';
import { table } from './season.js';
import { contracts } from './contracts.js';
import { fee } from './transfers.js';

export const FACILITIES = ['gym', 'medical', 'academy'];

export const REQUESTS = {
  funds: { title: 'TRANSFER FUNDS', hard: 30 },
  wages: { title: 'WAGE BUDGET', hard: 25 },
  gym: { title: 'NEW GYM', name: 'new gym', hard: 20, weeks: 3, gain: 'FIT ▲', what: 'Players recover 25% faster.' },
  medical: { title: 'MEDICAL CENTRE', name: 'medical centre', hard: 25, weeks: 3, gain: 'INJ ▼', what: 'Fewer knocks, quicker returns.' },
  academy: { title: 'YOUTH ACADEMY', name: 'youth academy', hard: 35, weeks: 4, gain: 'YTH ▲', what: 'Academy kids 5 points better.' },
};

const clamp = (v, low, high) => Math.min(high, Math.max(low, v));

export function room(save) {
  save.boardroom ??= {};
  const r = save.boardroom;
  r.got ??= {};
  r.built ??= {};
  r.refused ??= 0;
  return r;
}

// is this facility open?
export const has = (save, key) => save.boardroom?.built?.[key] === 0;

// the extra transfer money they might find: a fifth of the summer kitty
export const fundsFor = (save) => Math.max(2, Math.round((save.wages.base / 40) * 0.2));

export function gainOf(save, key) {
  if (key === 'funds') return `+${fee(fundsFor(save))}`;
  if (key === 'wages') return '+8%';
  return REQUESTS[key].gain;
}

export function whatOf(save, key) {
  if (key === 'funds') return `${fee(fundsFor(save))} more in the transfer kitty.`;
  if (key === 'wages') return 'The wage budget goes up by 8%.';
  return `${REQUESTS[key].what} ${REQUESTS[key].weeks} weeks.`;
}

// points in each of the last n games, oldest first
function recent(save, n) {
  return save.season.rounds.slice(0, save.season.played).slice(-n).map((round) => {
    const m = round.find((x) => x.home === save.clubId || x.away === save.clubId);
    const [us, them] = m.home === save.clubId ? [m.hg, m.ag] : [m.ag, m.hg];
    return us > them ? 3 : us === them ? 1 : 0;
  });
}

// What the board looks at, each 0-100.
export function factors(save) {
  const goal = target(save.clubId);
  const games = recent(save, 5);
  const points = games.reduce((a, b) => a + b, 0);
  let position = null;
  let standing = 50;
  if (save.season.played) {
    position = table(save.season).findIndex((r) => r.id === save.clubId) + 1;
    standing = clamp(50 + (goal.place - position) * 10, 0, 100);
  }
  return {
    trust: confidence(save),
    form: games.length ? Math.round((points / (games.length * 3)) * 100) : 50,
    table: standing,
    // a top-3 target means a rich club; a survival target, a poor one
    money: clamp(Math.round(100 - (goal.place - 3) * 5), 30, 100),
    points,
    games: games.length,
    position,
    goal,
  };
}

const score = (f) => 0.4 * f.trust + 0.25 * f.form + 0.2 * f.table + 0.15 * f.money;

// the chance of a yes, 5-95%
export function chance(save, key) {
  return clamp(Math.round(score(factors(save)) - REQUESTS[key].hard + 20 - room(save).refused * 8), 5, 95);
}

const weekTag = (save) => `${save.season.number}/${save.season.played}`;
export const askedThisWeek = (save) => room(save).asked === weekTag(save);

// Why this one can't be asked for (a short label), or null.
export function status(save, key) {
  const r = room(save);
  if (FACILITIES.includes(key)) {
    if (r.built[key] === 0) return 'OPEN ✓';
    if (r.built[key] > 0) return `READY IN ${r.built[key]}W`;
  } else if (r.got[key] === save.season.number) {
    return 'GOT IT ✓';
  }
  return null;
}

// The answer, in the chairman's words, for the weakest thing he sees.
function refusal(f) {
  const worst = [
    ['trust', "We're not sure about you yet."],
    ['form', 'Win some games first. Then we talk.'],
    ['table', 'Look at the table. Results first.'],
    ['money', "The club simply can't afford it."],
  ].sort((a, b) => f[a[0]] - f[b[0]])[0];
  return worst[1];
}

// Ask. Returns the reply ({ key, ok, text }) or null if you can't.
export function ask(save, key) {
  const r = room(save);
  if (save.sacked || status(save, key) || askedThisWeek(save)) return null;
  contracts(save); // the wage budget and kitty exist
  const p = chance(save, key);
  r.asked = weekTag(save);
  const ok = Math.random() * 100 < p;
  let text;
  if (ok) {
    r.refused = 0;
    if (key === 'funds') {
      const extra = fundsFor(save);
      save.wages.kitty = Math.round((save.wages.kitty + extra) * 10) / 10;
      r.got.funds = save.season.number;
      text = `Approved. ${fee(extra)} is in the kitty.`;
    } else if (key === 'wages') {
      save.wages.budget = Math.round(save.wages.budget * 1.08);
      r.got.wages = save.season.number;
      text = 'Fine. The wage budget is up 8%.';
    } else {
      r.built[key] = REQUESTS[key].weeks;
      text = `Approved. Ready in ${REQUESTS[key].weeks} weeks.`;
    }
  } else {
    r.refused += 1;
    // asking for the moon annoys them
    if (p < 35) nudge(save, { board: -3 });
    text = refusal(factors(save));
  }
  r.reply = { key, ok, text, cost: !ok && p < 35 };
  return r.reply;
}

// Full time (live.js): prize money, building work, and a point on the
// board's confidence chart. Returns feed lines [{ type, text }].
export function boardWeek(save, fixture) {
  const lines = [];
  contracts(save);
  const r = room(save);
  const [us, them] = fixture.home === save.clubId ? [fixture.hg, fixture.ag] : [fixture.ag, fixture.hg];
  const prize = (save.wages.base / 40) * (us > them ? 0.012 : us === them ? 0.004 : 0);
  if (prize >= 0.1) {
    const m = Math.round(prize * 10) / 10;
    save.wages.kitty = Math.round((save.wages.kitty + m) * 10) / 10;
    lines.push({ type: 'board', text: `Prize money: ${fee(m)} for the kitty.` });
  }
  for (const key of FACILITIES) {
    if (r.built[key] > 0) {
      r.built[key] -= 1;
      if (r.built[key] === 0) lines.push({ type: 'board', text: `The ${REQUESTS[key].name} is open!` });
    }
  }
  save.board.history = [...(save.board.history ?? []), confidence(save)];
  return lines;
}
