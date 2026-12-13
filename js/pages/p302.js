// P302: fixtures and the live match.
//   subpage 1: next match (line-ups, KICK OFF), then the live match, then full time
//   subpage 2: every result of the latest matchday
//   subpage 3: your 12 fixtures and results
//
// During the match the manager can press MANAGE (or wait for half-time):
// the game pauses and the pitch and feed make way for a panel with three
// tabs: SUBS, TACTICS and TEAM TALK.

import { matchDate, short } from '../game/dates.js';
import { row, bigRow, blank, fg, esc, link, subpageNav, navChanged } from '../teletext.js';
import { matchView, updateMatchView } from '../pitch.js';
import { weatherRows, withSky } from '../sky.js';
import { atInterval, halfTimePanel, finalPanels, matchClockStrip } from '../broadcast.js';
import { cupStamp } from '../moments.js';
import { getClub, tableName, divisionName } from '../data.js';
import { loadSave, writeSave, newGame } from '../save.js';
import { activeApproach } from '../game/jobs.js';
import { bestEleven, rating, shortName, shapeOf } from '../game/squad.js';
import { userEleven, tacticsOf } from '../game/club.js';
import { INSTRUCTIONS, tacticEffect } from '../game/tactics.js';
import { subsLeft, talkWait, TALKS } from '../game/engine.js';
import { MATCHDAYS, userFixture, seasonLabel, table, ordinal } from '../game/season.js';
import { whoMoves, nextDivisions } from '../game/divisions.js';
import { STYLES, styleOf } from '../game/scout.js';
import { confidence, morale } from '../game/board.js';
import { matchWeather, knownWeather, weatherNow, tripKm, knownTrip } from '../api/weather.js';
import { derby, crowd, homeEdge, edgePercent, HOME_EDGE } from '../game/home.js';
import { calendar, MATCH_DAY, DAY_NAMES } from '../game/calendar.js';
import { expiring, seasonEnd } from '../game/contracts.js';
import { exitGame } from './p100.js';
import { crest } from '../crest.js';
import {
  getReplay, onReplayStep, kickOff, setSpeed, skipToEnd, clearReplay, shownPlayed, DELAY,
  pause, resume, makeSub, setLiveTactics, giveTalk,
} from '../game/live.js';

const SUBPAGES = 3;
const FEED_ROWS = 9;
const PANEL_ROWS = 17; // the pitch (7), a gap (1) and the feed (9)

// the manage panel: which tab is open (null = watching the pitch), the
// player picked to come off, and what the players said to the last talk
let panel = null;
let subOff = null;
let talkReply = '';

const button = (label, act, colour = 'cyan', extra = '') =>
  `<button class="tt-btn fg-${colour}" data-act="${act}"${extra}>${label}</button>`;

// the user's club in their colour, everyone else in white
const clubColour = (save, id) => (id === save.clubId ? save.colour ?? 'white' : 'white');

// How many screen lines some HTML takes: a double-height row counts twice.
const linesIn = (html) => (html.match(/class="row/g) ?? []).length + (html.match(/class="row dh/g) ?? []).length;

// pad a list of rows to n lines, so the subpage arrows always sit on row 23
const padTo = (rows, n) => [...rows, ...Array(Math.max(0, n - linesIn(rows.join('')))).fill(blank())];

// ---------- subpage 1 ----------

function noClub() {
  return [
    bigRow(fg('yellow', ' NO CLUB IN CHARGE')),
    blank(),
    row(fg('white', ' There is no match without a manager.')),
    row(fg('white', ' Pick a club first.')),
    blank(),
    link('CLUB SELECT', 200),
  ];
}

function preMatch(save) {
  const fixture = userFixture(save.season, save.clubId);
  const home = getClub(fixture.home);
  const away = getClub(fixture.away);
  // your side is your team sheet (P310) in your formation (P330)
  const mine = userEleven(save);
  const myShape = tacticsOf(save).formation;
  const homeXI = home.id === save.clubId ? mine : bestEleven(home.id);
  const awayXI = away.id === save.clubId ? mine : bestEleven(away.id);
  // the other side: its shape and the way it plays (the scout report on 330)
  const shape = (id) => (id === save.clubId ? myShape : `${shapeOf(id)} ${STYLES[styleOf(id)]?.label ?? ''}`.trim());
  const strength = (xi) => String(Math.round(rating(xi)));

  // Leave space for the rank even when both clubs have long names.
  const standing = (club) => {
    const rank = placeOf(save, club.id);
    const name = tableName(club.id);
    const label = name.length + rank.length > 18 ? club.short : name;
    return fg('white', esc(label)) + ' ' + fg('green', rank.padEnd(18 - label.length));
  };

  const player = (p) =>
    fg('cyan', p.pos) + ' ' +
    fg('white', esc(shortName(p.name).slice(0, 12).padEnd(12))) + ' ' +
    fg('yellow', p.rating);

  // the weather (fetched in mount, then the page is redrawn) and what it
  // means for your tactics
  const weather = knownWeather(save);
  // matches are on Saturday: before then this page is only a preview
  const day = calendar(save).day;
  const ready = day !== MATCH_DAY
    ? fg('yellow', ` ${DAY_NAMES[day]} · Kick-off Sat. `) + '<a class="tt-link fg-cyan" href="#p110">THIS WEEK ▶</a>'
    : fg('green', ' Ready? Press KICK OFF ▶ at the bottom.');

  return [
    row(fg('yellow', ` MATCHDAY ${fixture.md + 1}`) + fg('white', `  ${short(matchDate(save.season, fixture.md)).toUpperCase()}`), 'blue'),
    ...weatherRows(weather, home, tacticsOf(save)),
    // " [badge] BAR  86 v 81  JUV [badge]": the two sides and their XI ratings
    bigRow(' ' + crest(home.id) + ' ' + fg(clubColour(save, home.id), home.short) +
      fg('yellow', `   ${strength(homeXI)}`) + fg('white', '  v  ') + fg('yellow', `${strength(awayXI)}   `) +
      fg(clubColour(save, away.id), away.short) + ' ' + crest(away.id)),
    row(fg('cyan', ' ' + esc(home.stadium ?? ''))),
    // " Barcelona 5th          Juventus 20th"
    row(' ' + standing(home) + ' ' + standing(away)),
    row(fg('cyan', ' ' + shape(home.id).padEnd(20) + shape(away.id))),
    ...homeXI.map((p, i) => row(' ' + player(p) + '  ' + player(awayXI[i]))),
    row('<span data-prematch></span>' + ready),
    homeAwayRow(save, fixture),
  ];
}

// a club's place in the table so far: "5th", or "" before the first game
function placeOf(save, id) {
  const played = shownPlayed(save.season);
  if (!played) return '';
  const i = table(save.season, played).findIndex((r) => r.id === id);
  return i === -1 ? '' : ordinal(i + 1);
}

// " HOME +8% · Crowd: FORTRESS" / " AWAY · their edge +8% · trip 1,450 km"
// / " MADRID DERBY · no home edge"
function homeAwayRow(save, fixture) {
  const name = derby(fixture.home, fixture.away);
  if (name) return row(fg('magenta', ` ${name.toUpperCase()}`) + fg('white', ' · no home edge'));
  if (fixture.home === save.clubId) {
    const fans = crowd(save.season, save.clubId);
    return row(fg('green', ` HOME ${edgePercent(homeEdge(save.season, save.clubId, fixture))}`) +
      fg('white', ' · Crowd: ') + fg(fans.score < 0 ? 'red' : 'yellow', fans.word));
  }
  const km = knownTrip(fixture.home, fixture.away);
  return row(fg('yellow', ' AWAY') + fg('white', ` · their edge ${edgePercent(HOME_EDGE)}`) +
    (km ? fg('white', ` · trip ${km.toLocaleString('en')} km`) : ''));
}

let lastScore = null; // "md:1-0" of the last scoreboard drawn, to spot a goal
let litUntil = -1;     // the score stays lit until this step

// shots as one bar split in the two teams' colours: home from the left,
// away from the right, so you can see who is on top at a glance (6 columns)
function shotBar(home, away, [homeColour, awayColour]) {
  const share = home + away ? Math.round((home / (home + away)) * 100) : 50;
  return `<span class="duel" role="img" aria-label="Shots ${home} to ${away}">` +
    `<span style="width:${share}%; background: var(--tt-${homeColour})"></span>` +
    `<span style="background: var(--tt-${awayColour})"></span></span>`;
}

// the live part (20 lines): big score, status line, then either the pitch
// picture (7 empty rows, drawn on top by pitch.js) and the event feed, or
// the manage panel
function liveRows(save, replay) {
  // Reserve the same 20 lines so the remote and page arrows never jump.
  if (atInterval(replay) && !panel) return [...Array(20).fill(blank()), halfTimePanel(replay)];
  const home = getClub(replay.home);
  const away = getClub(replay.away);
  const shown = replay.events;
  const count = (side, ...types) => shown.filter((e) => e.side === side && types.includes(e.type)).length;
  const shots = (side) => count(side, 'goal', 'chance');
  const { score } = replay.match;

  const minute = replay.clock[replay.step];
  const clock = replay.done ? 'FT' : /^\d/.test(minute) ? `${minute}'` : minute;
  const status =
    replay.done ? fg('yellow', 'FULL TIME') :
    minute === 'HT' ? fg('yellow', 'HALF-TIME') :
    replay.paused ? fg('yellow', 'PAUSED   ') : fg('green', 'LIVE     ');

  // a goal: the score pops on the minute it goes in, then stays lit for a
  // few minutes (the feed redraws every minute, so it can't be one animation)
  const key = `${replay.md}:${score.home}-${score.away}`;
  const pop = lastScore?.startsWith(`${replay.md}:`) && lastScore !== key;
  if (pop) litUntil = replay.step + 3;
  lastScore = key;
  const lit = replay.step <= litUntil && !replay.done;

  const top = [
    bigRow(
      ' ' + crest(home.id) + ' ' + fg(clubColour(save, home.id), home.short) +
      `<span class="score${lit ? ' score-lit' : ''}${pop ? ' score-pop' : ''}">` + fg('white', ` ${score.home}-${score.away} `) + '</span>' +
      fg(clubColour(save, away.id), away.short) + ' ' + crest(away.id) +
      '  ' + fg('yellow', clock)),
    row(' ' + status + '  ' + fg('white', 'SHOTS ') +
      fg('white', String(shots('home')).padStart(2)) + ' ' +
      shotBar(shots('home'), shots('away'), teamColours(save, replay)) + ' ' +
      fg('white', String(shots('away')).padEnd(2)) + ' ' +
      fg('cyan', `MD ${replay.md + 1}/${MATCHDAYS}`)),
  ];
  if (panel && !replay.done) return [...top, ...padTo(managePanel(replay), PANEL_ROWS)];
  if (replay.done) return [...top, ...Array(PANEL_ROWS).fill(blank()), finalPanels(save, replay)];

  // newest events at the bottom; only whole events, so a wrapped line is never cut in half
  const feed = [];
  for (const e of [...shown].reverse()) {
    const lines = eventLines(e, home, away, save);
    if (feed.length + lines.length > FEED_ROWS) break;
    feed.unshift(...lines);
  }
  return [
    ...top,
    ...Array(7).fill(blank()), // the pitch picture goes here
    row(matchClockStrip(replay, ...teamColours(save, replay))),
    ...padTo(feed, FEED_ROWS),
  ];
}

// one event, wrapped to fit: "  67' ARS GOAL! Saka fires it in! 1-0."
function eventLines(event, home, away, save) {
  const minute = /^\d/.test(event.minute) ? `${event.minute}'` : event.minute;
  const team = event.side ? (event.side === 'home' ? home : away) : null;
  const prefix = ' ' + minute.padStart(5) + ' ';
  const code = team ? team.short + ' ' : '';
  const indent = prefix.length + code.length;

  let marker = '';
  if (event.type === 'yellow') marker = fg('yellow', '▌') + ' ';
  if (event.type === 'red') marker = fg('red', '▌') + ' ';

  const colour = {
    goal: 'yellow', red: 'red', info: 'cyan', injury: 'magenta', sub: 'green', talk: 'green',
    coach: 'cyan', board: 'magenta', sacked: 'red',
  }[event.type] ?? 'white';
  const lines = wrap(event.text, 39 - indent - (marker ? 2 : 0));

  return lines.map((line, i) => row(
    (i === 0 ? fg('white', prefix) + (team ? fg(clubColour(save, team.id), code) : '') + marker
      : ' '.repeat(indent + (marker ? 2 : 0))) +
    fg(colour, esc(line))));
}

function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && (line + ' ' + word).length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + ' ' + word : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

// ---------- the manage panel ----------

function managePanel(replay) {
  const tab = (key, label) => {
    const on = panel === key;
    return `<button class="tt-btn ${on ? 'bg-yellow' : ''}" data-tab="${key}" aria-pressed="${on}">` +
      `${fg(on ? 'black' : 'cyan', label)}</button>`;
  };
  const tabs = row(' ' + tab('subs', `SUBS ${subsLeft(replay.match, replay.side)}`) + '  ' +
    tab('tactics', 'TACTICS') + '  ' + tab('talk', 'TEAM TALK'));
  const body = { subs: subsPanel, tactics: tacticsPanel, talk: talkPanel }[panel](replay);
  return [tabs, blank(), ...body];
}

// energy left, coloured like the fitness on P310
const energyColour = (n) => (n >= 75 ? 'green' : n >= 55 ? 'yellow' : 'red');
const playerLine = (pos, name, rated, energy) =>
  fg('cyan', pos) + ' ' + fg('white', esc(shortName(name).slice(0, 15).padEnd(15))) + ' ' +
  fg('yellow', String(rated).padStart(2)) + '  ' + fg(energyColour(energy), `${Math.round(energy)}%`.padStart(4));

// SUBS: first pick who comes off, then who comes on
function subsPanel(replay) {
  const us = replay.match.sides[replay.side];
  const left = subsLeft(replay.match, replay.side);
  if (left <= 0) {
    return [row(fg('white', ' All five changes made.')), row(fg('white', ' Let the players finish the job.'))];
  }

  const off = subOff && us.eleven.find((p) => p.name === subOff && !us.sentOff.includes(p.name));
  if (!off) {
    return [
      row(fg('cyan', ' WHO COMES OFF?') + fg('white', '          RATED  LEGS')),
      ...us.eleven.map((p) => {
        if (us.sentOff.includes(p.name)) {
          return row(' ' + fg('red', p.pos + ' ' + esc(shortName(p.name).slice(0, 15).padEnd(15)) + ' SENT OFF'));
        }
        const rated = Math.round(p.rating - Math.max(0, (p.fitness ?? 100) - p.energy) * 0.2);
        return row(' ' + `<button class="tt-btn" data-off="${esc(p.name)}">${playerLine(p.pos, p.name, rated, p.energy)}</button>`);
      }),
      blank(),
      row(fg('green', ' Tired legs (red) slow the whole team.')),
    ];
  }

  // keepers only for keepers; otherwise his own position first, then the best
  const keeper = off.pos === 'GK';
  const options = us.bench
    .filter((p) => (p.pos === 'GK') === keeper)
    .sort((a, b) => (b.pos === off.pos) - (a.pos === off.pos) || b.rating - a.rating)
    .slice(0, 11);
  return [
    row(fg('cyan', ' ON FOR ') + fg('white', esc(shortName(off.name).slice(0, 14).padEnd(14))) + fg('white', '  RATED   FIT')),
    ...(options.length
      ? options.map((p) => row(' ' + `<button class="tt-btn" data-on="${esc(p.name)}">${playerLine(p.pos, p.name, p.rating, p.fitness ?? 100)}</button>`))
      : [row(fg('white', ' Nobody on the bench can play there.'))]),
    blank(),
    row(' ' + button('◀ PICK ANOTHER', 'sub-back')),
  ];
}

// TACTICS: mentality, pressing and tempo (the formation stays until FT)
function tacticsPanel(replay) {
  const tactics = replay.match.sides[replay.side].tactics;
  const effect = tacticEffect(tactics);
  const percent = (f) => {
    const n = Math.round((f - 1) * 100);
    return (n > 0 ? '+' : '') + n + '%';
  };
  const group = (key, title) => {
    const buttons = INSTRUCTIONS[key].map((o) => {
      const on = o.key === tactics[key];
      return `<button class="tt-btn ${on ? 'bg-yellow' : ''}" data-tgroup="${key}" data-key="${o.key}" ` +
        `aria-pressed="${on}">${fg(on ? 'black' : 'white', o.label)}</button>`;
    }).join('  ');
    const note = INSTRUCTIONS[key].find((o) => o.key === tactics[key])?.note ?? '';
    return [row(fg('cyan', ' ' + title)), row(' ' + buttons), row(fg('green', ' ' + esc(note)))];
  };
  return [
    ...group('mentality', 'MENTALITY'),
    ...group('pressing', 'PRESSING'),
    ...group('tempo', 'TEMPO'),
    blank(),
    row(fg('white', ' Your goals ') + fg('yellow', percent(effect.own)) +
      fg('white', '  theirs ') + fg('yellow', percent(effect.opp)) +
      fg('white', '  legs ') + fg(effect.tire > 0 ? 'red' : 'green', (effect.tire > 0 ? '-' : '+') + Math.abs(effect.tire))),
    row(fg('white', ` Formation stays ${tactics.formation} until FT.`)),
  ];
}

// TEAM TALK: four things to shout, then a wait before the next one
function talkPanel(replay) {
  const wait = talkWait(replay.match, replay.side);
  const talk = replay.match.sides[replay.side].talk;
  const working = talk && replay.match.t <= talk.until ? talk.until - replay.match.t + 1 : 0;
  const state = wait > 0
    ? fg('yellow', ` They need time. Next talk in ${wait} min.`)
    : fg('white', ' The players are listening.');

  return [
    row(state),
    blank(),
    ...Object.entries(TALKS).flatMap(([key, t]) => [
      row(' ' + `<button class="tt-btn fg-${wait > 0 ? 'white' : 'cyan'}" data-talk="${key}"` +
        `${wait > 0 ? ' disabled' : ''}>${t.label}</button>`),
      row(fg('green', '   ' + esc(t.note))),
    ]),
    blank(),
    talkReply ? row(fg('yellow', ' ' + esc(talkReply)))
      : working ? row(fg('white', ` Last talk wears off in ${working} min.`)) : blank(),
  ];
}

// ---------- the buttons under the match ----------

// what kind of action row is showing; when it changes, the page is redrawn
const mode = (replay) => (replay.done ? 'done' : `${replay.paused ? 'paused' : 'live'}:${panel ?? ''}:${subOff ?? ''}`);

function actionRow(save, replay) {
  if (replay.done) {
    return '<span class="recap-tabs">' + [['star','★ PLAYER'], ['stats','STATS'], ['log','MATCH LOG']]
      .map(([id,label]) => button(label, 'recap', 'cyan', ` data-recap="${id}" aria-pressed="${id === 'star'}"`))
      .join('') + '</span>';
  }
  const halfTime = replay.clock[replay.step] === 'HT';
  const play = button(halfTime ? '2ND HALF ▶' : 'RESUME ▶', 'resume', 'green');
  if (panel) return ' ' + play + '  ' + button(halfTime ? 'STATS' : 'PITCH', 'pitch');
  if (replay.paused) return ' ' + play + '  ' + button('MANAGE', 'manage', 'yellow') + '  ' + button('SKIP TO FT', 'skip');
  const speed = replay.speed === 'fast' ? button('NORMAL', 'speed') : button('FAST', 'speed');
  return ' ' + speed + '  ' + button('MANAGE', 'manage', 'yellow') + '  ' + button('SKIP TO FULL TIME', 'skip');
}

// promoted or relegated? { title, line, news, colour } or null
function fateOf(save) {
  const { up, down } = whoMoves(save);
  if (up.includes(save.clubId)) {
    return { title: 'PROMOTED!', colour: 'green', line: ` Up to the ${divisionName(1)}!`, news: `Promoted to the ${divisionName(1)}!` };
  }
  if (down.includes(save.clubId)) {
    return { title: 'RELEGATED:', colour: 'red', line: ` down to the ${divisionName(2)}.`, news: `Relegated to the ${divisionName(2)}.` };
  }
  return null;
}

function seasonOver(save) {
  const standings = table(save.season);
  const position = standings.findIndex((r) => r.id === save.clubId) + 1;
  const me = standings[position - 1];
  const champion = standings[0];

  // the board's verdict on the target (board.js), with a bus for champions
  const verdict = save.board?.seasonVerdict ?? 'The board would like a word.';
  const mark = '<span data-season-over></span>';
  const last = save.sacked
    ? [row(mark + fg('red', ' The board has let you go.')), row(fg('green', ' NEW JOB ▶ the job centre, page 180.'))]
    : [row(mark + fg('green', ' NEW SEASON ▶ same club, new fixtures.')), row(fg('green', ' Board and morale carry over.'))];

  return [
    bigRow(fg('yellow', ` SEASON ${seasonLabel(save.season)} IS OVER`)),
    blank() + (position === 1 ? cupStamp : ''),
    bigRow(fg(save.colour ?? 'white', ` YOU FINISHED ${ordinal(position).toUpperCase()}`)),
    blank(),
    row(fg('white', ` ${me.pts} points from ${MATCHDAYS} games.`)),
    row(fg('white', ` Won ${me.w}, drew ${me.d}, lost ${me.l}. Goals ${me.gf}-${me.ga}.`)),
    row(fg('white', ` Champions: ${champion.name}, ${champion.pts} pts.`)),
    row(fg(save.sacked ? 'red' : 'green', ' ' + verdict)),
    fateOf(save) ? row(fg(fateOf(save).colour, ' ' + fateOf(save).title + fateOf(save).line))
      : position === 1 ? row(fg('yellow', ' Champions! Book the open-top bus.')) : blank(),
    link('FINAL TABLE', 301),
    link('CAREER RECORD', 150),
    link(save.sacked ? 'JOB CENTRE' : 'JOB CENTRE: MOVE ON?', 180, 'green'),
    blank(),
    ...(save.sacked ? [] : leavers(save)),
    ...last,
  ];
}

// two rows: who goes when the new season starts (contracts.js)
function leavers(save) {
  const out = expiring(save).map((p) => shortName(p.name));
  if (!out.length) return [row(fg('green', ' Every contract runs on. Nobody leaves.')), blank()];
  const names = out.join(', ');
  return [
    row(fg('yellow', ' Out of contract: ') + fg('white', esc(names.length > 21 ? names.slice(0, 20) + '…' : names))),
    row(fg('white', ` ${out.length === 1 ? 'He leaves' : `All ${out.length} leave`}; academy kids step up.`)),
  ];
}

function matchPage(save) {
  const replay = getReplay();
  if (replay) {
    if (replay.done) panel = null;
    return [
      `<div id="p302-live">${liveRows(save, replay).join('')}</div>`,
      panel || atInterval(replay) ? '' : withSky(matchView(pictureState(replay), ...teamColours(save, replay)), replay.match.weather, replay.home),
      blank(),
      `<div class="row" id="p302-actions" data-mode="${mode(replay)}">${actionRow(save, replay)}</div>`,
    ];
  }
  if (save.season.played >= MATCHDAYS) return padTo(seasonOver(save), 22);
  if (save.sacked) return padTo(noJob(save), 22);
  return preMatch(save);
}

// sacked mid-season: the next match is somebody else's problem
function noJob(save) {
  return [
    row('<span data-season-over></span>'),
    bigRow(fg('red', ' NO MATCH FOR YOU')),
    blank(),
    row(fg('white', ` ${getClub(save.clubId).name} have a new manager.`)),
    blank(),
    link('CAREER RECORD', 150),
    link('JOB CENTRE', 180, 'green'),
  ];
}

// ---------- the pitch picture ----------

// The two sides' dot colours. If both clubs would get the same colour,
// the away side switches so you can tell them apart.
function teamColours(save, replay) {
  const home = clubColour(save, replay.home);
  let away = clubColour(save, replay.away);
  if (away === home) away = home === 'cyan' ? 'yellow' : 'cyan';
  return [home, away];
}

function pictureState(replay) {
  // P302 celebrates on a new match minute (moments.js). The original
  // pitch banner is still used by the exhibition on the front cover.
  return {
    ball: replay.ball,
    step: replay.step,
    tick: DELAY[replay.speed],
    formations: replay.formations,
    sides: replay.match.sides,
  };
}

function refreshPicture(replay) {
  const view = document.querySelector('#page .match-view');
  if (view) updateMatchView(view, pictureState(replay));
}

// ---------- subpage 2: latest results ----------

function results(save) {
  const shown = shownPlayed(save.season);
  const played = shown > 0;
  const md = played ? shown - 1 : 0;

  const lines = save.season.rounds[md].map((m) => {
    const score = played ? `${m.hg}-${m.ag}` : ' v ';
    const text = ' ' + tableName(m.home).padStart(15) + ' ' + score + ' ' + tableName(m.away).padEnd(15);
    const mine = m.home === save.clubId || m.away === save.clubId;
    return mine ? row(fg('black', esc(text)), 'yellow') : row(fg('white', esc(text)));
  });

  return [
    bigRow(fg('yellow', played ? ` MATCHDAY ${md + 1} RESULTS` : ' MATCHDAY 1 FIXTURES')),
    blank(),
    ...lines,
    blank(),
    link('LEAGUE TABLE', 301),
  ];
}

// ---------- subpage 3: your fixtures ----------

function fixtures(save) {
  const club = getClub(save.clubId);
  const shown = shownPlayed(save.season);

  // 16 of the 38 at a time: a few played, then the next ones
  const total = save.season.rounds.length;
  const from = Math.max(0, Math.min(shown - 4, total - 16));
  const lines = save.season.rounds.slice(from, from + 16).map((round, i) => {
    const md = from + i;
    const m = round.find((x) => x.home === save.clubId || x.away === save.clubId);
    const atHome = m.home === save.clubId;
    const opponent = tableName(atHome ? m.away : m.home);
    const start = ' ' + fg('cyan', `MD${String(md + 1).padStart(2)}`) + '  ' +
      fg('white', (atHome ? 'H' : 'A') + '  ' + esc(opponent.padEnd(15))) + '  ';

    if (md >= shown) return row(start + (md === shown ? fg('green', getReplay() ? 'LIVE' : 'NEXT') : ''));
    const us = atHome ? m.hg : m.ag;
    const them = atHome ? m.ag : m.hg;
    const outcome = us > them ? fg('green', 'W') : us === them ? fg('yellow', 'D') : fg('red', 'L');
    return row(start + fg('white', `${us}-${them}`) + '  ' + outcome);
  });

  return [
    bigRow(fg(save.colour ?? 'white', ` ${club.short}`) + fg('yellow', ` FIXTURES ${seasonLabel(save.season)}`)),
    blank(),
    ...lines,
    blank(),
    row(fg('cyan', ` MATCHDAYS ${from + 1}-${from + lines.length} OF ${total}`)),
  ];
}

// ---------- the page ----------

export default {
  title: 'Live match',

  // BACK and NEXT depend on where the match is
  nav(sub) {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    const office = ['Office', 100];
    const links = [['Table', 301]];
    if (activeApproach(save)) links.push(['Offer', 180]);
    if (sub !== 1) return { back: office, links };

    const replay = getReplay();
    if (replay && !replay.done) return { back: ['Save & exit', leave], links };
    if (replay) return { back: ['Paper', () => document.dispatchEvent(new Event('ttfc:paper'))],
      next: [save.season.played >= MATCHDAYS ? 'Review' : save.sacked ? 'New job' : 'Next week', ACTIONS.next], links };
    if (save.sacked) return { back: office, next: ['New job', 180], links };
    if (save.season.played >= MATCHDAYS) return { back: office, next: ['New season', ACTIONS['new-season']], links: [...links, ['Jobs', 180]] };
    if (calendar(save).day !== MATCH_DAY) return { back: ['Tactics', 330], next: ['This week', 110], links };
    return { back: ['Tactics', 330], next: ['Kick off', ACTIONS.kickoff], links };
  },

  render(sub = 1) {
    const save = loadSave();
    if (!save) return noClub();
    const body = [matchPage, results, fixtures][sub - 1](save);
    return [...padTo(body, 22), subpageNav(sub, SUBPAGES)];
  },

  mount(body) {
    visit++;
    wire(body);
    // before kick-off: look up the weather and the away trip, then redraw
    const save = loadSave();
    const fixture = save && userFixture(save.season, save.clubId);
    if (body.querySelector('[data-prematch]') && fixture &&
        (!knownWeather(save) || knownTrip(fixture.home, fixture.away) === null)) {
      Promise.allSettled([matchWeather(save), tripKm(fixture.home, fixture.away)]).then(() => {
        if (document.querySelector('#page [data-prematch]')) redrawAll();
      });
    }
  },
};

// ---------- buttons and redrawing ----------

// SAVE & EXIT: close the manage panel, then pause and save (p100.js)
function leave() {
  panel = null;
  subOff = null;
  exitGame();
}

// Async weather can finish after Save & exit. The page may also redraw
// while it is loading, so track visits rather than a particular DOM node.
let visit = 0;

const ACTIONS = {
  // waits (briefly) for the weather, so the match is played in it
  async kickoff() {
    const here = visit;
    const address = location.hash;
    panel = null;
    const save = loadSave();
    if (!save) return;
    if (calendar(save).day !== MATCH_DAY) { location.hash = 'p110'; return; }
    const fixture = userFixture(save.season, save.clubId);
    const late = new Promise((resolve) => setTimeout(resolve, 2000, 0));
    const [weather, km] = await Promise.all([
      weatherNow(save),
      fixture ? Promise.race([tripKm(fixture.home, fixture.away), late]).catch(() => 0) : 0,
    ]);
    if (here !== visit || location.hash !== address || !document.querySelector('#page [data-prematch]')) return;
    kickOff(weather, km);
  },
  speed(btn) {
    const replay = getReplay();
    setSpeed(replay.speed === 'fast' ? 'normal' : 'fast');
    btn.textContent = getReplay().speed === 'fast' ? 'NORMAL' : 'FAST';
  },
  recap(btn) {
    const key = btn.dataset.recap;
    for (const p of document.querySelectorAll('#p302-live [data-recap-panel]')) p.hidden = p.dataset.recapPanel !== key;
    for (const tab of btn.parentElement.children) tab.setAttribute('aria-pressed', String(tab === btn));
    if (key === 'log') document.querySelector('#p302-live .ft-log').focus({preventScroll:true});
  },
  manage(btn) {
    panel = btn?.dataset.panel ?? 'subs';
    subOff = null;
    talkReply = '';
    pause();
    redrawAll(`[data-tab="${panel}"]`);
  },
  pitch() {
    panel = null;
    redrawAll('[data-act="resume"]');
  },
  resume() {
    panel = null;
    resume();
  },
  'sub-back'() {
    subOff = null;
    redrawAll('[data-off]');
  },
  skip() {
    panel = null;
    skipToEnd();
  },
  // At full time a dismissal leads straight to the Job Centre after the replay.
  next() {
    clearReplay();
    const save = loadSave();
    if (save.season.played >= MATCHDAYS) redrawAll();
    else location.hash = save.sacked ? 'p180' : 'p110';
  },
  'new-season'() {
    const save = loadSave();
    if (save.sacked || save.season.played < MATCHDAYS) return;
    // contracts run down a year; anyone with none left goes (contracts.js)
    const { moves, contracts, wages, news } = seasonEnd(save);
    // the bottom three go down, the top three of the Second Division come up
    const fate = fateOf(save);
    if (fate) news.push(fate.news);
    const next = newGame(save.clubId, save.colour, save.season.number + 1, save.tactics, {
      divisions: nextDivisions(save),
      confidence: Math.max(50, confidence(save)),
      morale: morale(save),
      moves,
      contracts,
      wages,
      boardroom: save.boardroom, // facilities stay; the money requests reset
      familiar: save.familiar, // the players remember the shapes
      // the first week's diary says who came and went
      cal: { md: -1, plan: save.cal?.plan, next: news.slice(-6).map((text) => ({ day: 6, text, type: 'good' })) },
    });
    // fresh legs, but growth stays
    for (const [name, s] of Object.entries(save.squadState ?? {})) {
      if (contracts[name] && (s.plus || s.grow)) next.squadState[name] = { fitness: 100, out: 0, grow: s.grow ?? 0, plus: s.plus ?? 0 };
    }
    writeSave(next);
    redrawAll();
  },
};

function wire(root) {
  root.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => ACTIONS[btn.dataset.act](btn));
  });

  // the manage panel
  root.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => {
    panel = btn.dataset.tab;
    subOff = null;
    talkReply = '';
    redrawAll(`[data-tab="${panel}"]`);
  }));
  root.querySelectorAll('[data-off]').forEach((btn) => btn.addEventListener('click', () => {
    subOff = btn.dataset.off;
    redrawAll('[data-on], [data-act="sub-back"]');
  }));
  root.querySelectorAll('[data-on]').forEach((btn) => btn.addEventListener('click', () => {
    makeSub(subOff, btn.dataset.on);
    subOff = null;
    redrawAll('[data-off], [data-act="resume"]');
  }));
  root.querySelectorAll('[data-tgroup]').forEach((btn) => btn.addEventListener('click', () => {
    const { tgroup, key } = btn.dataset;
    const replay = getReplay();
    setLiveTactics({ ...replay.match.sides[replay.side].tactics, [tgroup]: key });
    redrawAll(`[data-tgroup="${tgroup}"][data-key="${key}"]`);
  }));
  root.querySelectorAll('[data-talk]:not([disabled])').forEach((btn) => btn.addEventListener('click', () => {
    talkReply = giveTalk(btn.dataset.talk) ?? '';
    redrawAll('[data-act="resume"]');
  }));

  // the main button gets focus, so Enter on the remote presses it
  root.querySelector([
    '[data-act="resume"]', '[data-act="speed"]',
  ].join(', '))?.focus();
}

// Redraw subpage 1 from scratch (only if it is on screen), then put the
// focus on `focus` if given.
function redrawAll(focus) {
  const body = document.querySelector('#page');
  if (!body?.querySelector('#p302-live, [data-prematch], [data-season-over]')) return;
  const save = loadSave();
  body.innerHTML = [...padTo(matchPage(save), 22), subpageNav(1, SUBPAGES)].join('');
  wire(body);
  navChanged();
  if (focus) body.querySelector(focus)?.focus();
}

// Called every minute and on pause / resume / full time. While the match
// just runs, only the score, feed and picture change, so the FAST / MANAGE
// buttons keep keyboard focus. Anything else redraws the whole page.
onReplayStep(() => {
  const live = document.querySelector('#p302-live');
  const replay = getReplay();
  if (!replay || !loadSave()) return;
  const kickoffShowing = document.querySelector('#page [data-prematch]');
  const actions = document.querySelector('#p302-actions');
  if (kickoffShowing || (live && actions?.dataset.mode !== mode(replay))) {
    redrawAll();
    if (replay.done || atInterval(replay)) {
      // A tall match log can leave the TV above a phone's viewport.
      document.querySelector('#screen')?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    }
  } else if (live) {
    live.innerHTML = liveRows(loadSave(), replay).join('');
    refreshPicture(replay);
  }
  // the wings show both sides' legs and cards (wings.js)
  document.dispatchEvent(new Event('ttfc:minute'));
});
