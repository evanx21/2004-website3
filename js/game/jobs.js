// The job market (P180). When you are sacked, or a season is over, a few
// clubs in either division are looking for a head coach. Each one wants a name of a certain size:
// the bigger the club, the more reputation it asks for (reputation.js).
// Apply, and your chance is how far your name is above or below that.
// A club says yes or no once; an offer can be taken, and the new job starts
// in the summer, with the new season.
//
//   save.jobs = { key, ids: [clubId], why: { id: text }, tried: { id: 'offer' | 'no' } }
//   key = "season/matchday" when the list was made, so it changes each time

import { everyClubId, getClub, tierOf } from '../data.js';
import { clubRank } from './board.js';
import { MATCHDAYS } from './season.js';
import { reputation } from './reputation.js';
import { hash } from './contracts.js';

const OPENINGS = 5;

// Super League: 85 for the strongest squad, 28 for the weakest.
// Second Division: 30 down to 7, a place to start again.
export const needFor = (clubId) => (tierOf(clubId) === 2
  ? Math.round(30 - clubRank(clubId) * 1.2)
  : Math.round(85 - clubRank(clubId) * 3));

export function chanceFor(clubId, rep = reputation()) {
  return Math.max(3, Math.min(95, Math.round(50 + (rep - needFor(clubId)) * 2.5)));
}

// You can apply when out of work, or once the season is over.
export const canApply = (save) => Boolean(save?.sacked) || save?.season.played >= MATCHDAYS;

// a seeded shuffle, so the list doesn't change when the page is redrawn
function seeded(seed) {
  let x = seed || 1;
  return () => {
    x = (Math.imul(x ^ (x >>> 15), 2246822507) + 0x9e3779b9) >>> 0;
    return x / 2 ** 32;
  };
}

const REASONS = [
  (c) => `${c.coach?.name ?? 'The manager'} was sacked`,
  (c) => `${c.coach?.name ?? 'The manager'} resigned`,
  (c) => `${c.coach?.name ?? 'The manager'} retired`,
  (c) => `${c.coach?.name ?? 'The manager'} left for a national team`,
];

// The openings right now: a mix of clubs, at least two you could get.
export function openings(save) {
  const key = `${save.season.number}/${save.sacked?.md ?? save.season.played}`;
  if (save.jobs?.key === key) return save.jobs;

  const rand = seeded(hash(`jobs-${key}-${save.clubId}`));
  const rep = reputation();
  const others = everyClubId().filter((id) => id !== save.clubId);
  const shuffled = [...others].sort(() => rand() - 0.5);
  let ids = shuffled.slice(0, OPENINGS);

  // make sure there is something within reach
  const reachable = (id) => needFor(id) <= rep;
  const near = others.filter(reachable).sort((a, b) => needFor(b) - needFor(a));
  for (const id of near) {
    if (ids.filter(reachable).length >= 2) break;
    if (ids.includes(id)) continue;
    const drop = ids.filter((x) => !reachable(x)).sort((a, b) => needFor(b) - needFor(a))[0];
    ids = ids.map((x) => (x === drop ? id : x));
  }
  // nothing in reach at all: the weakest clubs always talk to you
  if (!ids.some(reachable)) {
    const weakest = [...others].sort((a, b) => needFor(a) - needFor(b)).slice(0, 2);
    ids = [...new Set([...weakest, ...ids])].slice(0, OPENINGS);
  }

  ids.sort((a, b) => needFor(b) - needFor(a));
  const why = Object.fromEntries(ids.map((id) => [id, REASONS[Math.floor(rand() * REASONS.length)](getClub(id))]));
  save.jobs = { key, ids, why, tried: {} };
  return save.jobs;
}

// One interview per club. Returns 'offer' or 'no'.
export function apply(save, clubId) {
  const jobs = openings(save);
  if (!jobs.ids.includes(clubId) || jobs.tried[clubId]) return jobs.tried[clubId];
  jobs.tried[clubId] = Math.random() * 100 < chanceFor(clubId) ? 'offer' : 'no';
  return jobs.tried[clubId];
}
