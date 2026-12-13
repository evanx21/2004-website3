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
  return selectEleven(clubId, formation, condition, { names, only });
}

// P310 only. This can change WHO starts, never the rating the match engine
// uses. The thresholds match the green, yellow and red fitness rings.
function rotationOrder(a, b) {
  if ((a.fitness < 70) !== (b.fitness < 70)) return a.fitness < 70 ? 1 : -1;
  const score = p => p.rating - 0.5 * Math.max(0, 85 - p.fitness);
  return score(b) - score(a) || b.fitness - a.fitness;
}

export function autoPickEleven(clubId, formation, condition, previous = []) {
  const xi = selectEleven(clubId, formation, condition, { order: rotationOrder });
  return keepPositions(xi, previous);
}

function keepPositions(xi, previous) {
  // Keep returning starters on their side of the pitch. A new ranking
  // within the same position group shouldn't shuffle the whole back four.
  previous.forEach((old, i) => {
    if (xi[i]?.pos !== old.pos) return;
    const index = xi.findIndex(p => p.name === old.name && p.pos === old.pos);
    if (index >= 0) [xi[i], xi[index]] = [xi[index], xi[i]];
  });
  return xi;
}

// Build every preset from the same fit XI. Switching from Heavy to Light
// restores players instead of rotating the rotated team a second time.
const ROTATIONS = [
  { key: 'strongest', label: 'Strongest XI', target: 0 },
  { key: 'light', label: 'Light rotation', target: 2 },
  { key: 'moderate', label: 'Moderate rotation', target: 4 },
  { key: 'heavy', label: 'Heavy rotation', target: 7 },
];

export function rotationOptions(clubId, formation, condition, previous = []) {
  // Today's ratings already include fatigue, growth and position penalties.
  // The strongest side breaks a tie on fitness. For rotation, give priority
  // to resting the players the fitness-based picker would leave out.
  const order = (a, b) => b.rating - a.rating || b.fitness - a.fitness;
  const best = selectEleven(clubId, formation, condition, { order });
  const fitXI = new Set(autoPickEleven(clubId, formation, condition).map(p => p.name));
  const bench = benchFor(clubId, best, condition)
    .map(p => onTheDay(p, p.pos, condition))
    .filter(p => p.fitness >= 70)
    .sort((a, b) => Number(b.fitness >= 85) - Number(a.fitness >= 85) || rotationOrder(a, b));

  // Pair tired starters with fresh cover first, keeping every change
  // within one position group. Never force a change just to hit a quota.
  const changes = [];
  for (const pos of ['DF', 'MF', 'FW', 'GK']) {
    const starters = best.filter(p => p.pos === pos && p.natural === pos)
      .sort((a, b) => a.fitness - b.fitness || a.rating - b.rating);
    const cover = bench.filter(p => p.pos === pos);
    starters.forEach((out, i) => {
      const sub = cover[i];
      if (!sub || sub.fitness < Math.min(85, out.fitness)) return;
      // Prefer a big fitness gain with little loss of quality. A fresh
      // keeper normally stays in goal unless outfield cover is thin.
      const priority = sub.fitness - out.fitness + sub.rating - out.rating
        - (pos === 'GK' && out.fitness >= 85 ? 20 : 0);
      changes.push({ slot: best.indexOf(out), sub, priority, tired: !fitXI.has(out.name) });
    });
  }
  changes.sort((a, b) => Number(b.tired) - Number(a.tired) || b.priority - a.priority);
  return ROTATIONS.map(plan => {
    const xi = [...best];
    const swaps = changes.slice(0, plan.target);
    for (const { slot, sub } of swaps) xi[slot] = sub;
    return { ...plan, rested: swaps.length, xi: keepPositions(xi, previous) };
  });
}

function selectEleven(clubId, formation, condition, { names = [], only, order }) {
  const pool = available(clubId, condition).filter((p) => !only || only.has(p.name));
  const slots = slotsFor(formation);
  const used = new Set();
  const picked = slots.map((slot, i) => {
    const player = pool.find((p) => p.name === names[i] && !used.has(p));
    if (player) used.add(player);
    return player ?? null;
  });

  const best = (slot, i, natural) => {
    // Keep the keeper separate, including when reopening a sheet that
    // needed an academy player because every available keeper was out.
    const protectKeeper = Boolean(order) || names[i] === `Academy ${slot.pos} ${i + 1}`;
    const rank = order ?? ((a, b) => b.rating - a.rating);
    return pool
      .filter(p => !used.has(p) && (!natural || p.pos === slot.pos))
      .filter(p => !protectKeeper || (slot.pos === 'GK') === (p.pos === 'GK'))
      .map(p => ({ player: p, today: onTheDay(p, slot.pos, condition) }))
      .sort((a, b) => rank(a.today, b.today))[0]?.player;
  };

  for (const natural of [true, false]) {
    slots.forEach((slot, i) => {
      if (picked[i]) return;
      const player = best(slot, i, natural);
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
