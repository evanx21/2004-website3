// Formations and team instructions, and what they do to a match.
//
// Every choice has three numbers:
//   own  - multiplies your expected goals
//   opp  - multiplies the other team's expected goals (lower is better for you)
//   tire - extra fitness your starters lose in the match (see club.js)

// Each formation lists its 11 slots, keeper first. x, y are the kick-off
// spot in metres (pitch 105 x 68, attacking to the right); push moves the
// player ahead of (+) or behind (-) his unit when attacking / defending.
// The live pitch (pitch.js) and the team sheet (P310) both use these.
const fb = (y) => ({ pos: 'DF', x: 22, y, push: { att: 7, def: 0 } });   // full-back
const cb = (y) => ({ pos: 'DF', x: 20, y, push: { att: 0, def: 0 } });
const wb = (y) => ({ pos: 'MF', x: 36, y, push: { att: 8, def: -6 } });  // wing-back
const cm = (y, att = 0, def = 0, x = 35) => ({ pos: 'MF', x, y, push: { att, def } });
const fw = (y, att = 0, def = 0, x = 49) => ({ pos: 'FW', x, y, push: { att, def } });
const GK = { pos: 'GK', x: 5, y: 34, push: { att: 0, def: 0 } };

export const FORMATIONS = {
  '4-3-3': {
    own: 1, opp: 1,
    note: 'Balanced, with three up front.',
    slots: [GK, fb(9), cb(26), cb(42), fb(59), cm(18, 2), cm(34, -5, -2), cm(50, 2), fw(12, 0, -3), fw(34, 4, 2), fw(56, 0, -3)],
  },
  '4-4-2': {
    own: 0.97, opp: 0.96,
    note: 'Two banks of four. Hard to break down.',
    slots: [GK, fb(9), cb(26), cb(42), fb(59), cm(10, 3), cm(27), cm(41), cm(58, 3), fw(27, 2), fw(41, 2)],
  },
  '4-2-3-1': {
    own: 1, opp: 0.95,
    note: 'Two holders shield the back four.',
    slots: [GK, fb(9), cb(26), cb(42), fb(59), cm(26, -6, -2, 31), cm(42, -6, -2, 31), cm(12, 6, 0, 42), cm(34, 8, 0, 43), cm(56, 6, 0, 42), fw(34, 5, 2, 52)],
  },
  '3-5-2': {
    own: 1.05, opp: 1.07,
    note: 'Wing-backs push on. Thin at the back.',
    slots: [GK, cb(18), cb(34), cb(50), wb(6), cm(22, 0, 0, 37), cm(34, -5, -2, 31), cm(46, 0, 0, 37), wb(62), fw(27, 2), fw(41, 2)],
  },
  '5-3-2': {
    own: 0.9, opp: 0.88,
    note: 'Park the bus. Few goals either way.',
    slots: [GK, { ...fb(6), push: { att: 9, def: 0 } }, cb(20), cb(34), cb(48), { ...fb(62), push: { att: 9, def: 0 } },
      cm(20), cm(34, -3), cm(48), fw(27), fw(41)],
  },
};

export const INSTRUCTIONS = {
  mentality: [
    { key: 'defensive', label: 'DEFENSIVE', own: 0.85, opp: 0.85, tire: 0, note: 'Fewer goals at both ends.' },
    { key: 'balanced', label: 'BALANCED', own: 1, opp: 1, tire: 0, note: 'No extra risk, no extra reward.' },
    { key: 'attacking', label: 'ATTACKING', own: 1.15, opp: 1.2, tire: 0, note: 'More chances, more space behind.' },
  ],
  pressing: [
    { key: 'low', label: 'LOW BLOCK', own: 0.95, opp: 0.9, tire: -4, note: 'Sit deep and save legs.' },
    { key: 'normal', label: 'NORMAL', own: 1, opp: 1, tire: 0, note: 'Press when the moment is right.' },
    { key: 'high', label: 'HIGH PRESS', own: 1.06, opp: 0.96, tire: 8, note: 'Win it high, but legs tire fast.' },
  ],
  tempo: [
    { key: 'slow', label: 'SLOW', own: 0.93, opp: 0.93, tire: -3, note: 'Keep the ball, slow the game.' },
    { key: 'normal', label: 'NORMAL', own: 1, opp: 1, tire: 0, note: 'Play the game as it comes.' },
    { key: 'fast', label: 'FAST', own: 1.07, opp: 1.07, tire: 5, note: 'Go direct. Open game, tired legs.' },
  ],
};

export const DEFAULT_TACTICS = { formation: '4-3-3', mentality: 'balanced', pressing: 'normal', tempo: 'normal' };

export function slotsFor(formation) {
  return (FORMATIONS[formation] ?? FORMATIONS['4-3-3']).slots;
}

export function choice(group, key) {
  return INSTRUCTIONS[group].find((c) => c.key === key) ?? INSTRUCTIONS[group][1];
}

// All the choices multiplied together.
export function tacticEffect(tactics = DEFAULT_TACTICS) {
  const parts = [
    FORMATIONS[tactics.formation] ?? FORMATIONS['4-3-3'],
    choice('mentality', tactics.mentality),
    choice('pressing', tactics.pressing),
    choice('tempo', tactics.tempo),
  ];
  return {
    own: parts.reduce((v, p) => v * p.own, 1),
    opp: parts.reduce((v, p) => v * p.opp, 1),
    tire: parts.reduce((v, p) => v + (p.tire ?? 0), 0),
  };
}
