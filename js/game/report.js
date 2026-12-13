// One scorebook for both the running touchline and the next day's paper.
import { table } from './season.js';
import { tierOf } from '../data.js';

const sides = ['home', 'away'];

// The TV, ratings sheet and newspaper must agree even when ratings tie.
export function playerOfMatch(report) {
  return sides.flatMap(side => (report?.ratings?.[side] ?? []).map(p => ({ ...p, side })))
    .filter(p => p.minutes && Number.isFinite(p.rating))
    .sort((a, b) => b.rating - a.rating || b.goals - a.goals || b.assists - a.assists)[0];
}

export function matchNumbers(match) {
  const { home, away } = match.possession ?? { home: 0, away: 0 };
  const pct = home + away ? Math.round(100 * home / (home + away)) : 50;
  const stats = {};
  for (const side of sides) {
    const events = match.events.filter(e => e.side === side);
    const shots = events.filter(e => e.type === 'goal' || e.type === 'chance');
    const yellow = events.filter(e => e.type === 'yellow').length;
    const red = events.filter(e => e.type === 'red').length;
    stats[side] = {
      possession: side === 'home' ? pct : 100 - pct,
      shots: shots.length,
      onTarget: shots.filter(e => e.type === 'goal' || e.saved ||
        (e.saved == null && / saves from | is denied by /.test(e.text))).length,
      fouls: Math.max(yellow + red, match.sides[side].fouls ?? 0),
      yellow, red,
    };
  }
  return stats;
}

export function matchReport(save, match, result) {
  const { season, clubId } = save;
  const rows = table(season);
  const rank = list => list.findIndex(r => r.id === clubId) + 1;
  const position = rank(rows);
  const previous = season.played > 1 ? rank(table(season, season.played - 1)) : null;
  const ratings = {};
  for (const side of sides) {
    const goals = result.scorers[side];
    ratings[side] = result.played[side].filter(p => p.minutes > 0).map(p => ({
      name: p.name, minutes: p.minutes,
      goals: goals.filter(g => g.name === p.name).length,
      assists: goals.filter(g => g.assist === p.name).length,
      rating: save.stats.players[p.name].last.at(-1),
    })).sort((a,b) => b.rating - a.rating || b.goals - a.goals || b.assists - a.assists);
  }
  return {
    season: season.number, managerId: clubId, tier: tierOf(clubId),
    position, previous, pts: rows[position - 1]?.pts,
    champions: position === 1 && season.played === season.rounds.length,
    ratings, stats: matchNumbers(match),
    events: match.events.filter(e => e.minute !== 'FT'),
    weather: match.weather ?? null,
  };
}
