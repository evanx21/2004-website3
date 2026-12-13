// P130: the squad. Every player at the club with this season's numbers
// (game/stats.js): age, rating, appearances, goals, assists, average match
// rating. Sort by any column; 16 players to a subpage.
// Click a player for his page: contract, value, mood, and what you can do
// with him (game/selling.js):
//   PUT ON THE MARKET  clubs bid each week of the window; take a bid, turn
//                      it down, or ASK FOR MORE (they agree, come up once,
//                      or walk away)
//   RELEASE            he leaves for nothing; you pay off half his contract

import { row, bigRow, blank, fg, esc, subpageNav, navChanged, meter, ratingBar } from '../teletext.js';
import { getClub, bioOf, ageOf } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { contracts, money } from '../game/contracts.js';
import { statsOf, average } from '../game/stats.js';
import { unhappy, stars } from '../game/dressing.js';
import { windowOpen, nextWindow, fee } from '../game/transfers.js';
import {
  listed, offersFor, marketValue, refreshOffers, list as putOnMarket, unlist, askMore, reject, accept,
  payOff, releaseBlocked, release,
} from '../game/selling.js';
import { showFeature } from '../wings.js';
import { sparkline } from '../sparkline.js';
import { LOADS, LOAD_ORDER, loadOf, setLoad } from '../game/calendar.js';

const PER_PAGE = 16;
const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };
const SORTS = {
  pos: (a, b) => ORDER[a.pos] - ORDER[b.pos] || b.rating - a.rating,
  rat: (a, b) => b.rating - a.rating,
  age: (a, b) => (a.age ?? 99) - (b.age ?? 99),
  app: (a, b) => b.s.apps - a.s.apps || b.rating - a.rating,
  gls: (a, b) => b.s.goals - a.s.goals || b.s.assists - a.s.assists,
  ast: (a, b) => b.s.assists - a.s.assists || b.s.goals - a.s.goals,
  avg: (a, b) => (b.s.apps ? b.s.rsum / b.s.apps : 0) - (a.s.apps ? a.s.rsum / a.s.apps : 0),
};

let sort = 'pos';
let sub = 1;
let player = null;     // name of the player on his own page
let confirm = false;   // asked "Sure?" before a release
let message = null;    // [colour, text]

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;
const fit = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

function squad(save) {
  return contracts(save).map((p) => ({ ...p, age: ageOf(p, save.season.number), s: statsOf(save, p.name) }));
}

// one letter at the end of a row: on the market, unhappy, injured, resting,
// doing extra training
function mark(save, p, sulking) {
  if (listed(save, p.name)) return fg('yellow', '$');
  if (sulking.has(p.name)) return fg('red', '☹');
  if ((save.squadState?.[p.name]?.out ?? 0) > 0) return fg('red', '+');
  if (loadOf(save, p.name) === 'rest') return fg('cyan', 'z');
  if (loadOf(save, p.name) === 'extra') return fg('green', '↑');
  return ' ';
}

// " MF Pedri        23 89  12   3   5 7.3$" (39 columns)
function playerRow(save, p, sulking) {
  const n = (v, w) => String(v).padStart(w);
  const text = fg('cyan', p.pos) + ' ' + fg('white', esc(shortName(p.name).slice(0, 12).padEnd(12))) + ' ' +
    fg('white', n(p.age ?? '?', 2)) + ' ' + fg('green', n(p.rating, 2)) +
    fg('white', n(p.s.apps, 4) + n(p.s.goals, 4) + n(p.s.assists, 4)) + fg('yellow', n(average(p.s), 4)) +
    mark(save, p, sulking);
  return row(' ' + btn(`data-player="${esc(p.name)}" aria-label="${esc(p.name)}, ${p.pos}, rated ${p.rating}, ` +
    `${p.s.apps} games, ${p.s.goals} goals, ${p.s.assists} assists"`, text));
}

function sortRow() {
  const tab = (key) => (key === sort
    ? `<span class="bg-yellow">${fg('black', key.toUpperCase())}</span>`
    : btn(`data-sort="${key}"`, fg('cyan', key.toUpperCase())));
  return row(fg('white', ' SORT ') + Object.keys(SORTS).map(tab).join(' '));
}

function listView(save) {
  const sulking = new Set(unhappy(save).map((u) => u.name));
  const players = squad(save).sort(SORTS[sort]);
  const pages = Math.max(1, Math.ceil(players.length / PER_PAGE));
  sub = Math.min(sub, pages);
  const shown = players.slice((sub - 1) * PER_PAGE, sub * PER_PAGE);
  showFeature(shown[0] ? { player: shown[0].name, club: save.clubId } : null);
  const rows = [
    sortRow(),
    row(fg('cyan', '    ' + 'NAME'.padEnd(13) + 'AG RT APP GLS AST AVG')),
    ...shown.map((p) => playerRow(save, p, sulking)),
  ];
  while (rows.length < PER_PAGE + 2) rows.push(blank());
  return [
    ...rows,
    message ? row(fg(message[0], ' ' + message[1])) : row(fg('white', ' Click a player to sell or release him.')),
    row(fg('yellow', ' $') + fg('white', ' sale ') + fg('red', '☹') + fg('white', ' upset ') + fg('red', '+') + fg('white', ' hurt ') +
      fg('cyan', 'z') + fg('white', ' rest ') + fg('green', '↑') + fg('white', ' extra')),
    subpageNav(sub, pages),
  ];
}

// ---------- one player ----------

function moodLine(save, p) {
  const sad = unhappy(save).find((u) => u.name === p.name);
  if (sad?.wantsOut) return fg('red', ` ☹ WANTS OUT: ${sad.benched} games on the bench.`);
  if (sad) return fg('red', ` ☹ Unhappy: ${sad.benched} games on the bench.`);
  if ((save.squadState?.[p.name]?.out ?? 0) > 0) return fg('red', ` + Injured: out ${save.squadState[p.name].out} more week(s).`);
  if (stars(save).includes(p.name)) return fg('yellow', ' ★ One of your stars. Happy.');
  return fg('green', ' Happy at the club.');
}

function offerRows(save, p) {
  if (!listed(save, p.name)) return [blank(), blank(), blank(), blank()];
  const offers = offersFor(save, p.name);
  const head = row(fg('cyan', ' OFFERS') + fg('white', windowOpen(save) ? '  new bids come each week' : `  window ${nextWindow(save)}`));
  const lines = offers.map((o) => row(' ' + fg('magenta', getClub(o.club).short) + ' ' + fg('yellow', fee(o.fee).padStart(6)) + '  ' +
    btn(`data-act="take" data-club="${o.club}"`, fg('black', ' TAKE '), 'bg-green') + ' ' +
    btn(`data-act="more" data-club="${o.club}"`, fg('black', ' ASK MORE '), 'bg-yellow') + ' ' +
    btn(`data-act="no" data-club="${o.club}"`, fg('black', ' NO '), 'bg-red')));
  if (!lines.length) lines.push(row(fg('white', windowOpen(save) ? ' No bids yet. Try again next week.' : ' Bids come when the window opens.')));
  while (lines.length < 3) lines.push(blank());
  return [head, ...lines];
}

// " TRAINING  REST  NORMAL  EXTRA": his own load (calendar.js LOADS), the
// one he is on in yellow
function loadRow(save, p) {
  const now = loadOf(save, p.name);
  const buttons = LOAD_ORDER.map((key) => (key === now
    ? `<span class="bg-yellow">${fg('black', ` ${LOADS[key].code} `)}</span>`
    : btn(`data-load="${key}" aria-label="Training load: ${LOADS[key].label}"`, fg('cyan', ` ${LOADS[key].code} `))));
  return row(fg('cyan', ' TRAINING ') + buttons.join(' '));
}

function actionRow(save, p) {
  if (confirm) {
    return row(fg('white', ' Sure? ') + btn('data-act="release-yes"', fg('black', ` YES, PAY ${fee(payOff(p))} `), 'bg-red') + ' ' +
      btn('data-act="release-no"', fg('black', ' NO '), 'bg-white'));
  }
  const sale = listed(save, p.name)
    ? btn('data-act="unlist"', fg('black', ' TAKE OFF MARKET '), 'bg-white')
    : btn('data-act="list"', fg('black', ' PUT ON MARKET '), 'bg-yellow');
  return row(' ' + sale + ' ' + btn('data-act="release"', fg('black', ' RELEASE '), 'bg-red'));
}

function playerView(save) {
  const p = squad(save).find((x) => x.name === player);
  if (!p) {
    player = null;
    return listView(save);
  }
  showFeature({ player: p.name, club: save.clubId });
  const bio = bioOf(p);
  const s = p.s;
  const fitness = Math.round(save.squadState?.[p.name]?.fitness ?? 100);
  const games = s.last ?? [];
  return [
    blank(),
    bigRow(fg('yellow', ' ' + esc(fit(shortName(p.name).toUpperCase(), 18)))),
    row(fg('white', esc(fit(` ${p.pos} · `, 39))) + fg('green', String(p.rating)) +
      fg('cyan', esc(fit([bio.nat && ` · ${bio.nat}`, p.age && ` · age ${p.age}`].filter(Boolean).join(''), 30)))),
    row(fg('cyan', ' CONTRACT ') + fg('white', `${p.years} yr${p.years === 1 ? '' : 's'} · ${money(p.wage)}/wk`)),
    row(fg('cyan', ' VALUE    ') + fg('yellow', fee(marketValue(p)))),
    row(fg('cyan', ' SEASON   ') + fg('white', `${s.apps} apps · ${s.goals} G · ${s.assists} A · avg ${average(s)}`)),
    row(fg('cyan', ' RATING   ') + ratingBar(p.rating) + fg('green', ` ${p.rating}`)),
    row(fg('cyan', ' FITNESS  ') + meter(fitness, 'Fitness') + fg('white', ` ${fitness}%`)),
    loadRow(save, p),
    row(moodLine(save, p)),
    // the form line: label on row 12, the chart over rows 12-15 from column 16
    row(fg('cyan', ' FORM') + (games.length < 2
      ? fg('white', '     ' + (games.length ? 'One more game for a line.' : 'No games yet.'))
      : fg('white', ' last ' + String(games.length)))),
    blank(),
    blank(),
    blank(),
    sparkline(games, 12),
    actionRow(save, p),
    blank(),
    ...offerRows(save, p),
    message ? row(fg(message[0], ' ' + esc(message[1]))) : blank(),
  ];
}

const PAGE = {
  title: 'Squad',

  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (player) return { back: ['Squad', closePlayer], links: [['Contracts', 140]] };
    return { back: ['Office', 100], next: ['Pick XI', 310], links: [['Transfers', 160]] };
  },

  render(page = sub) {
    sub = page;
    const save = loadSave();
    const club = save?.clubId && getClub(save.clubId);
    if (!club) return [bigRow(fg('yellow', ' SQUAD')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    if (save.sacked) return [row(fg('white', ' SQUAD'), 'blue'), blank(), row(fg('white', ' You no longer have a club.'))];

    const before = JSON.stringify([save.contracts, save.wages, save.selling]);
    contracts(save);
    refreshOffers(save); // a new week of the window: new bids
    if (JSON.stringify([save.contracts, save.wages, save.selling]) !== before) writeSave(save);

    const right = `${getClub(save.clubId).short} · ${contracts(save).length} PLAYERS`;
    const header = row(fg('white', ' SQUAD'.padEnd(39 - right.length) + right), 'blue');
    return [header, ...(player ? playerView(save) : listView(save))];
  },

  mount(body) {
    body.querySelectorAll('[data-sort]').forEach((b) => b.addEventListener('click', () => {
      sort = b.dataset.sort;
      sub = 1;
      redraw(body, '[data-sort]');
    }));
    body.querySelectorAll('[data-player]').forEach((b) => b.addEventListener('click', () => {
      player = b.dataset.player;
      confirm = false;
      message = null;
      redraw(body, '[data-act]');
    }));
    body.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act, Number(b.dataset.club))));
    body.querySelectorAll('[data-load]').forEach((b) => b.addEventListener('click', () => {
      const save = loadSave();
      setLoad(save, player, b.dataset.load);
      writeSave(save);
      message = ['cyan', LOADS[b.dataset.load].note];
      redraw(body, '[data-load]');
    }));
  },
};

function act(what, club) {
  const save = loadSave();
  const p = contracts(save).find((x) => x.name === player);
  if (!p) return closePlayer();
  const name = shortName(p.name);
  const short = club ? getClub(club)?.short : '';
  let focus = `[data-act="${what}"]`;

  if (what === 'list') message = ['yellow', putOnMarket(save, p.name)];
  else if (what === 'unlist') {
    unlist(save, p.name);
    message = ['white', `${name} is off the market.`];
  } else if (what === 'take') {
    const sold = accept(save, p.name, club);
    if (sold.why) message = ['red', sold.why];
    else {
      writeSave(save);
      message = ['green', fit(`Sold! ${name} to ${sold.club} for ${fee(sold.cost)}.`, 38)];
      player = null;
      return redraw(document.querySelector('#page'), '[data-player]');
    }
  } else if (what === 'more') {
    const { answer, fee: offer } = askMore(save, p.name, club);
    message = answer === 'agree' ? ['green', `${short} agree to ${fee(offer)}. Take it?`]
      : answer === 'improve' ? ['yellow', `${short} come up to ${fee(offer)}. Their last word?`]
        : ['red', `${short} won't go higher. They pull out.`];
    focus = '[data-act="take"]';
  } else if (what === 'no') {
    reject(save, p.name, club);
    message = ['white', `You turn ${short} down.`];
  } else if (what === 'release') {
    const why = releaseBlocked(save, p);
    if (why) message = ['red', why];
    else confirm = true;
    focus = '[data-act="release-no"]';
  } else if (what === 'release-no') confirm = false;
  else if (what === 'release-yes') {
    confirm = false;
    const gone = release(save, p.name);
    if (gone.why) message = ['red', gone.why];
    else {
      writeSave(save);
      message = ['white', fit(`${name} released. Pay-off ${fee(gone.cost)}.`, 38)];
      player = null;
      return redraw(document.querySelector('#page'), '[data-player]');
    }
  }
  writeSave(save);
  redraw(document.querySelector('#page'), focus);
}

function closePlayer() {
  player = null;
  confirm = false;
  if (location.hash === '#p130') redraw(document.querySelector('#page'), '[data-player]');
}

function redraw(body, focus) {
  body.innerHTML = PAGE.render(sub).join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

// Open one of your players' pages from another page (your club on P305)
export function openPlayer(name) {
  player = name;
  confirm = false;
  message = null;
  location.hash = 'p130';
}

window.addEventListener('hashchange', () => {
  if (location.hash === '#p130') return;
  player = null;
  confirm = false;
  message = null;
});

export default PAGE;
