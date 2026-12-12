// The transfer market: buy players from the other 19 clubs, sell your own.
//
// The window is open twice a season: before matchday 1 and after matchday 6.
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

import { getSquad, getClub, allClubIds } from '../data.js';
import { contracts, wageBill, wageFor, hash, NEW_YEARS } from './contracts.js';
import { shortName } from './squad.js';

export const WINDOWS = [0, 6]; // open with this many matchdays played
export const MAX_SQUAD = 36;
export const MIN_SQUAD = 22;
const MIN_POS = { GK: 2, DF: 6, MF: 6, FW: 3 };

export const windowOpen = (save) => WINDOWS.includes(save.season.played) && !save.sacked;

// when it opens next, for "Window shut: opens after matchday 6"
export function nextWindow(save) {
  const md = WINDOWS.find((w) => w > save.season.played);
  return md === undefined ? 'opens in the summer' : `opens after matchday ${md}`;
}

// what a player is worth in £m: 70 -> £3m, 80 -> £19m, 90 -> £119m
export function valueFor(rating) {
  const m = 0.5 * 1.2 ** (rating - 60);
  return m >= 10 ? Math.round(m) : Math.round(m * 10) / 10;
}

// "£70m" / "£800k"
export const fee = (m) => (m >= 1 ? `£${Math.round(m * 10) / 10}m` : `£${Math.round(m * 1000)}k`);

const round = (m) => (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10);

// Another club's player: what they want for him.
//   untouchable - one of their two best: not for sale at any price
//   key         - their 3rd to 5th best: half as much again
//   last        - in his last season (about 1 in 7): 40% off
export function price(save, clubId, p) {
  const best = getSquad(clubId).map((x) => x.rating).sort((a, b) => b - a);
  const untouchable = p.rating >= best[1];
  const key = !untouchable && p.rating >= best[4];
  const last = !untouchable && hash(`${p.name}/${save.season.number}`) % 7 === 0;
  return { cost: round(valueFor(p.rating) * (key ? 1.5 : 1) * (last ? 0.6 : 1)), untouchable, key, last };
}

// what a new signing wants to be paid (£k a week)
export const signWage = (p) => Math.round(wageFor(p.rating) * 1.1);

const count = (squad, pos) => squad.filter((p) => p.pos === pos).length;

// The other clubs' players in one position, best first.
export function market(save, pos) {
  return allClubIds()
    .filter((id) => id !== save.clubId)
    .flatMap((id) => getSquad(id)
      .filter((p) => p.pos === pos)
      .map((p) => ({ ...p, club: id, ...price(save, id, p), wage: signWage(p), locked: save.bids?.[p.name] === save.season.played })))
    .sort((a, b) => b.rating - a.rating || a.cost - b.cost);
}

// Why you can't even start talks, or null.
export function cannotTalk(save, target) {
  if (!windowOpen(save)) return `Window shut: ${nextWindow(save)}.`;
  if (target.untouchable) return `NOT FOR SALE at any price.`;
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
//   { name, club, stage: 'club' | 'terms', ask, bid, half, swap, patience,
//     agreed, wage, years, demand, termsPatience }
// half: pay half now and half next summer. swap: one of your players goes
// the other way, as part of the fee. Each club has three rounds of patience.

export const PATIENCE = 3;

export function startTalks(save, target) {
  return {
    name: target.name, club: target.club, stage: 'club',
    ask: target.cost, bid: target.cost, half: false, swap: null, patience: PATIENCE,
  };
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

// The bid as the other club sees it: money later is worth a little less.
export const bidWorth = (save, talks) =>
  round(talks.bid * (talks.half ? 0.92 : 1) + swapValue(save, talks));

// cash out of the kitty now (the rest is owed next summer)
export const upfront = (talks) => round(talks.half ? talks.bid / 2 : talks.bid);

// Their answer. Changes talks. Returns
//   'accept'  - fee agreed: on to personal terms
//   'counter' - they name a new price (talks.ask)
//   'reject'  - too low, patience lost
//   'off'     - out of patience: no more talks until next matchday
//   or a reason the bid can't be made.
export function bidFor(save, talks) {
  if (upfront(talks) > save.wages.kitty) return 'Not enough in the kitty now.';
  const worth = bidWorth(save, talks);
  if (worth >= talks.ask) {
    talks.stage = 'terms';
    talks.agreed = { bid: talks.bid, half: talks.half, swap: talks.swap };
    startTerms(save, talks);
    return 'accept';
  }
  talks.patience -= 1;
  if (talks.patience <= 0) {
    (save.bids ??= {})[talks.name] = save.season.played;
    return 'off';
  }
  if (worth >= talks.ask * 0.8) {
    // they meet you a third of the way
    talks.ask = round(talks.ask - (talks.ask - worth) / 3);
    return 'counter';
  }
  return 'reject';
}

// ---------- step 2: personal terms, with the player ----------

// He wants more to drop down to a weaker club: 2% a point of strength.
function wageDemand(save, talks) {
  const p = getSquad(talks.club).find((x) => x.name === talks.name);
  const drop = Math.max(0, getClub(talks.club).strength - getClub(save.clubId).strength);
  return Math.round(signWage(p) * (1 + Math.min(0.3, drop * 0.02)));
}

function startTerms(save, talks) {
  talks.demand = wageDemand(save, talks);
  talks.wage = talks.demand;
  talks.years = NEW_YEARS;
  talks.termsPatience = PATIENCE;
}

// Returns 'signed', 'counter' (he meets you halfway), 'reject', 'off'
// (he walks away: the deal is dead) or a reason it can't be offered.
export function offerTerms(save, talks) {
  if (wageBill(save) + talks.wage > save.wages.budget) return 'The board says no: over the wage budget.';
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

// The deal goes through: money, the swap, the move and his contract.
function complete(save, talks) {
  const p = getSquad(talks.club).find((x) => x.name === talks.name);
  const { bid, half, swap } = talks.agreed;
  if (swap) {
    const base = getSquad(save.clubId).find((x) => x.name === swap);
    (save.moves ??= []).push({ player: { ...base }, from: save.clubId, to: talks.club });
    delete save.contracts[swap];
    delete save.squadState?.[swap];
    save.xi = (save.xi ?? []).map((n) => (n === swap ? null : n));
  }
  const { name, pos, role, rating } = p;
  (save.moves ??= []).push({ player: { name, pos, role, rating }, from: talks.club, to: save.clubId });
  save.wages.kitty = round(save.wages.kitty - (half ? bid / 2 : bid));
  if (half) save.wages.owed = round((save.wages.owed ?? 0) + bid / 2);
  save.contracts[name] = { years: talks.years, wage: talks.wage };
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
  save.wages.kitty = round(save.wages.kitty + cost);
  delete save.contracts[name];
  delete save.squadState?.[name];
  save.xi = (save.xi ?? []).map((n) => (n === name ? null : n)); // his slot is filled again
  return { buyer, cost, name: shortName(name) };
}
