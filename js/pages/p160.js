// P160: the transfer market.
// Pick a position (GK DF MF FW) and see the other clubs' players, best
// first: only the ones you can pay for, or everyone. Click one for the
// deal: his price (their three best cost more, a player in his last season
// less), his wage, and what is left after. PAY the price, or BID 20% less
// and hope (40%); if they refuse, he is off the table until next matchday.
// The window is open before matchday 1 and after matchday 6 (transfers.js).
// Selling is on the contracts page (140).

import { row, bigRow, blank, fg, esc, subpageNav, navChanged } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { contracts, wageBill, money, NEW_YEARS } from '../game/contracts.js';
import {
  market, buy, blocked, windowOpen, nextWindow, fee, LOW_BID, LOW_CHANCE,
} from '../game/transfers.js';

const PER_PAGE = 13;
const POSITIONS = ['GK', 'DF', 'MF', 'FW'];

let pos = 'MF';
let all = false;      // false: only players you can pay for
let target = null;    // name of the player in the deal view
let message = null;   // [colour, text]
let sub = 1;

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;

function moneyRows(save) {
  const room = save.wages.budget - wageBill(save);
  return [
    row(fg('cyan', ' KITTY ') + fg('green', fee(save.wages.kitty)) +
      fg('cyan', '   WAGE ROOM ') + fg(room > 0 ? 'green' : 'red', `${money(Math.max(0, room))}/wk`)),
  ];
}

function tabs() {
  const tab = (p) => (p === pos
    ? btn(`data-pos="${p}" aria-pressed="true"`, fg('black', ` ${p} `), 'bg-yellow')
    : btn(`data-pos="${p}" aria-pressed="false"`, fg('cyan', ` ${p} `)));
  return row(' ' + POSITIONS.map(tab).join('') + '  ' +
    btn('data-all', fg('white', all ? '[EVERYONE] ' : '[CAN AFFORD]')));
}

// " MF Pedri          BAR  89   £70m"
function playerRow(p, kitty) {
  const name = esc(shortName(p.name).slice(0, 14).padEnd(14));
  const mark = p.locked ? fg('red', '✗') : p.last ? fg('green', '!') : p.key ? fg('yellow', '*') : ' ';
  const inner = fg('cyan', p.pos) + ' ' + fg('white', name) + ' ' +
    fg('magenta', getClub(p.club).short) + ' ' + fg('green', String(p.rating).padStart(3)) + ' ' +
    mark + fg(p.cost <= kitty ? 'yellow' : 'red', fee(p.cost).padStart(6));
  return row(' ' + btn(`data-buy="${esc(p.name)}" aria-label="${esc(p.name)}, ${getClub(p.club).name}, rated ${p.rating}, ${fee(p.cost)}"`, inner));
}

function list(save) {
  const kitty = save.wages.kitty;
  const players = market(save, pos).filter((p) => all || p.cost <= kitty);
  const pages = Math.max(1, Math.ceil(players.length / PER_PAGE));
  sub = Math.min(sub, pages);
  const shown = players.slice((sub - 1) * PER_PAGE, sub * PER_PAGE);
  const rows = [
    ...moneyRows(save),
    tabs(),
    row(fg('cyan', ' ' + '   ' + 'NAME'.padEnd(14) + ' ' + 'CLB' + ' ' + 'RAT' + ' ' + '  PRICE')),
    ...(shown.length ? shown.map((p) => playerRow(p, kitty)) : [row(fg('white', ' Nobody you can afford here.'))]),
  ];
  while (rows.length < PER_PAGE + 3) rows.push(blank());
  const open = windowOpen(save);
  return [
    ...rows,
    blank(),
    message
      ? row(fg(message[0], ' ' + message[1]))
      : row(open ? fg('green', ' WINDOW OPEN. Click a player to bid.') : fg('red', ` Window shut: ${nextWindow(save)}.`)),
    row(fg('yellow', ' *') + fg('white', ' a star: +50%  ') + fg('green', '!') + fg('white', ' last season: -40%')),
    subpageNav(sub, pages),
  ];
}

function deal(save) {
  const p = market(save, pos).find((x) => x.name === target);
  if (!p) {
    target = null;
    return list(save);
  }
  const signed = message?.[0] === 'green';
  const low = Math.round(p.cost * LOW_BID * 10) / 10;
  const why = signed ? null : blocked(save, p, p.cost);
  const lowWhy = signed ? null : blocked(save, p, low);
  const kitty = save.wages.kitty;
  const bill = wageBill(save);

  const buttons = [];
  if (!why) buttons.push(btn('data-deal="pay"', fg('black', ` PAY ${fee(p.cost)} `), 'bg-green'));
  if (!lowWhy) buttons.push(btn('data-deal="low"', fg('black', ` BID ${fee(low)} `), 'bg-yellow'));
  const tags = [p.key && fg('yellow', '* one of their best'), p.last && fg('green', '! last season')].filter(Boolean);

  return [
    ...moneyRows(save),
    blank(),
    bigRow(fg('yellow', ' ' + esc(shortName(p.name).toUpperCase().slice(0, 18)))),
    row(fg('white', ` ${p.pos} · rated `) + fg('green', p.rating) + fg('white', ' · ' + esc(getClub(p.club).name))),
    blank(),
    row(fg('cyan', ' Price    ') + fg('yellow', fee(p.cost)) + (tags.length ? '  ' + tags[0] : '')),
    tags[1] ? row('          ' + tags[1]) : blank(),
    row(fg('cyan', ' Wage     ') + fg('white', `${money(p.wage)} a week, ${NEW_YEARS} seasons`)),
    blank(),
    row(fg('cyan', ' Kitty after ') + fg(p.cost <= kitty ? 'white' : 'red', fee(Math.max(0, kitty - p.cost)))),
    row(fg('cyan', ' Wages after ') + fg(bill + p.wage <= save.wages.budget ? 'white' : 'red',
      `${money(bill + p.wage)} of ${money(save.wages.budget)}`)),
    blank(),
    signed
      ? row(' ' + btn('data-deal="close"', fg('black', ' BACK TO THE MARKET '), 'bg-green'))
      : buttons.length ? row(' ' + buttons.join(' ')) : row(fg('red', ' ' + why)),
    blank(),
    message
      ? row(fg(message[0], ' ' + message[1]))
      : !why || !lowWhy
        ? row(fg('white', ` A bid ${Math.round((1 - LOW_BID) * 100)}% lower works ${Math.round(LOW_CHANCE * 100)}% of the time.`))
        : blank(),
  ];
}

const PAGE = {
  title: 'Transfers',

  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (target) return { back: ['Market', close], next: ['This week', 110], links: [['Contracts', 140]] };
    return { back: ['Office', 100], next: ['This week', 110], links: [['Contracts', 140]] };
  },

  render(page = sub) {
    sub = page;
    const save = loadSave();
    const club = save?.clubId && getClub(save.clubId);
    if (!club) return [bigRow(fg('yellow', ' TRANSFERS')), blank(), row(fg('white', ' Pick a club first on page 200.'))];

    const before = JSON.stringify([save.contracts, save.wages]);
    contracts(save); // the kitty is set up with the contracts
    if (JSON.stringify([save.contracts, save.wages]) !== before) writeSave(save);

    const state = windowOpen(save) ? 'WINDOW OPEN' : 'WINDOW SHUT';
    const header = row(fg('white', ' TRANSFERS'.padEnd(39 - state.length) + state), 'blue');
    if (save.sacked) return [header, blank(), row(fg('white', ' You no longer have a club.'))];
    return [header, blank(), ...(target ? deal(save) : list(save))];
  },

  mount(body) {
    body.querySelectorAll('[data-pos]').forEach((b) => b.addEventListener('click', () => {
      pos = b.dataset.pos;
      sub = 1;
      message = null;
      redraw(body, `[data-pos="${pos}"]`);
    }));
    body.querySelector('[data-all]')?.addEventListener('click', () => {
      all = !all;
      sub = 1;
      redraw(body, '[data-all]');
    });
    body.querySelectorAll('[data-buy]').forEach((b) => b.addEventListener('click', () => {
      target = b.dataset.buy;
      message = null;
      redraw(body, '[data-deal]');
    }));
    body.querySelectorAll('[data-deal]').forEach((b) => b.addEventListener('click', () => act(b.dataset.deal)));
  },
};

function act(what) {
  if (what === 'close') return close();
  const save = loadSave();
  const p = market(save, pos).find((x) => x.name === target);
  if (!p) return close();
  const result = buy(save, p, what === 'low');
  if (result === 'signed') {
    message = ['green', `Signed! ${shortName(p.name)} joins you.`.slice(0, 38)];
    writeSave(save);
  } else if (result === 'refused') {
    message = ['red', `${getClub(p.club).short} said no. Try next matchday.`];
    writeSave(save);
  } else {
    message = ['red', result];
  }
  redraw(document.querySelector('#page'), '[data-deal]');
}

function close() {
  target = null;
  if (message?.[0] !== 'green') message = null;
  if (location.hash === '#p160') redraw(document.querySelector('#page'), '[data-buy]');
}

function redraw(body, focus) {
  body.innerHTML = PAGE.render(sub).join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

// leaving the page closes the deal, so coming back shows the list
window.addEventListener('hashchange', () => {
  if (location.hash === '#p160') return;
  target = null;
  message = null;
});

export default PAGE;
