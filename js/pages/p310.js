// P310: pick your XI.
// Left: the team sheet, one row per position. Right: the shape on a pitch.
// Click a player, then either a substitute from the list below (he comes in)
// or another starter (the two swap positions). The dots on the pitch work too.
// Today's rating already counts fitness and playing out of position, so a
// tired star can be worse than a fresh reserve. That's the rotation game.

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { userEleven, userBench, condition, tacticsOf, markPrep, prep } from '../game/club.js';
import { pickEleven, onTheDay, shortName } from '../game/squad.js';
import { slotsFor } from '../game/tactics.js';

const LIST = 4; // substitutes shown at once

let selected = null; // slot index being changed
let listPage = 0;

const fitColour = (f) => (f >= 85 ? 'green' : f >= 70 ? 'yellow' : 'red');
const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;

function sheetRow(p, i) {
  const label = esc(shortName(p.name).slice(0, 12).padEnd(12));
  const isOn = i === selected;
  // a player out of his usual position is marked with *
  const where = p.natural !== p.pos ? '*' : ' ';
  const inner = isOn
    ? fg('black', `${p.pos} ${label} ${String(p.rating).padStart(2)}${where}${String(p.fitness).padStart(3)}`)
    : fg('cyan', p.pos) + ' ' + fg('white', label) + ' ' + fg('yellow', String(p.rating).padStart(2)) +
      fg('red', where) + fg(fitColour(p.fitness), String(p.fitness).padStart(3));
  return row(' ' + btn(`data-slot="${i}" aria-label="${p.pos} ${esc(p.name)}, rating ${p.rating}, fitness ${p.fitness}"`,
    inner, isOn ? 'bg-yellow' : ''));
}

function candidates(save, eleven) {
  if (selected === null) return [];
  const slot = eleven[selected];
  const cond = condition(save);
  // keepers only swap with keepers, outfield players with outfield players
  const keeper = slot.pos === 'GK';
  return userBench(save, eleven)
    .filter((p) => (p.pos === 'GK') === keeper)
    .map((p) => onTheDay(p, slot.pos, cond))
    .sort((a, b) => b.rating - a.rating);
}

function candidateRows(save, eleven) {
  if (selected === null) {
    return [
      row(fg('cyan', ' Click a player, then a sub below or')),
      row(fg('cyan', ' another starter to swap positions.')),
      row(fg('white', ' RAT is today: tired players and')),
      row(fg('white', ' players out of position (') + fg('red', '*') + fg('white', ') lose')),
      row(fg('white', ' rating. FIT recovers when rested.')),
    ];
  }
  const slot = eleven[selected];
  const all = candidates(save, eleven);
  const pages = Math.max(1, Math.ceil(all.length / LIST));
  listPage = Math.min(listPage, pages - 1);
  const shown = all.slice(listPage * LIST, listPage * LIST + LIST);

  const rows = shown.map((p) => row(' ' + btn(`data-swap="${esc(p.name)}"`,
    fg('cyan', p.natural) + ' ' + fg('white', esc(shortName(p.name).slice(0, 12).padEnd(12))) + ' ' +
    fg('yellow', String(p.rating).padStart(2)) + fg('red', p.natural !== p.pos ? '*' : ' ') +
    fg(fitColour(p.fitness), String(p.fitness).padStart(3)))));
  while (rows.length < LIST) rows.push(blank());

  return [
    row(fg('cyan', ` IN FOR ${shortName(slot.name).toUpperCase().slice(0, 12)} (${slot.pos}):`) +
      (pages > 1 ? '  ' + btn('data-more', `MORE ${listPage + 1}/${pages}`, 'fg-cyan') : '')),
    ...rows,
  ];
}

const PAGE = {
  title: 'Pick your XI',
  // NEXT confirms this team sheet and moves on to tactics
  nav: {
    back: ['Office', 100],
    next: ['Tactics', confirmTeam],
    links: [['Table', 301]],
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' PICK YOUR XI')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const eleven = userEleven(save);
    const tactics = tacticsOf(save);
    const done = prep(save).xi;

    return [
      bigRow(fg('yellow', ' PICK YOUR XI') + fg('white', `  ${tactics.formation}`)),
      row(fg('cyan', ' POS PLAYER       RAT FIT')),
      ...eleven.map(sheetRow),
      blank(),
      row(' ' + btn('data-auto', 'AUTO PICK', 'fg-cyan') + '   ' +
        (selected !== null ? fg('yellow', 'Or click a starter to swap')
          : done ? fg('green', '✓ Team confirmed') : fg('white', 'NEXT ▶ confirms this XI'))),
      ...candidateRows(save, eleven),
      blank(),
    ];
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) return;
    const eleven = userEleven(save);

    // the shape on a little pitch, next to the sheet
    const box = document.createElement('div');
    box.className = 'sheet-pitch';
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = sheetPitch(eleven, tacticsOf(save).formation);
    body.append(box);

    // a starter (on the sheet or a dot on the pitch): pick him, or if
    // another starter is already picked, the two swap positions
    body.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.slot);
      if (selected !== null && selected !== i) {
        const names = eleven.map((p) => p.name);
        [names[selected], names[i]] = [names[i], names[selected]];
        save.xi = names;
        writeSave(save);
        selected = null;
        redraw(body, `.row [data-slot="${i}"]`);
        return;
      }
      selected = selected === i ? null : i;
      listPage = 0;
      redraw(body, selected === null ? `.row [data-slot="${i}"]` : '[data-swap]');
    }));

    body.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => {
      const names = eleven.map((p) => p.name);
      names[selected] = b.dataset.swap;
      save.xi = names;
      writeSave(save);
      const slot = selected;
      selected = null;
      redraw(body, `[data-slot="${slot}"]`);
    }));

    body.querySelector('[data-more]')?.addEventListener('click', () => {
      listPage += 1;
      if (listPage * LIST >= candidates(save, eleven).length) listPage = 0;
      redraw(body, '[data-more]');
    });

    body.querySelector('[data-auto]').addEventListener('click', () => {
      // the best eleven for today, fitness included
      save.xi = pickEleven(save.clubId, tacticsOf(save).formation, condition(save)).map((p) => p.name);
      writeSave(save);
      selected = null;
      redraw(body, '[data-auto]');
    });

  },
};

export default PAGE;

function confirmTeam() {
  const save = loadSave();
  if (!save?.clubId) return;
  save.xi = userEleven(save).map((p) => p.name);
  markPrep(save, 'xi');
  writeSave(save);
  selected = null;
  location.hash = 'p330';
}

// redraw after a change, keeping keyboard focus somewhere sensible
function redraw(body, focusSelector) {
  body.innerHTML = PAGE.render().join('');
  PAGE.mount(body);
  body.querySelector(focusSelector)?.focus();
}

// ---------- the little pitch ----------

// A vertical pitch (attacking upwards) with a dot per player.
function sheetPitch(eleven, formation) {
  const slots = slotsFor(formation);
  const dots = slots.map((slot, i) => {
    const p = eleven[i];
    const x = slot.y;                  // across the pitch
    const y = 100 - slot.x * 1.75;     // keeper at the bottom, forwards at the top
    const on = i === selected;
    return `<g class="sheet-dot${on ? ' on' : ''}" data-slot="${i}" transform="translate(${x} ${y})">
      <circle r="${on ? 4.2 : 3.4}" style="fill: var(--tt-${fitColour(p.fitness)})"/>
      <text y="8.2">${esc(shortName(p.name).slice(0, 7))}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="-4 -4 76 113">
    <rect class="grass" x="0" y="0" width="68" height="105"/>
    <g class="lines">
      <rect x="0" y="0" width="68" height="105"/>
      <line x1="0" y1="52.5" x2="68" y2="52.5"/>
      <circle cx="34" cy="52.5" r="9.15"/>
      <rect x="13.84" y="0" width="40.32" height="16.5"/>
      <rect x="13.84" y="88.5" width="40.32" height="16.5"/>
    </g>
    ${dots}
  </svg>`;
}
