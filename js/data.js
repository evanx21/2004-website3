// Our own data files. Loaded once when the site starts (see main.js).

// All 20 clubs play in one league, the Super League. "leagues" are only the
// countries they come from, used to split the club list on P200.
export const data = {
  competition: '',
  season: '',
  leagues: [], // [{ key, name, clubs: [{ id, name, short, strength }] }]
  squads: {},  // club id -> [{ name, pos: GK/DF/MF/FW, role: EA position, rating }]
};

// squads.json as it came, before anyone left or joined (see setMoves)
let baseSquads = null;
let movesKey = '[]';

export async function loadData() {
  const [clubs, squads, faces] = await Promise.all([
    fetch('data/clubs.json').then((r) => r.json()),
    fetch('data/squads.json').then((r) => r.json()),
    // photos are a nice extra: the game works without them
    fetch('data/photos.json').then((r) => r.json()).catch(() => ({})),
  ]);
  photos = faces;
  data.competition = clubs.competition;
  data.season = clubs.season;
  data.leagues = clubs.leagues;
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

// Every player name in the league (academy names must not clash).
export function allPlayerNames() {
  return new Set(allClubIds().flatMap((id) => getSquad(id).map((p) => p.name)));
}

export function getClub(id) {
  for (const league of data.leagues) {
    const club = league.clubs.find((c) => c.id === Number(id));
    if (club) return { ...club, league: league.key };
  }
  return null;
}

// Every club in the league, as ids.
export function allClubIds() {
  return data.leagues.flatMap((league) => league.clubs.map((c) => c.id));
}

// Names for tables and results, at most 15 characters.
const SHORTER = {
  'Manchester United': 'Man United',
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
