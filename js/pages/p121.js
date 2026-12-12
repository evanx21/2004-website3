// P121: the transfer wire. Six lines of market news a week (game/wire.js):
// done deals ("HERE WE GO!"), talks, rumours and deals that fell through,
// each with its source and how far you can trust it (★). Clicking a story
// puts that player's card beside the screen (wings.js). The bottom line is
// the bookies' price on you being the next manager out.

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { shortName } from '../game/squad.js';
import { windowOpen, fee } from '../game/transfers.js';
import { wire, SOURCES, clubShort } from '../game/wire.js';
import { showFeature } from '../wings.js';

let featured = 0; // the story whose player is in the wing

const TAGS = {
  done: ['HERE WE GO!', 'green'],
  talks: ['TALKS', 'yellow'],
  linked: ['RUMOUR', 'cyan'],
  you: ['WATCH OUT', 'magenta'],
  dead: ['OFF', 'red'],
};

const stars = (n) => (n ? '★'.repeat(n) : '?');

function headline(item) {
  const p = esc(shortName(item.player).slice(0, 11));
  const to = clubShort(item.to);
  const from = clubShort(item.from);
  switch (item.kind) {
    case 'done': return `${p.toUpperCase()} ▸ ${to} ${fee(item.fee)}`;
    case 'talks': return `${to} in talks for ${p}`;
    case 'you': return `${to} watching your ${p}`;
    case 'dead': return `${p} to ${to} is off`;
    default: return `${to} eye ${from}'s ${p}`;
  }
}

function detail(item) {
  const src = SOURCES[item.source];
  const who = `${src.name} ${stars(src.stars)}`;
  switch (item.kind) {
    case 'done': return `${who} Medical booked.`;
    case 'talks': return `${who} ${item.wait ? 'Waits for window.' : `${fee(item.fee)} bid.`}`;
    case 'dead': return item.untouchable ? `${clubShort(item.from)}: "Not for sale."` : 'Talks broke down over the fee.';
    default: return `${who} Fee ${fee(item.fee)}`;
  }
}

function itemRows(item, i) {
  const [tag, colour] = TAGS[item.kind];
  const on = i === featured;
  return [
    row(' ' + `<button class="tt-btn" data-story="${i}" aria-pressed="${on}">` +
      `<span class="bg-${colour}">${fg('black', tag)}</span>` + fg(on ? 'yellow' : 'white', ' ' + headline(item)) + '</button>'),
    row(fg(item.kind === 'dead' ? 'red' : 'cyan', '   ' + esc(detail(item)))),
  ];
}

const PAGE = {
  title: 'Transfer wire',
  nav: {
    back: ['News', 120],
    next: ['Transfers', 160],
    links: [['Office', 100]],
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' TRANSFER WIRE')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const before = save.wire?.week;
    const w = wire(save);
    if (save.wire?.week !== before) writeSave(save);
    if (!w) return [bigRow(fg('yellow', ' TRANSFER WIRE')), blank(), row(fg('white', ' No news for you any more.'))];

    const open = windowOpen(save);
    featured = Math.min(featured, w.items.length - 1);
    return [
      bigRow(fg('yellow', ' TRANSFER WIRE ') + fg(open ? 'green' : 'white', open ? '  WINDOW OPEN' : '  WINDOW SHUT')),
      blank(),
      ...w.items.flatMap((item, i) => [...itemRows(item, i), blank()]),
      row(fg('cyan', ' SACK RACE ') + fg('white', `You are ${w.odds} with the bookies.`)),
    ];
  },

  mount(body) {
    const save = loadSave();
    const items = save?.wire?.items ?? [];
    const show = () => {
      const item = items[featured];
      showFeature(item ? { player: item.player, club: item.kind === 'done' ? item.to : item.from } : null);
    };
    show();
    body.querySelectorAll('[data-story]').forEach((b) => b.addEventListener('click', () => {
      featured = Number(b.dataset.story);
      body.querySelectorAll('[data-story]').forEach((x) => {
        const on = Number(x.dataset.story) === featured;
        x.setAttribute('aria-pressed', on);
        x.lastElementChild.className = x.lastElementChild.className.replace(/fg-\w+/, on ? 'fg-yellow' : 'fg-white');
      });
      show();
    }));
  },
};

export default PAGE;

window.addEventListener('hashchange', () => {
  if (location.hash !== '#p121') featured = 0;
});
