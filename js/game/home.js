// Home and away. Pure game rules; the distances come from api/weather.js.
//
//   home edge - the home side plays as if it were 1.6 rating points
//               better (engine.js): about +8% goals for the home side and
//               -8% for the visitors, which gives real-league results:
//               roughly 45% home wins, 25% draws, 30% away wins.
//   crowd     - your home crowd follows your last three home games: win
//               them and the ground is a fortress, lose them and it turns.
//   derby     - two clubs from the same city: no home edge, no travel,
//               more cards, and everything counts one and a half times.
//   travel    - the away side starts a little tired after a long trip.

import { getClub } from '../data.js';

export const HOME_EDGE = 1.6; // rating points

// ---------- derbies ----------

const DERBY_NAMES = {
  London: 'London derby',
  Madrid: 'Madrid derby',
  Milan: 'Milan derby',
  Manchester: 'Manchester derby',
};
const NORTH_LONDON = ['ARS', 'TOT'];

// 'Madrid derby', or null if it isn't one
export function derby(homeId, awayId) {
  const home = getClub(homeId);
  const away = getClub(awayId);
  if (!home || !away || home.city !== away.city) return null;
  if (NORTH_LONDON.includes(home.short) && NORTH_LONDON.includes(away.short)) return 'North London derby';
  return DERBY_NAMES[home.city] ?? `${home.city} derby`;
}

// ---------- the home crowd ----------

const MOODS = [
  { min: 3, word: 'FORTRESS' },
  { min: 2, word: 'ROCKING' },
  { min: 0, word: 'BEHIND YOU' },
  { min: -1, word: 'RESTLESS' },
  { min: -3, word: 'TURNING' },
];

// Your last three home results (+1 win, 0 draw, -1 loss) set the mood.
// Each one moves the home edge by 0.6 rating points.
export function crowd(season, clubId, upTo = season.played) {
  const results = season.rounds.slice(0, upTo)
    .map((round) => round.find((m) => m.home === clubId))
    .filter((m) => m && m.hg !== null)
    .slice(-3)
    .map((m) => Math.sign(m.hg - m.ag));
  const score = results.reduce((a, b) => a + b, 0);
  return { score, word: MOODS.find((m) => score >= m.min).word, edge: HOME_EDGE + score * 0.6 };
}

// The home edge for a fixture, in rating points. The user's own crowd
// follows the user's form; other clubs' crowds are just loud.
export function homeEdge(season, clubId, fixture) {
  if (derby(fixture.home, fixture.away)) return 0;
  return fixture.home === clubId ? crowd(season, clubId).edge : HOME_EDGE;
}

// rating points -> "+12%" (how much more the home side scores)
export const edgePercent = (edge) => `${edge >= 0 ? '+' : ''}${Math.round((Math.exp(edge * 0.05) - 1) * 100)}%`;

// ---------- travel ----------

// Energy the away side has lost before kick-off: 1 point per 300 km, at
// most 5 (Madrid to Manchester, ~1,450 km, costs about 5).
export const travelTiredness = (km) => Math.min(5, Math.max(0, km) / 300);

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return Math.round(2 * 6371 * Math.asin(Math.sqrt(h)));
}
