// P100 opens the cover, or the office during an active career.
// Subpage 2 keeps the classic TV title and demo match.
// Save & exit pauses the match and brings back the cover with Continue.

import { row, bigRow, blockRow, blank, fg, esc, link, mosaic, blockText, meter, formChips } from '../teletext.js';
import { getClub, tierOf, divisionName } from '../data.js';
import { loadSave, writeSave, atTitle, showTitle } from '../save.js';
import { MATCHDAYS, table, ordinal, seasonLabel, formOf } from '../game/season.js';
import { shownPlayed, getReplay, clearReplay, pause } from '../game/live.js';
import { rating, shortName, bestEleven } from '../game/squad.js';
import { target, confidence, morale } from '../game/board.js';
import { calendar, MATCH_DAY } from '../game/calendar.js';
import { goTo } from '../router.js';
import { attractView, startAttract } from '../attract.js';
import { demoPair } from '../wings.js';
import { hub } from '../hub.js';
import { offerAlert } from '../manager.js';

// the logo is drawn with mosaic blocks: 32 characters wide, 3 rows tall.
// columns 0-23 are "TELETEXT", 26-31 are "FC"
const logo = mosaic(blockText('TELETEXT FC'));

// cut text to `max` characters (39 = a full row after the left margin)
const fit = (text, max = 39) => esc(text.length > max ? text.slice(0, max - 1) + '…' : text);
const dimmed = (html) => html.replace('class="row"', 'class="row dim"');

// ---------- the title screen ----------
// Shown with no club yet, and after SAVE & EXIT (with the saved game and
// CONTINUE). Logo, then a goal on loop on the P302 pitch (attract.js), then
// the menu and a flashing prompt, like a 90s game waiting for a player.

// leave for now: pause any live match and show the title screen
export function exitGame() {
  const save = loadSave();
  if (save?.live) {
    getReplay();
    if (!pause(true)) return;
  } else if (save && !writeSave(save, true)) return;
  showTitle(true);
  goTo(100);
}

function continueGame() {
  showTitle(false);
  goTo(100);
}

// one menu item, 18 characters: "CLUB SELECT .. 200"
function item(label, page, colour, attrs = '') {
  const dots = '.'.repeat(18 - label.length - 5);
  return `<a class="tt-link" href="#p${page}"${attrs}>${fg(colour, label)} ${fg('white', dots)} ${fg('yellow', page)}</a>`;
}

// the shared layout (22 lines); the pitch sits on the 7 blank rows
function titleScreen({ heading, colour, line, menu, prompt, note }) {
  return [
    row('', 'blue'),
    ...logo.map((l) => blockRow('    ' + fg('white', [...l].slice(0,24).join('')) + fg('yellow', [...l].slice(24).join('')), 'blue')),
    row('', 'blue'),
    row(fg('cyan', ' Football management, one page at a time'), 'blue'),
    ...Array(7).fill(blank()),
    bigRow(fg(colour, ' ' + heading)),
    row(fg('white', fit(line))),
    blank(),
    row(' ' + menu.slice(0, 2).join('  ')),
    row(' ' + menu.slice(2).join('  ')),
    blank(),
    row(`<span class="flash">${fg('yellow', prompt)}</span>`),
    row(fg('green', note)),
  ];
}

// A running preview of the original engine on the paper cover. Keep the
// classic menu on P100/2 for the large screen and keyboard controls.
function broadcast(save) {
  const [a,b] = demoPair(save).map(getClub);
  const side = c => `<a href="#p200/${c.id}" aria-label="View ${esc(c.name)}">${esc(c.short)}</a>`;
  return [
    '<div class="station-logo" role="img" aria-label="Teletext FC">',
    ...logo.map(l => blockRow('    '+fg('white',[...l].slice(0,24).join(''))+fg('yellow',[...l].slice(24).join('')),'blue')),
    '</div>',
    '<div class="demo-caption">EXHIBITION MATCH</div>',
    `<div class="demo-score">${side(a)}<b><span class="goals">0</span> – 0</b>${side(b)}</div>`,
  ];
}

function frontPage() {
  return titleScreen({
    heading: 'NO CLUB IN CHARGE',
    colour: 'yellow',
    line: ' The Super League happened. Only on TV.',
    menu: [item('START', 200, 'green'), item('HOW TO PLAY', 101, 'cyan'), item('LEAGUE TABLE', 301, 'cyan')],
    prompt: '    PRESS  START ▶  TO PICK A CLUB',
    note: ' 40 clubs. Two divisions. One job.',
  });
}

function titlePage(save) {
  const club = getClub(save.clubId);
  const replay = getReplay();
  let line = ` ${seasonLabel(save.season)} · Matchday ${shownPlayed(save.season) + 1} of ${MATCHDAYS}`;
  if (save.sacked) line = ' Out of work. A new club is waiting.';
  else if (replay && !replay.done) {
    const minute = replay.clock[replay.step];
    line = ` Match paused: ${getClub(replay.home).short} ${replay.match.score.home}-${replay.match.score.away}` +
      ` ${getClub(replay.away).short}  ${/^\d/.test(minute) ? `${minute}'` : minute}`;
  } else if (save.season.played >= MATCHDAYS) line = ` ${seasonLabel(save.season)} · Season over`;

  return titleScreen({
    heading: club.name.toUpperCase(),
    colour: save.colour ?? 'white',
    line,
    menu: [
      item('CONTINUE', 100, 'green', ' data-continue'),
      save.sacked ? item('JOB CENTRE', 180, 'cyan') : item('CLUB SELECT', 200, 'cyan'),
      item('HOW TO PLAY', 101, 'cyan'), item('LEAGUE TABLE', 301, 'cyan'),
    ],
    prompt: '   PRESS  CONTINUE ▶  TO CARRY ON',
    note: ' ✓ Game saved on this computer.',
  });
}

// the moving parts: the logo shine and the goal on loop
function mountTitle(body, save) {
  if (document.body.dataset.view === 'home') {
    const [a] = demoPair(save);
    const finisher = bestEleven(a).filter(p => p.pos === 'FW').sort((x,y) => y.rating-x.rating)[0];
    body.insertAdjacentHTML('beforeend', attractView('yellow','cyan'));
    startAttract(body.querySelector('.match-view.attract'),finisher ? shortName(finisher.name) : getClub(a).short);
    return;
  }
  const shine = document.createElement('div');
  shine.className = 'title-shine';
  shine.setAttribute('aria-hidden', 'true');
  body.append(shine);

  const home = save?.colour && save.colour !== 'white' ? save.colour : 'yellow';
  body.insertAdjacentHTML('beforeend', attractView(home, home === 'cyan' ? 'white' : 'cyan'));
  const striker = save?.clubId
    ? bestEleven(save.clubId).filter((p) => p.pos === 'FW').sort((a, b) => b.rating - a.rating)[0]
    : null;
  startAttract(body.querySelector('.match-view.attract'), striker ? shortName(striker.name) : 'TELETEXT FC');

  body.querySelector('[data-continue]')?.addEventListener('click', (event) => {
    event.preventDefault();
    continueGame();
  });
}

// ---------- the manager's office ----------

function office(save) {
  const club = getClub(save.clubId);
  const played = shownPlayed(save.season);
  // "SUPER LEAGUE 2026/27" or "SECOND DIVISION 2026/27"
  const label = `${divisionName(tierOf(save.clubId)).toUpperCase()} ${seasonLabel(save.season)}`;
  const rows = [
    row(fg('white', " OFFICE".padEnd(40 - label.length - 1) + label), 'blue'),
    offerAlert(save),
    bigRow(fg(save.colour ?? 'white', ' ' + club.name.toUpperCase())),
    standing(save, played),
    meters(save),
    blank(),
  ];
  // the tiles cover the rest of the page (hub.js)
  while (rows.length < 22) rows.push(blank());
  return [...rows, hub(save)];
}

// one row: the board's patience and the players' mood
function meters(save) {
  const c = confidence(save);
  const m = morale(save);
  return row(' ' + `<a class="tt-link" href="#p170" title="Boardroom">${fg('cyan', 'BOARD')}</a> ` + meter(c, 'Board confidence', 'short') + fg('white', ` ${String(c).padStart(3)}%`) +
    fg('cyan', '  MORALE ') + meter(m, 'Morale', 'short') + fg('white', ` ${String(m).padStart(3)}%`));
}

// ---------- sacked ----------

function sacked(save) {
  const club = getClub(save.clubId);
  const { md, position, why } = save.sacked;
  const goal = target(save.clubId);
  const reason = why === 'season'
    ? [` The board wanted ${goal.short}.`, ` You finished ${ordinal(position)}.`]
    : [` Out after matchday ${md}, lying ${ordinal(position)}.`, ` The board wanted ${goal.short}.`];

  return [
    row(fg('white', " MANAGER'S OFFICE"), 'blue'),
    blank(),
    bigRow(fg('red', ' SACKED')),
    blank(),
    row(fg('white', fit(` ${club.name} have let you go.`))),
    ...reason.map((line) => row(fg('white', line))),
    blank(),
    row(fg('cyan', save.season.played < MATCHDAYS
      ? ` Take charge for matchday ${save.season.played + 1}.`
      : ' Your next job starts next season.')),
    row(fg('cyan', ' Find your next club at the Job Centre.')),
    blank(),
    link('JOB CENTRE', 180, 'green'),
    link('CAREER RECORD', 150),
    link('START A NEW CAREER (RESET)', 200),
    blank(),
    row(fg('green', ' NEW JOB ▶ continues your career.')),
  ];
}

// one row: the target before a ball is kicked, then position and form
function standing(save, played) {
  if (played === 0) {
    const year = save.season.number > 1 ? `Year ${save.season.number}` : 'Pre-season';
    return row(fg('white', ` ${year} · Target: `) + fg('yellow', target(save.clubId).short));
  }
  const standings = table(save.season, played);
  const position = standings.findIndex((r) => r.id === save.clubId) + 1;
  const me = standings[position - 1];
  return row(fg('white', ` ${ordinal(position)} · ${me.pts} pts · `) + fg('cyan', 'Form ') + formChips(formOf(save.season, save.clubId, played)));
}

export default {
  title: 'Index',
  // NEXT goes to the week's calendar (110), or to the match on Saturday
  get nav() {
    const save = loadSave();
    if (document.body.dataset.view === 'home') {
      const expand = () => { location.hash = 'p100/2'; };
      // The two centre keys take you to the interactive sections below
      // the set without changing the teletext page or the saved career.
      const jump = selector => () => {
        const target = document.querySelector(selector);
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:'center',inline:'nearest',behavior:
          matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
      };
      return {back:['Classic',expand], links:[['Clubs',jump('.wall-tabs [aria-selected="true"]')],['Weather',jump('#conditions .city')]],
        next: save?.clubId ? ['Continue',continueGame] : ['Start',200]};
    }
    if (!save?.clubId) return { back: ['Home', 100], next: ['Start', 200], links: [['Help', 101], ['Table', 301]] };
    if (atTitle()) return { back: ['Home', 100], next: ['Continue', continueGame], links: [['Help', 101], ['Table', 301]] };
    const back = ['Save & exit', exitGame];
    const replay = getReplay();
    if (save.sacked && !(replay && !replay.done)) {
      return { back, next: ['New job', 180], links: [['Career', 150], ['Help', 101]] };
    }
    let next = ['This week', 110];
    if (replay && !replay.done) next = [replay.paused ? 'Resume' : 'Match', 302];
    else if (save.season.played >= MATCHDAYS) next = ['Review', 302];
    else if (calendar(save).day === MATCH_DAY) next = ['Kick off', 302];
    return { back, next, links: [['Board', 170]] };
  },

  render() {
    const save = loadSave();
    const club = save && getClub(save.clubId);
    if (document.body.dataset.view === 'home') return broadcast(save);
    if (!club) return frontPage();
    if (atTitle()) return titlePage(save);
    if (save.sacked) return sacked(save);
    // this week's story and the contracts are made on first look; keep them
    const before = JSON.stringify([save.week, save.contracts, save.wages, save.wire?.week]);
    const rows = office(save);
    if (JSON.stringify([save.week, save.contracts, save.wages, save.wire?.week]) !== before) writeSave(save);
    return rows;
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) {
      mountTitle(body, null);
      return;
    }
    // back in the office after full time: the next match starts from here
    if (getReplay()?.done) clearReplay();
    if (atTitle()) {
      mountTitle(body, save);
      return;
    }
  },
};
