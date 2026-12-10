// The season: who plays whom, playing a matchday, and the league table.
//
// A season object is plain JSON so it can live in the save:
//   { number: 1, played: 0, rounds: [ [ { home, away, hg, ag }, ...10 ], ...12 ] }
// hg/ag stay null until the match is played.

import { data, allClubIds, tableName } from '../data.js';
import { playMatch } from './engine.js';

export const MATCHDAYS = 12;

// The fixtures come from a shuffled club list. Pure chance often gives you
// two clubs from the same country in a row (85% of draws), which feels like
// the list wasn't shuffled at all. So we draw again until your fixture list
// mixes the leagues: never the same country two weeks running, and at least
// two clubs from each of the other four leagues. That takes about 8 draws.
export function newSeason(number = 1, clubId = null) {
  let rounds;
  for (let tries = 0; tries < 500; tries++) {
    rounds = roundRobin(shuffle(allClubIds())).slice(0, MATCHDAYS);
    if (clubId === null || wellMixed(rounds, clubId)) break;
  }
  return { number, played: 0, rounds };
}

function wellMixed(rounds, clubId) {
  const league = leagueOf();
  const opponents = rounds.map((round) => {
    const m = round.find((x) => x.home === clubId || x.away === clubId);
    return league.get(m.home === clubId ? m.away : m.home);
  });
  if (opponents.some((l, i) => i > 0 && l === opponents[i - 1])) return false;
  const count = (l) => opponents.filter((x) => x === l).length;
  return data.leagues.every((l) => l.key === league.get(clubId) || count(l.key) >= 2);
}

// club id -> league key
function leagueOf() {
  return new Map(data.leagues.flatMap((l) => l.clubs.map((c) => [c.id, l.key])));
}

// "2026/27" for season 1, "2027/28" for season 2 ...
export function seasonLabel(season) {
  const year = parseInt(data.season, 10) + (season?.number ?? 1) - 1;
  return `${year}/${String(year + 1).slice(2)}`;
}

// The "circle method": keep the first club still and rotate everyone else
// one place each round. Every club meets every other club exactly once over
// 19 rounds; we only play the first 12.
function roundRobin(ids) {
  const n = ids.length;
  const rest = ids.slice(1);
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const order = [ids[0], ...rest];
    const round = [];
    for (let i = 0; i < n / 2; i++) {
      let home = order[i];
      let away = order[n - 1 - i];
      // swap every other pair so each club gets 6 home and 6 away games and
      // never more than 2 home (or away) games in a row
      const swap = i === 0 ? r % 2 === 1 : i % 2 === 0;
      if (swap) [home, away] = [away, home];
      round.push({ home, away, hg: null, ag: null });
    }
    rounds.push(round);
    rest.unshift(rest.pop());
  }
  return rounds;
}

// The user's match on a matchday (0-based), or null after the last one.
export function userFixture(season, clubId, md = season.played) {
  const match = season.rounds[md]?.find((m) => m.home === clubId || m.away === clubId);
  return match ? { ...match, md } : null;
}

// A matchday in two halves, so the user's game can be played live:
//   1. at kick-off, every other game of the matchday is played at once
//   2. at full time, the user's score is written in and the matchday counts
// Until then season.played doesn't move, so the table can't spoil anything.
export function playOtherMatches(season, clubId) {
  for (const match of season.rounds[season.played]) {
    if (match.home === clubId || match.away === clubId) continue;
    const result = playMatch(match.home, match.away);
    match.hg = result.hg;
    match.ag = result.ag;
  }
}

export function finishMatchday(season, clubId, hg, ag) {
  const match = season.rounds[season.played].find((m) => m.home === clubId || m.away === clubId);
  match.hg = hg;
  match.ag = ag;
  season.played += 1;
}

// The whole matchday at once (simulations and tests). userSide is the
// user's team ({ eleven, tactics, bench }, see club.js).
export function playMatchday(season, clubId, userSide = {}) {
  const md = season.played;
  const fixture = userFixture(season, clubId);
  const side = fixture.home === clubId ? 'home' : 'away';
  playOtherMatches(season, clubId);
  const result = playMatch(fixture.home, fixture.away, { [side]: userSide });
  finishMatchday(season, clubId, result.hg, result.ag);
  return { ...fixture, hg: result.hg, ag: result.ag, md, result, side };
}

// The league table after `upTo` matchdays.
// Sorted by points, then goal difference, then goals scored.
export function table(season, upTo = season.played) {
  const rows = new Map(allClubIds().map((id) => [id, {
    id, name: tableName(id), p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0,
  }]));

  for (const round of season.rounds.slice(0, upTo)) {
    for (const { home, away, hg, ag } of round) {
      if (hg === null) continue;
      record(rows.get(home), hg, ag);
      record(rows.get(away), ag, hg);
    }
  }

  return [...rows.values()].sort((a, b) =>
    b.pts - a.pts ||
    (b.gf - b.ga) - (a.gf - a.ga) ||
    b.gf - a.gf ||
    a.name.localeCompare(b.name));
}

function record(row, scored, conceded) {
  row.p += 1;
  row.gf += scored;
  row.ga += conceded;
  if (scored > conceded) { row.w += 1; row.pts += 3; }
  else if (scored === conceded) { row.d += 1; row.pts += 1; }
  else row.l += 1;
}

// 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd"
export function ordinal(n) {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
  return n + suffix;
}

function shuffle(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
