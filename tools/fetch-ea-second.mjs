// Adds the Second Division to data/squads.json and data/bio.json, from the
// same EA SPORTS FC 27 ratings pages as tools/fetch-ea-squads.mjs, and sets
// those clubs' "strength" in data/clubs.json. Run it with:
//   node tools/fetch-ea-second.mjs
// Clubs already in squads.json are skipped, so hand edits to the Super League
// squads (and to any club fetched before) are never touched.
// It is NOT used by the website (EA's pages are HTML, not an API).

import { readFile, writeFile } from 'node:fs/promises';

const PAGE = 'https://www.ea.com/games/ea-sports-fc/ratings/teams-ratings';
const clubsText = await readFile('data/clubs.json', 'utf8');
const clubs = JSON.parse(clubsText);
const squads = JSON.parse(await readFile('data/squads.json', 'utf8'));
const bio = JSON.parse(await readFile('data/bio.json', 'utf8'));

// EA position -> our 4 groups (the same as fetch-ea-squads.mjs)
const GROUP = {
  GK: 'GK',
  CB: 'DF', LB: 'DF', RB: 'DF', LWB: 'DF', RWB: 'DF',
  CDM: 'MF', CM: 'MF', CAM: 'MF', LM: 'MF', RM: 'MF',
  LW: 'FW', RW: 'FW', ST: 'FW', CF: 'FW',
};
const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };

// "7/13/2007 0:00" -> "2007-07-13"
function isoDate(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text ?? '');
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

async function fetchPlayers(club) {
  const url = `${PAGE}/${club.eaSlug}/${club.ea}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'teletext-fc-squad-builder/0.1 (student project)' } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const html = await response.text();
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
  if (!json) throw new Error(`${url}: no __NEXT_DATA__`);
  return JSON.parse(json).props.pageProps.ratingsEntries.items.map((p) => ({
    name: p.commonName || `${p.firstName} ${p.lastName}`,
    pos: GROUP[p.position.shortLabel] ?? 'MF',
    role: p.position.shortLabel,
    rating: p.overallRating,
    nat: p.nationality?.label ?? null,
    born: isoDate(p.birthdate),
  }));
}

// the average rating of the best 4-3-3, as in fetch-ea-squads.mjs
function strength(players) {
  const best = (group, n) => players.filter((p) => p.pos === group).slice(0, n);
  const eleven = [...best('GK', 1), ...best('DF', 4), ...best('MF', 3), ...best('FW', 3)];
  return Math.round(eleven.reduce((sum, p) => sum + p.rating, 0) / eleven.length);
}

// a player already at another club (EA lists loans twice): keep the first
const taken = new Set(Object.entries(squads).filter(([k]) => k !== '_readme').flatMap(([, list]) => list.map((p) => p.name)));
let newClubsText = clubsText;

for (const league of clubs.second?.leagues ?? []) {
  for (const club of league.clubs) {
    if (squads[club.id]) {
      console.log(`${club.short}: already in squads.json, skipped`);
      continue;
    }
    const players = (await fetchPlayers(club))
      .filter((p) => !taken.has(p.name))
      .sort((a, b) => b.rating - a.rating)
      .sort((a, b) => ORDER[a.pos] - ORDER[b.pos]);
    squads[club.id] = players.map(({ name, pos, role, rating }) => ({ name, pos, role, rating }));
    for (const p of players) {
      taken.add(p.name);
      bio[p.name] = { nat: p.nat, born: p.born };
    }
    const value = strength(players);
    newClubsText = newClubsText.replace(new RegExp(`("id": ${club.id},[^\\n]*"strength": )\\d+`), `$1${value}`);
    console.log(`${club.short} ${club.name}: ${players.length} players, strength ${value}`);
    await new Promise((resolve) => setTimeout(resolve, 2000)); // be polite
  }
}

await writeFile('data/squads.json', JSON.stringify(squads, null, 1) + '\n');
await writeFile('data/bio.json', JSON.stringify(bio, null, 0).replace(/},"/g, '},\n"') + '\n');
await writeFile('data/clubs.json', newClubsText);
console.log('Added the Second Division to data/squads.json, data/bio.json and data/clubs.json');
