// The job market (P180). Apply when unemployed or between seasons. In a
// job, an exceptional run can bring an offer without an application.
//
//   save.jobs = { key, ids: [clubId], why: { id: text }, tried: { id: 'offer' | 'no' }, direct }
//   key = "season/matchday" when the list was made, so it changes each time
//   direct = the club making a direct offer while the manager is employed

import { everyClubId, getClub, tierOf } from '../data.js';
import { clubState, newGame } from '../save.js';
import { clubRank, recordDeparture, target } from './board.js';
import { clubsIn, formOf, MATCHDAYS, table } from './season.js';
import { calendar } from './calendar.js';
import { nextDivisions } from './divisions.js';
import { reputation } from './reputation.js';
import { hash } from './contracts.js';

const OPENINGS = 5;
const APPROACH_GAP = 7;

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
const jobKey = (save) => `${save.season.number}/${save.season.played}`;

// Both leagues already play every weekend. Use the actual draw, including
// any previous promotions, for the preview and the handover.
export function seasonForClub(save, clubId) {
  return [save.season, save.other].find(s => s && clubsIn(s).includes(clubId));
}

// Offers live in the season save, independently of the five weekly listings.
// Two decision windows: after MD5, for example, decide before MD7 kicks off.
export function activeApproach(save) {
  const offer = save?.approaches?.at(-1);
  if (!offer || offer.declined || save.live || canApply(save) || offer.from !== save.clubId) return null;
  return save.season.played >= offer.md && save.season.played < offer.expires ? offer : null;
}

// Called once at full time. Reopening P180 never rolls a new offer.
export function updateApproach(save) {
  if (!save?.season || save.live || canApply(save)) return null;
  const { clubId, season, other } = save;
  const md = season.played;
  const history = save.approaches ??= [];
  if (md - (save.joinedAfter ?? 0) < 5 || (history.length && md - history.at(-1).md < APPROACH_GAP)) return null;

  const form = formOf(season, clubId);
  const points = form.reduce((total, r) => total + (r === 'W' ? 3 : r === 'D' ? 1 : 0), 0);
  if (points < 10) return null;
  const standings = table(season);
  const place = standings.findIndex(r => r.id === clubId) + 1;
  const ahead = target(clubId).place - place;
  if (points < 12 && place > 3 && ahead < 3) return null;

  // A successful manager can attract peers or step up a division. Prefer
  // ambitious clubs behind their board's target, never a top-three side.
  const current = needFor(clubId);
  const reach = Math.max(current, reputation() + points + Math.max(0, ahead));
  const leagues = [standings];
  if (tierOf(clubId) === 2 && other) leagues.push(table(other));
  let best = null;
  for (const rows of leagues) {
    for (const [i, { id }] of rows.entries()) {
      if (i < 3 || id === clubId || history.some(h => h.clubId === id || h.from === id)) continue;
      const need = needFor(id);
      if (need > reach || need < current - 20) continue;
      const gap = i + 1 - target(id).place;
      const score = need + 2 * gap;
      if (!best || score > best.score) best = { id, score };
    }
  }
  if (!best) return null;
  const offer = { clubId: best.id, from: clubId, md, expires: Math.min(md + 2, MATCHDAYS) };
  history.push(offer);
  delete save.jobs;
  return offer;
}

export function declineApproach(save, clubId) {
  const offer = activeApproach(save);
  if (!offer || offer.clubId !== clubId) return false;
  offer.declined = true;
  delete save.jobs;
  return true;
}

// The UI calls this only after successfully saving the new appointment.
export function recordMove(save, clubId) {
  if (!clubId || activeApproach(save)?.clubId !== clubId) return false;
  recordDeparture(save, clubId);
  return true;
}

export function acceptJob(save, clubId, colour) {
  if (!save?.season || save.live || clubId === save.clubId || !getClub(clubId)) return null;
  const { jobs, season, other, moves, divisions, stats } = save;
  const applied = canApply(save) && jobs?.key === jobKey(save) && jobs.direct !== clubId
    && jobs.ids?.includes(clubId) && jobs.tried?.[clubId] === 'offer';
  if (!applied && activeApproach(save)?.clubId !== clubId) return null;
  if (other && (other.number !== season.number || other.played !== season.played)) return null;

  if (season.played >= MATCHDAYS) {
    return newGame(clubId, colour, season.number + 1, undefined, { moves, divisions: nextDivisions(save) });
  }

  const league = seasonForClub(save, clubId);
  if (!league) return null;
  const next = {
    ...clubState(clubId, colour, undefined, { moves }),
    season: league,
    other: league === season ? other : season,
    divisions,
    stats,
    joinedAfter: season.played,
    approaches: save.approaches ?? [],
  };
  // Keep the date without inheriting the previous club's training or news.
  if (save.cal?.md === season.played) calendar(next).day = save.cal.day;
  return next;
}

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
  // Older saves may already contain five good results when first opened.
  if (!save.approaches) updateApproach(save);
  const key = jobKey(save);
  const offer = activeApproach(save);
  if (save.jobs?.key === key && save.jobs.direct === offer?.clubId) {
    // Five rejections used to leave an unemployed manager with only a reset.
    // Keep the refusals, but let one different club make a direct offer.
    const { ids, tried, why } = save.jobs;
    if (save.sacked && ids.every(id => tried[id] === 'no')) {
      const [id] = everyClubId().filter(id => id !== save.clubId && !tried[id])
        .sort((a, b) => needFor(a) - needFor(b));
      if (id != null) {
        ids[ids.length - 1] = id;
        why[id] = 'The board needs a manager now';
        tried[id] = 'offer';
      }
    }
    return save.jobs;
  }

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
  const tried = {};
  if (offer) {
    const { clubId, expires } = offer;
    ids = [clubId, ...ids.filter(id => id !== clubId)].slice(0, OPENINGS);
    why[clubId] = `Direct offer · Reply before MD ${expires}`;
    tried[clubId] = 'offer';
  }
  save.jobs = { key, ids, why, tried, direct: offer?.clubId };
  return save.jobs;
}

// One interview per club. Returns 'offer' or 'no'.
export function apply(save, clubId) {
  const jobs = openings(save);
  if (!canApply(save) || !jobs.ids.includes(clubId) || jobs.tried[clubId]) return jobs.tried[clubId];
  jobs.tried[clubId] = Math.random() * 100 < chanceFor(clubId) ? 'offer' : 'no';
  return jobs.tried[clubId];
}
