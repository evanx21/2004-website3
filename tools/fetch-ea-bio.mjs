// Builds data/bio.json: every player's nationality and date of birth, from
// the same EA SPORTS FC 27 ratings pages as tools/fetch-ea-squads.mjs (which
// it leaves alone, so hand edits to data/squads.json are safe). Run it with:
//   node tools/fetch-ea-bio.mjs
// The transfer market (P160) uses it to filter by nation and age.
//
//   { "_readme": "...", "Pedri": { "nat": "Spain", "born": "2002-11-25" }, ... }

import { readFile, writeFile } from 'node:fs/promises';

const PAGE = 'https://www.ea.com/games/ea-sports-fc/ratings/teams-ratings';
const { leagues } = JSON.parse(await readFile('data/clubs.json', 'utf8'));
const squads = JSON.parse(await readFile('data/squads.json', 'utf8'));

// "7/13/2007 0:00" -> "2007-07-13"
function isoDate(text) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text ?? '');
  return m ? `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}` : null;
}

async function fetchBios(club) {
  const url = `${PAGE}/${club.eaSlug}/${club.ea}`;
  const response = await fetch(url, { headers: { 'User-Agent': 'teletext-fc-squad-builder/0.1 (student project)' } });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  const html = await response.text();
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">(.*?)<\/script>/s)?.[1];
  if (!json) throw new Error(`${url}: no __NEXT_DATA__`);
  return JSON.parse(json).props.pageProps.ratingsEntries.items.map((p) => ({
    // the same name rule as fetch-ea-squads.mjs, so the two files line up
    name: p.commonName || `${p.firstName} ${p.lastName}`,
    nat: p.nationality?.label ?? null,
    born: isoDate(p.birthdate),
  }));
}

const bio = {
  _readme: `Nationality and date of birth from the EA SPORTS FC 27 ratings pages, fetched ${new Date().toISOString().slice(0, 10)} ` +
    'by tools/fetch-ea-bio.mjs.',
};
let missing = 0;

for (const league of leagues) {
  for (const club of league.clubs) {
    const found = new Map((await fetchBios(club)).map((p) => [p.name, p]));
    for (const player of squads[club.id] ?? []) {
      const p = found.get(player.name);
      if (p) bio[player.name] = { nat: p.nat, born: p.born };
      else missing += 1;
    }
    console.log(`${club.short}: ${found.size} on EA's page`);
    await new Promise((resolve) => setTimeout(resolve, 2000)); // be polite
  }
}

await writeFile('data/bio.json', JSON.stringify(bio, null, 0).replace(/},"/g, '},\n"') + '\n');
console.log(`${Object.keys(bio).length - 1} players written, ${missing} not found on EA's pages`);
