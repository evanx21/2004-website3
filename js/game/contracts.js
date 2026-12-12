// Contracts at your club: how many seasons each player has left, what he
// is paid, and the board's wage budget.
//
//   save.contracts = { "Bukayo Saka": { years: 2, wage: 160 }, ... }  wage in £k a week
//   save.wages     = { base, budget, kitty }  base: the squad's wage bill when
//                    you arrived; budget: what the board lets you spend on
//                    wages this season; kitty: transfer funds in £m (transfers.js)
//   save.talks     = { "Bukayo Saka": md }  walked out of talks on matchday md
//
// Contracts are made up (from the player's name and rating) the first time
// they are needed. At the end of a season every contract loses a year, and
// players with none left go; an academy kid takes each one's place.
// Renewing costs a raise. The budget only grows if the board is happy, so
// you can't keep everyone.

import { data, getSquad, getClub, allPlayerNames } from '../data.js';
import { confidence, morale, nudge } from './board.js';
import { shortName } from './squad.js';
import { has } from './boardroom.js';

export const NEW_YEARS = 3; // a renewed deal runs for three more seasons

// a fair wage for a rating: 70 -> £22k, 80 -> £82k, 90 -> £306k a week
export const wageFor = (rating) => Math.max(5, Math.round(6 * 1.14 ** (rating - 60)));

// "£250k" / "£2.41m"
export const money = (k) => (k >= 1000 ? `£${(k / 1000).toFixed(2)}m` : `£${Math.round(k)}k`);

// the same small number for the same text, every time
export function hash(text) {
  let h = 2166136261;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 16777619);
  return h >>> 0;
}

export function firstDeal(player) {
  const h = hash(player.name);
  const years = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4][h % 10];
  const wage = Math.round(wageFor(player.rating) * (0.85 + ((h >>> 8) % 31) / 100));
  return { years, wage };
}

const plusOf = (save, name) => save.squadState?.[name]?.plus ?? 0;

// Everyone at the club with a contract (made now if missing), and the budget.
// Changes the save; the caller writes it.
export function contracts(save) {
  const squad = getSquad(save.clubId);
  save.contracts ??= {};
  for (const p of squad) save.contracts[p.name] ??= firstDeal(p);
  if (!save.wages) {
    const base = squad.reduce((sum, p) => sum + save.contracts[p.name].wage, 0);
    save.wages = { base, budget: budgetFor(base, confidence(save)) };
  }
  save.wages.kitty ??= Math.round(save.wages.base / 40); // older saves had none
  return squad.map((p) => ({
    ...p,
    rating: p.rating + plusOf(save, p.name),
    ...save.contracts[p.name],
    locked: save.talks?.[p.name] === save.season.played,
  }));
}

// the board pays more when it trusts you: confidence 30 -> +7%, 90 -> +17%
const budgetFor = (base, conf) => Math.round(base * (1.02 + conf / 600));

export function wageBill(save) {
  return contracts(save).reduce((sum, p) => sum + p.wage, 0);
}

export const expiring = (save) => contracts(save).filter((p) => p.years <= 1);

// What he asks for: at least his market rate (growth counts), plus 8-19%.
// The same all week, so asking again doesn't change it.
export function demand(save, name) {
  const p = contracts(save).find((x) => x.name === name);
  if (!p) return null;
  const base = Math.max(p.wage, wageFor(p.rating));
  const extra = 0.08 + (hash(`${name}/${save.season.number}/${save.season.played}`) % 12) / 100;
  return Math.round(base * (1 + extra));
}

// The low offer: 15% under what he asks.
export const lowOffer = (ask) => Math.round(ask * 0.85);

// A low offer works more often when the dressing room is happy:
// morale 30 -> 17%, 60 -> 37%, 90 -> 57%
export const lowChance = (save) => Math.min(0.6, Math.max(0.15, 0.17 + (morale(save) - 30) / 150));

// Sign him up for NEW_YEARS seasons at this wage.
// Returns 'signed', 'budget' (the board says no) or 'walked' (low offer refused).
export function offer(save, name, wage, low = false) {
  const list = contracts(save);
  const p = list.find((x) => x.name === name);
  if (!p || p.locked) return null;
  const after = list.reduce((sum, x) => sum + x.wage, 0) - p.wage + wage;
  if (after > save.wages.budget) return 'budget';
  if (low && Math.random() > lowChance(save)) {
    (save.talks ??= {})[name] = save.season.played;
    nudge(save, { morale: -2 }); // the dressing room hears about it
    return 'walked';
  }
  save.contracts[name] = { years: NEW_YEARS, wage };
  return 'signed';
}

// ---------- the end of the season ----------

const FIRST = {
  GB: ['Alfie', 'Harry', 'Jude', 'Kai', 'Leo', 'Mason', 'Noah', 'Ollie', 'Reece', 'Tom'],
  ES: ['Adrián', 'Bruno', 'Dani', 'Hugo', 'Iker', 'Javi', 'Marc', 'Nico', 'Pablo', 'Unai'],
  IT: ['Andrea', 'Davide', 'Filippo', 'Gianluca', 'Luca', 'Marco', 'Matteo', 'Pietro', 'Simone', 'Tommaso'],
  DE: ['Ben', 'Felix', 'Finn', 'Jonas', 'Lukas', 'Max', 'Niklas', 'Paul', 'Tim', 'Tom'],
  FR: ['Adam', 'Enzo', 'Hugo', 'Lucas', 'Mathis', 'Nathan', 'Rayan', 'Sacha', 'Théo', 'Yanis'],
};
const LAST = {
  GB: ['Archer', 'Bennett', 'Carter', 'Doyle', 'Fletcher', 'Hughes', 'Marsh', 'Palmer', 'Riley', 'Walsh'],
  ES: ['Castro', 'Delgado', 'Fuentes', 'Herrera', 'Ibáñez', 'Lozano', 'Molina', 'Ortega', 'Rubio', 'Vidal'],
  IT: ['Bianchi', 'Colombo', 'Esposito', 'Ferrari', 'Galli', 'Greco', 'Marino', 'Rizzo', 'Romano', 'Villa'],
  DE: ['Bauer', 'Becker', 'Fischer', 'Hoffmann', 'Keller', 'Krüger', 'Lang', 'Neumann', 'Schulz', 'Wolf'],
  FR: ['Bernard', 'Blanc', 'Durand', 'Fontaine', 'Garnier', 'Girard', 'Lambert', 'Mercier', 'Petit', 'Roux'],
};

const NATION = { GB: 'England', ES: 'Spain', IT: 'Italy', DE: 'Germany', FR: 'France' };

// born 17 or 18 years before the season he comes up in
function academyKid(leaver, country, taken, bonus = 0, year = 2027) {
  const first = FIRST[country] ?? FIRST.GB;
  const last = LAST[country] ?? LAST.GB;
  let name;
  do {
    name = `${first[Math.floor(Math.random() * first.length)]} ${last[Math.floor(Math.random() * last.length)]}`;
  } while (taken.has(name));
  taken.add(name);
  const born = `${year - 18 + Math.floor(Math.random() * 2)}-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}-15`;
  return { name, pos: leaver.pos, role: leaver.role, rating: 60 + bonus + Math.floor(Math.random() * 9), nat: NATION[country] ?? 'England', born };
}

// What happens when NEW SEASON is pressed: the moves, contracts and budget
// to carry into next season, and news lines for the first week.
export function seasonEnd(save) {
  const list = contracts(save);
  const club = getClub(save.clubId);
  const taken = allPlayerNames();
  const moves = [...(save.moves ?? [])];
  const deals = {};
  const news = [];

  for (const p of list) {
    if (p.years > 1) {
      deals[p.name] = { years: p.years - 1, wage: p.wage };
      continue;
    }
    const year = parseInt(data.season, 10) + save.season.number; // next season
    const kid = academyKid(p, club.country, taken, has(save, 'academy') ? 5 : 0, year); // a youth academy (boardroom.js)
    moves.push({ player: { name: p.name, pos: p.pos, role: p.role, rating: p.rating - plusOf(save, p.name) }, from: save.clubId, to: null });
    moves.push({ player: kid, from: null, to: save.clubId });
    deals[kid.name] = { years: NEW_YEARS, wage: wageFor(kid.rating) };
    news.push(`${shortName(p.name)} left. ${shortName(kid.name)} (${kid.pos} ${kid.rating}) is up.`);
  }

  const conf = Math.max(50, confidence(save));
  const wages = {
    base: save.wages.base,
    budget: budgetFor(save.wages.base, conf),
    // the board tops up the transfer kitty: more when it is happy
    // less what is still owed for deals paid in instalments (transfers.js)
    kitty: Math.max(0, Math.round(save.wages.kitty + (save.wages.base / 80) * (0.5 + conf / 100) - (save.wages.owed ?? 0))),
    owed: 0,
  };
  return { moves, contracts: deals, wages, news };
}
