// The transfer market: buy players from the other 19 clubs, sell your own.
//
// The window is open twice a season, on the game calendar (dates.js): in
// the summer until 1 September (the first 3 matchdays) and through January.
// Money comes from the kitty (save.wages.kitty, £m, see contracts.js); a
// new signing's wage must also fit the board's wage budget.
// Every deal is a move in the save (data.js), so the squads stay changed for
// the rest of your time at the club.
//
// Buying is two talks: first the fee with his club (some players are not
// for sale; you can pay half next summer, or put one of your players in),
// then his wage and years with the player.
//
//   save.bids = { "Pedri": md }  talks broke down on matchday md
//   save.wages.owed = £m still to pay for deals, taken from next summer's kitty

import { getSquad, getClub, allClubIds, everyClubId, tierOf, ageOf } from '../data.js';
import { contracts, wageBill, wageFor, hash, NEW_YEARS } from './contracts.js';
import { shortName } from './squad.js';
import { MATCHDAYS } from './season.js';
import { windowWeek, matchDate } from './dates.js';

export const MAX_SQUAD = 36;
export const MIN_SQUAD = 22;
const MIN_POS = { GK: 2, DF: 6, MF: 6, FW: 3 };

// The windows follow the game calendar (dates.js): summer until 1 September,
// winter through January. Out of work, there is nothing to buy.
export const windowOpen = (save) =>
  !save.sacked && save.season.played < MATCHDAYS && windowWeek(save.season, save.season.played);

// when it opens next, for "Window shut: opens 1 Jan"
export function nextWindow(save) {
  const d = matchDate(save.season, save.season.played);
  return d.getUTCMonth() >= 7 ? 'opens 1 Jan' : 'opens in the summer';
}

// what a player is worth in £m: 70 -> £3m, 80 -> £19m, 90 -> £119m
export function valueFor(rating) {
  const m = 0.5 * 1.2 ** (rating - 60);
  return m >= 10 ? Math.round(m) : Math.round(m * 10) / 10;
}

// "£70m" / "£800k"
export const fee = (m) => (m >= 1 ? `£${Math.round(m * 10) / 10}m` : `£${Math.round(m * 1000)}k`);

const round = (m) => (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10);

// Another club's player: what he is worth, and (hidden) what his club
// really wants. Every player has a price, like in real football:
//   untouchable - one of their two best: "not for sale", but a crazy bid
//                 (about 2.2x his value) gets him
//   key         - their 3rd to 5th best: about 1.45x
//   last        - in his last season (about 1 in 7): his value drops 40%
//   young       - 21 or under and rated 75+: clubs ask 20% more
//   a little greed of their own (0-25%), the same all season
//   cost        - the least they will take (hidden from you: ask, or bid)
export function price(save, clubId, p) {
  const best = getSquad(clubId).map((x) => x.rating).sort((a, b) => b - a);
  const untouchable = p.rating >= best[1];
  const key = !untouchable && p.rating >= best[4];
  const last = !untouchable && hash(`${p.name}/${save.season.number}`) % 7 === 0;
  const age = ageOf(p, save.season.number);
  const young = age !== null && age <= 21 && p.rating >= 75;
  const value = round(valueFor(p.rating) * (last ? 0.6 : 1));
  const greed = 1 + (hash(`greed/${p.name}/${save.season.number}`) % 26) / 100;
  const factor = untouchable ? 2.2 : key ? 1.45 : greed;
  const cost = round(value * factor * (young ? 1.2 : 1) * (tierOf(clubId) === 1 && tierOf(save.clubId) === 2 ? 1.1 : 1));
  return { value, cost, untouchable, key, last, young };
}

// what a new signing wants to be paid (£k a week)
export const signWage = (p) => Math.round(wageFor(p.rating) * 1.1);

const count = (squad, pos) => squad.filter((p) => p.pos === pos).length;

// The other clubs' players in one position, best first: both divisions,
// so the Second Division's young talents are on the list too.
export function market(save, pos) {
  return everyClubId()
    .filter((id) => id !== save.clubId)
    .flatMap((id) => getSquad(id)
      .filter((p) => p.pos === pos)
      .map((p) => ({ ...p, club: id, ...price(save, id, p), wage: signWage(p), locked: save.bids?.[p.name] === save.season.played })))
    .sort((a, b) => b.rating - a.rating || a.value - b.value);
}

// Why you can't even start talks, or null.
export function cannotTalk(save, target) {
  if (!windowOpen(save)) return `Window shut: ${nextWindow(save)}.`;
  if (target.locked) return 'Talks broke down. Try next matchday.';
  if (getSquad(save.clubId).length >= MAX_SQUAD) return `Squad full (${MAX_SQUAD}). Sell first.`;
  const theirs = getSquad(target.club);
  if (theirs.length <= MIN_SQUAD || count(theirs, target.pos) <= MIN_POS[target.pos]) {
    return `${getClub(target.club).short} can't spare him.`;
  }
  return null;
}

// ---------- step 1: the fee, with the other club ----------
//
// A deal in talks (kept by P160 while you are on the page):
//   { name, club, stage: 'club' | 'terms', value, floor, quote, ask, bid,
//     half, swap, sellOn, patience, rival, agreed, wage, years, role, demand,
//     termsPatience }
// floor is the least they take (hidden). quote is what they said when you
// asked; ask is their latest counter. Bids under 60% of the floor insult
// them: the floor goes up 5% and they lose patience twice as fast. A rival club may bid too: then the floor is at
// least the rival's bid, and if you walk away the rival gets him.

export const PATIENCE = 5;
export const SELL_ON = [0, 10, 20]; // % of the profit they get if you sell him on

export function startTalks(save, target) {
  return {
    name: target.name, club: target.club, stage: 'club',
    value: target.value, floor: target.cost, quote: null, ask: null,
    bid: round(target.value * 0.8), half: false, swap: null, sellOn: 0,
    patience: PATIENCE, rival: null, untouchable: target.untouchable, key: target.key, rating: target.rating,
  };
}

// "How much do you want for him?" Their answer is a little above the floor.
export function askPrice(save, talks) {
  if (!talks.quote) {
    const markup = talks.untouchable ? 1.15 : 1.1 + (hash(`quote/${talks.name}`) % 16) / 100;
    talks.quote = round(talks.floor * markup);
  }
  return talks.quote;
}

// your players a club would take in a swap, cheapest first (a sweetener,
// not your best player, is what you usually want to add)
export function swapOptions(save) {
  return contracts(save)
    .filter((p) => !sellBlocked(save, p))
    .map((p) => ({ name: p.name, pos: p.pos, rating: p.rating, value: sellPrice(p) }))
    .sort((a, b) => a.value - b.value);
}

// What a player in a swap is worth to them: full value if he would get into
// their eleven, half if he wouldn't.
export function swapValue(save, talks) {
  if (!talks.swap) return 0;
  const p = swapOptions(save).find((x) => x.name === talks.swap);
  if (!p) return 0;
  const eleventh = getSquad(talks.club).filter((x) => x.pos === p.pos).map((x) => x.rating).sort((a, b) => b - a)[
    { GK: 0, DF: 3, MF: 2, FW: 1 }[p.pos]] ?? 0;
  return round(p.rating >= eleventh ? p.value : p.value / 2);
}

// a sell-on clause is worth a little to them now: 20% -> 8% of his value
export const sellOnValue = (talks) => round((talks.sellOn / 100) * 0.4 * talks.value);

// The bid as the other club sees it: money later is worth a little less.
export const bidWorth = (save, talks) =>
  round(talks.bid * (talks.half ? 0.92 : 1) + swapValue(save, talks) + sellOnValue(talks));

// cash out of the kitty now (the rest is owed next summer)
export const upfront = (talks) => round(talks.half ? talks.bid / 2 : talks.bid);

// a bigger club than his, bidding against you
function rivalFor(save, talks) {
  if (talks.rating < 78 || Math.random() >= 0.25) return null;
  const clubs = allClubIds().filter((id) => id !== save.clubId && id !== talks.club && getSquad(id).length < MAX_SQUAD);
  if (!clubs.length) return null;
  const club = clubs[Math.floor(Math.random() * clubs.length)];
  return { club, fee: round(talks.floor * (1 + Math.random() * 0.12)) };
}

// what they will take now: the floor, or the rival's bid and a bit
const needed = (talks) => Math.max(talks.floor, talks.rival ? round(talks.rival.fee * 1.03) : 0);

// Their answer. Changes talks. Returns
//   'accept'  - fee agreed: on to personal terms
//   'rival'   - another club has bid: talks.rival (no patience lost)
//   'counter' - close: they name a price (talks.ask)
//   'reject'  - not close: they hint at a price (talks.ask)
//   'insult'  - way off: their price goes up
//   'off'     - out of patience: no more talks until next matchday
//               (and a rival, if there is one, signs him)
//   or a reason the bid can't be made.
export function bidFor(save, talks) {
  if (upfront(talks) > save.wages.kitty) return 'Not enough in the kitty now.';
  if (!talks.bids) {
    talks.bids = 0;
    talks.rival = rivalFor(save, talks);
    if (talks.rival) {
      talks.bids += 1;
      return 'rival';
    }
  }
  talks.bids += 1;
  const worth = bidWorth(save, talks);
  const want = needed(talks);
  if (worth >= want) {
    talks.stage = 'terms';
    talks.agreed = { bid: talks.bid, half: talks.half, swap: talks.swap, sellOn: talks.sellOn };
    startTerms(save, talks);
    return 'accept';
  }
  const ratio = worth / want;
  if (ratio < 0.6) {
    talks.patience -= 2;
    talks.floor = round(talks.floor * 1.05);
  } else {
    talks.patience -= 1;
  }
  if (talks.patience <= 0) {
    (save.bids ??= {})[talks.name] = save.season.played;
    if (talks.rival) talks.lost = loseToRival(save, talks);
    return 'off';
  }
  // their price comes down towards what they need as patience runs out,
  // never under it: last round, they name it
  // (an insult pushes it up instead)
  const top = talks.ask ?? talks.quote ?? round(needed(talks) * 1.2);
  if (ratio < 0.6) {
    talks.ask = Math.max(needed(talks), round(top * 1.05));
    return 'insult';
  }
  talks.ask = talks.patience <= 1 ? needed(talks) : Math.max(needed(talks), round(top - (top - needed(talks)) / 2));
  return ratio >= 0.8 ? 'counter' : 'reject';
}

// You walk away (or they lose patience) with a rival in: he goes there.
export function loseToRival(save, talks) {
  if (!talks.rival || !windowOpen(save)) return null;
  const p = getSquad(talks.club).find((x) => x.name === talks.name);
  if (!p || getSquad(talks.rival.club).length >= MAX_SQUAD) return null;
  (save.moves ??= []).push({ player: { ...p }, from: talks.club, to: talks.rival.club });
  return talks.rival.club;
}

// ---------- step 2: personal terms, with the player ----------
//
// He wants a wage, and a role: STAR, FIRST TEAM, ROTATION or BACKUP.
// He expects a role from how he compares with your players; promise less
// and he wants more money (or won't come at all). The promise is kept in
// save.promises: bench a STAR or FIRST TEAM signing and he sulks like one of
// your stars (dressing.js). Dropping down a division costs 30% more.

export const ROLES = [
  { key: 'star', label: 'STAR', pay: 1.25 },
  { key: 'first', label: 'FIRST TEAM', pay: 1.1 },
  { key: 'rotation', label: 'ROTATION', pay: 1 },
  { key: 'backup', label: 'BACKUP', pay: 0.85 },
];
const roleIndex = (key) => ROLES.findIndex((r) => r.key === key);

// the role he thinks he deserves at your club
export function expectedRole(save, rating, pos) {
  const mine = contracts(save).filter((x) => x.pos === pos).map((x) => x.rating).sort((a, b) => b - a);
  if (rating >= (mine[0] ?? 0)) return 'star';
  if (rating >= (mine[{ GK: 0, DF: 3, MF: 2, FW: 2 }[pos]] ?? 0)) return 'first';
  if (rating >= (mine[{ GK: 1, DF: 5, MF: 4, FW: 3 }[pos]] ?? 0)) return 'rotation';
  return 'backup';
}

function wageDemand(save, talks) {
  const p = getSquad(talks.club).find((x) => x.name === talks.name);
  const down = tierOf(save.clubId) === 2 && tierOf(talks.club) === 1;
  const up = tierOf(save.clubId) === 1 && tierOf(talks.club) === 2;
  const drop = Math.max(0, getClub(talks.club).strength - getClub(save.clubId).strength);
  const gap = roleIndex(talks.role) - roleIndex(talks.expects); // promised less than he expects
  return Math.round(signWage(p) * (1 + Math.min(0.3, drop * 0.02)) * (down ? 1.3 : up ? 0.9 : 1) *
    ROLES[roleIndex(talks.role)].pay * (gap > 0 ? 1 + gap * 0.15 : 1));
}

function startTerms(save, talks) {
  talks.expects = expectedRole(save, talks.rating, getSquad(talks.club).find((x) => x.name === talks.name)?.pos ?? 'MF');
  talks.role = talks.expects;
  talks.demand = wageDemand(save, talks);
  talks.wage = talks.demand;
  talks.years = NEW_YEARS;
  talks.termsPatience = PATIENCE;
}

// a new role: his demand changes with it
export function setRole(save, talks, key) {
  talks.role = key;
  talks.demand = wageDemand(save, talks);
  talks.wage = Math.min(talks.wage, talks.demand);
}

// two roles under what he expects: he won't come unless you pay a lot
export const refusesRole = (talks) => roleIndex(talks.role) - roleIndex(talks.expects) >= 2;

// Returns 'signed', 'counter' (he meets you halfway), 'reject', 'role'
// (he won't come for that role), 'off' (he walks away: the deal is dead)
// or a reason it can't be offered.
export function offerTerms(save, talks) {
  if (wageBill(save) + talks.wage > save.wages.budget) return 'The board says no: over the wage budget.';
  if (refusesRole(talks) && talks.wage < talks.demand * 1.4) {
    talks.termsPatience -= 1;
    if (talks.termsPatience <= 0) {
      (save.bids ??= {})[talks.name] = save.season.played;
      return 'off';
    }
    return 'role';
  }
  if (talks.wage >= talks.demand || (talks.wage >= talks.demand * 0.92 && Math.random() < 0.5)) {
    complete(save, talks);
    return 'signed';
  }
  talks.termsPatience -= 1;
  if (talks.termsPatience <= 0) {
    (save.bids ??= {})[talks.name] = save.season.played;
    return 'off';
  }
  if (talks.wage >= talks.demand * 0.85) {
    talks.demand = Math.round(talks.demand - (talks.demand - talks.wage) / 2);
    return 'counter';
  }
  return 'reject';
}

// The deal goes through: money, the swap, the move, his contract, the role
// you promised and any sell-on clause.
function complete(save, talks) {
  const p = getSquad(talks.club).find((x) => x.name === talks.name);
  const { bid, half, swap, sellOn } = talks.agreed;
  if (swap) {
    const base = getSquad(save.clubId).find((x) => x.name === swap);
    (save.moves ??= []).push({ player: { ...base }, from: save.clubId, to: talks.club });
    delete save.contracts[swap];
    delete save.squadState?.[swap];
    save.xi = (save.xi ?? []).map((n) => (n === swap ? null : n));
  }
  const { name, pos, role, rating, nat, born } = p; // nat, born: academy kids (contracts.js)
  (save.moves ??= []).push({ player: { name, pos, role, rating, nat, born }, from: talks.club, to: save.clubId });
  save.wages.kitty = round(save.wages.kitty - (half ? bid / 2 : bid));
  if (half) save.wages.owed = round((save.wages.owed ?? 0) + bid / 2);
  save.contracts[name] = { years: talks.years, wage: talks.wage };
  (save.promises ??= {})[name] = talks.role;
  if (sellOn) (save.sellOn ??= {})[name] = { club: talks.club, pct: sellOn, paid: bid };
}

// ---------- selling ----------

// What a buyer pays for one of yours: 90% of his value (growth counts),
// less if he is in his last season.
export function sellPrice(player) {
  return round(valueFor(player.rating) * 0.9 * (player.years <= 1 ? 0.6 : 1));
}

export function sellBlocked(save, player) {
  if (!windowOpen(save)) return `Window shut: ${nextWindow(save)}.`;
  const squad = getSquad(save.clubId);
  if (squad.length <= MIN_SQUAD) return `You need ${MIN_SQUAD} players.`;
  if (count(squad, player.pos) <= MIN_POS[player.pos]) return `You need ${MIN_POS[player.pos]} at ${player.pos}.`;
  return null;
}

// Sell him to a club with room. Returns { buyer, cost } or { why }.
export function sell(save, name) {
  const player = contracts(save).find((p) => p.name === name);
  if (!player) return { why: 'He is not at the club.' };
  const why = sellBlocked(save, player);
  if (why) return { why };
  const buyers = allClubIds().filter((id) => id !== save.clubId && getSquad(id).length < MAX_SQUAD);
  const buyer = buyers[Math.floor(Math.random() * buyers.length)];
  return sellTo(save, name, buyer, sellPrice(player));
}

// The deal itself: he goes to `buyer` for `cost` (£m). Also used when a
// club bids for one of yours in the news (events.js).
export function sellTo(save, name, buyer, cost) {
  const base = getSquad(save.clubId).find((p) => p.name === name);
  if (!base) return { why: 'He is not at the club.' };
  (save.moves ??= []).push({ player: { ...base }, from: save.clubId, to: buyer });
  // a sell-on clause: his old club gets its share of the profit
  const clause = save.sellOn?.[name];
  const cut = clause ? round((clause.pct / 100) * Math.max(0, cost - clause.paid)) : 0;
  save.wages.kitty = round(save.wages.kitty + cost - cut);
  delete save.sellOn?.[name];
  delete save.promises?.[name];
  delete save.contracts[name];
  delete save.squadState?.[name];
  save.xi = (save.xi ?? []).map((n) => (n === name ? null : n)); // his slot is filled again
  return { buyer, cost, cut, name: shortName(name) };
}
