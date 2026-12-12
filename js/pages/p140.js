// P140: contracts.
// The list: every player, final-year players first, with rating, seasons
// left and wage, under the wage bill and the board's budget. Click a player
// to open talks: he names his price for three more seasons. AGREE pays it;
// a LOW OFFER (15% less) may work if morale is good, but if he walks out
// he won't talk again until next matchday. Nobody can be signed past the
// budget. Players with no seasons left go when the season ends (P302).
// While the transfer window is open you can sell him too (asked twice;
// transfers.js). Buying is on P160.

import { row, bigRow, blank, fg, esc, subpageNav, navChanged } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { morale, moraleWord } from '../game/board.js';
import { MATCHDAYS } from '../game/season.js';
import {
  contracts, wageBill, demand, lowOffer, lowChance, offer, money, NEW_YEARS,
} from '../game/contracts.js';
import { sell, sellBlocked, sellPrice, windowOpen, nextWindow, fee } from '../game/transfers.js';
import { showFeature } from '../wings.js';

const PER_PAGE = 13;

let talking = null; // the player in talks
let message = null; // [colour, text] after an offer
let confirming = false; // asked "Sure?" before selling
let notice = null;  // "Sold X to NAP for £40m." on the list
let sub = 1;

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;
const years = (y) => (y <= 1 ? 'last season' : `${y} seasons left`);

// " WAGES £2.41m of £2.70m a week" / " ROOM  £290k a week to spend"
function wageRows(save, bill = wageBill(save)) {
  const { budget } = save.wages;
  const room = budget - bill;
  const colour = room > budget * 0.06 ? 'green' : room > budget * 0.02 ? 'yellow' : 'red';
  return [
    row(fg('cyan', ' WAGES ') + fg('white', `${money(bill)} of ${money(budget)} a week`)),
    row(fg('cyan', ' ROOM  ') + fg(colour, `${money(Math.max(0, room))} a week to spend`)),
  ];
}

// " FW Vinícius Jr     90   1   £250k"
function playerRow(p) {
  const last = p.years <= 1;
  const name = esc(shortName(p.name).slice(0, 14).padEnd(14));
  const yrs = p.locked ? fg('red', ' ✗') : fg(last ? 'yellow' : 'white', String(p.years).padStart(2));
  const inner = fg('cyan', p.pos) + ' ' + fg(last ? 'yellow' : 'white', name) + ' ' +
    fg('green', String(p.rating).padStart(3)) + '  ' + yrs + '  ' +
    fg('white', money(p.wage).padStart(6));
  return row(' ' + btn(`data-talk="${esc(p.name)}" aria-label="${esc(p.name)}, ${years(p.years)}, ${money(p.wage)} a week"`, inner));
}

function list(save) {
  const all = contracts(save).sort((a, b) => a.years - b.years || b.rating - a.rating);
  const pages = Math.max(1, Math.ceil(all.length / PER_PAGE));
  sub = Math.min(sub, pages);
  const shown = all.slice((sub - 1) * PER_PAGE, sub * PER_PAGE);
  const last = all.filter((p) => p.years <= 1).length;
  const rows = [
    ...wageRows(save),
    row(fg('cyan', ' ' + '   ' + 'NAME'.padEnd(14) + ' ' + 'RAT' + '  ' + 'YR' + '  ' + 'WAGE/W'.padStart(6))),
    ...shown.map(playerRow),
  ];
  while (rows.length < PER_PAGE + 3) rows.push(blank());
  return [
    ...rows,
    blank(),
    notice ? row(fg('green', ' ' + notice)) : row(last
      ? fg('yellow', ` ${last} in their last season: they leave`)
      : fg('green', ' Nobody is out of contract this year.')),
    notice
      ? row(last ? fg('yellow', ` ${last} in their last season.`) : '')
      : row(fg(last ? 'yellow' : 'white', last ? ' in the summer unless you renew.' : ' Click a player to talk anyway.')),
    subpageNav(sub, pages),
  ];
}

function talks(save) {
  const p = contracts(save).find((x) => x.name === talking);
  if (!p) {
    talking = null;
    return list(save);
  }
  const ask = demand(save, p.name);
  const low = lowOffer(ask);
  const bill = wageBill(save);
  const after = bill - p.wage + ask;
  const over = after > save.wages.budget;
  const signed = message?.[0] === 'green';
  const chance = Math.round(lowChance(save) * 100);

  let buttons;
  if (signed) buttons = [btn('data-deal="close"', fg('black', ' BACK TO THE LIST '), 'bg-green')];
  else if (p.locked) buttons = [btn('data-deal="close"', fg('black', ' BACK TO THE LIST '), 'bg-white')];
  else {
    buttons = [
      btn('data-deal="agree"', fg('black', ` AGREE ${money(ask)} `), over ? 'bg-red' : 'bg-green'),
      ' ',
      btn('data-deal="low"', fg('black', ` OFFER ${money(low)} `), 'bg-yellow'),
    ];
  }

  const top = [
    ...wageRows(save, bill),
    blank(),
    bigRow(fg('yellow', ' TALKS: ' + esc(shortName(p.name).toUpperCase().slice(0, 18)))),
    row(fg('white', ` ${p.pos} · rated `) + fg('green', p.rating) + fg('white', ` · ${years(p.years)}`)),
    blank(),
  ];
  // the deal is done (or he walked out): what he is paid, and the way back
  if (signed || p.locked) {
    return [
      ...top,
      row(fg('cyan', ' Paid     ') + fg('white', `${money(p.wage)} a week`)),
      row(fg('cyan', ' Length   ') + fg('white', years(p.years))),
      blank(),
      row(fg(message?.[0] ?? 'red', ' ' + (message?.[1] ?? 'He walked out. Talk again next week.'))),
      blank(),
      row(' ' + buttons.join('')),
      sellRow(save, p),
    ];
  }
  return [
    ...top,
    row(fg('cyan', ' Paid now ') + fg('white', `${money(p.wage)} a week`)),
    row(fg('cyan', ' He asks  ') + fg('yellow', `${money(ask)} a week`)),
    row(fg('cyan', ' Length   ') + fg('white', `${NEW_YEARS} more seasons`)),
    blank(),
    row(fg('cyan', ' Bill after ') + fg(over ? 'red' : 'white', `${money(after)} of ${money(save.wages.budget)}`)),
    row(over
      ? fg('red', ' Over budget: the board will say no.')
      : fg('green', ' Within budget.')),
    blank(),
    row(' ' + buttons.join('')),
    sellRow(save, p),
    blank(),
    message ? row(fg(message[0], ' ' + message[1])) : row(fg('white', ` A low offer works ${chance}% of the time`)),
    message ? blank() : row(fg('white', ` Morale ${morale(save)}% (${moraleWord(morale(save))}). Or he walks.`)),
  ];
}

// selling (transfers.js): only while the window is open, and asked twice
function sellRow(save, p) {
  if (!windowOpen(save)) return row(fg('white', ` Sell: window ${nextWindow(save)}.`));
  const why = sellBlocked(save, p);
  if (why) return row(fg('white', ' Sell: ' + why));
  const price = fee(sellPrice(p));
  if (confirming) {
    return row(fg('white', ' Sure? ') + btn('data-deal="sell-yes"', fg('black', ` YES, SELL ${price} `), 'bg-red') + ' ' +
      btn('data-deal="sell-no"', fg('black', ' NO '), 'bg-white'));
  }
  return row(' ' + btn('data-deal="sell"', fg('black', ` SELL HIM FOR ${price} `), 'bg-magenta'));
}

const PAGE = {
  title: 'Contracts',

  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (talking) return { back: ['Contracts', close], next: ['This week', 110], links: [['Office', 100]] };
    return { back: ['Office', 100], next: ['This week', 110], links: [['Transfers', 160]] };
  },

  render(page = sub) {
    sub = page;
    const save = loadSave();
    const club = save?.clubId && getClub(save.clubId);
    if (!club) return [bigRow(fg('yellow', ' CONTRACTS')), blank(), row(fg('white', ' Pick a club first on page 200.'))];

    const before = JSON.stringify([save.contracts, save.wages]);
    contracts(save); // made the first time you look
    if (JSON.stringify([save.contracts, save.wages]) !== before) writeSave(save);

    const header = row(fg('white', ' CONTRACTS'.padEnd(39 - club.short.length) + club.short), 'blue');
    if (save.sacked) return [header, blank(), row(fg('white', ' You no longer have a club.'))];
    if (save.season.played >= MATCHDAYS) {
      return [header, blank(), row(fg('white', ' The season is over. Who leaves is')), row(fg('white', ' on the season review, page 302.'))];
    }
    return [header, blank(), ...(talking ? talks(save) : list(save))];
  },

  mount(body) {
    // the player in talks, beside the screen
    const clubId = loadSave()?.clubId;
    showFeature(talking && clubId ? { player: talking, club: clubId } : null);
    body.querySelectorAll('[data-talk]').forEach((b) => b.addEventListener('click', () => {
      talking = b.dataset.talk;
      message = null;
      notice = null;
      confirming = false;
      redraw(body, '[data-deal]');
    }));
    body.querySelectorAll('[data-deal]').forEach((b) => b.addEventListener('click', () => deal(b.dataset.deal)));
  },
};

function deal(what) {
  if (what === 'close') return close();
  if (what === 'sell' || what === 'sell-no') {
    confirming = what === 'sell';
    return redraw(document.querySelector('#page'), confirming ? '[data-deal="sell-no"]' : '[data-deal]');
  }
  const save = loadSave();
  if (what === 'sell-yes') {
    const sold = sell(save, talking);
    confirming = false;
    if (sold.why) message = ['red', sold.why];
    else {
      writeSave(save);
      notice = `Sold ${sold.name.slice(0, 14)} to ${getClub(sold.buyer).short} for ${fee(sold.cost)}.`;
      talking = null;
      message = null;
    }
    return redraw(document.querySelector('#page'), sold.why ? '[data-deal]' : '[data-talk]');
  }
  const ask = demand(save, talking);
  const wage = what === 'low' ? lowOffer(ask) : ask;
  const result = offer(save, talking, wage, what === 'low');
  const name = shortName(talking);
  if (result === 'budget') message = ['red', 'The board says no: over budget.'];
  else if (result === 'walked') message = ['red', 'He walked out. Talk again next week.'];
  else if (result === 'signed') message = ['green', `Signed! ${name} is staying.`.slice(0, 38)];
  if (result && result !== 'budget') writeSave(save);
  redraw(document.querySelector('#page'), '[data-deal]');
}

function close() {
  talking = null;
  message = null;
  confirming = false;
  if (location.hash === '#p140') redraw(document.querySelector('#page'), '[data-talk]');
}

function redraw(body, focus) {
  body.innerHTML = PAGE.render(sub).join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

// leaving the page closes the deal, so coming back shows the list
window.addEventListener('hashchange', () => {
  if (location.hash === '#p140') return;
  talking = null;
  message = null;
  confirming = false;
  notice = null;
});

export default PAGE;
