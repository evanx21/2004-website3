// P305: one club, opened from the league table (P301).
// Subpage 1: its usual eleven (the coach's formation, best players) on a
//            pitch, with the list of the eleven and the bench beside it.
// Subpage 2 on: the whole squad with this season's numbers, 16 a page.
// Click a player to talk to his club about him (P160), or, at your own
// club, to open his page on P130.

import { row, bigRow, blank, fg, esc, subpageNav, formChips } from '../teletext.js';
import { getClub, getSquad, ageOf, tierOf } from '../data.js';
import { loadSave } from '../save.js';
import { shortName, shapeOf, bestEleven, benchFor, rating } from '../game/squad.js';
import { table, formOf } from '../game/season.js';
import { shownPlayed } from '../game/live.js';
import { STYLES, styleOf } from '../game/scout.js';
import { statsOf, average } from '../game/stats.js';
import { lineupPitch } from '../lineup.js';
import { showFeature } from '../wings.js';
import { talkTo } from './p160.js';
import { openPlayer } from './p130.js';
import { goTo } from '../router.js';

const PER_PAGE = 16;
const BENCH = 4;
const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };
const KEY = 'ttfc-club-view'; // the club on show, so a reload keeps it

let clubId = null;
let shownPage = 1; // the subpage render() drew, for mount()

// P301 calls this when you click a club
export function openClub(id) {
  clubId = Number(id);
  sessionStorage.setItem(KEY, String(clubId));
  goTo(305);
}

function current(save) {
  clubId ??= Number(sessionStorage.getItem(KEY)) || save?.clubId || null;
  return getClub(clubId) ? clubId : null;
}

const btn = (attrs, html) => `<button class="tt-btn" ${attrs}>${html}</button>`;
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');

// "3rd · 3 pts · Form W D L" in whichever division the club plays
function placeLine(save, id) {
  const played = shownPlayed(save.season);
  for (const season of [save.season, save.other].filter(Boolean)) {
    const standings = table(season, Math.min(season.played, played));
    const i = standings.findIndex((r) => r.id === id);
    if (i >= 0) {
      const r = standings[i];
      return fg('yellow', ` ${ordinal(i + 1)}`) + fg('white', ` · ${r.pts} pts · `) + fg('cyan', 'Form ') +
        formChips(formOf(season, id, Math.min(season.played, played)));
    }
  }
  return fg('white', ' No games yet.');
}

// " Guardiola · 4-3-3 PASSING"
function coachLine(id) {
  const coach = getClub(id).coach;
  const style = STYLES[styleOf(id)]?.label ?? '';
  return fg('cyan', ` ${esc(shortName(coach?.name ?? 'Coach').slice(0, 14))}`) +
    fg('white', ` · ${shapeOf(id)} `) + fg('yellow', style);
}

// " GK Donnarumma   89" (20 columns: the pitch starts at column 22)
const short = (p) =>
  fg('cyan', p.pos) + ' ' + fg('white', esc(shortName(p.name).slice(0, 12).padEnd(12))) + ' ' + fg('green', String(p.rating).padStart(2));

function clickable(p, html, label) {
  return btn(`data-pick="${esc(p.name)}" data-pos="${p.pos}" aria-label="${esc(label)}"`, html);
}

function elevenView(save, id) {
  const eleven = bestEleven(id);
  const bench = benchFor(id, eleven).slice(0, BENCH);
  const real = (p) => !p.name.startsWith('Academy');
  const line = (p) => row(' ' + (real(p) ? clickable(p, short(p), `${p.name}, ${p.pos}, rated ${p.rating}`) : short(p)));
  return [
    row(fg('white', ` XI ${shapeOf(id)}  `) + fg('green', `RAT ${Math.round(rating(eleven))}`)),
    ...eleven.map(line),
    row(fg('cyan', ' BENCH')),
    ...bench.map(line),
  ];
}

// " MF Pedri        23 89  12   3   5 7.3" (like P130)
function squadRow(save, id, p) {
  const n = (v, w) => String(v).padStart(w);
  const s = statsOf(save, p.name);
  const age = ageOf(p, save.season.number);
  const text = fg('cyan', p.pos) + ' ' + fg('white', esc(shortName(p.name).slice(0, 12).padEnd(12))) + ' ' +
    fg('white', n(age ?? '?', 2)) + ' ' + fg('green', n(p.rating, 2)) +
    fg('white', n(s.apps, 4) + n(s.goals, 4) + n(s.assists, 4)) + fg('yellow', n(average(s), 4));
  return row(' ' + clickable(p, text, `${p.name}, ${p.pos}, rated ${p.rating}, ${s.goals} goals, ${s.assists} assists`));
}

function squadView(save, id, page) {
  const players = [...getSquad(id)].sort((a, b) => ORDER[a.pos] - ORDER[b.pos] || b.rating - a.rating);
  const shown = players.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const rows = [
    row(fg('cyan', '    ' + 'NAME'.padEnd(13) + 'AG RT APP GLS AST AVG')),
    ...shown.map((p) => squadRow(save, id, p)),
  ];
  while (rows.length < PER_PAGE + 1) rows.push(blank());
  return rows;
}

const PAGE = {
  title: 'Club',
  get nav() {
    const save = loadSave();
    const mine = save && current(save) === save.clubId;
    return { back: ['Table', 301], links: [mine ? ['Squad', 130] : ['Transfers', 160]] };
  },

  render(sub = 1) {
    const save = loadSave();
    const id = save?.clubId && current(save);
    if (!id) {
      return [bigRow(fg('yellow', ' CLUB')), blank(), row(fg('white', ' Pick a club on the table (301).'))];
    }
    const club = getClub(id);
    const mine = id === save.clubId;
    const pages = 1 + Math.ceil(getSquad(id).length / PER_PAGE);
    const page = Math.min(Math.max(1, sub), pages);
    shownPage = page;
    const name = club.name.toUpperCase().slice(0, 18);

    const rows = [
      bigRow(fg(tierOf(id) === 2 ? 'green' : 'yellow', ` ${esc(name)}`)),
      row(placeLine(save, id)),
      row(coachLine(id)),
      ...(page === 1 ? elevenView(save, id) : squadView(save, id, page - 1)),
    ];
    // one row is left between the list and the arrows (bigRow takes two)
    while (rows.length < 20) rows.push(blank());
    rows.push(row(fg('white', mine ? ' Click a player for his page.' : ' Click a player to bid for him.')));
    rows.push(subpageNav(page, pages));
    return rows;
  },

  mount(body) {
    const save = loadSave();
    const id = save?.clubId && current(save);
    if (!id) return;
    showFeature({ club: id });

    // the eleven on the pitch, on the first subpage only
    if (shownPage === 1) {
      const box = document.createElement('div');
      box.className = 'sheet-pitch club-pitch';
      box.innerHTML = lineupPitch(bestEleven(id), shapeOf(id));
      body.append(box);
      box.querySelectorAll('[data-slot]').forEach((g) => g.addEventListener('click', () => {
        const p = bestEleven(id)[Number(g.dataset.slot)];
        if (p && !p.name.startsWith('Academy')) pick(save, id, p.name, p.pos);
      }));
    }

    body.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () =>
      pick(save, id, b.dataset.pick, b.dataset.pos)));
    // pointing at a player shows his photo beside the screen
    body.querySelectorAll('[data-pick]').forEach((b) => {
      const show = () => showFeature({ player: b.dataset.pick, club: id });
      b.addEventListener('mouseenter', show);
      b.addEventListener('focus', show);
    });
  },
};

function pick(save, id, name, pos) {
  if (id === save.clubId) openPlayer(name);
  else talkTo(name, pos);
}

export default PAGE;
