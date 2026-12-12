// The game's own calendar. Real dates don't matter: every season starts
// in the summer transfer window, with matchday 1 on the mid-August Saturday
// (the 12th to the 18th), one matchday a week after that, and four weekends off for
// international breaks. Season 1 is 2026/27 (data.season):
//
//   MD 1  Sat 15 Aug 2026          MD 19  Sat 16 Jan 2027
//   MD 4  Sat 12 Sep (after the September break) ...
//   MD 38 Sat 29 May 2027
//
// The transfer windows follow the calendar, like the real ones: summer
// until 1 September (the first three matchdays), winter through January.
// The week before a matchday runs Monday to Sunday around its Saturday
// (calendar.js), so "today" is a date too.

import { data } from '../data.js';

const FIRST = { month: 7, day: 12 };  // matchday 1: the first Saturday from 12 August (months count from 0)
const BREAKS = [3, 7, 11, 28];        // no game the weekend after this many matchdays

export const DAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// the year the season starts in: 2026 for season 1
export const startYear = (season) => parseInt(data.season, 10) + (season?.number ?? 1) - 1;

// the Saturday of matchday md (0-based); after the last one, a week later
export function matchDate(season, md) {
  const weeks = md + BREAKS.filter((b) => b <= md).length;
  const d = new Date(Date.UTC(startYear(season), FIRST.month, FIRST.day));
  d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay()) % 7) + weeks * 7); // to the Saturday
  return d;
}

// a day (0 = Monday ... 6 = Sunday) of the week that leads to matchday md
export function dayDate(season, md, day) {
  const d = matchDate(season, md);
  d.setUTCDate(d.getUTCDate() + day - 5);
  return d;
}

// today in the game: the calendar day of this week (calendar.js keeps it)
export function today(save) {
  const md = save.season.played;
  const day = save.cal?.md === md ? save.cal.day : 0;
  return dayDate(save.season, md, day);
}

// "Wed 12 Aug" / "Wed 12 Aug 2026" / "12 Aug"
export const short = (d) => `${DAY[(d.getUTCDay() + 6) % 7]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;
export const long = (d) => `${short(d)} ${d.getUTCFullYear()}`;
export const dayMonth = (d) => `${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`;

// Is a transfer window open in the week of this matchday?
// Summer: the Saturday is on or before 1 September. Winter: in January
// (or 1-2 February, when the window shuts).
export function windowWeek(season, md) {
  const d = matchDate(season, md);
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  return m === 6 || m === 7 || (m === 8 && day <= 1) || m === 0 || (m === 1 && day <= 2);
}
