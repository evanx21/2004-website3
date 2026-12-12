// P100: the front page.
// No club yet: the TELETEXT FC logo and the index.
// With a club: the manager's office. Your club, your form, the board's
// patience and the dressing room's mood, then the next match with a
// checklist (the week's calendar 110, pick XI 310, tactics 330, then the
// news 120, or KICK OFF 302 on Saturday); the rest of the index is pushed
// down and dimmed.
// Sacked: the end of the job, and the way to a new one.
// After SAVE & EXIT: the title screen, with the saved game and CONTINUE.

import { row, bigRow, blockRow, blank, fg, esc, link, mosaic, blockText, meter } from '../teletext.js';
import { getClub, tableName } from '../data.js';
import { loadSave, writeSave, atTitle, showTitle } from '../save.js';
import { MATCHDAYS, table, userFixture, ordinal, seasonLabel } from '../game/season.js';
import { shownPlayed, getReplay, clearReplay, pause } from '../game/live.js';
import { userEleven, squadNews, prep, tacticsOf } from '../game/club.js';
import { rating, shortName, bestEleven } from '../game/squad.js';
import { getTeam } from '../api/sportsdb.js';
import { target, confidence, morale, moraleWord } from '../game/board.js';
import { thisWeek } from '../game/events.js';
import { calendar, MATCH_DAY, DAY_NAMES } from '../game/calendar.js';
import { expiring } from '../game/contracts.js';
import { windowOpen } from '../game/transfers.js';
import { STYLES, styleOf } from '../game/scout.js';
import { goTo } from '../router.js';
import { attractView, startAttract } from '../attract.js';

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
  pause();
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
    ...logo.map((l) => blockRow('    ' + fg('white', l.slice(0, 24)) + fg('yellow', l.slice(24)), 'blue')),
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

function frontPage() {
  return titleScreen({
    heading: 'NO CLUB IN CHARGE',
    colour: 'yellow',
    line: ' The Super League happened. Only on TV.',
    menu: [item('START', 200, 'green'), item('HOW TO PLAY', 101, 'cyan'), item('LEAGUE TABLE', 301, 'cyan')],
    prompt: '    PRESS  START ▶  TO PICK A CLUB',
    note: ' 20 real clubs. One season. Your job.',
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
      item('CONTINUE', 100, 'green', ' data-continue'), item('CLUB SELECT', 200, 'cyan'),
      item('HOW TO PLAY', 101, 'cyan'), item('LEAGUE TABLE', 301, 'cyan'),
    ],
    prompt: '   PRESS  CONTINUE ▶  TO CARRY ON',
    note: ' ✓ Game saved on this computer.',
  });
}

// the moving parts: the logo shine and the goal on loop
function mountTitle(body, save) {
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
  const label = seasonLabel(save.season);

  return [
    row(fg('white', " MANAGER'S OFFICE".padEnd(40 - label.length - 1) + label), 'blue'),
    blank(),
    bigRow(fg(save.colour ?? 'white', ' ' + club.name.toUpperCase())),
    ...standing(save, played),
    ...meters(save),
    blank(),
    ...nextMatch(save, played),
    blank(),
    ...lastResult(save),
    ...squadLines(save),
    blank(),
    dimmed(link('MATCHDAY WEATHER', 400, 'white')),
    windowOpen(save) ? link('TRANSFERS · WINDOW OPEN', 160, 'green') : dimmed(link('TRANSFERS', 160, 'white')),
    contractsLink(save),
  ];
}

// "CONTRACTS · 5 EXPIRING ......... 140" (yellow while anyone is in his
// last season; dimmed once that is sorted)
function contractsLink(save) {
  const before = JSON.stringify([save.contracts, save.wages]);
  const last = expiring(save).length;
  if (JSON.stringify([save.contracts, save.wages]) !== before) writeSave(save);
  return last ? link(`CONTRACTS · ${last} EXPIRING`, 140, 'yellow') : dimmed(link('CONTRACTS', 140, 'white'));
}

// two rows: the board's patience (and its target), the players' mood
function meters(save) {
  const c = confidence(save);
  const m = morale(save);
  return [
    row(fg('cyan', ' BOARD  ') + meter(c, 'Board confidence') + fg('white', ` ${String(c).padStart(3)}%`) +
      fg('white', '  Aim: ') + fg('yellow', target(save.clubId).short)),
    row(fg('cyan', ' MORALE ') + meter(m, 'Morale') + fg('white', ` ${String(m).padStart(3)}%`) +
      fg('white', '  ' + moraleWord(m))),
  ];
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
    row(fg('cyan', ' Clear your desk. Football moves fast:')),
    row(fg('cyan', ' another club is always looking.')),
    blank(),
    link('CAREER RECORD', 150),
    link('CLUB SELECT', 200),
    blank(),
    row(fg('green', ' NEW JOB ▶ picks your next club.')),
  ];
}

// two rows: position and points, then form (or the board's target)
function standing(save, played) {
  if (played === 0) {
    return [
      row(fg('white', save.season.number > 1
        ? ` Pre-season. Year ${save.season.number} in charge.` : ' Pre-season. New manager: you.')),
      row(fg('white', fit(` Target: ${target(save.clubId).long}.`))),
    ];
  }
  const standings = table(save.season, played);
  const position = standings.findIndex((r) => r.id === save.clubId) + 1;
  const me = standings[position - 1];

  const form = save.season.rounds.slice(0, played).slice(-5).map((round) => {
    const m = round.find((x) => x.home === save.clubId || x.away === save.clubId);
    const [us, them] = m.home === save.clubId ? [m.hg, m.ag] : [m.ag, m.hg];
    return us > them ? fg('green', 'W') : us === them ? fg('yellow', 'D') : fg('red', 'L');
  });

  return [
    row(fg('white', ` ${ordinal(position)} of ${standings.length} · ${me.pts} pts · W${me.w} D${me.d} L${me.l}`)),
    row(fg('cyan', ' Form ') + form.join(' ')),
  ];
}

// the next match and the checklist (5 rows)
function nextMatch(save, played) {
  const replay = getReplay();
  if (replay && !replay.done) {
    const { score } = replay.match;
    const minute = replay.clock[replay.step];
    return [
      row(fg('cyan', ' MATCH IN PROGRESS') + fg('yellow', replay.paused ? '  PAUSED' : '')),
      row(fg('white', ` ${getClub(replay.home).short} ${score.home}-${score.away} ${getClub(replay.away).short}  `) +
        fg('yellow', /^\d/.test(minute) ? `${minute}'` : minute)),
      link(replay.paused ? 'RESUME THE MATCH' : 'BACK TO THE TOUCHLINE', 302, 'green'),
      blank(),
      replay.paused ? row(fg('green', ' ✓ Game saved. Close the page any time;')) : blank(),
      replay.paused ? row(fg('green', '   it carries on from this minute.')) : blank(),
    ];
  }

  const fixture = userFixture(save.season, save.clubId, played);
  if (!fixture) {
    return [
      row(fg('cyan', ' SEASON OVER')),
      row(fg('white', ' The last ball has been kicked.')),
      link('SEASON REVIEW', 302, 'green'),
      link('FINAL TABLE', 301, 'white'),
      blank(),
      blank(),
    ];
  }

  const atHome = fixture.home === save.clubId;
  const opponent = atHome ? fixture.away : fixture.home;
  const done = prep(save);
  const tactics = tacticsOf(save);
  const week = thisWeek(save);
  const style = STYLES[styleOf(opponent)];
  const day = calendar(save).day;
  const matchday = day === MATCH_DAY;

  return [
    row(fg('cyan', ` NEXT MATCH · MATCHDAY ${fixture.md + 1} OF ${MATCHDAYS}`)),
    row(fg('white', ` ${tableName(opponent)} (${atHome ? 'H' : 'A'}) · ${getClub(opponent).strength}`) +
      (style ? fg('white', ' · ') + fg('magenta', style.label) : '')),
    step(matchday || null, `THIS WEEK · ${DAY_NAMES[day].toUpperCase()}`, 110),
    step(done.xi, 'PICK YOUR XI', 310),
    step(done.tactics, `SET TACTICS (${tactics.formation})`, 330),
    matchday ? step(null, 'KICK OFF', 302) : step(week ? week.choice !== null : true, "THIS WEEK'S NEWS", 120),
  ];
}

// " ✓ PICK YOUR XI ................... 310"
function step(done, label, page) {
  const mark = done === null ? fg('green', '▶') : done ? fg('green', '✓') : fg('yellow', '·');
  const colour = done === null ? 'green' : done ? 'white' : 'yellow';
  const dots = '.'.repeat(40 - 4 - label.length - 2 - 3 - 1);
  return row(` ${mark} <a class="tt-link" href="#p${page}">` +
    `${fg(colour, label)} ${fg('white', dots)} ${fg('yellow', page)}</a>`);
}

// one row: " LAST  ARS 2-1 LIV  Saka 2, Rice"
function lastResult(save) {
  const last = save.lastMatch;
  if (!last) return [row(fg('cyan', ' LAST ') + fg('white', 'No games played yet.'))];

  const mine = last.home === save.clubId ? 'home' : 'away';
  const goals = {};
  for (const s of last.scorers?.[mine] ?? []) {
    const name = shortName(s.name);
    goals[name] = (goals[name] ?? 0) + 1;
  }
  const scorers = Object.entries(goals).map(([n, c]) => (c > 1 ? `${n} ${c}` : n)).join(', ');
  const score = `${getClub(last.home).short} ${last.hg}-${last.ag} ${getClub(last.away).short}`;
  return [row(fg('cyan', ' LAST ') + fg('white', fit(`${score}  ${scorers}`.trimEnd(), 34)))];
}

// two rows: who is injured, who is tired
function squadLines(save) {
  const { injured, tired } = squadNews(save);
  const xi = userEleven(save);
  const strength = Math.round(rating(xi));
  const out = injured.map((p) => `${shortName(p.name)} ${p.out}`).join(', ');
  const legs = tired.sort((a, b) => a.fitness - b.fitness).map((p) => `${shortName(p.name)} ${p.fitness}`).join(', ');
  return [
    row(injured.length ? fg('red', fit(` Injured: ${out}`)) : fg('green', ` No injuries. Your XI is rated ${strength}.`)),
    row(tired.length ? fg('yellow', fit(` Tired: ${legs}`)) : fg('green', ' Everyone is fresh.')),
  ];
}

export default {
  title: 'Index',
  // NEXT goes to the week's calendar (110), or to the match on Saturday
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { next: ['Start', 200], links: [['Help', 101], ['Table', 301]] };
    if (atTitle()) return { next: ['Continue', continueGame], links: [['Help', 101], ['Table', 301]] };
    const back = ['Save & exit', exitGame];
    const replay = getReplay();
    if (save.sacked && !(replay && !replay.done)) {
      return { back, next: ['New job', 200], links: [['Career', 150], ['Help', 101]] };
    }
    let next = ['This week', 110];
    if (replay && !replay.done) next = [replay.paused ? 'Resume' : 'Match', 302];
    else if (save.season.played >= MATCHDAYS) next = ['Review', 302];
    else if (calendar(save).day === MATCH_DAY) next = ['Kick off', 302];
    return { back, next, links: [['Table', 301], ['Help', 101]] };
  },

  render() {
    const save = loadSave();
    const club = save && getClub(save.clubId);
    if (!club) return frontPage();
    if (atTitle()) return titlePage(save);
    if (save.sacked) return sacked(save);
    // this week's story is made on first look; keep it
    const week = save.week;
    const rows = office(save);
    if (save.week !== week) writeSave(save);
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
    if (save.sacked) return;
    // the club badge, top right, next to the club name
    const box = document.createElement('div');
    box.className = 'badge-box office-badge';
    body.append(box);
    getTeam(save.clubId).then((team) => {
      if (!team.badge || !box.isConnected) return;
      const img = new Image();
      img.className = 'badge';
      img.alt = '';
      img.onload = () => box.replaceChildren(img);
      img.src = `${team.badge}/small`;
    }).catch(() => {});
  },
};
