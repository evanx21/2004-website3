// The office hub (P100): eight tiles, one per part of the job, like the
// menu of a modern football manager. Each tile shows one fact and a small
// chart, and lights up when something there needs you:
//
//   MATCH      next opponent / live score      TRAINING  the week's sessions
//   SQUAD      XI, fitness, injuries, moods    TACTICS   formation on a pitch
//   TRANSFERS  window and kitty                CONTRACTS who is expiring
//   NEWS       the week's story, transfer wire LEAGUE    position over time
//
// The tiles are an HTML overlay laid on the teletext grid (rows 8-22),
// sized in ch and rows so they line up with the characters.

import { getClub } from './data.js';
import { MATCHDAYS, userFixture, table, ordinal } from './game/season.js';
import { matchDate, dayMonth } from './game/dates.js';
import { getReplay } from './game/live.js';
import { userEleven, squadNews, tacticsOf } from './game/club.js';
import { rating } from './game/squad.js';
import { slotsFor, choice } from './game/tactics.js';
import { thisWeek } from './game/events.js';
import { calendar, sessionOn, DAYS, MATCH_DAY } from './game/calendar.js';
import { contracts, expiring, wageBill } from './game/contracts.js';
import { unhappy, roomLost, familiarity } from './game/dressing.js';
import { windowOpen, fee } from './game/transfers.js';
import { wire } from './game/wire.js';

const ICONS = {
  match: '<circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/><path d="M12 3v4M21 10l-5 0M18 19l-3-4.5M6 19l3-4.5M3 10h5"/>',
  training: '<path d="M12 3l6 17H6z"/><path d="M8.5 13h7M10 8.5h4"/><path d="M3 20h18"/>',
  squad: '<path d="M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3c-1 2-2 3-4 3s-3-1-4-3z"/>',
  tactics: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M12 4v16"/><circle cx="7" cy="9" r="1.5"/><circle cx="7" cy="15" r="1.5"/><path d="M10 12h6m-2-2l2 2-2 2"/>',
  transfers: '<path d="M4 8h14m-4-4l4 4-4 4"/><path d="M20 16H6m4-4l-4 4 4 4"/>',
  contracts: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 11h7M9 14h7M9 18l2-1 2 1 2-1"/>',
  news: '<rect x="3" y="5" width="15" height="15" rx="1"/><path d="M18 9h3v9a2 2 0 0 1-4 0"/><path d="M6 9h9M6 12h9M6 15h6"/>',
  league: '<path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/><path d="M12 14v3M8 20h8M9 17h6"/>',
};

const icon = (name) => `<svg class="hub-icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// one tile: accent colour, icon, title, one line of fact, one line of chart
function tile({ page, name, title, colour, fact, chart = '', alert = false }) {
  return `<a class="hub-tile${alert ? ' alert' : ''}" href="#p${page}" style="--accent: var(--tt-${colour})">` +
    icon(name) +
    `<span class="hub-text"><b>${title}</b><span class="hub-fact">${fact}</span>` +
    `<span class="hub-chart">${chart}</span></span></a>`;
}

const bar = (value, colour) => `<span class="hub-bar"><span style="width:${Math.max(0, Math.min(100, value))}%;` +
  `background:var(--tt-${colour})"></span></span>`;

// ---------- the tiles ----------

function matchTile(save) {
  const replay = getReplay();
  if (replay && !replay.done) {
    const { score } = replay.match;
    const minute = replay.clock[replay.step];
    return tile({
      page: 302, name: 'match', title: 'MATCH', colour: 'green', alert: true,
      fact: `${getClub(replay.home).short} ${score.home}-${score.away} ${getClub(replay.away).short}`,
      chart: replay.paused ? 'PAUSED · RESUME' : `LIVE ${/^\d/.test(minute) ? `${minute}'` : minute}`,
    });
  }
  const fixture = save.season.played < MATCHDAYS && userFixture(save.season, save.clubId);
  if (!fixture) return tile({ page: 302, name: 'match', title: 'MATCH', colour: 'green', fact: 'Season over', chart: 'SEE THE REVIEW', alert: true });
  const home = fixture.home === save.clubId;
  const them = getClub(home ? fixture.away : fixture.home);
  const today = calendar(save).day === MATCH_DAY;
  return tile({
    page: today ? 302 : 110, name: 'match', title: 'MATCH', colour: 'green', alert: today,
    fact: `v ${them.short} (${home ? 'H' : 'A'})`,
    chart: today ? 'KICK OFF TODAY' : `MD${fixture.md + 1} · ${dayMonth(matchDate(save.season, fixture.md)).toUpperCase()}`,
  });
}

// the week as five bars: how hard each day's session is
const LOAD = { rest: [20, 'green'], light: [45, 'cyan'], attack: [75, 'red'], defend: [75, 'blue'], fitness: [100, 'yellow'], tactics: [40, 'magenta'] };

function trainingTile(save) {
  const cal = calendar(save);
  const bars = cal.plan.map((key, day) => {
    const [h, colour] = LOAD[key] ?? LOAD.light;
    const cls = day < cal.day ? ' done' : day === cal.day ? ' today' : '';
    return `<span class="day${cls}" style="height:${h}%;background:var(--tt-${colour})"></span>`;
  }).join('');
  const session = sessionOn(cal, cal.day);
  return tile({
    page: 110, name: 'training', title: 'TRAINING', colour: 'cyan',
    fact: `${DAYS[cal.day]} · ${session ? session.code : cal.day === MATCH_DAY ? 'MATCH' : 'OFF'}`,
    chart: `<span class="hub-week">${bars}</span>`,
  });
}

function squadTile(save) {
  const xi = userEleven(save);
  const fitness = Math.round(xi.reduce((s, p) => s + p.fitness, 0) / xi.length);
  const out = squadNews(save).injured.length;
  const sulking = unhappy(save).length;
  // trouble first: a lost dressing room, then unhappy stars, then injuries
  const fact = roomLost(save) ? 'ROOM LOST!' : sulking ? `${sulking} UNHAPPY`
    : out ? `XI ${Math.round(rating(xi))} · ${out} OUT` : `XI RATED ${Math.round(rating(xi))}`;
  return tile({
    page: 130, name: 'squad', title: 'SQUAD', colour: roomLost(save) ? 'red' : 'yellow', alert: out > 0 || sulking > 0 || roomLost(save),
    fact,
    chart: bar(fitness, fitness >= 85 ? 'green' : fitness >= 70 ? 'yellow' : 'red') + ` ${fitness}%`,
  });
}

// the formation as dots on a little pitch
function tacticsTile(save) {
  const t = tacticsOf(save);
  const dots = slotsFor(t.formation)
    .map((s) => `<circle cx="${(s.x / 105) * 100}" cy="${(s.y / 68) * 40}" r="4"/>`).join('');
  const fam = familiarity(save, t.formation);
  return tile({
    page: 330, name: 'tactics', title: 'TACTICS', colour: 'magenta', alert: fam < 45, // a shape they don't know yet
    fact: `${t.formation} ${choice('mentality', t.mentality).label.slice(0, 3)}`,
    chart: `<svg class="hub-pitch" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">` +
      `<rect x="0.5" y="0.5" width="99" height="39"/><path d="M50 0v40"/>${dots}</svg>`,
  });
}

function transfersTile(save) {
  const open = windowOpen(save);
  return tile({
    page: 160, name: 'transfers', title: 'TRANSFERS', colour: 'green', alert: open,
    fact: open ? 'WINDOW OPEN' : 'WINDOW SHUT',
    chart: `KITTY ${fee(save.wages.kitty)}`,
  });
}

function contractsTile(save) {
  const last = expiring(save).length;
  const used = (wageBill(save) / save.wages.budget) * 100;
  return tile({
    page: 140, name: 'contracts', title: 'CONTRACTS', colour: 'yellow', alert: last > 0,
    fact: last ? `${last} EXPIRING` : 'ALL SIGNED',
    chart: bar(used, used > 97 ? 'red' : used > 90 ? 'yellow' : 'green') + ` ${Math.round(used)}%`,
  });
}

// the week's story first; once it's answered, the transfer wire
function newsTile(save) {
  const week = thisWeek(save);
  const waiting = week && week.choice === null;
  const deals = wire(save)?.items.filter((i) => i.kind === 'done').length ?? 0;
  return tile({
    page: waiting ? 120 : 121, name: 'news', title: 'NEWS', colour: 'red', alert: waiting || deals > 0,
    fact: waiting ? '1 TO ANSWER' : deals ? `${deals} DONE DEAL${deals > 1 ? 'S' : ''}` : 'TRANSFER WIRE',
    chart: waiting ? 'ANSWER BY WED' : deals ? 'HERE WE GO!' : 'RUMOURS ▸',
  });
}

// where you have stood after each matchday, as a line (1st at the top)
function leagueTile(save) {
  const played = save.season.played;
  if (played === 0) {
    return tile({ page: 301, name: 'league', title: 'LEAGUE', colour: 'cyan', fact: 'PRE-SEASON', chart: 'NO GAMES YET' });
  }
  const places = [];
  for (let md = 1; md <= played; md++) places.push(table(save.season, md).findIndex((r) => r.id === save.clubId) + 1);
  const now = places.at(-1);
  const me = table(save.season, played)[now - 1];
  const step = places.length > 1 ? 100 / (places.length - 1) : 0;
  const points = places.map((p, i) => `${(i * step).toFixed(1)},${(((p - 1) / 19) * 36 + 2).toFixed(1)}`).join(' ');
  return tile({
    page: 301, name: 'league', title: 'LEAGUE', colour: 'cyan',
    fact: `${ordinal(now).toUpperCase()} · ${me.pts} PTS`,
    chart: places.length > 1
      ? `<svg class="hub-line" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true"><polyline points="${points}"/></svg>`
      : `AFTER MD ${played}`,
  });
}

// Changes the save the first time (contracts, the week's story): the
// caller writes it.
export function hub(save) {
  contracts(save);
  return '<nav class="hub" aria-label="Office">' + [
    matchTile(save), trainingTile(save),
    squadTile(save), tacticsTile(save),
    transfersTile(save), contractsTile(save),
    newsTile(save), leagueTile(save),
  ].join('') + '</nav>';
}
