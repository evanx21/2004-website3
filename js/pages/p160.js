// P160: the transfer market.
// Pick a position (GK DF MF FW) and see the other clubs' players, best
// first: only the ones you can pay for, or everyone. Each club's two best
// are not for sale. Click a player to open talks, in two steps:
//   1 THE FEE   with his club: set your bid, pay it all now or half next
//               summer, and maybe put one of your players in the deal.
//               They accept, come back with a counter, or lose patience.
//   2 TERMS     with the player: his wage and how many years.
// The window is open before matchday 1 and after matchday 6 (transfers.js).
// Selling is on the contracts page (140).

import { row, bigRow, blank, fg, esc, subpageNav, navChanged } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { contracts, wageBill, money } from '../game/contracts.js';
import {
  market, cannotTalk, startTalks, swapOptions, swapValue, bidWorth, upfront, bidFor, offerTerms,
  windowOpen, nextWindow, fee, PATIENCE,
} from '../game/transfers.js';
import { showFeature } from '../wings.js';

const PER_PAGE = 13;
const POSITIONS = ['GK', 'DF', 'MF', 'FW'];

let pos = 'MF';
let all = false;      // false: only players you can pay for
let target = null;    // name of the player in the deal view
let talks = null;     // the deal in talks (transfers.js), while on this page
let message = null;   // [colour, text]
let sub = 1;
let featured = null;  // { player, club } shown beside the screen (wings.js)

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;

function moneyRows(save) {
  const room = save.wages.budget - wageBill(save);
  const owed = save.wages.owed ? fg('red', ` OWED ${fee(save.wages.owed)}`) : '';
  return [
    row(fg('cyan', ' KITTY ') + fg('green', fee(save.wages.kitty)) +
      fg('cyan', '  WAGES ') + fg(room > 0 ? 'green' : 'red', `+${money(Math.max(0, room))}`) + owed),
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
  const price = p.untouchable ? fg('red', 'N/S'.padStart(6)) : fg(p.cost <= kitty ? 'yellow' : 'red', fee(p.cost).padStart(6));
  const inner = fg('cyan', p.pos) + ' ' + fg('white', name) + ' ' +
    fg('magenta', getClub(p.club).short) + ' ' + fg('green', String(p.rating).padStart(3)) + ' ' + mark + price;
  const said = p.untouchable ? 'not for sale' : fee(p.cost);
  return row(' ' + btn(`data-buy="${esc(p.name)}" aria-label="${esc(p.name)}, ${getClub(p.club).name}, rated ${p.rating}, ${said}"`, inner));
}

function list(save) {
  const kitty = save.wages.kitty;
  const players = market(save, pos).filter((p) => all || (!p.untouchable && p.cost <= kitty));
  const pages = Math.max(1, Math.ceil(players.length / PER_PAGE));
  sub = Math.min(sub, pages);
  const shown = players.slice((sub - 1) * PER_PAGE, sub * PER_PAGE);
  featured = shown[0] ? { player: shown[0].name, club: shown[0].club } : null;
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
    row(fg('yellow', ' *') + fg('white', ' +50%  ') + fg('green', '!') + fg('white', ' last season -40%  ') +
      fg('red', 'N/S') + fg('white', ' no sale')),
    subpageNav(sub, pages),
  ];
}

// [−] £149m [+]
const stepper = (down, up, value) =>
  btn(`data-deal="${down}" aria-label="Less"`, fg('black', '−'), 'bg-cyan') + ' ' + fg('white', value) + ' ' +
  btn(`data-deal="${up}" aria-label="More"`, fg('black', '+'), 'bg-cyan');

// " 1 THE FEE  2 TERMS" with the step you are on lit up
function steps(stage) {
  const one = stage === 'club';
  return row(' ' + (one ? `<span class="bg-yellow">${fg('black', ' 1 THE FEE ')}</span>` : fg('green', ' ✓ THE FEE ')) +
    fg('white', ' ▸ ') + (one ? fg('white', ' 2 TERMS ') : `<span class="bg-yellow">${fg('black', ' 2 TERMS ')}</span>`));
}

const patienceRow = (left) =>
  row(fg('cyan', ' Patience ') + fg('yellow', '●'.repeat(Math.max(0, left))) + fg('white', '○'.repeat(PATIENCE - Math.max(0, left))));

function deal(save) {
  const p = market(save, pos).find((x) => x.name === target);
  if (!p) {
    target = null;
    talks = null;
    return list(save);
  }
  featured = { player: p.name, club: p.club };
  const club = getClub(p.club);
  const tag = p.untouchable ? fg('red', ' NOT FOR SALE') : p.key ? fg('yellow', ' * KEY MAN') : p.last ? fg('green', ' ! LAST SEASON') : '';
  const top = [
    ...moneyRows(save),
    blank(),
    bigRow(fg('yellow', ' ' + esc(shortName(p.name).toUpperCase().slice(0, 18)))),
    row(fg('white', ` ${p.pos} · `) + fg('green', p.rating) + fg('white', ' · ' + esc(club.short)) + tag),
    blank(),
  ];
  const reply = message ? row(fg(message[0], ' ' + message[1])) : blank();

  // no talks: not for sale, window shut, broke down...
  const why = !talks && cannotTalk(save, p);
  if (why) {
    return [...top, row(fg('red', ' ' + why)),
      row(fg('white', p.untouchable ? ` ${club.short} won't sell one of their best.` : '')), blank(), reply];
  }
  talks ??= startTalks(save, p);

  if (talks.stage === 'club') {
    const options = swapOptions(save);
    const swap = options.find((x) => x.name === talks.swap);
    const worth = bidWorth(save, talks);
    const colour = worth >= talks.ask ? 'green' : worth >= talks.ask * 0.8 ? 'yellow' : 'red';
    return [
      ...top,
      steps('club'),
      row(fg('cyan', ' They want ') + fg('yellow', fee(talks.ask))),
      row(fg('cyan', ' Your bid  ') + stepper('bid-down', 'bid-up', fee(talks.bid))),
      row(fg('cyan', ' Payment   ') + btn('data-deal="half"', fg('black', talks.half ? ' HALF NOW, HALF LATER ' : ' ALL NOW '), 'bg-white')),
      row(fg('cyan', ' Swap      ') + btn('data-deal="swap"', fg('black', swap
        ? ` ${esc(shortName(swap.name).slice(0, 11))} ${swap.pos} ` : ' NO PLAYER '), 'bg-white') +
        (swap ? fg('green', ` +${fee(swapValue(save, talks))}`) : '')),
      row(fg('cyan', ' Worth to them ') + fg(colour, fee(worth)) + (worth > talks.ask * 1.25
        ? fg('red', ' OVERPAYING') : fg('white', `  now ${fee(upfront(talks))}`))),
      blank(),
      row(' ' + btn('data-deal="submit"', fg('black', ' SUBMIT BID '), 'bg-green') + ' ' +
        btn('data-deal="close"', fg('black', ' WALK AWAY '), 'bg-red')),
      reply,
      patienceRow(talks.patience),
    ];
  }

  // step 2: personal terms
  const bill = wageBill(save);
  const { bid, half, swap } = talks.agreed;
  return [
    ...top,
    steps('terms'),
    row(fg('cyan', ' Fee agreed ') + fg('green', fee(bid)) + fg('white', (half ? ' half now' : '') + (swap ? ' +swap' : ''))),
    row(fg('cyan', ' He wants   ') + fg('yellow', `${money(talks.demand)}/wk`)),
    row(fg('cyan', ' Your offer ') + stepper('wage-down', 'wage-up', `${money(talks.wage)}/wk`)),
    row(fg('cyan', ' Years      ') + stepper('years-down', 'years-up', String(talks.years))),
    row(fg('cyan', ' Wages after ') + fg(bill + talks.wage <= save.wages.budget ? 'white' : 'red',
      `${money(bill + talks.wage)} of ${money(save.wages.budget)}`)),
    blank(),
    row(' ' + btn('data-deal="offer"', fg('black', ' OFFER CONTRACT '), 'bg-green') + ' ' +
      btn('data-deal="close"', fg('black', ' WALK AWAY '), 'bg-red')),
    reply,
    patienceRow(talks.termsPatience),
  ];
}

const PAGE = {
  title: 'Transfers',

  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (target) return { back: ['Market', close], next: ['This week', 110] };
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
    showFeature(featured);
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
      talks = null;
      message = null;
      redraw(body, '[data-deal]');
    }));
    body.querySelectorAll('[data-deal]').forEach((b) => b.addEventListener('click', () => act(b.dataset.deal)));
  },
};

function act(what) {
  if (what === 'close') return close();
  const save = loadSave();
  if (!talks) return close();
  const club = getClub(talks.club).short;
  const name = shortName(talks.name);
  const r10 = (m) => (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10);
  const step = Math.max(0.5, r10(talks.ask * 0.05));
  const wageStep = Math.max(1, Math.round(talks.demand * 0.04));
  let focus = `[data-deal="${what}"]`;

  if (what === 'bid-down') talks.bid = Math.max(step, r10(talks.bid - step));
  else if (what === 'bid-up') talks.bid = r10(talks.bid + step);
  else if (what === 'half') talks.half = !talks.half;
  else if (what === 'swap') {
    // cycle: no player, then your players from most to least valuable
    const names = [null, ...swapOptions(save).map((x) => x.name)];
    talks.swap = names[(names.indexOf(talks.swap) + 1) % names.length];
  } else if (what === 'wage-down') talks.wage = Math.max(1, talks.wage - wageStep);
  else if (what === 'wage-up') talks.wage += wageStep;
  else if (what === 'years-down') talks.years = Math.max(1, talks.years - 1);
  else if (what === 'years-up') talks.years = Math.min(5, talks.years + 1);
  else if (what === 'submit') {
    const answer = bidFor(save, talks);
    if (answer === 'accept') {
      message = ['green', `${club} accept! Now agree his terms.`];
      focus = '[data-deal="offer"]';
    } else if (answer === 'counter') message = ['yellow', `${club} come back: ${fee(talks.ask)}.`];
    else if (answer === 'reject') message = ['red', `${club} laugh it off. Bid higher.`];
    else if (answer === 'off') {
      message = ['red', `${club} have had enough. Talks over.`];
      talks = null;
    } else message = ['red', answer];
    if (['off', 'accept'].includes(answer)) writeSave(save);
  } else if (what === 'offer') {
    const answer = offerTerms(save, talks);
    if (answer === 'signed') {
      writeSave(save);
      message = ['green', `Signed! ${name} joins on ${talks.years} years.`.slice(0, 38)];
      target = null;
      talks = null;
      return redraw(document.querySelector('#page'), '[data-buy]');
    }
    if (answer === 'counter') message = ['yellow', `He would take ${money(talks.demand)}/wk.`];
    else if (answer === 'reject') message = ['red', 'He turns it down. Offer more.'];
    else if (answer === 'off') {
      writeSave(save);
      message = ['red', 'He walks away. The deal is off.'];
      talks = null;
    } else message = ['red', answer];
  }
  redraw(document.querySelector('#page'), focus);
}

function close() {
  target = null;
  talks = null;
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
  talks = null;
  message = null;
});

export default PAGE;
