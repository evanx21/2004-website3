// P100: the front page.
// No club yet: the TELETEXT FC logo and the index.
// With a club: the manager's office. Your club, your form and the next match
// with a checklist (pick XI 310 -> tactics 330 -> kick off 302) take the
// page; the rest of the index is pushed down and dimmed.

import { row, bigRow, blockRow, blank, fg, esc, link, mosaic, blockText } from '../teletext.js';
import { getClub, tableName } from '../data.js';
import { loadSave } from '../save.js';
import { MATCHDAYS, table, userFixture, ordinal, seasonLabel } from '../game/season.js';
import { shownPlayed, getReplay, clearReplay } from '../game/live.js';
import { userEleven, squadNews, prep, tacticsOf } from '../game/club.js';
import { rating, shortName } from '../game/squad.js';
import { getTeam } from '../api/sportsdb.js';

// the logo is drawn with mosaic blocks: 32 characters wide, 3 rows tall.
// columns 0-23 are "TELETEXT", 26-31 are "FC"
const logo = mosaic(blockText('TELETEXT FC'));

// what the board wants depends on how strong the club is (20 clubs, 77-88)
function expectation(strength) {
  if (strength >= 86) return 'the title';
  if (strength >= 84) return 'a top-four finish';
  if (strength >= 82) return 'a top-half finish';
  return 'a giant-killing or two';
}

// cut text to `max` characters (39 = a full row after the left margin)
const fit = (text, max = 39) => esc(text.length > max ? text.slice(0, max - 1) + '…' : text);
const dimmed = (html) => html.replace('class="row"', 'class="row dim"');

// ---------- no club yet ----------

function frontPage() {
  return [
    row('', 'blue'),
    ...logo.map((line) => blockRow('    ' + fg('white', line.slice(0, 24)) + fg('yellow', line.slice(24)), 'blue')),
    row('', 'blue'),
    row(fg('cyan', ' Football management, one page at a time'), 'blue'),
    blank(),
    bigRow(fg('yellow', ' NO CLUB IN CHARGE')),
    row(fg('white', ' The Super League finally happened.')),
    row(fg('white', ' Only on Teletext. Pick a club.')),
    blank(),
    link('CLUB SELECT', 200),
    link('HOW TO PLAY', 101),
    link('LEAGUE TABLE', 301),
    blank(),
    row(fg('green', ' Click START ▶ at the bottom to begin.')),
  ];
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
    ...standing(save, club, played),
    blank(),
    ...nextMatch(save, played),
    blank(),
    ...lastResult(save),
    ...squadLines(save),
    blank(),
    dimmed(link('LEAGUE TABLE', 301, 'white')),
    dimmed(link('FIXTURES AND RESULTS', 302, 'white')),
    dimmed(link('CHANGE CLUB', 200, 'white')),
    dimmed(link('HOW TO PLAY', 101, 'white')),
  ];
}

// two rows: position and points, then form (or the board's target)
function standing(save, club, played) {
  if (played === 0) {
    return [
      row(fg('white', ' Pre-season. New manager: you.')),
      row(fg('white', ` Board target: ${expectation(club.strength)}.`)),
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
      link('BACK TO THE TOUCHLINE', 302, 'green'),
      blank(),
      blank(),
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
    ];
  }

  const atHome = fixture.home === save.clubId;
  const opponent = atHome ? fixture.away : fixture.home;
  const done = prep(save);
  const tactics = tacticsOf(save);

  return [
    row(fg('cyan', ` NEXT MATCH · MATCHDAY ${fixture.md + 1} OF ${MATCHDAYS}`)),
    row(fg('white', ` ${tableName(opponent)} (${atHome ? 'home' : 'away'}) · rated ${getClub(opponent).strength}`)),
    step(done.xi, 'PICK YOUR XI', 310),
    step(done.tactics, `SET TACTICS (${tactics.formation})`, 330),
    step(null, 'KICK OFF', 302),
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
  // NEXT follows the matchday: pick XI -> tactics -> kick off
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { next: ['Start', 200], links: [['Help', 101], ['Table', 301]] };
    const replay = getReplay();
    let next = ['Pick XI', 310];
    if (replay && !replay.done) next = ['Match', 302];
    else if (save.season.played >= MATCHDAYS) next = ['Review', 302];
    return { next, links: [['Table', 301], ['Help', 101]] };
  },

  render() {
    const save = loadSave();
    const club = save && getClub(save.clubId);
    return club ? office(save) : frontPage();
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) return;
    // back in the office after full time: the next match starts from here
    if (getReplay()?.done) clearReplay();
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
