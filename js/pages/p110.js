// P110: this week. Monday to Sunday, the match on Saturday.
// Top: the week as a strip of days. Click a day that hasn't been trained yet
// to change its session (REST > LITE > ATT > DEF > FIT > TAC). Middle: what today
// asks of you (plan, news, team, match). Below: what the plan will do by
// Saturday (sharpness, fitness, risk) and what happened in training.
// A player can also have his own load (rest / extra) on his page, P130.
// CONTINUE trains the days in between and stops at the next key day.
// The rules are in game/calendar.js.

import { row, bigRow, blank, fg, esc, link, meter, navChanged } from '../teletext.js';
import { getClub, getSquad } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { MATCHDAYS } from '../game/season.js';
import { userEleven } from '../game/club.js';
import { thisWeek } from '../game/events.js';
import { windowOpen } from '../game/transfers.js';
import {
  calendar, cycleSession, advance, blocker, forecast, nextKeyDay, sessionOn, canChange, weekFixture,
  DAYS, DAY_NAMES, MATCH_DAY, SHARP_CAP,
} from '../game/calendar.js';
import { dayDate, dayMonth } from '../game/dates.js';

const fit = (text, max = 39) => esc(text.length > max ? text.slice(0, max - 1) + '…' : text);
const cell = (text) => text.padEnd(4).slice(0, 4);

// the strip: day names, sessions (buttons while they can change), markers
function strip(save, cal) {
  const fixture = weekFixture(save);
  const opponent = fixture && getClub(fixture.home === save.clubId ? fixture.away : fixture.home);

  const names = DAYS.map((d, i) => (i === cal.day
    ? `<span class="bg-yellow">${fg('black', cell(d))}</span>`
    : fg(i === MATCH_DAY ? 'magenta' : 'cyan', cell(d))));

  const sessions = DAYS.map((d, i) => {
    if (i === MATCH_DAY) return fg('magenta', cell('v' + (opponent?.short ?? '')));
    if (i === 6) return fg('white', cell('OFF'));
    const code = cell(sessionOn(cal, i).code);
    if (!canChange(cal, i)) return fg('white', code);
    const label = `${DAY_NAMES[i]}: ${sessionOn(cal, i).name}. Click to change.`;
    return `<button class="tt-btn" data-day="${i}" aria-label="${label}">${fg(i === cal.day ? 'yellow' : 'green', code)}</button>`;
  });

  // the dates under the names: " 10   11   12 ..."
  const dates = DAYS.map((d, i) => {
    const date = String(dayDate(save.season, save.season.played, i).getUTCDate()).padStart(3);
    return fg(i === cal.day ? 'yellow' : 'white', cell(date));
  });

  const marks = DAYS.map((d, i) => cell(i < cal.day ? ' ✓' : i === cal.day ? ' ▲' : ''));

  return [
    row(' ' + names.join(' ')),
    row(' ' + dates.join(' ')),
    row(' ' + sessions.join(' ')),
    row(' ' + fg('yellow', marks.join(' '))),
  ];
}

// what today is for (2 rows)
function today(save, cal) {
  const block = blocker(save);
  if (cal.day === MATCH_DAY) {
    const fixture = weekFixture(save);
    const home = fixture.home === save.clubId;
    const opp = getClub(home ? fixture.away : fixture.home);
    return [row(fg('white', fit(` Matchday! ${opp.name} (${home ? 'H' : 'A'}).`))), link('KICK OFF', 302, 'green')];
  }
  if (cal.day === 2) {
    return block === 'news'
      ? [row(fg('white', ' The papers want an answer first.')), link("THIS WEEK'S NEWS", 120, 'yellow')]
      : [row(fg('white', ' News answered. Back to training.')), link("THIS WEEK'S NEWS", 120, 'white')];
  }
  if (cal.day === 4) {
    return [
      row(fg('white', ' Pick the team for Saturday:')),
      row(' <a class="tt-link" href="#p310">' + fg('cyan', 'PICK XI') + ' ' + fg('yellow', '310') + '</a>' +
        '   <a class="tt-link" href="#p330">' + fg('cyan', 'TACTICS') + ' ' + fg('yellow', '330') + '</a>'),
    ];
  }
  // Monday: the transfer window, when it is open (transfers.js)
  if (windowOpen(save)) {
    return [row(fg('white', ' Plan the week, then CONTINUE ▶.')), link('TRANSFER WINDOW OPEN', 160, 'green')];
  }
  return [
    row(fg('white', ' Plan the week: click a green day')),
    row(fg('white', ' to change it. Then CONTINUE ▶.')),
  ];
}

// what the plan will do by Saturday (4 rows)
function outlook(save) {
  const f = forecast(save, userEleven(save));
  const bar = (points) => meter((points / SHARP_CAP) * 100, 'Sharpness');
  const riskColour = { LOW: 'green', MEDIUM: 'yellow', HIGH: 'red' }[f.risk];
  return [
    row(fg('cyan', ' ATTACK  ') + bar(f.att) + fg('white', ` +${f.att}% goals`)),
    row(fg('cyan', ' DEFENCE ') + bar(f.def) + fg('white', ` -${f.def}% against`)),
    row(fg('cyan', ' FITNESS ') + meter(f.fitness, 'Fitness') + fg('white', ` XI ${f.fitness} on SAT`)),
    row(fg('cyan', ' INJURY RISK ') + fg(riskColour, f.risk) + ownLoads(save)),
  ];
}

// " · 3 on own load 130": players on their own load (set on P130)
function ownLoads(save) {
  // only players still at the club (a sold player's load is left behind)
  const here = new Set(getSquad(save.clubId).map((p) => p.name));
  const n = Object.keys(save.loads ?? {}).filter((name) => here.has(name)).length;
  if (!n) return '';
  return fg('white', ' · ') + '<a class="tt-link" href="#p130">' +
    fg('cyan', `${n} on own load`) + ' ' + fg('yellow', '130') + '</a>';
}

// the last two things that happened
function diary(cal) {
  const lines = cal.log.slice(-2).map((e) =>
    row(fg('white', ` ${DAYS[e.day]} `) + fg(e.type === 'bad' ? 'red' : 'green', fit(e.text, 34))));
  if (!lines.length) lines.push(row(fg('white', ' Nothing to report yet.')));
  while (lines.length < 2) lines.push(blank());
  return lines;
}

function action(save, cal) {
  const block = blocker(save);
  if (block === 'match') return row(fg('magenta', ' Saturday: the match is on 302.'));
  if (block === 'news') return row(fg('red', ' Answer the news on 120 to go on.'));
  const to = DAY_NAMES[nextKeyDay(cal)].toUpperCase();
  return row(' <button class="tt-btn bg-green" data-act="continue">' + fg('black', ` CONTINUE TO ${to} ▶ `) + '</button>');
}

function hint(cal) {
  if (cal.day >= MATCH_DAY) return row(fg('white', ' Training is done for this week.'));
  const s = sessionOn(cal, cal.day);
  // " TODAY ATT  Finishing and runs. Tiring."
  return row(fg('cyan', ' TODAY ') + fg('yellow', s.code.padEnd(5)) + fg('white', fit(s.blurb, 27)));
}

const PAGE = {
  title: 'This week',

  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (save.sacked || save.live || save.season.played >= MATCHDAYS) return { back: ['Office', 100] };
    const block = blocker(save);
    const links = [['Pick XI', 310], ['Tactics', 330]];
    if (block === 'match') return { back: ['Office', 100], next: ['Kick off', 302], links };
    if (block === 'news') return { back: ['Office', 100], next: ['News', 120], links };
    return { back: ['Office', 100], next: ['Continue', goOn], links };
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' THIS WEEK')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const monday = dayMonth(dayDate(save.season, Math.min(save.season.played, MATCHDAYS - 1), 0)).toUpperCase();
    const header = row(fg('white', ` WEEK OF ${monday}`.padEnd(26) +
      `MATCHDAY ${String(Math.min(save.season.played + 1, MATCHDAYS)).padStart(2)}`), 'blue');
    if (save.sacked || save.season.played >= MATCHDAYS) {
      return [header, blank(), row(fg('white', save.sacked ? ' You no longer have a club.' : ' The season is over.'))];
    }
    if (save.live) return [header, blank(), row(fg('white', ' The match is on.')), link('BACK TO THE MATCH', 302, 'green')];

    const before = JSON.stringify([save.cal, save.week]);
    const cal = calendar(save);
    thisWeek(save); // Wednesday's story is made now, so it can't be re-rolled
    if (JSON.stringify([save.cal, save.week]) !== before) writeSave(save);

    return [
      header,
      blank(),
      ...strip(save, cal),
      blank(),
      bigRow(fg('yellow', ' ' + DAY_NAMES[cal.day].toUpperCase()) +
        fg('white', ' ' + dayMonth(dayDate(save.season, save.season.played, cal.day)).toUpperCase())),
      ...today(save, cal),
      blank(),
      ...outlook(save),
      blank(),
      ...diary(cal),
      blank(),
      hint(cal),
      action(save, cal),
    ];
  },

  mount(body) {
    body.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => {
      const save = loadSave();
      cycleSession(save, Number(b.dataset.day));
      writeSave(save);
      redraw(body, `[data-day="${b.dataset.day}"]`);
    }));
    body.querySelector('[data-act="continue"]')?.addEventListener('click', goOn);
  },
};

// CONTINUE: train up to the next key day
function goOn() {
  const save = loadSave();
  if (!save?.clubId || blocker(save)) return;
  advance(save);
  writeSave(save);
  if (location.hash === '#p110') redraw(document.querySelector('#page'), '[data-act="continue"], .tt-link');
  else location.hash = 'p110';
}

function redraw(body, focus) {
  body.innerHTML = PAGE.render().join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

export default PAGE;
