// The page router. Works like a real teletext decoder:
//   - you type 3 digits, the header shows "PAGE 1--", "PAGE 12-", "PAGE 123"
//   - the counter in the header rolls through page numbers while it "searches"
//   - when it lands on your page, the page appears
// The URL hash (#p101) holds the current page, so links and the back button work.

import { pages } from './pages/index.js';
import { row, bigRow, blank, fg, link } from './teletext.js';
import { resetReveal } from './tv.js';
import { beforeTune, revealChannel } from './tune.js';
import { atTitle, loadSave } from './save.js';
import { getClub } from './data.js';
import { today, matchDate, DAY, MONTH } from './game/dates.js';

const header = document.querySelector('#header');
const body = document.querySelector('#page');
const fastextRow = document.querySelector('#fastext');
const status = document.querySelector('#status');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

let wanted = 100;      // the page we are showing or looking for
let current = null;    // the page object on screen
let subpage = 1;
let counter = 100;     // the rolling number in the header
let typed = '';        // digits typed so far
let searching = false;
let searchTimer = null;
let typingTimer = null;

// Buttons that are a whole line of a list (a player, a club, a reply) get a
// different hover from the short word buttons: an accent bar and a soft
// tint (.line-btn in teletext.css) instead of the full white invert.
// Pages redraw themselves, so this runs on every change to the page.
function markLineButtons() {
  for (const b of body.querySelectorAll('.tt-btn:not(.line-btn)')) {
    if (b.textContent.length >= 16 && !/\bbg-/.test(b.className)) b.classList.add('line-btn');
  }
}

export function startRouter() {
  window.addEventListener('hashchange', () => search(pageFromHash()));
  document.addEventListener('click', onPosterLink);
  new MutationObserver(markLineButtons).observe(body, { childList: true, subtree: true });
  body.addEventListener('click', onSubpageClick);
  fastextRow.addEventListener('click', onFastextClick);
  // a page changed state (e.g. kick-off, full time): its BACK / NEXT may differ now
  document.addEventListener('ttfc:nav', drawNav);
  setInterval(drawHeader, 1000);
  search(pageFromHash());
}

// Same-hash links don't fire hashchange, including when a country changes.
function onPosterLink(event) {
  const link = event.target.closest('a[href^="#p"]');
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (link.hash === location.hash) {
    event.preventDefault();
    search(pageFromHash());
  }
}

export function goTo(number) {
  if (location.hash === `#p${number}`) {
    search(number); // same page again: search anyway, like a real set
  } else {
    location.hash = `p${number}`; // the hashchange listener does the rest
  }
}

export function typeDigit(digit) {
  // teletext pages run from 100 to 899
  if (typed === '' && (digit === '0' || digit === '9')) return;

  typed += digit;
  clearTimeout(typingTimer);
  if (typed.length === 3) {
    goTo(Number(typed));
  } else {
    // forget half-typed numbers after a few seconds
    typingTimer = setTimeout(() => {
      typed = '';
      drawHeader();
    }, 4000);
  }
  drawHeader();
}

// P+ and P-: jump to the next page that exists
export function step(direction) {
  const numbers = Object.keys(pages).map(Number).sort((a, b) => a - b);
  let i = numbers.indexOf(wanted);
  if (i === -1) i = 0;
  const next = (i + direction + numbers.length) % numbers.length;
  goTo(numbers[next]);
}

// The R G Y B keys press the four parts of the bottom row:
// red = BACK, green = NEXT, yellow and blue = the two links in the middle.
export function pressFastext(index) {
  const target = navSlots()[index];
  if (!target) return;
  const to = target[1];
  if (typeof to === 'function') to();
  else goTo(to);
}

// ---------- searching ----------

// "#p200" is page 200; "#p200/6" opens it on subpage 6 (the badge wall
// sends Second Division clubs there)
let startSub = 1;
function pageFromHash() {
  const match = location.hash.match(/^#p(\d{3})(?:\/(\d+))?$/);
  startSub = Number(match?.[2]) || 1;
  return match ? Number(match[1]) : 100;
}

function search(number) {
  clearInterval(searchTimer);
  typed = '';
  wanted = number;

  const exists = number in pages;
  // a real set could take 20 seconds; we take about one
  let duration = exists ? 190 : 450;
  // Switch cabinets immediately so a tap always goes to the visible controls.
  if (!current || document.body.dataset.view === 'home' || number === 100 || number === 200) duration = 0;
  if (reduceMotion.matches) duration = 0;

  if (duration === 0) {
    searching = false;
    counter = number;
    show(number);
    return;
  }

  searching = true;
  const start = performance.now();
  searchTimer = setInterval(() => {
    counter += 1 + Math.floor(Math.random() * 4);
    if (counter > 899) counter = 100;

    if (performance.now() - start >= duration) {
      clearInterval(searchTimer);
      searching = false;
      counter = number;
      show(number);
    }
    drawHeader();
  }, 45);
}

function show(number) {
  const entry = beforeTune(current, number);
  current = pages[number] ?? notInService(number);
  subpage = startSub;
  startSub = 1;
  const save = loadSave();
  const home = number === 100 && subpage !== 2 && (!save?.clubId || atTitle());
  const view = home ? 'home' : 'tv';
  if (view !== document.body.dataset.view) {
    document.body.dataset.view = view;
    for (const sheet of document.querySelectorAll('link[data-layout]')) {
      sheet.media = sheet.dataset.layout === view ? 'all' : 'not all';
    }
  }
  document.body.dataset.page = number;
  resetReveal();
  render();
  drawHeader();
  paintScreen();

  const title = current.title;
  document.title = number === 100 ? 'TELETEXT FC' : `P${number} ${title} · TELETEXT FC`;
  status.textContent = `Page ${number}: ${title}`;
  document.dispatchEvent(new CustomEvent('ttfc:page', { detail: { number, subpage } }));
  revealChannel(entry, number);
}

function render() {
  body.innerHTML = current.render(subpage).join('');
  current.mount?.(body);
  drawNav();
  paintIn();
}

// A new page (or subpage) paints in row by row, top to bottom, each row
// wiping in from the left, the way a teletext set filled the screen.
// Only for pages the router draws: a page redrawing itself (a click inside
// it) changes in place. The class comes off again once the rows are in, so
// it can't fight the page's own animations.
let paintTimer = null;
function paintIn() {
  clearTimeout(paintTimer);
  body.classList.remove('painting');
  if (reduceMotion.matches || document.body.dataset.view !== 'tv') return;
  [...body.children].forEach((child, i) => child.style.setProperty('--i', i));
  void body.offsetWidth; // restart the animation
  body.classList.add('painting');
  paintTimer = setTimeout(() => body.classList.remove('painting'), 900);
}

// ---------- the screen's colours ----------
//
// The screen behind the page is a dark gradient in the colours of the club
// you manage (clubs.json "colours"), or a plain navy with no club.
// teletext.css mixes --club-a and --club-b into the background.

const SCREEN = document.querySelector('#screen');
const TT_HEX = {
  red: '#c8102e', blue: '#2346c8', yellow: '#e2b400', green: '#14935a',
  cyan: '#0e9fb8', magenta: '#b51c80', white: '#9aa3b5',
};

// White and black kits make a grey glow, not a club colour: keep only
// colours with some colour in them, and darken the first if one is left.
// (Juventus, all black and white, get a cool grey.)
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const chroma = (hex) => Math.max(...rgb(hex)) - Math.min(...rgb(hex)); // 0 for white, grey, black
const shade = (hex, by) => '#' + rgb(hex).map((c) => Math.round(c * by).toString(16).padStart(2, '0')).join('');

function screenColours(kit) {
  const usable = kit.filter((hex) => /^#[0-9a-f]{6}$/i.test(hex) && chroma(hex) > 60);
  if (!usable.length) return null;
  return [usable[0], usable[1] ?? shade(usable[0], 0.55)];
}

function paintScreen() {
  let colours = null;
  try {
    const save = loadSave();
    const club = save?.clubId && !save.sacked && !atTitle() && getClub(save.clubId);
    if (club) colours = screenColours(club.colours ?? []) ?? [TT_HEX[save.colour] ?? TT_HEX.white, '#1b2340'];
  } catch {
    colours = null;
  }
  SCREEN.style.setProperty('--club-a', colours?.[0] ?? '#2a3a7a');
  SCREEN.style.setProperty('--club-b', colours?.[1] ?? '#3a2a6a');
}

// ---------- header and fastext ----------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// " TELETEXT FC              Sat 12 Dec 00:45": the name and the clock.
// While you type a number or the set is searching, the clock makes way for
// "PAGE 1--" / the rolling page counter, so you can see it working.
// the game's date, or null with no game on (or at the title screen)
function gameDay() {
  try {
    const save = JSON.parse(localStorage.getItem('ttfc-save'));
    if (!save?.season || atTitle()) return null;
    if (!save.live && save.lastMatch && body.querySelector('#p302-live')) {
      return matchDate(save.season, save.lastMatch.md);
    }
    return today(save);
  } catch {
    return null;
  }
}

function drawHeader() {
  const two = (n) => String(n).padStart(2, '0');
  const now = new Date();
  let right;
  if (typed) right = fg('green', `PAGE ${typed.padEnd(3, '-')}`);
  else if (searching) right = fg('green', `PAGE ${counter}`);
  else if (gameDay()) {
    // in a game the header shows the game's own date, not the real one
    const d = gameDay();
    right = fg('white', `${DAY[(d.getUTCDay() + 6) % 7].toUpperCase()} ${two(d.getUTCDate())} ${MONTH[d.getUTCMonth()].toUpperCase()} `) +
      fg('yellow', String(d.getUTCFullYear()));
  } else {
    right = fg('white', `${DAYS[now.getDay()]} ${two(now.getDate())} ${MONTHS[now.getMonth()]} `) +
      fg('yellow', `${two(now.getHours())}:${two(now.getMinutes())}`);
  }
  if (document.body.dataset.view === 'home') {
    const channel = typed || searching ? '' : fg('yellow','P100');
    header.innerHTML = '<span>'+channel+'</span><span>'+right+'</span>';
    return;
  }
  const width = typed || searching ? 8 : 16;
  header.innerHTML = ' ' + fg('yellow', 'TELETEXT FC') + ' '.repeat(39 - 12 - width) + right;
}

// ---------- the bottom row: BACK, links, NEXT ----------
//
// Every page says where BACK and NEXT go, as [label, page] or
// [label, function] for NEXT buttons that do something first (confirm the
// team, kick off). Either can be null. nav can also be a function of the
// subpage. Up to two plain links sit in the middle.
//   nav: { back: ['Office', 100], next: ['Tactics', confirm], links: [['Table', 301]] }

function currentNav() {
  if (!current) return {};
  const nav = typeof current.nav === 'function' ? current.nav(subpage) : current.nav;
  return nav ?? {};
}

function navSlots() {
  const nav = currentNav();
  return [nav.back, nav.next, nav.links?.[0], nav.links?.[1]];
}

function drawNav() {
  const [back, next, ...links] = navSlots();
  const label = (text) => text.toUpperCase();
  fastextRow.innerHTML =
    (back
      ? `<button class="tt-btn nav-btn nav-back" data-index="0">◀ ${label(back[0])}</button>`
      : '<span></span>') +
    '<span class="nav-links">' +
    links.map((l, i) => (l ? `<button class="tt-btn fg-${['yellow', 'cyan'][i]}" data-index="${i + 2}">${l[0]}</button>` : ''))
      .join('') +
    '</span>' +
    (next
      ? `<button class="tt-btn nav-btn nav-next" data-index="1">${label(next[0])} ▶</button>`
      : '<span></span>');
}

function onFastextClick(event) {
  const button = event.target.closest('[data-index]');
  if (button) pressFastext(Number(button.dataset.index));
}

function onSubpageClick(event) {
  const button = event.target.closest('[data-sub]');
  if (!button) return;
  subpage = Number(button.dataset.sub);
  render();
  // keep keyboard focus on the same arrow after the page redraws
  body.querySelector(`[aria-label="${button.getAttribute('aria-label')}"]`)?.focus();
}

// ---------- page not found ----------

function notInService(number) {
  return {
    title: 'Not in service',
    nav: { back: ['Index', 100], links: [['Help', 101]] },
    render: () => [
      blank(),
      bigRow(fg('red', ` PAGE ${number}`)),
      blank(),
      row(fg('white', ' This page is not in service.')),
      row(fg('white', ' The editors are probably at the pub.')),
      blank(),
      link('BACK TO THE INDEX', 100),
    ],
  };
}
