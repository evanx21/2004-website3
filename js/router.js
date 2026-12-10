// The page router. Works like a real teletext decoder:
//   - you type 3 digits, the header shows "P1--", "P12-", "P123"
//   - the counter in the header rolls through page numbers while it "searches"
//   - when it lands on your page, the page appears
// The URL hash (#p101) holds the current page, so links and the back button work.

import { pages } from './pages/index.js';
import { row, bigRow, blank, fg, link } from './teletext.js';
import { resetReveal } from './tv.js';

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

export function startRouter() {
  window.addEventListener('hashchange', () => search(pageFromHash()));
  body.addEventListener('click', onSubpageClick);
  fastextRow.addEventListener('click', onFastextClick);
  // a page changed state (e.g. kick-off, full time): its BACK / NEXT may differ now
  document.addEventListener('ttfc:nav', drawNav);
  setInterval(drawHeader, 1000);
  search(pageFromHash());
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

// The coloured keys on the remote press the four parts of the bottom row:
// red = BACK, green = NEXT, yellow and blue = the two links in the middle.
export function pressFastext(index) {
  const target = navSlots()[index];
  if (!target) return;
  const to = target[1];
  if (typeof to === 'function') to();
  else goTo(to);
}

// ---------- searching ----------

function pageFromHash() {
  const match = location.hash.match(/^#p(\d{3})$/);
  return match ? Number(match[1]) : 100;
}

function search(number) {
  clearInterval(searchTimer);
  typed = '';
  wanted = number;

  const exists = number in pages;
  // a real set could take 20 seconds; we take about one
  let duration = exists ? 500 + Math.random() * 600 : 1800;
  if (reduceMotion.matches) duration = 0;

  if (duration === 0) {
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
  current = pages[number] ?? notInService(number);
  subpage = 1;
  resetReveal();
  render();
  drawHeader();

  const title = current.title;
  document.title = number === 100 ? 'TELETEXT FC' : `P${number} ${title} · TELETEXT FC`;
  status.textContent = `Page ${number}: ${title}`;
}

function render() {
  body.innerHTML = current.render(subpage).join('');
  current.mount?.(body);
  drawNav();
}

// ---------- header and fastext ----------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "P100 TELETEXT FC 100 Wed 09 Dec 21:54/07" = exactly 40 characters
function drawHeader() {
  const two = (n) => String(n).padStart(2, '0');
  const now = new Date();
  const date = `${DAYS[now.getDay()]} ${two(now.getDate())} ${MONTHS[now.getMonth()]}`;
  const time = `${two(now.getHours())}:${two(now.getMinutes())}/${two(now.getSeconds())}`;
  const pageNumber = typed ? `P${typed.padEnd(3, '-')}` : `P${wanted}`;

  header.innerHTML =
    fg('white', pageNumber) + ' ' +
    fg('yellow', 'TELETEXT FC') + ' ' +
    fg(searching ? 'green' : 'white', counter) + ' ' +
    fg('white', date) + ' ' +
    fg('yellow', time);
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
  const remoteKeys = document.querySelectorAll('[data-fastext]');
  const names = ['Back', 'Next', 'Link', 'Link'];
  [back, next, ...links].forEach((target, i) => {
    remoteKeys[i].setAttribute('aria-label', target ? `${names[i]}: ${target[0]}` : 'Not used on this page');
  });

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
