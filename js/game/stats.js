// Player stats for the season: appearances, minutes, goals, assists and a
// match rating, for every player in every match of both divisions (so you
// can scout other clubs' players too). Kept by name, so a player who moves
// keeps his numbers.
//
//   save.stats = { season: 1, players: { "Pedri": { apps, mins, goals, assists, rsum } } }
//   rsum = the match ratings added up; the average is rsum / apps.
//   last = his last few match ratings, oldest first (saves from before this
//          was added start without it)
//
// A match rating starts at 6.3 and moves with the result, goals, assists,
// a clean sheet (keepers and defenders) and a little luck, from 4.5 to 10.

const LAST = 8;

const blankLine = () => ({ apps: 0, mins: 0, goals: 0, assists: 0, rsum: 0 });

function book(save) {
  if (save.stats?.season !== save.season.number) save.stats = { season: save.season.number, players: {} };
  return save.stats.players;
}

// the numbers for one player this season (zeros if he hasn't played)
export function statsOf(save, name) {
  const line = save.stats?.season === save.season.number ? save.stats.players[name] : null;
  return line ?? blankLine();
}

// 7.24 -> "7.2", no games -> "-"
export const average = (line) => (line.apps ? (line.rsum / line.apps).toFixed(1) : '-');

function matchRating(p, { minutes, goals, assists, scored, conceded }) {
  let r = 6.3 + (scored > conceded ? 0.4 : scored === conceded ? 0.1 : -0.3);
  r += goals * 0.9 + assists * 0.5;
  if ((p.pos === 'GK' || p.pos === 'DF') && minutes >= 60) {
    if (conceded === 0) r += 0.6;
    else if (conceded >= 3) r -= 0.4;
  }
  r += (Math.random() - 0.5) * 0.8;
  if (minutes < 30) r = 6.3 + (r - 6.3) * 0.4; // a short spell barely counts
  return Math.max(4.5, Math.min(10, r));
}

// After a match: result from engine.js matchResult(); eleven = the players
// as { name, pos } (for positions), by side.
export function recordMatch(save, result) {
  const players = book(save);
  for (const side of ['home', 'away']) {
    const [scored, conceded] = side === 'home' ? [result.hg, result.ag] : [result.ag, result.hg];
    const goals = {};
    const assists = {};
    for (const g of result.scorers[side]) {
      goals[g.name] = (goals[g.name] ?? 0) + 1;
      if (g.assist) assists[g.assist] = (assists[g.assist] ?? 0) + 1;
    }
    for (const p of result.played[side]) {
      if (!p.minutes) continue;
      const line = (players[p.name] ??= blankLine());
      line.apps += 1;
      line.mins += p.minutes;
      line.goals += goals[p.name] ?? 0;
      line.assists += assists[p.name] ?? 0;
      const r = matchRating(p, { minutes: p.minutes, goals: goals[p.name] ?? 0, assists: assists[p.name] ?? 0, scored, conceded });
      line.rsum = Math.round((line.rsum + r) * 10) / 10;
      // the last few ratings, for the form line on the player's page (P130)
      line.last = [...(line.last ?? []), Math.round(r * 10) / 10].slice(-LAST);
    }
  }
}
