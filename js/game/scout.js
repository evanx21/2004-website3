// Scouting: every club has a way of playing (data/clubs.json "style"), and
// every way of playing has a weak spot. Pick the tactic that hits it and you
// get the better of the game; pick the one it feeds on and they do.
//
// It's the one thing in TACTICS that depends on the opponent, so the plan
// changes every week instead of being set once and forgotten.
//
//   blurb   - the scout's summary (fits after "SCOUT ARS: " on one row)
//   counter - the tactic that beats this style
//   feeds   - the tactic this style loves to play against (or null)

import { getClub } from '../data.js';

export const STYLES = {
  press: {
    label: 'PRESSING',
    blurb: 'Press high, hunt in packs.',
    counter: { group: 'tempo', keys: ['fast'], name: 'FAST tempo' },
    feeds: { group: 'tempo', keys: ['slow'], name: 'SLOW tempo' },
    good: 'Going direct is beating their press.',
    bad: 'Their press is eating us alive.',
    tip: 'Go FAST and play over their press.',
  },
  possession: {
    label: 'PASSING',
    blurb: 'Keep the ball for ages.',
    counter: { group: 'pressing', keys: ['high'], name: 'HIGH PRESS' },
    feeds: { group: 'pressing', keys: ['low'], name: 'LOW BLOCK' },
    good: 'Our press has knocked them off their game.',
    bad: 'Sitting deep lets them pass around us.',
    tip: 'Press HIGH so they never settle.',
  },
  counter: {
    label: 'COUNTER',
    blurb: 'Sit back, break at speed.',
    counter: { group: 'tempo', keys: ['slow'], name: 'SLOW tempo' },
    feeds: { group: 'mentality', keys: ['attacking'], name: 'ATTACKING' },
    good: 'Keeping the ball has killed their breaks.',
    bad: 'We keep leaving space for their breaks.',
    tip: 'Play SLOW. Give them nothing.',
  },
  bus: {
    label: 'LOW BLOCK',
    blurb: 'Ten men behind the ball.',
    counter: { group: 'mentality', keys: ['attacking'], name: 'ATTACKING' },
    feeds: { group: 'mentality', keys: ['defensive'], name: 'DEFENSIVE' },
    good: 'Throwing men forward is opening them up.',
    bad: 'Two teams sitting deep. Nobody will score.',
    tip: 'Go ATTACKING to break them down.',
  },
  wings: {
    label: 'WINGS',
    blurb: 'Everything down the wings.',
    counter: { group: 'formation', keys: ['3-5-2', '5-3-2'], name: 'WING-BACKS' },
    feeds: null,
    good: 'Our wing-backs have shut down the flanks.',
    bad: null,
    tip: 'Use wing-backs: 3-5-2 or 5-3-2.',
  },
};

// Getting it right is worth about 4 rating points either way.
const HIT = { own: 1.12, opp: 0.9 };
const MISS = { own: 0.92, opp: 1.12 };
const EVEN = { own: 1, opp: 1 };

export function styleOf(clubId) {
  // the head coach decides how a club plays; the club's old way otherwise
  const club = getClub(clubId);
  const key = STYLES[club?.coach?.style] ? club.coach.style : club?.style;
  return STYLES[key] ? key : null;
}

// How your tactics fare against a style:
//   { result: 'hit' | 'miss' | null, own, opp } (own/opp multiply xG)
export function matchup(tactics, styleKey) {
  const style = STYLES[styleKey];
  if (!tactics || !style) return { result: null, ...EVEN };
  const uses = (rule) => rule && rule.keys.includes(tactics[rule.group]);
  if (uses(style.counter)) return { result: 'hit', ...HIT };
  if (uses(style.feeds)) return { result: 'miss', ...MISS };
  return { result: null, ...EVEN };
}

// What the assistant says about it at half-time.
export function coachLine(tactics, styleKey) {
  const style = STYLES[styleKey];
  if (!style) return null;
  const { result } = matchup(tactics, styleKey);
  if (result === 'hit') return `Coach: "${style.good}"`;
  if (result === 'miss') return `Coach: "${style.bad} ${style.tip}"`;
  return `Coach: "${style.tip}"`;
}
