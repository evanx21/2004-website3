// P170: the boardroom. Ask the board for money or facilities (game/boardroom.js).
// Top: the four things the board looks at, as bars, and its confidence in
// you over the season as a line. Middle: what you can ask for, each with
// its chance of a yes. Clicking one only picks it; ASK THE BOARD asks.
// Bottom: the board's answer, the money, and the facilities.

import { row, bigRow, blank, fg, esc, meter, navChanged } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { ordinal } from '../game/season.js';
import { contracts, wageBill, money } from '../game/contracts.js';
import { fee } from '../game/transfers.js';
import {
  REQUESTS, FACILITIES, factors, chance, status, askedThisWeek, ask, gainOf, whatOf, room,
} from '../game/boardroom.js';

let picked = null; // the request picked, before asking

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;

// " TRUST   ▮▮▮▮▯▯▯ 62"
const bar = (title, value, text) =>
  row(fg('cyan', ' ' + title.padEnd(8)) + meter(value, title, 'short') + fg('white', ' ' + esc(text)));

function seesRows(save) {
  const f = factors(save);
  const rich = f.money >= 80 ? 'RICH' : f.money >= 55 ? 'COMFY' : 'TIGHT';
  return [
    bar('TRUST', f.trust, `${f.trust}%`),
    bar('FORM', f.form, f.games ? `${f.points}/${f.games * 3}` : '-'),
    bar('TABLE', f.table, f.position ? ordinal(f.position).toUpperCase() : '-'),
    bar('MONEY', f.money, rich),
  ];
}

// " ▶ NEW GYM         FIT ▲  ▮▮▮▮▯▯▯ 61%"
function requestRow(save, key) {
  const label = status(save, key);
  const on = picked === key;
  const name = (on ? '▶ ' : '  ') + REQUESTS[key].title.padEnd(14);
  const gain = esc(gainOf(save, key).padEnd(6));
  const right = label
    ? fg(label.includes('✓') ? 'green' : 'yellow', label)
    : meter(chance(save, key), 'Chance of a yes', 'short') + fg('white', ` ${String(chance(save, key)).padStart(2)}%`);
  return row(' ' + btn(`data-pick="${key}"${label ? ' disabled' : ''} aria-pressed="${on}"`,
    fg(on ? 'black' : label ? 'white' : 'cyan', esc(name)), on ? 'bg-yellow' : '') + ' ' + fg('yellow', gain) + ' ' + right);
}

// three rows under the list: the pick and ASK, or the board's last answer
function answerRows(save) {
  const r = room(save);
  if (picked) {
    const used = askedThisWeek(save);
    return [
      row(fg('yellow', ' ' + esc(whatOf(save, picked)).slice(0, 39))),
      used
        ? row(fg('red', ' One request a week. Ask after the match.'))
        : row(' ' + btn('data-ask', fg('black', ' ASK THE BOARD '), 'bg-green') + '  ' +
          btn('data-cancel', fg('black', ' CANCEL '), 'bg-white')),
      blank(),
    ];
  }
  if (r.reply && askedThisWeek(save)) {
    const { ok, text, key, cost } = r.reply;
    return [
      row(fg('cyan', ' ' + REQUESTS[key].title + '? ') +
        `<span class="bg-${ok ? 'green' : 'red'}">${fg('black', ok ? ' YES ' : ' NO ')}</span>`),
      row(fg('yellow', ` "${esc(text)}"`)),
      row(cost ? fg('red', ' Asking for the moon: board -3.') : fg('white', ' Next request after the match.')),
    ];
  }
  return [
    row(fg('white', ' Pick a request, then ask. One a week.')),
    row(fg('white', ' Win games first: the board listens')),
    row(fg('white', ' to managers who win.')),
  ];
}

function footRows(save) {
  const used = Math.round((wageBill(save) / save.wages.budget) * 100);
  const built = FACILITIES.map((k) => {
    const s = status(save, k);
    const short = { gym: 'GYM', medical: 'MEDICAL', academy: 'ACADEMY' }[k];
    return fg(s?.includes('✓') ? 'green' : s ? 'yellow' : 'white', short + (s?.includes('✓') ? ' ✓' : s ? ' …' : ' -'));
  });
  return [
    row(fg('cyan', ' KITTY ') + fg('white', fee(save.wages.kitty)) +
      fg('cyan', '  WAGES ') + fg('white', `${money(wageBill(save))}/${money(save.wages.budget)}`) +
      fg(used > 97 ? 'red' : 'green', ` ${used}%`)),
    row(' ' + built.join('  ')),
  ];
}

const PAGE = {
  title: 'Boardroom',
  nav: {
    back: ['Office', 100],
    next: ['Transfers', 160],
    links: [['Contracts', 140]],
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' BOARDROOM')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    if (save.sacked) {
      return [bigRow(fg('yellow', ' BOARDROOM')), blank(), row(fg('red', ' The board has nothing to say to you.'))];
    }
    contracts(save);

    return [
      bigRow(fg('yellow', ' BOARDROOM')),
      row(fg('cyan', ' WHAT THE BOARD SEES'.padEnd(24)) + fg('yellow', `AIM ${factors(save).goal.short.toUpperCase()}`)),
      ...seesRows(save),
      blank(),
      row(fg('cyan', ' ASK FOR'.padEnd(23)) + fg('yellow', 'GAIN') + fg('cyan', '   CHANCE')),
      ...Object.keys(REQUESTS).map((key) => requestRow(save, key)),
      blank(),
      ...answerRows(save),
      blank(),
      ...footRows(save),
    ];
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId || save.sacked) return;

    // the board's confidence, matchday by matchday, beside the bars
    const history = save.board?.history ?? [];
    const box = document.createElement('div');
    box.className = 'board-trend';
    box.innerHTML = trend(history);
    body.append(box);

    const redraw = (focus) => {
      body.innerHTML = PAGE.render().join('');
      PAGE.mount(body);
      navChanged();
      body.querySelector(focus)?.focus();
    };

    body.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const key = b.dataset.pick;
      picked = picked === key ? null : key;
      redraw(`[data-pick="${key}"]`);
    }));
    body.querySelector('[data-cancel]')?.addEventListener('click', () => {
      const key = picked;
      picked = null;
      redraw(`[data-pick="${key}"]`);
    });
    body.querySelector('[data-ask]')?.addEventListener('click', () => {
      const key = picked;
      if (!ask(save, key)) return;
      writeSave(save);
      picked = null;
      redraw(`[data-pick="${key}"]`);
    });
  },
};

export default PAGE;

// confidence over the season: a line on a 0-100 chart, with 50 marked
function trend(history) {
  const label = '<span class="label">CONFIDENCE</span>';
  if (history.length < 2) return `${label}<span class="empty">AFTER 2 GAMES</span>`;
  // zoom in on the season's range, but always show the 50% line
  const lo = Math.min(40, ...history) - 5;
  const hi = Math.max(70, ...history) + 5;
  const y = (v) => (48 - ((v - lo) / (hi - lo)) * 34).toFixed(1);
  const step = 96 / (history.length - 1);
  const points = history.map((v, i) => `${(2 + i * step).toFixed(1)},${y(v)}`).join(' ');
  return `${label}<svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">
    <line class="mid" x1="0" x2="100" y1="${y(50)}" y2="${y(50)}"/>
    <polyline class="${history.at(-1) >= 50 ? 'up' : 'down'}" points="${points}"/>
  </svg>`;
}

// leaving the page drops the pick
window.addEventListener('hashchange', () => {
  if (location.hash !== '#p170') picked = null;
});
