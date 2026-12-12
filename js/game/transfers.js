// The transfer market: buy players from the other 19 clubs, sell your own.
//
// The window is open twice a season: before matchday 1 and after matchday 6.
// Money comes from the kitty (save.wages.kitty, £m, see contracts.js); a
// new signing's wage must also fit the board's wage budget.
// Every deal is a move in the save (data.js), so the squads stay changed for
// the rest of your time at the club.
//
//   save.bids = { "Pedri": md }  a club turned down a low bid on matchday md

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

// Another club's player: what they want for him. Their three best cost half
// as much again; a player in his last season goes cheap.
function price(save, clubId, p) {
  const third = getSquad(clubId).map((x) => x.rating).sort((a, b) => b - a)[2] ?? 0;
  const key = p.rating >= third;
  const last = hash(`${p.name}/${save.season.number}`) % 7 === 0; // about 1 in 7
  return { cost: round(valueFor(p.rating) * (key ? 1.5 : 1) * (last ? 0.6 : 1)), key, last };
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

export const LOW_BID = 0.8;   // a low bid is 20% under the price
export const LOW_CHANCE = 0.4;

// Why a deal can't happen, or null if it can.
export function blocked(save, target, cost) {
  if (!windowOpen(save)) return `Window shut: ${nextWindow(save)}.`;
  if (target.locked) return 'They refused. Try next matchday.';
  if (cost > save.wages.kitty) return 'Not enough in the kitty.';
  if (wageBill(save) + target.wage > save.wages.budget) return 'His wage is over the budget.';
  if (getSquad(save.clubId).length >= MAX_SQUAD) return `Squad full (${MAX_SQUAD}). Sell first.`;
  const theirs = getSquad(target.club);
  if (theirs.length <= MIN_SQUAD || count(theirs, target.pos) <= MIN_POS[target.pos]) {
    return `${getClub(target.club).short} can't spare him.`;
  }
  return null;
}

// Returns 'signed', 'refused' (low bid turned down) or the reason it's blocked.
export function buy(save, target, low = false) {
  const cost = low ? round(target.cost * LOW_BID) : target.cost;
  const why = blocked(save, target, cost);
  if (why) return why;
  if (low && Math.random() > LOW_CHANCE) {
    (save.bids ??= {})[target.name] = save.season.played;
    return 'refused';
  }
  const { name, pos, role, rating } = target;
  (save.moves ??= []).push({ player: { name, pos, role, rating }, from: target.club, to: save.clubId });
  save.wages.kitty = round(save.wages.kitty - cost);
  save.contracts[name] = { years: NEW_YEARS, wage: target.wage };
  return 'signed';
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
  const cost = sellPrice(player);
  const base = getSquad(save.clubId).find((p) => p.name === name);
  (save.moves ??= []).push({ player: { ...base }, from: save.clubId, to: buyer });
  save.wages.kitty = round(save.wages.kitty + cost);
  delete save.contracts[name];
  delete save.squadState?.[name];
  save.xi = (save.xi ?? []).map((n) => (n === name ? null : n)); // his slot is filled again
  return { buyer, cost, name: shortName(name) };
}
