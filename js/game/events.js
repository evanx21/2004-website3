// This week's news: one small decision before every matchday (P120).
// Each story has two answers, and every answer costs something: morale,
// the board's patience, fitness, or a player for a week. A few are promises
// that are only judged after the match. While a transfer window is open, a
// bigger club may bid for one of your players (half the time).
//
//   save.week = { md, key, player, choice, outcome, boost, pledge, buyer, fee }
//   save.seen = keys used this season, so stories don't repeat too soon

import { tableName, getClub, getSquad, allClubIds } from '../data.js';
import { available, shortName } from './squad.js';
import { userEleven, userBench, condition } from './club.js';
import { nudge, target } from './board.js';
import { userFixture } from './season.js';
import { windowOpen, sellBlocked, sellTo, valueFor, fee as money, MAX_SQUAD } from './transfers.js';
import { contracts } from './contracts.js';
import { unhappy } from './dressing.js';

// helpers for the stories below
const fitness = (save, names, delta) => {
  const state = (save.squadState ??= {});
  for (const name of names) {
    const s = (state[name] ??= { fitness: 100, out: 0 });
    s.fitness = Math.max(30, Math.min(100, s.fitness + delta));
  }
};
const injure = (save, name, weeks) => {
  const state = (save.squadState ??= {});
  (state[name] ??= { fitness: 100, out: 0 }).out = weeks;
};
const outfield = (list) => list.filter((p) => p.pos !== 'GK' && p.natural !== 'GK');
const sample = (list, n) => [...list].sort(() => Math.random() - 0.5).slice(0, n);

// who a story is about
const WHO = {
  // the best outfield player who is fit
  star: (save) => outfield(available(save.clubId, condition(save))).sort((a, b) => b.rating - a.rating)[0],
  // the best outfield player not in the team
  bench: (save) => outfield(userBench(save))[0],
  // a starter, at random
  starter: (save) => sample(outfield(userEleven(save)), 1)[0],
  // a star who wants out (dressing.js), or else one of your eight best who
  // could be sold (transfers.js), at random
  wanted: (save) => {
    const list = contracts(save).filter((p) => !sellBlocked(save, p));
    const out = new Set(unhappy(save).filter((u) => u.wantsOut).map((u) => u.name));
    return sample(list.filter((p) => out.has(p.name)), 1)[0] ??
      sample(list.filter((p) => p.pos !== 'GK').sort((a, b) => b.rating - a.rating).slice(0, 8), 1)[0];
  },
};

// who bids, and how much: a club at least as big as yours, paying over the odds
function makeBid(save, name) {
  const p = contracts(save).find((x) => x.name === name);
  const size = target(save.clubId).place;
  const clubs = allClubIds().filter((id) => id !== save.clubId && getSquad(id).length < MAX_SQUAD);
  const bigger = clubs.filter((id) => target(id).place <= size);
  const buyer = sample(bigger.length ? bigger : clubs, 1)[0];
  const offer = valueFor(p.rating) * (1.1 + Math.random() * 0.3);
  return { buyer, fee: offer >= 10 ? Math.round(offer) : Math.round(offer * 10) / 10 };
}

// { title, text, who, options: [{ label, hint, pick(save, ctx) -> outcome }] }
// ctx = { p / P: the player's short name (P in capitals), name: his full
// name, opp: the opponent, club: your club }
export const EVENTS = {
  speech: {
    title: () => 'FIRST DAY IN THE JOB',
    text: () => 'The squad gathers for your first speech. What is the message?',
    options: [
      { label: 'AIM HIGH', hint: 'Morale +10, board -4', pick: (s) => (nudge(s, { morale: 10, board: -4 }), 'Fired-up players. A nervous board.') },
      { label: 'ONE GAME AT A TIME', hint: 'Morale +3, board +3', pick: (s) => (nudge(s, { morale: 3, board: 3 }), 'Sensible. Everyone nods.') },
    ],
  },
  contract: {
    who: 'star',
    title: (c) => `${c.P} WANTS A NEW DEAL`,
    text: () => 'His agent says he will not sign for anything less than a big raise.',
    options: [
      { label: 'PAY HIM', hint: 'Morale +6, board -8', pick: (s, c) => (nudge(s, { morale: 6, board: -8 }), `${c.p} signs. The board winces at the wages.`) },
      { label: 'SAY NO', hint: 'Board +3, morale -8', pick: (s, c) => (nudge(s, { morale: -8, board: 3 }), `${c.p} sulks in training.`) },
    ],
  },
  minutes: {
    who: 'bench',
    title: (c) => `${c.P} WANTS TO PLAY`,
    text: () => 'He says he is too good to sit on the bench every week.',
    options: [
      { label: 'PROMISE A START', hint: 'Start him, or morale -10', pick: (s, c) => { s.week.pledge = 'start'; return `He is happy. Now put ${c.p} in your XI.`; } },
      { label: 'TELL HIM TO WAIT', hint: 'Morale -4', pick: (s) => (nudge(s, { morale: -4 }), 'He storms out of your office.') },
    ],
  },
  fans: {
    title: () => 'FANS DEMAND A WIN',
    text: (c) => `Supporters want a big performance against ${c.opp}.`,
    options: [
      { label: 'PROMISE A WIN', hint: 'Win: board +10. Lose: -12', pick: (s) => { s.week.pledge = 'win'; return 'The fans roar. No pressure, then.'; } },
      { label: 'PLAY IT DOWN', hint: 'Board -2', pick: (s) => (nudge(s, { board: -2 }), 'The fans shrug. So does the board.') },
    ],
  },
  training: {
    title: () => 'EXTRA TRAINING?',
    text: (c) => `The coaches want a double session before ${c.opp}.`,
    options: [
      { label: 'TRAIN HARD', hint: '+5% goals, XI -6 fitness', pick: (s) => { s.week.boost = 1.05; fitness(s, userEleven(s).map((p) => p.name), -6); return 'Sharp, but heavy legs.'; } },
      { label: 'REST DAY', hint: 'Whole squad +6 fitness', pick: (s) => (fitness(s, available(s.clubId, condition(s)).map((p) => p.name), 6), 'Feet up. Fresh legs for the weekend.') },
    ],
  },
  hamstring: {
    who: 'starter',
    title: (c) => `${c.P} FEELS HIS HAMSTRING`,
    text: () => 'The physio says it is tight. One wrong move and he is out for weeks.',
    options: [
      { label: 'REST HIM', hint: 'He misses this match', pick: (s, c) => (injure(s, c.name, 1), `${c.p} sits this one out.`) },
      { label: 'RISK IT', hint: 'He might break down', pick: (s, c) => {
        if (Math.random() < 0.35) { injure(s, c.name, 3); return `${c.p} broke down. Out for 3 weeks.`; }
        return `${c.p} is fine. The gamble paid off.`;
      } },
    ],
  },
  nightout: {
    title: () => 'TEAM NIGHT OUT?',
    text: () => 'The captain asks if the lads can go out for a birthday.',
    options: [
      { label: 'LET THEM GO', hint: 'Morale +8. Risky.', pick: (s) => {
        nudge(s, { morale: 8 });
        if (Math.random() < 0.4) {
          const late = sample(outfield(userEleven(s)), 3);
          fitness(s, late.map((p) => p.name), -12);
          return `${late.map((p) => shortName(p.name)).join(', ')} came back very late.`;
        }
        return 'A great night. Nobody got caught.';
      } },
      { label: 'NO CHANCE', hint: 'Morale -5', pick: (s) => (nudge(s, { morale: -5 }), 'Grumbles in the dressing room.') },
    ],
  },
  papers: {
    title: () => 'THE PAPERS DOUBT YOU',
    text: (c) => `A tabloid says you are out of your depth at ${c.club}.`,
    options: [
      { label: 'HIT BACK', hint: 'Morale +5, board -4', pick: (s) => (nudge(s, { morale: 5, board: -4 }), 'The players love it. The board does not.') },
      { label: 'STAY QUIET', hint: 'Board +3', pick: (s) => (nudge(s, { board: 3 }), 'Dignified. The board approves.') },
    ],
  },
  captain: {
    title: () => 'THE CAPTAIN WANTS A WORD',
    text: () => 'He says the lads are tired and asks for a lighter week.',
    options: [
      { label: 'LIGHT WEEK', hint: 'Squad +8 fitness, board -2', pick: (s) => (nudge(s, { board: -2 }), fitness(s, available(s.clubId, condition(s)).map((p) => p.name), 8), 'Smiles all round at the training ground.') },
      { label: 'WORK HARDER', hint: '+4% goals, morale -5', pick: (s) => { s.week.boost = 1.04; nudge(s, { morale: -5 }); return 'They run until they drop.'; } },
    ],
  },
  rival: {
    title: () => 'RIVAL BOSS MOCKS YOU',
    text: (c) => `The ${c.opp} manager calls your team soft.`,
    options: [
      { label: 'FIRE BACK', hint: '+5% goals, board -3', pick: (s) => { s.week.boost = 1.05; nudge(s, { board: -3 }); return 'The players are fuming. Good.'; } },
      { label: 'IGNORE IT', hint: 'Morale +2', pick: (s) => (nudge(s, { morale: 2 }), 'Classy. The players respect it.') },
    ],
  },
  sponsor: {
    title: () => 'THE SPONSOR CALLS',
    text: () => 'They want three starters at a shop opening on Thursday.',
    options: [
      { label: 'SEND THEM', hint: 'Board +6, 3 starters -8 fit', pick: (s) => {
        const sent = sample(outfield(userEleven(s)), 3);
        fitness(s, sent.map((p) => p.name), -8);
        nudge(s, { board: 6 });
        return `${sent.map((p) => shortName(p.name)).join(', ')} cut the ribbon.`;
      } },
      { label: 'REFUSE', hint: 'Board -5', pick: (s) => (nudge(s, { board: -5 }), 'The sponsor is not amused.') },
    ],
  },
  bid: {
    who: 'wanted',
    when: (save) => windowOpen(save),
    title: (c) => `${c.buyerShort} BID ${c.fee} FOR ${c.P}`,
    text: (c) => `${c.buyer} want ${c.p} today, and he would like to go.`,
    options: [
      { label: 'SELL HIM', hint: (c) => `Kitty +${c.fee}, morale -4`, pick: (s, c) => {
        const p = contracts(s).find((x) => x.name === c.name);
        if (!p || sellBlocked(s, p)) return `The deal is off: you can't spare ${c.p}.`;
        sellTo(s, c.name, s.week.buyer, s.week.fee);
        nudge(s, { morale: -4, board: 3 });
        return `${c.p} joins ${c.buyer}. ${c.fee} in the kitty.`;
      } },
      { label: 'NOT FOR SALE', hint: (c) => `Board +2, ${c.p} unsettled`, pick: (s, c) => {
        nudge(s, { board: 2, morale: -2 });
        fitness(s, [c.name], -10);
        return `${c.p} stays, but his head is turned.`;
      } },
    ],
  },
  scout: {
    title: () => 'EXTRA SCOUTING?',
    text: (c) => `The scouts offer a full video report on ${c.opp}.`,
    options: [
      { label: 'BUY IT', hint: '+5% goals, board -3', pick: (s) => { s.week.boost = 1.05; nudge(s, { board: -3 }); return 'Hours of video. You know their every move.'; } },
      { label: 'SAVE MONEY', hint: 'Board +2', pick: (s) => (nudge(s, { board: 2 }), 'The finance director smiles.') },
    ],
  },
};

// This week's story, made on first look and kept in the save. Returns null
// when there is no match to get ready for (season over, sacked).
export function thisWeek(save) {
  const md = save.season.played;
  if (save.sacked || md >= save.season.rounds.length) return null;
  if (save.week?.md === md) return save.week;
  if (save.live) return null; // the match has already started

  let key;
  let player = null;
  for (let tries = 0; tries < 20; tries++) {
    key = md === 0 && save.season.number === 1 ? 'speech' : nextKey(save);
    const who = EVENTS[key].who;
    player = who ? WHO[who](save)?.name ?? null : null;
    if (!who || player) break;
    save.seen = [...(save.seen ?? []), key]; // nobody fits this story: skip it
  }
  if (key !== 'bid') save.seen = [...(save.seen ?? []), key];
  save.week = { md, key, player, choice: null, outcome: '', boost: 1, pledge: null };
  if (key === 'bid') Object.assign(save.week, makeBid(save, player));
  return save.week;
}

function nextKey(save) {
  // a window is open: half the time, someone bids for one of yours (always,
  // if a star has asked to leave)
  const wantsOut = unhappy(save).some((u) => u.wantsOut);
  if (EVENTS.bid.when(save) && (wantsOut || Math.random() < 0.35)) return 'bid';
  const pool = Object.keys(EVENTS).filter((k) => k !== 'speech' && k !== 'bid');
  let fresh = pool.filter((k) => !(save.seen ?? []).includes(k));
  if (!fresh.length) {
    save.seen = [];
    fresh = pool;
  }
  return fresh[Math.floor(Math.random() * fresh.length)];
}

// What the story says, filled in for this week.
export function story(save, week = thisWeek(save)) {
  if (!week) return null;
  const event = EVENTS[week.key];
  const ctx = context(save, week);
  return {
    title: event.title(ctx),
    text: event.text(ctx),
    options: event.options.map((o) => ({ label: o.label, hint: typeof o.hint === 'function' ? o.hint(ctx) : o.hint })),
  };
}

function context(save, week) {
  const fixture = userFixture(save.season, save.clubId, week.md);
  const opp = fixture ? tableName(fixture.home === save.clubId ? fixture.away : fixture.home) : 'them';
  const p = week.player ? shortName(week.player) : '';
  const bid = week.buyer ? { buyer: getClub(week.buyer).name, buyerShort: getClub(week.buyer).short, fee: money(week.fee) } : {};
  return { p, P: p.toUpperCase(), name: week.player, opp, club: getClub(save.clubId)?.name ?? '', ...bid };
}

// Answer this week's story. Returns the outcome text.
export function choose(save, index) {
  const week = thisWeek(save);
  if (!week || week.choice !== null) return week?.outcome ?? '';
  const option = EVENTS[week.key].options[index];
  if (!option) return '';
  week.choice = index;
  week.outcome = option.pick(save, context(save, week));
  return week.outcome;
}

// Kick-off: anything this week's answer does to the match itself.
export function weekBoost(save) {
  const week = save.week;
  return week?.md === save.season.played && week.choice !== null ? week.boost ?? 1 : 1;
}

// Full time: promises are kept or broken. Returns feed lines [{ type, text }].
export function resolveWeek(save, fixture, result, side) {
  const week = save.week;
  if (!week || week.md !== fixture.md || !week.pledge) return [];
  const p = week.player ? shortName(week.player) : '';
  week.pledge = null;

  if (EVENTS[week.key] === EVENTS.minutes) {
    const played = result.played[side].some((x) => x.name === week.player && x.minutes > 0);
    nudge(save, { morale: played ? 4 : -10 });
    return [{ type: 'board', text: played ? `${p} played. Promise kept. Morale +4.` : `${p} never got on. Promise broken. Morale -10.` }];
  }
  // promised the fans a win
  const [us, them] = side === 'home' ? [fixture.hg, fixture.ag] : [fixture.ag, fixture.hg];
  const board = us > them ? 10 : us === them ? -5 : -12;
  nudge(save, { board, morale: us > them ? 4 : 0 });
  return [{ type: 'board', text: us > them ? 'You promised a win and delivered. Board +10.' : `You promised a win. Board ${board}.` }];
}
