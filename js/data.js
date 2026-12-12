// Our own data files. Loaded once when the site starts (see main.js).

// Two divisions of 20 clubs: the Super League and, under it, the Second
// Division (clubs.json "second"). "leagues" are only the countries the
// clubs come from, used to split the club lists on P200.
// Which club plays in which division changes with promotion and relegation,
// so that lives in the save (save.divisions, see setDivisions below);
// clubs.json only gives the starting line-up.
export const data = {
  competition: '',
  season: '',
  leagues: [], // Super League clubs at the start: [{ key, name, clubs: [{ id, name, short, strength }] }]
  second: [],  // Second Division clubs at the start, the same shape
  secondName: 'Second Division',
  squads: {},  // club id -> [{ name, pos: GK/DF/MF/FW, role: EA position, rating }]
};

let clubIndex = new Map(); // id -> { ...club, league: country key }

// squads.json as it came, before anyone left or joined (see setMoves)
let baseSquads = null;
let movesKey = '[]';

export async function loadData() {
  const [clubs, squads, faces, bios] = await Promise.all([
    fetch('data/clubs.json').then((r) => r.json()),
    fetch('data/squads.json').then((r) => r.json()),
    // photos and bios are nice extras: the game works without them
    fetch('data/photos.json').then((r) => r.json()).catch(() => ({})),
    fetch('data/bio.json').then((r) => r.json()).catch(() => ({})),
  ]);
  photos = faces;
  bio = bios;
  data.competition = clubs.competition;
  data.season = clubs.season;
  data.leagues = clubs.leagues;
  data.second = clubs.second?.leagues ?? [];
  data.secondName = clubs.second?.competition ?? 'Second Division';
  clubIndex = new Map([...data.leagues, ...data.second]
    .flatMap((l) => l.clubs.map((c) => [c.id, { ...c, league: l.key }])));
  applyDivisions(pendingDivisions);
  baseSquads = squads;
  data.squads = structuredClone(squads);
  applyMoves(pendingMoves);
}

// Players who left or joined a club during your career, kept in the save:
//   save.moves = [{ player: { name, pos, role, rating }, from: id|null, to: id|null }]
// from null = new to the league (an academy kid); to null = gone (out of
// contract). The squads are rebuilt from squads.json plus the moves, in order,
// whenever a save is loaded or written with a different list.
let pendingMoves = [];

export function setMoves(moves = []) {
  if (!baseSquads) {
    pendingMoves = moves;
    return;
  }
  applyMoves(moves);
}

function applyMoves(moves = []) {
  const key = JSON.stringify(moves);
  if (key === movesKey) return;
  movesKey = key;
  data.squads = structuredClone(baseSquads);
  for (const { player, from, to } of moves) {
    if (from) data.squads[from] = (data.squads[from] ?? []).filter((p) => p.name !== player.name);
    if (to) (data.squads[to] ??= []).push({ ...player });
  }
}

// A player's photo: a cutout PNG from TheSportsDB, looked up once by name
// and kept in data/photos.json ({ name: url }). Academy kids have none.
let photos = {};

export function photoOf(name) {
  return photos[name] ?? null;
}

// A player's nationality and date of birth, from data/bio.json
// ({ name: { nat: "Spain", born: "2002-11-25" } }, tools/fetch-ea-bio.mjs).
// Academy kids carry their own (contracts.js). Unknown: nulls.
let bio = {};

export function bioOf(player) {
  const known = bio[player.name] ?? {};
  return { nat: player.nat ?? known.nat ?? null, born: player.born ?? known.born ?? null };
}

// His age on 1 August of the season being played (season 1 = data.season)
export function ageOf(player, seasonNumber = 1) {
  const born = bioOf(player).born;
  if (!born) return null;
  const year = parseInt(data.season, 10) + seasonNumber - 1;
  const [y, m, d] = born.split('-').map(Number);
  return year - y - (m > 8 || (m === 8 && d > 1) ? 1 : 0);
}

// Every player name in both divisions (academy names must not clash).
export function allPlayerNames() {
  return new Set(everyClubId().flatMap((id) => getSquad(id).map((p) => p.name)));
}

// ---------- the two divisions ----------
//
//   save.divisions = { super: [20 ids], second: [20 ids] }
// set by save.js whenever a save is loaded or written, like the moves.
// No save (or an old one): the line-up in clubs.json.
let divisions = { super: [], second: [] };
let pendingDivisions = null;

export function setDivisions(next) {
  if (!clubIndex.size) {
    pendingDivisions = next;
    return;
  }
  applyDivisions(next);
}

function applyDivisions(next) {
  if (!next?.super?.length) {
    divisions = startingDivisions();
    return;
  }
  // a save made before the Second Division was in clubs.json (or with an
  // old copy cached) has an empty one: every club not in the Super League
  const all = startingDivisions();
  const second = next.second?.length ? next.second
    : [...all.super, ...all.second].filter((id) => !next.super.includes(id));
  divisions = { super: [...next.super], second: [...second] };
}

export function startingDivisions() {
  return {
    super: data.leagues.flatMap((l) => l.clubs.map((c) => c.id)),
    second: data.second.flatMap((l) => l.clubs.map((c) => c.id)),
  };
}

// 1 = Super League, 2 = Second Division
export const tierOf = (id) => (divisions.second.includes(Number(id)) ? 2 : 1);
export const divisionName = (tier) => (tier === 2 ? data.secondName : data.competition);

export function getClub(id) {
  const club = clubIndex.get(Number(id));
  return club ? { ...club, tier: tierOf(id) } : null;
}

// The clubs in the Super League this season, as ids.
export function allClubIds() {
  return divisions.super;
}

// The clubs in the Second Division this season.
export function secondClubIds() {
  return divisions.second;
}

// The clubs in one club's division (its league table, its fixtures).
export const divisionOf = (id) => (tierOf(id) === 2 ? divisions.second : divisions.super);

// Every club in both divisions: the transfer market, the job centre.
export function everyClubId() {
  return [...divisions.super, ...divisions.second];
}

// Names for tables and results, at most 15 characters.
const SHORTER = {
  'Manchester United': 'Man United',
  'Brighton & Hove Albion': 'Brighton',
  'Newcastle United': 'Newcastle',
  'Nottingham Forest': 'Nott\'m Forest',
  'Eintracht Frankfurt': 'Frankfurt',
  'Tottenham Hotspur': 'Tottenham',
  'Borussia Dortmund': 'Dortmund',
  'Bayer Leverkusen': 'Leverkusen',
};

export function tableName(id) {
  const name = getClub(id)?.name ?? '?';
  return (SHORTER[name] ?? name).slice(0, 15);
}

export function getSquad(id) {
  return data.squads[id] ?? [];
}
