// Our own data files. Loaded once when the site starts (see main.js).

// All 20 clubs play in one league, the Super League. "leagues" are only the
// countries they come from, used to split the club list on P200.
export const data = {
  competition: '',
  season: '',
  leagues: [], // [{ key, name, clubs: [{ id, name, short, strength }] }]
  squads: {},  // club id -> [{ name, pos: GK/DF/MF/FW, role: EA position, rating }]
};

export async function loadData() {
  const [clubs, squads] = await Promise.all([
    fetch('data/clubs.json').then((r) => r.json()),
    fetch('data/squads.json').then((r) => r.json()),
  ]);
  data.competition = clubs.competition;
  data.season = clubs.season;
  data.leagues = clubs.leagues;
  data.squads = squads;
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
