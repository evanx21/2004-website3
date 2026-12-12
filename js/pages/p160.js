// P160: the transfer market.
// Pick a position (GK DF MF FW) and see every player at the other clubs of
// both divisions, best first, with his market value. Narrow it down by
// league or club, nationality and age (data/bio.json). Click any player to
// open talks, in two steps (transfers.js):
//   1 THE FEE   with his club. What they really want is hidden: ASK PRICE
//               for a quote, then bid. Pay all now or half next summer, put
//               one of your players in, offer a sell-on clause. They accept,
//               counter, turn it down or take offence; a rival may bid too.
//   2 TERMS     with the player: his wage, the years, and the role you
//               promise him.
// The window is open in the summer (to 1 Sep) and in January (transfers.js).
// Selling is on the contracts page (140).

import { row, bigRow, blank, fg, esc, subpageNav, navChanged } from '../teletext.js';
import { getClub, everyClubId, bioOf, ageOf, tierOf } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { contracts, wageBill, money } from '../game/contracts.js';
import {
  market, cannotTalk, startTalks, swapOptions, swapValue, bidWorth, upfront, bidFor, offerTerms,
  windowOpen, nextWindow, fee, PATIENCE, askPrice, SELL_ON, sellOnValue, loseToRival, ROLES, setRole, refusesRole,
} from '../game/transfers.js';
import { showFeature } from '../wings.js';

const PER_PAGE = 12;
const POSITIONS = ['GK', 'DF', 'MF', 'FW'];
const AGES = [
  ['', 'ANY AGE', () => true],
  ['u21', 'UNDER 21', (a) => a < 21],
  ['21-25', 'AGE 21-25', (a) => a >= 21 && a <= 25],
  ['26-29', 'AGE 26-29', (a) => a >= 26 && a <= 29],
  ['30+', '30 & OVER', (a) => a >= 30],
];

let pos = 'MF';
let all = true;       // false: only players you can pay for
let filter = { club: '', nat: '', age: '' }; // '' = any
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

// a dropdown in teletext colours: [['value', 'text'], ...]
function select(key, options, label) {
  return `<select class="tt-select${filter[key] ? ' on' : ''}" data-filter="${key}" aria-label="${label}">` +
    options.map(([value, text]) => `<option value="${esc(String(value))}"${String(value) === filter[key] ? ' selected' : ''}>` +
      `${esc(text)}</option>`).join('') + '</select>' + fg('cyan', '▾');
}

// club, nationality, age. The nations are the ones in this position, most first.
function filterRow(save, players) {
  const clubs = everyClubId().filter((id) => id !== save.clubId).map(getClub).sort((a, b) => a.tier - b.tier || a.short.localeCompare(b.short));
  const nations = new Map();
  for (const p of players) nations.set(p.nat, (nations.get(p.nat) ?? 0) + 1);
  const natList = [...nations].filter(([n]) => n).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return row(' ' +
    select('club', [['', 'ALL CLUBS'], ['tier1', 'SUPER LG'], ['tier2', '2ND DIV'],
      ...clubs.map((c) => [c.id, `${c.short}${c.tier === 2 ? ' ²' : ''}`])], 'League or club') + ' ' +
    select('nat', [['', 'ALL NATIONS'], ...natList.map(([n, count]) => [n, `${n.slice(0, 10)} ${count}`])], 'Nationality') + ' ' +
    select('age', AGES.map(([value, text]) => [value, text]), 'Age'));
}

const clubPasses = (p) => !filter.club ||
  (filter.club === 'tier1' ? tierOf(p.club) === 1 : filter.club === 'tier2' ? tierOf(p.club) === 2 : String(p.club) === filter.club);

const passes = (p) => clubPasses(p) &&
  (!filter.nat || p.nat === filter.nat) &&
  (!filter.age || (p.age !== null && AGES.find(([v]) => v === filter.age)[2](p.age)));

// " MF Pedri        BAR  23  89 # £119m"  (the value; the price is hidden)
// Second Division clubs are green.
function playerRow(p, kitty) {
  const name = esc(shortName(p.name).slice(0, 12).padEnd(12));
  const mark = p.locked ? fg('red', '✗') : p.untouchable ? fg('red', '#') : p.key ? fg('yellow', '*') : p.last ? fg('green', '!') : ' ';
  const price = fg(p.value <= kitty ? 'yellow' : 'red', fee(p.value).padStart(6));
  const inner = fg('cyan', p.pos) + ' ' + fg('white', name) + ' ' +
    fg(tierOf(p.club) === 2 ? 'green' : 'magenta', getClub(p.club).short) + ' ' + fg('white', String(p.age ?? '?').padStart(3)) + ' ' +
    fg('green', String(p.rating).padStart(3)) + ' ' + mark + price;
  const said = `valued at ${fee(p.value)}${p.untouchable ? ', not for sale' : ''}`;
  const about = [p.nat, p.age && `${p.age} years old`].filter(Boolean).join(', ');
  return row(' ' + btn(`data-buy="${esc(p.name)}" aria-label="${esc(p.name)}, ${getClub(p.club).name}, ${about}, rated ${p.rating}, ${said}"`, inner));
}

function list(save) {
  const kitty = save.wages.kitty;
  const everyone = market(save, pos).map((p) => ({ ...p, nat: bioOf(p).nat, age: ageOf(p, save.season.number) }));
  const players = everyone.filter((p) => passes(p) && (all || p.value <= kitty));
  const pages = Math.max(1, Math.ceil(players.length / PER_PAGE));
  sub = Math.min(sub, pages);
  const shown = players.slice((sub - 1) * PER_PAGE, sub * PER_PAGE);
  featured = shown[0] ? { player: shown[0].name, club: shown[0].club } : null;
  const rows = [
    ...moneyRows(save),
    tabs(),
    filterRow(save, everyone),
    row(fg('cyan', ' ' + '   ' + 'NAME'.padEnd(12) + ' ' + 'CLB' + ' ' + 'AGE' + ' ' + 'RAT' + ' ' + '  VALUE')),
    ...(shown.length ? shown.map((p) => playerRow(p, kitty))
      : [row(fg('white', all ? ' Nobody matches these filters.' : ' Nobody you can afford here.'))]),
  ];
  while (rows.length < PER_PAGE + 4) rows.push(blank());
  const open = windowOpen(save);
  return [
    ...rows,
    blank(),
    message
      ? row(fg(message[0], ' ' + message[1]))
      : row(open ? fg('green', ' WINDOW OPEN. Click any player to talk.') : fg('red', ` Window shut: ${nextWindow(save)}.`)),
    row(fg('red', ' #') + fg('white', ' no sale ') + fg('yellow', '*') + fg('white', ' key ') +
      fg('green', '!') + fg('white', ' last yr  ') + fg('green', 'AVL') + fg('white', ' 2nd div')),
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

// a button that cycles through choices: [ ALL NOW ]
const choice = (key, text) => btn(`data-deal="${key}"`, fg('black', ` ${text} `), 'bg-white');

function deal(save) {
  const p = market(save, pos).find((x) => x.name === target);
  if (!p) {
    target = null;
    talks = null;
    return list(save);
  }
  featured = { player: p.name, club: p.club };
  const club = getClub(p.club);
  const tag = p.untouchable ? fg('red', ' # NOT FOR SALE') : p.key ? fg('yellow', ' * KEY MAN') : p.last ? fg('green', ' ! LAST YEAR') : '';
  const top = [
    ...moneyRows(save),
    blank(),
    bigRow(fg('yellow', ' ' + esc(shortName(p.name).toUpperCase().slice(0, 18)))),
    row(fg('white', ` ${p.pos} · `) + fg('green', p.rating) + fg('white', ' · ' + esc(club.short)) +
      fg('cyan', esc(` · ${[bioOf(p).nat, ageOf(p, save.season.number) && `age ${ageOf(p, save.season.number)}`].filter(Boolean).join(' · ')}`.slice(0, 26)))),
    row(fg('cyan', ' Value ') + fg('yellow', fee(p.value)) + tag),
  ];
  const reply = message ? row(fg(message[0], ' ' + esc(message[1]))) : blank();

  // no talks: window shut, broke down, squad full...
  const why = !talks && cannotTalk(save, p);
  if (why) return [...top, blank(), row(fg('red', ' ' + why)), blank(), reply];
  talks ??= startTalks(save, p);

  if (talks.stage === 'club') {
    const options = swapOptions(save);
    const swap = options.find((x) => x.name === talks.swap);
    const worth = bidWorth(save, talks);
    const said = talks.ask ?? talks.quote;
    const colour = !said ? 'white' : worth >= said ? 'green' : worth >= said * 0.85 ? 'yellow' : 'red';
    return [
      ...top,
      steps('club'),
      row(fg('cyan', ' They want ') + (said
        ? fg('yellow', fee(said)) + fg('white', !talks.ask ? ' (asked)' : talks.patience <= 1 ? ' (final word)' : ' (counter)')
        : fg('white', '??  ') + btn('data-deal="ask"', fg('black', ' ASK PRICE '), 'bg-cyan'))),
      row(fg('cyan', ' Your bid  ') + stepper('bid-down', 'bid-up', fee(talks.bid))),
      row(fg('cyan', ' Payment   ') + choice('half', talks.half ? 'HALF NOW, HALF LATER' : 'ALL NOW')),
      row(fg('cyan', ' Swap      ') + choice('swap', swap ? `${esc(shortName(swap.name).slice(0, 11))} ${swap.pos}` : 'NO PLAYER') +
        (swap ? fg('green', ` +${fee(swapValue(save, talks))}`) : '')),
      row(fg('cyan', ' Sell-on   ') + choice('sellon', `${talks.sellOn}% OF PROFIT`) +
        (talks.sellOn ? fg('green', ` +${fee(sellOnValue(talks))}`) : '')),
      row(fg('cyan', ' Worth to them ') + fg(colour, fee(worth)) + fg('white', `  now ${fee(upfront(talks))}`)),
      row(' ' + btn('data-deal="submit"', fg('black', ' SUBMIT BID '), 'bg-green') + ' ' +
        btn('data-deal="close"', fg('black', ' WALK AWAY '), 'bg-red')),
      reply,
      patienceRow(talks.patience),
      talks.rival ? row(fg('red', ` RIVAL ${getClub(talks.rival.club).short} bid ${fee(talks.rival.fee)}. Walk and he's theirs.`.slice(0, 40))) : blank(),
    ];
  }

  // step 2: personal terms
  const bill = wageBill(save);
  const { bid, half, swap } = talks.agreed;
  const role = ROLES.find((r) => r.key === talks.role);
  const expects = ROLES.find((r) => r.key === talks.expects);
  return [
    ...top,
    steps('terms'),
    row(fg('cyan', ' Fee agreed ') + fg('green', fee(bid)) + fg('white', (half ? ' half now' : '') + (swap ? ' +swap' : ''))),
    row(fg('cyan', ' Role       ') + choice('role', role.label) +
      fg(refusesRole(talks) ? 'red' : role.key === expects.key ? 'green' : 'yellow', ` wants ${expects.label.split(' ')[0]}`)),
    row(fg('cyan', ' He wants   ') + fg('yellow', `${money(talks.demand)}/wk`)),
    row(fg('cyan', ' Your offer ') + stepper('wage-down', 'wage-up', `${money(talks.wage)}/wk`)),
    row(fg('cyan', ' Years      ') + stepper('years-down', 'years-up', String(talks.years))),
    row(fg('cyan', ' Wages after ') + fg(bill + talks.wage <= save.wages.budget ? 'white' : 'red',
      `${money(bill + talks.wage)} of ${money(save.wages.budget)}`)),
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
    body.querySelectorAll('[data-filter]').forEach((s) => s.addEventListener('change', () => {
      filter = { ...filter, [s.dataset.filter]: s.value };
      sub = 1;
      message = null;
      redraw(body, `[data-filter="${s.dataset.filter}"]`);
    }));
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
  const step = Math.max(0.5, r10(talks.value * 0.05));
  const wageStep = Math.max(1, Math.round(talks.demand * 0.04));
  let focus = `[data-deal="${what}"]`;

  if (what === 'bid-down') talks.bid = Math.max(step, r10(talks.bid - step));
  else if (what === 'bid-up') talks.bid = r10(talks.bid + step);
  else if (what === 'half') talks.half = !talks.half;
  else if (what === 'sellon') talks.sellOn = SELL_ON[(SELL_ON.indexOf(talks.sellOn) + 1) % SELL_ON.length];
  else if (what === 'swap') {
    // cycle: no player, then your players from least to most valuable
    const names = [null, ...swapOptions(save).map((x) => x.name)];
    talks.swap = names[(names.indexOf(talks.swap) + 1) % names.length];
  } else if (what === 'ask') {
    const quote = askPrice(save, talks);
    message = talks.untouchable ? ['red', `${club}: "Not for sale. ${fee(quote)} might change that."`]
      : talks.key ? ['yellow', `${club}: "He's key for us. ${fee(quote)}."`]
        : ['yellow', `${club}: "We'd want around ${fee(quote)}."`];
    focus = '[data-deal="bid-up"]';
  } else if (what === 'role') {
    const keys = ROLES.map((r) => r.key);
    setRole(save, talks, keys[(keys.indexOf(talks.role) + 1) % keys.length]);
  } else if (what === 'wage-down') talks.wage = Math.max(1, talks.wage - wageStep);
  else if (what === 'wage-up') talks.wage += wageStep;
  else if (what === 'years-down') talks.years = Math.max(1, talks.years - 1);
  else if (what === 'years-up') talks.years = Math.min(5, talks.years + 1);
  else if (what === 'submit') {
    const answer = bidFor(save, talks);
    if (answer === 'accept') {
      message = ['green', `${club} accept! Now agree his terms.`];
      focus = '[data-deal="offer"]';
    } else if (answer === 'rival') {
      message = ['red', `Wait: ${getClub(talks.rival.club).short} have bid ${fee(talks.rival.fee)} too!`];
    } else if (answer === 'counter') message = ['yellow', `${club}: "Make it ${fee(talks.ask)} and it's done."`];
    else if (answer === 'reject') message = ['red', `${club}: "Not close. Think ${fee(talks.ask)}."`];
    else if (answer === 'insult') message = ['red', `${club} are insulted! The price goes up.`];
    else if (answer === 'off') {
      message = talks.lost
        ? ['red', `Talks over. He joins ${getClub(talks.lost).short} instead!`]
        : ['red', `${club} have had enough. Talks over.`];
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
    else if (answer === 'role') message = ['red', 'He wants to play. Promise more, or pay.'];
    else if (answer === 'off') {
      writeSave(save);
      message = ['red', 'He walks away. The deal is off.'];
      talks = null;
    } else message = ['red', answer];
  }
  redraw(document.querySelector('#page'), focus);
}

// WALK AWAY. With a rival in the race, he signs for them.
function close() {
  let keep = message?.[0] === 'green'; // "Signed!" stays on the list
  if (talks?.rival && talks.stage === 'club') {
    const save = loadSave();
    const to = loseToRival(save, talks);
    if (to) {
      writeSave(save);
      message = ['red', `${shortName(talks.name)} joins ${getClub(to).short} instead.`];
      keep = true;
    }
  }
  target = null;
  talks = null;
  if (!keep) message = null;
  if (location.hash === '#p160') redraw(document.querySelector('#page'), '[data-buy]');
}

function redraw(body, focus) {
  body.innerHTML = PAGE.render(sub).join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

// Open talks for one player from another page (a club on P305)
export function talkTo(name, position) {
  pos = position;
  target = name;
  talks = null;
  message = null;
  location.hash = 'p160';
}

// leaving the page closes the deal, so coming back shows the list
window.addEventListener('hashchange', () => {
  if (location.hash === '#p160') return;
  target = null;
  talks = null;
  message = null;
});

export default PAGE;
