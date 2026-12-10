// Builds data/squads.json from the EA SPORTS FC 27 ratings pages, and sets
// each club's "strength" in data/clubs.json. Run it with:
//   node tools/fetch-ea-squads.mjs
// It is NOT used by the website (EA's pages are HTML, not an API).
//
// Each team page (ea.com/games/ea-sports-fc/ratings/teams-ratings/<slug>/<id>)
// is a Next.js page with its data in a <script id="__NEXT_DATA__"> tag.

import { readFile, writeFile } from 'node:fs/promises';

const PAGE = 'https://www.ea.com/games/ea-sports-fc/ratings/teams-ratings';
const clubsText = await readFile('data/clubs.json', 'utf8');
const { leagues } = JSON.parse(clubsText);

// EA position -> our 4 groups
const GROUP = {
  GK: 'GK',
  CB: 'DF', LB: 'DF', RB: 'DF', LWB: 'DF', RWB: 'DF',
  CDM: 'MF', CM: 'MF', CAM: 'MF', LM: 'MF', RM: 'MF',
  LW: 'FW', RW: 'FW', ST: 'FW', CF: 'FW',
};
const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };

async function fetchPlayers(club) {
  const url = `${PAGE}/${club.eaSlug}/${club.ea}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'teletext-fc-squad-builder/0.1 (student project)' } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);

  const html = await response.text();
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
  if (!json) throw new Error(`${url}: no __NEXT_DATA__`);
  const entries = JSON.parse(json).props.pageProps.ratingsEntries;
  if (entries.totalItems > entries.items.length) {
    console.warn(`  ${club.short}: page shows ${entries.items.length} of ${entries.totalItems} players`);
  }

  return entries.items.map((p) => ({
    name: p.commonName || `${p.firstName} ${p.lastName}`,
    pos: GROUP[p.position.shortLabel] ?? 'MF',
    role: p.position.shortLabel, // the exact EA position, e.g. "CDM"
    rating: p.overallRating,
  }));
}

// Our team strength: the average rating of the best 4-3-3
// (best keeper, 4 best defenders, 3 best midfielders, 3 best forwards).
function strength(players) {
  const best = (group, n) => players.filter((p) => p.pos === group).slice(0, n);
  const eleven = [...best('GK', 1), ...best('DF', 4), ...best('MF', 3), ...best('FW', 3)];
  const total = eleven.reduce((sum, p) => sum + p.rating, 0);
  return Math.round(total / eleven.length);
}

const squads = {
  _readme: `Player ratings from the EA SPORTS FC 27 ratings pages, fetched ${new Date().toISOString().slice(0, 10)} ` +
    'by tools/fetch-ea-squads.mjs. Edit freely; re-running the script overwrites this file.',
};
let newClubsText = clubsText;

for (const league of leagues) {
  for (const club of league.clubs) {
    const players = (await fetchPlayers(club))
      .sort((a, b) => b.rating - a.rating)
      .sort((a, b) => ORDER[a.pos] - ORDER[b.pos]); // stable: keeps best-first inside each group
    squads[club.id] = players;

    const value = strength(players);
    // change just this club's number, keeping the file's layout
    newClubsText = newClubsText.replace(
      new RegExp(`("id": ${club.id},[^\\n]*"strength": )\\d+`),
      `$1${value}`
    );
    console.log(`${club.short} ${club.name}: ${players.length} players, strength ${value}`);

    await new Promise((resolve) => setTimeout(resolve, 2000)); // be polite
  }
}

await writeFile('data/squads.json', JSON.stringify(squads, null, 1) + '\n');
await writeFile('data/clubs.json', newClubsText);
console.log('Wrote data/squads.json and updated strengths in data/clubs.json');
