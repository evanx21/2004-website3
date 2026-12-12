// Picking a starting eleven from a club's squad.
//
// A player on the pitch looks like
//   { name, pos, natural, role, base, fitness, rating }
// pos is the slot he plays today, natural his usual group (GK/DF/MF/FW),
// base his EA rating and rating what he is worth today: lower when he is
// tired or playing out of position.

import { getSquad, getClub } from '../data.js';
import { slotsFor, FORMATIONS } from './tactics.js';

// rating lost for playing in the wrong group
const OUT_OF_POSITION = {
  GK: { GK: 0, DF: 30, MF: 30, FW: 30 },
  DF: { GK: 30, DF: 0, MF: 5, FW: 12 },
  MF: { GK: 30, DF: 5, MF: 0, FW: 5 },
  FW: { GK: 30, DF: 12, MF: 5, FW: 0 },
};

// A player at 70 fitness is 6 points worse than when fresh.
const FITNESS_COST = 0.2;

// condition(name) -> { fitness, out } for the user's club; other clubs are
// always fresh and fit.
const FRESH = () => ({ fitness: 100, out: 0 });

// plus: rating points the player has gained from growth (club.js)
export function onTheDay(player, slotPos, condition = FRESH) {
  const { fitness, plus = 0 } = condition(player.name);
  const base = player.rating + plus;
  const rating = base
    - OUT_OF_POSITION[slotPos][player.pos]
    - Math.max(0, 100 - fitness) * FITNESS_COST;
  return { ...player, pos: slotPos, natural: player.pos, base, fitness, rating: Math.round(rating) };
}

export function available(clubId, condition = FRESH) {
  return getSquad(clubId).filter((p) => condition(p.name).out === 0);
}

// The best eleven for a formation.
// names: a team sheet to start from (the user's pick). Anyone on it who is
// fit keeps his slot. Empty slots are then filled in two passes: first with
// the best player who naturally plays there, and only if there is none, with
// the best player from another position (who loses some rating, see above).
// only: if given, a Set of names to choose from (used when changing formation).
export function pickEleven(clubId, formation = '4-3-3', condition = FRESH, names = [], only = null) {
  const pool = available(clubId, condition).filter((p) => !only || only.has(p.name));
  const slots = slotsFor(formation);
  const used = new Set();
  const picked = slots.map((slot, i) => {
    const player = pool.find((p) => p.name === names[i] && !used.has(p));
    if (player) used.add(player);
    return player ?? null;
  });

  const best = (slot, ok) => pool
    .filter((p) => !used.has(p) && ok(p))
    .sort((a, b) => onTheDay(b, slot.pos, condition).rating - onTheDay(a, slot.pos, condition).rating)[0];

  for (const natural of [true, false]) {
    slots.forEach((slot, i) => {
      if (picked[i]) return;
      const player = best(slot, (p) => !natural || p.pos === slot.pos);
      if (player) {
        picked[i] = player;
        used.add(player);
      }
    });
  }

  return slots.map((slot, i) => onTheDay(
    picked[i] ?? { name: `Academy ${slot.pos} ${i + 1}`, pos: slot.pos, role: slot.pos, rating: 60 },
    slot.pos, condition));
}

// Everyone fit who isn't in the eleven, best first.
export function benchFor(clubId, eleven, condition = FRESH) {
  const playing = new Set(eleven.map((p) => p.name));
  return available(clubId, condition)
    .filter((p) => !playing.has(p.name))
    .sort((a, b) => b.rating - a.rating);
}

// Other clubs (and Stage 3 code) just play their best 4-3-3.
// The shape a club plays: its head coach's favourite (clubs.json "coach").
export function shapeOf(clubId) {
  const shape = getClub(clubId)?.coach?.formation;
  return FORMATIONS[shape] ? shape : '4-3-3';
}

export function bestEleven(clubId) {
  return pickEleven(clubId, shapeOf(clubId));
}

// Team rating = average rating of the eleven on the pitch.
export function rating(eleven) {
  return eleven.reduce((sum, p) => sum + p.rating, 0) / eleven.length;
}

// Little words that belong to the surname: "van Dijk", "Mac Allister", "de Jong"
const PARTICLES = new Set(['van', 'von', 'de', 'der', 'den', 'da', 'di', 'dos', 'del', 'le', 'la', 'ben', 'mac']);
// Korean names in the EA data are written surname first: "Kim Min Jae"
const SURNAME_FIRST = new Set(['Kim', 'Lee', 'Son', 'Park']);

// "Bukayo Saka" -> "Saka", "Virgil van Dijk" -> "van Dijk", "Pedri" -> "Pedri"
export function shortName(name) {
  const parts = name.split(' ');
  if (parts.length === 1) return name;
  if (parts.length === 3 && SURNAME_FIRST.has(parts[0])) return parts[0];
  // keep "Jr." style suffixes with the word before them
  let start = /^(jr\.?|sr\.?|ii|iii)$/i.test(parts.at(-1)) ? parts.length - 2 : parts.length - 1;
  while (start > 1 && PARTICLES.has(parts[start - 1].toLowerCase())) start -= 1;
  return parts.slice(start).join(' ');
}
