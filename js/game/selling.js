// Selling your players, the long way round: put him on the market, and while
// the window is open clubs bid each week. First offers are low; ask for more
// and a club either agrees (it had room), comes up once, or walks away.
// Or release him: he goes for nothing and you pay off half his contract.
//
//   save.selling = { "Pedri": { since: "1/4", rolled: "1/5",
//                    offers: [{ club, fee, max, tries }] } }
//   fee = what they offer now (£m); max = the most they would ever pay (hidden)
//
// Listing one of your stars who is happy hurts the dressing room; one who
// wants out (dressing.js) is glad to go.

import { getSquad, getClub, everyClubId } from '../data.js';
import { contracts } from './contracts.js';
import { stars, unhappy } from './dressing.js';
import { nudge } from './board.js';
import { windowOpen, sellBlocked, sellTo, valueFor, MAX_SQUAD } from './transfers.js';

const round = (m) => (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10);
const now = (save) => `${save.season.number}/${save.season.played}`;

export const listed = (save, name) => Boolean(save.selling?.[name]);
export const offersFor = (save, name) => save.selling?.[name]?.offers ?? [];

// what he is worth on the market (£m): growth counts, a last year costs
export function marketValue(player) {
  return round(valueFor(player.rating) * (player.years <= 1 ? 0.65 : 1));
}

// clubs that could use him: room in the squad, and he would get a game
function suitors(save, p) {
  return everyClubId().filter((id) => {
    if (id === save.clubId || getSquad(id).length >= MAX_SQUAD) return false;
    const same = getSquad(id).filter((x) => x.pos === p.pos).map((x) => x.rating).sort((a, b) => b - a);
    const nth = same[{ GK: 0, DF: 3, MF: 2, FW: 2 }[p.pos]] ?? 0;
    return p.rating >= nth - 3;
  });
}

// New bids for one listed player (0-3 a week); old ones may lapse.
function roll(save, name) {
  const p = contracts(save).find((x) => x.name === name);
  const entry = save.selling[name];
  if (!p || !entry) return;
  entry.rolled = now(save);
  entry.offers = entry.offers.filter(() => Math.random() < 0.7);
  const value = marketValue(p);
  const keen = unhappy(save).some((u) => u.name === name && u.wantsOut) ? 0.9 : 1; // everyone knows he wants out
  const fresh = Math.floor(Math.random() * 3) + (p.rating >= 80 ? 1 : 0);
  const clubs = suitors(save, p).filter((id) => !entry.offers.some((o) => o.club === id));
  for (let i = 0; i < fresh && clubs.length; i++) {
    const club = clubs.splice(Math.floor(Math.random() * clubs.length), 1)[0];
    entry.offers.push({
      club,
      fee: round(value * keen * (0.55 + Math.random() * 0.45)),
      max: round(value * keen * (0.9 + Math.random() * 0.35)),
      tries: 0,
    });
  }
  entry.offers = entry.offers.slice(0, 3).sort((a, b) => b.fee - a.fee);
}

// Called by P130 when it draws: a new week of the window brings new bids.
export function refreshOffers(save) {
  if (!windowOpen(save)) return false;
  let changed = false;
  for (const [name, entry] of Object.entries(save.selling ?? {})) {
    if (!contracts(save).some((p) => p.name === name)) {
      delete save.selling[name]; // gone some other way
      changed = true;
    } else if (entry.rolled !== now(save)) {
      roll(save, name);
      changed = true;
    }
  }
  return changed;
}

// Put him on the market. Returns a line for the page.
export function list(save, name) {
  (save.selling ??= {})[name] = { since: now(save), rolled: null, offers: [] };
  let line = 'On the market. Clubs bid each week.';
  const isStar = stars(save).includes(name);
  const wantsOut = unhappy(save).some((u) => u.name === name && u.wantsOut);
  if (isStar && !wantsOut) {
    nudge(save, { morale: -3 });
    line = 'The dressing room is shocked. Morale -3.';
  }
  if (windowOpen(save)) roll(save, name);
  return line;
}

export function unlist(save, name) {
  delete save.selling?.[name];
}

// "ASK FOR MORE": you ask 20% over their bid (and at least his value).
// Returns { answer: 'agree' | 'improve' | 'walk', fee }.
export function askMore(save, name, club) {
  const p = contracts(save).find((x) => x.name === name);
  const offer = offersFor(save, name).find((o) => o.club === club);
  if (!p || !offer) return { answer: 'walk' };
  const ask = round(Math.max(offer.fee * 1.2, marketValue(p)));
  if (ask <= offer.max) {
    offer.fee = ask;
    offer.max = ask; // that was as far as they go
    return { answer: 'agree', fee: ask };
  }
  offer.tries += 1;
  if (offer.tries <= 1 && offer.fee < offer.max) {
    offer.fee = round((offer.fee + offer.max) / 2);
    return { answer: 'improve', fee: offer.fee };
  }
  save.selling[name].offers = offersFor(save, name).filter((o) => o !== offer);
  return { answer: 'walk' };
}

export function reject(save, name, club) {
  save.selling[name].offers = offersFor(save, name).filter((o) => o.club !== club);
}

// Take the bid: he is sold (transfers.js does the move and the money).
export function accept(save, name, club) {
  const offer = offersFor(save, name).find((o) => o.club === club);
  if (!offer) return { why: 'That offer is gone.' };
  const p = contracts(save).find((x) => x.name === name);
  const why = p && sellBlocked(save, p);
  if (why) return { why };
  const sold = sellTo(save, name, club, offer.fee);
  delete save.selling[name];
  if (unhappy(save).some((u) => u.name === name)) nudge(save, { morale: 2 });
  return { ...sold, club: getClub(club).short };
}

// ---------- release ----------

// half of what is left on his contract (£m): wage is £k a week
export function payOff(player) {
  return round((player.wage * 52 * player.years) / 1000 * 0.5);
}

export function releaseBlocked(save, player) {
  const squad = getSquad(save.clubId);
  if (squad.length <= 22) return 'You need 22 players.';
  if (squad.filter((x) => x.pos === player.pos).length <= { GK: 2, DF: 6, MF: 6, FW: 3 }[player.pos]) return `Too few at ${player.pos}.`;
  if (payOff(player) > save.wages.kitty) return 'The kitty can\'t cover the pay-off.';
  return null;
}

// He goes for nothing; the kitty pays half his contract.
export function release(save, name) {
  const p = contracts(save).find((x) => x.name === name);
  if (!p) return { why: 'He is not at the club.' };
  const why = releaseBlocked(save, p);
  if (why) return { why };
  const cost = payOff(p);
  const base = getSquad(save.clubId).find((x) => x.name === name);
  (save.moves ??= []).push({ player: { ...base }, from: save.clubId, to: null });
  save.wages.kitty = round(save.wages.kitty - cost);
  delete save.contracts[name];
  delete save.squadState?.[name];
  delete save.selling?.[name];
  save.xi = (save.xi ?? []).map((n) => (n === name ? null : n));
  return { cost };
}
