// The user's match, played live one minute at a time.
//
// Kick-off plays the rest of the matchday at once, then starts the user's
// match (engine.js). After every minute the match is saved in save.live, so a
// refresh can't be used to start a bad game again: the match comes back
// paused at the minute it was left. The manager can pause at any time to
// make changes (P302), and the game pauses itself at half-time.
// At full time the result goes into the season and fitness is updated.
//
// The match keeps running if you change page; P302 just redraws when it is
// on screen. SAVE & EXIT (P100, P302) pauses it, saves it and shows the
// title screen; it carries on from the same minute next time.

import { loadSave, writeSave } from '../save.js';
import { playOtherMatches, finishMatchday, userFixture, playRound } from './season.js';
import { userEleven, userBench, condition, tacticsOf, afterMatch } from './club.js';
import {
  createMatch, stepMatch, matchResult, expectedGoals,
  substitute, changeTactics, teamTalk,
} from './engine.js';
import { moraleBoost, afterMatchday } from './board.js';
import { updateApproach } from './jobs.js';
import { weekBoost, resolveWeek } from './events.js';
import { boardWeek } from './boardroom.js';
import { known, roomEffect, dressingWeek } from './dressing.js';
import { styleOf } from './scout.js';
import { shapeOf } from './squad.js';
import { recordMatch } from './stats.js';
import { matchReport } from './report.js';
import { homeEdge, derby, travelTiredness } from './home.js';
import { getClub } from '../data.js';
import { calendar, sharpness, endOfWeek, MATCH_DAY } from './calendar.js';

export const DELAY = { normal: 350, fast: 60 }; // ms per minute of the match

let live = null;     // { md, side, home, away, match, ball, formations, speed, paused, done }
let timer = null;
let listener = null; // P302's redraw function

// What P302 and P100 draw: the live match plus a few handy fields.
// Picks up a match that was in progress before a refresh (paused).
export function getReplay() {
  if (!live) {
    const saved = loadSave()?.live;
    if (saved) live = { ...saved, speed: 'normal', paused: true, done: false };
  }
  if (!live) return null;
  return {
    ...live,
    clock: live.match.clock,
    events: live.match.events,
    step: Math.max(0, live.match.t - 1), // the minute last played
  };
}

// P302 calls this so it hears about every minute
export function onReplayStep(fn) {
  listener = fn;
}

// weather: the matchday report from api/weather.js (null = no weather)
// km: how far the away side travelled (api/weather.js tripKm)
export function kickOff(weather = null, km = 0) {
  const save = loadSave();
  if (!save || save.live || save.sacked || save.season.played >= save.season.rounds.length) return;
  if (calendar(save).day !== MATCH_DAY) return; // matches are on Saturday (P110)

  // your team: the saved team sheet (injured players swapped out) and tactics
  const eleven = userEleven(save);
  const tactics = tacticsOf(save);
  const cond = condition(save);
  const bench = userBench(save, eleven).map((p) => ({ ...p, rating: p.rating + cond(p.name).plus, fitness: cond(p.name).fitness }));

  const fixture = userFixture(save.season, save.clubId);
  const side = fixture.home === save.clubId ? 'home' : 'away';
  const elsewhere = playOtherMatches(save.season, save.clubId);
  // the other division plays its round on the same weekend
  if (save.other && save.other.played === save.season.played) elsewhere.push(...playRound(save.other));
  for (const r of elsewhere) recordMatch(save, r); // goals, assists, ratings (stats.js)
  // morale and this week's news lift (or sink) your side; the other side
  // plays its own way, which your tactics can exploit (scout.js)
  // home and away (game/home.js): the crowd, a derby, the away side's trip
  const opponent = side === 'home' ? fixture.away : fixture.home;
  const derbyName = derby(fixture.home, fixture.away);
  const tired = derbyName ? 0 : travelTiredness(km);
  const away = getClub(fixture.away);
  const intro = [];
  if (derbyName) intro.push(`It's the ${derbyName}!`);
  else if (km >= 300) intro.push(`${away.short} travelled ${km.toLocaleString('en')} km to get here.`);
  const travel = (s) => (s === 'away' ? tired : 0);

  const match = createMatch(fixture.home, fixture.away, {
    [side]: {
      eleven, bench, tactics, manual: true, travel: travel(side),
      boost: moraleBoost(save) * weekBoost(save),
      sharp: sharpness(save),
      familiar: { ...known(save) },
      room: roomEffect(save),
    },
    [side === 'home' ? 'away' : 'home']: { style: styleOf(opponent), travel: travel(side === 'home' ? 'away' : 'home') },
    weather,
    homeEdge: homeEdge(save.season, save.clubId, fixture),
    derby: derbyName,
    venue: getClub(fixture.home).stadium,
    intro,
  });

  // the same eleven starts next week unless you change it (that's rotation!)
  save.xi = eleven.map((p) => p.name);
  save.live = {
    md: fixture.md,
    side,
    home: fixture.home,
    away: fixture.away,
    match,
    ball: { ...CENTRE },
    formations: {
      home: side === 'home' ? tactics.formation : shapeOf(fixture.home),
      away: side === 'away' ? tactics.formation : shapeOf(fixture.away),
    },
  };
  writeSave(save);

  live = { ...save.live, speed: 'normal', paused: false, done: false };
  schedule();
  listener?.();
}

// ---------- the controls ----------

export function setSpeed(speed) {
  if (!live || live.done) return;
  live.speed = speed;
  schedule();
}

export function pause(explicit = false) {
  if (!live || live.done) return;
  live.paused = true;
  clearTimeout(timer);
  const saved = saveProgress(explicit);
  listener?.();
  return saved;
}

export function resume() {
  if (!live || live.done) return;
  live.paused = false;
  schedule();
  listener?.();
}

export function skipToEnd() {
  if (!live || live.done) return;
  clearTimeout(timer);
  while (!live.match.done) play(true);
  finish();
}

// after full time: back to the pre-match screen for the next matchday
export function clearReplay() {
  clearTimeout(timer);
  live = null;
}

// The user's matchday only counts at full time now, so the table and results
// can't spoil a live score. Kept so pages don't need to know that.
export function shownPlayed(season) {
  return season.played;
}

// ---------- the manager's changes (saved straight away) ----------

export function makeSub(offName, onName) {
  const ok = Boolean(live) && !live.done && substitute(live.match, live.side, offName, onName);
  if (ok) saveProgress();
  return ok;
}

export function setLiveTactics(tactics) {
  if (!live || live.done) return;
  changeTactics(live.match, live.side, tactics);
  saveProgress();
}

export function giveTalk(kind) {
  const reaction = live && !live.done ? teamTalk(live.match, live.side, kind) : null;
  if (reaction) saveProgress();
  return reaction;
}

// ---------- minute by minute ----------

function schedule() {
  clearTimeout(timer);
  if (!live || live.paused || live.done) return;
  const last = live.match.t - 1;
  const goalNow = live.match.events.some((e) => e.t === last && e.type === 'goal');
  let wait = DELAY[live.speed];
  if (live.speed === 'normal' && goalNow) wait = 2500; // time to enjoy the GOAL! banner
  timer = setTimeout(advance, wait);
}

function advance() {
  // the save is gone (e.g. cleared in another tab): stop quietly
  if (!loadSave()) {
    clearReplay();
    return;
  }
  play();
  if (live.match.done) {
    finish();
    return;
  }
  // half-time: stop so the manager can talk to the team
  if (live.match.clock[live.match.t - 1] === 'HT') live.paused = true;
  saveProgress();
  listener?.();
  schedule();
}

function play(skipping = false) {
  const events = stepMatch(live.match);
  if (!skipping && typeof document !== 'undefined' && events.some(e => e.type === 'goal')) {
    document.dispatchEvent(new Event('ttfc:goal'));
  }
  live.ball = nextBall(live.ball, events, live.match);
  // A controlled minute belongs to the side shown on the pitch. Ignore
  // stoppages at the centre spot. Older matches start counting on resume.
  const possession = live.match.possession ??= { home:0, away:0 };
  if (live.ball.side) possession[live.ball.side]++;
}

function saveProgress(explicit = false) {
  const save = loadSave();
  if (!save) return;
  const { md, side, home, away, match, ball, formations } = live;
  save.live = { md, side, home, away, match, ball, formations };
  return writeSave(save, explicit);
}

function finish() {
  clearTimeout(timer);
  const save = loadSave();
  const result = matchResult(live.match);
  finishMatchday(save.season, save.clubId, result.hg, result.ag);
  recordMatch(save, result);
  const grown = afterMatch(save, result, live.side);
  // promises from this week's news, then the board's verdict; both go in
  // the match feed under the full-time score
  const fixture = { md: live.md, home: live.home, away: live.away, hg: result.hg, ag: result.ag };
  const news = [
    ...resolveWeek(save, fixture, result, live.side),
    ...afterMatchday(save, fixture),
    ...boardWeek(save, fixture),
    ...dressingWeek(save, save.xi ?? [], live.formations[live.side]),
  ];
  delete save.live;
  const offer = updateApproach(save);
  if (offer) news.push({ type: 'coach', text: `${getClub(offer.clubId).short} want you! See Jobs on 180.` });
  const t = live.match.t - 1;
  for (const { type, text } of news) {
    live.match.events.push({ t, minute: 'FT', side: null, type, text, player: null });
  }
  const report = matchReport(save, live.match, result);
  save.lastMatch = {
    report,
    ...fixture, scorers: result.scorers, injuries: result.injuries[live.side], news,
  };
  endOfWeek(save, grown); // Sunday off; the calendar moves to next Monday
  writeSave(save);
  live.done = true;
  live.paused = false;
  if (typeof document !== 'undefined') {
    document.dispatchEvent(new CustomEvent('ttfc:result', {detail:{save,report}}));
  }
  listener?.();
}

// ---------- where the ball is ----------
//
// The engine doesn't track the ball, so we invent its path as we go, to fit
// what just happened: { x, y, side } with x and y from 0 to 1 (home attacks
// towards x = 1) and side = who has it (null at kick-offs).
//   - a shot or goal puts the ball in front of that goal
//   - after a goal, at half-time and at full time it goes back to the centre
//   - otherwise possession swaps every few minutes, more often to the side
//     with the higher xG, and whoever has it pushes into the other half

const CENTRE = { x: 0.5, y: 0.5, side: null, spell: 0, target: null, goal: false };

function nextBall(ball, events, match) {
  const minute = match.clock[match.t - 1];
  if (minute === 'HT' || minute === 'FT' || ball.goal) return { ...CENTRE };

  const shot = events.find((e) => e.type === 'goal') ?? events.find((e) => e.type === 'chance');
  if (shot) {
    const depth = shot.type === 'goal' ? 0.99 : 0.85 + Math.random() * 0.1;
    const spread = shot.type === 'goal' ? 0.15 : 0.6;
    return {
      x: shot.side === 'home' ? depth : 1 - depth,
      y: 0.5 + (Math.random() - 0.5) * spread,
      side: shot.side,
      spell: 0,
      target: null,
      goal: shot.type === 'goal',
    };
  }

  let { side, spell, target } = ball;
  if (!side || spell <= 0) {
    const home = expectedGoals(match, 'home');
    const away = expectedGoals(match, 'away');
    side = Math.random() < home / (home + away) ? 'home' : 'away';
    spell = 3 + Math.floor(Math.random() * 5);
    target = null;
  }
  if (!target || Math.random() < 0.5) {
    // somewhere between their own half and the edge of the other box
    const forward = 0.35 + Math.random() * 0.45;
    target = { x: side === 'home' ? forward : 1 - forward, y: 0.1 + Math.random() * 0.8 };
  }
  return {
    x: ball.x + (target.x - ball.x) * 0.5,
    y: ball.y + (target.y - ball.y) * 0.5,
    side,
    spell: spell - 1,
    target,
    goal: false,
  };
}
