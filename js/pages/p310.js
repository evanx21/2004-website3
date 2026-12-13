// P310: pick your XI.
// Left: the team sheet, one row per position. Right: the shape on a pitch,
// each player a face (his photo from data/photos.json) with his rating.
//
// Clicking a player (on the sheet or the pitch) only picks him: his details
// show under the sheet and his card beside the screen (wings.js). Changes
// need a button:
//   SWAP  then click another starter: the two trade positions
//   SUB   then click someone from the bench: he comes in
// Today's rating counts fitness and playing out of position, so a tired
// star can be worse than a fresh reserve. That's the rotation game.

import { row, bigRow, blank, fg, esc, navChanged } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { userEleven, userBench, condition, tacticsOf, markPrep, prep } from '../game/club.js';
import { rotationOptions, onTheDay, shortName } from '../game/squad.js';
import { lineupPitch, fitColour } from '../lineup.js';
import { showFeature } from '../wings.js';
import { stars, benched, unhappy, roomLost } from '../game/dressing.js';

const LIST = 4; // substitutes shown at once

let selected = null; // slot index of the player picked
let mode = null;     // 'auto', 'swap', 'sub', or null when just looking
let listPage = 0;
let lastPick = null; // preset and new starters since the previous team sheet

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;

// " GK Cubarsí   55* 96" - 21 columns, the pitch takes the rest
function sheetRow(p, i) {
  const label = esc(shortName(p.name).slice(0, 9).padEnd(9));
  const isOn = i === selected;
  const where = p.natural !== p.pos ? '*' : ' ';
  const inner = isOn
    ? fg('black', `${p.pos} ${label} ${String(p.rating).padStart(2)}${where} ${String(p.fitness).padStart(3)}`)
    : fg('cyan', p.pos) + ' ' + fg('white', label) + ' ' + fg('yellow', String(p.rating).padStart(2)) +
      fg('red', where) + ' ' + fg(fitColour(p.fitness), String(p.fitness).padStart(3));
  const target = mode === 'swap' && selected !== null && !isOn ? ' swap-target' : '';
  const added = lastPick?.added.has(p.name);
  return row((added ? fg('green', '▶') : ' ') + btn(`data-slot="${i}" aria-label="${added ? 'New starter, ' : ''}${p.pos} ${esc(p.name)}, rating ${p.rating}, fitness ${p.fitness}"`,
    inner, (isOn ? 'bg-yellow' : '') + target));
}

function rotationLine(eleven) {
  if (!lastPick) return row(fg('cyan', ' Choose rotation'));
  const changes = lastPick.rested + ' rested';
  const average = Math.round(eleven.reduce((sum, p) => sum + p.fitness, 0) / eleven.length);
  return row(`<span role="status">${fg('green', ' ' + changes)}${fg('cyan', ' · FIT ' + average + '%')}</span>`);
}

// Keep one reference for left/right slots while trying different plans.
// Fitness, injuries and ratings are always read from the latest save.
const plansFor = (save, eleven) =>
  rotationOptions(save.clubId, tacticsOf(save).formation, condition(save), lastPick?.original ?? eleven);

function rotationPanel(save, eleven) {
  const options = plansFor(save, eleven);
  return [
    row(fg('yellow', ' AUTO PICK') + fg('cyan', '       REST')),
    ...options.map(({ key, label, rested, target }) => {
      const count = rested < target ? `${rested}/${target}` : String(rested);
      const desc = target ? `${label}, rest ${rested} of ${target} from the strongest XI` : 'Strongest XI by today’s ratings';
      return row(' ' + btn(`data-rotation="${key}" aria-label="${desc}"`,
        fg('white', label.padEnd(17)) + fg(rested < target ? 'yellow' : 'green', count.padStart(3))));
    }),
    row(fg('cyan', ' From strongest XI')),
    row(' ' + btn('data-cancel', fg('black', ' CANCEL '), 'bg-white')),
  ];
}

function candidates(save, eleven) {
  const slot = eleven[selected];
  const cond = condition(save);
  // keepers only come on for keepers, outfield players for outfield players
  const keeper = slot.pos === 'GK';
  return userBench(save, eleven)
    .filter((p) => (p.pos === 'GK') === keeper)
    .map((p) => onTheDay(p, slot.pos, cond))
    .sort((a, b) => b.rating - a.rating);
}

// the 7 rows under the sheet: help, the picked player, or the bench
function panel(save, eleven) {
  const done = prep(save).xi;
  if (mode === 'auto') return rotationPanel(save, eleven);
  if (selected === null) {
    // stars sulking on the bench, and a lost dressing room (dressing.js)
    const sulking = unhappy(save).map((u) => shortName(u.name)).join(', ');
    const lost = roomLost(save);
    const help = sulking || lost
      ? [
        row(fg('red', sulking ? ' ☹ WANT TO PLAY:' : ' ☹ ROOM LOST!')),
        row(fg('white', ' ' + esc((sulking || 'Win to win them back').slice(0, 20)))),
        row(lost && sulking ? fg('red', ' ☹ ROOM LOST!') : fg('cyan', ' Click, then SWAP/SUB')),
      ]
      : [row(fg('cyan', ' Click a player to')), row(fg('cyan', ' see him, then SWAP')), row(fg('cyan', ' or SUB to change.'))];
    return [
      row(' ' + btn('data-auto title="Choose your strongest XI or rotate players"', fg('black', ' AUTO PICK '), 'bg-cyan') +
        (lastPick ? fg('yellow', ' ' + lastPick.label) : fg('white', ' ▶'))),
      rotationLine(eleven),
      row(done ? fg('green', ' ✓ Team confirmed') : fg('white', ' NEXT ▶ confirms it')),
      ...help,
      row(fg('red', ' *') + fg('white', ' out of position')),
    ];
  }

  const p = eleven[selected];
  const name = esc(shortName(p.name).toUpperCase().slice(0, 18));
  if (mode === 'sub') {
    const all = candidates(save, eleven);
    const pages = Math.max(1, Math.ceil(all.length / LIST));
    listPage = Math.min(listPage, pages - 1);
    const shown = all.slice(listPage * LIST, listPage * LIST + LIST);
    const sulks = new Set(unhappy(save).map((u) => u.name)); // unhappy stars in red
    const rows = shown.map((c) => row(' ' + btn(`data-in="${esc(c.name)}" aria-label="Bring on ${esc(c.name)}"`,
      fg('cyan', c.natural) + ' ' + fg(sulks.has(c.name) ? 'red' : 'white', esc(shortName(c.name).slice(0, 9).padEnd(9))) + ' ' +
      fg('yellow', String(c.rating).padStart(2)) + fg('red', c.natural !== c.pos ? '*' : ' ') + ' ' +
      fg(fitColour(c.fitness), String(c.fitness).padStart(3)))));
    while (rows.length < LIST) rows.push(blank());
    return [
      row(fg('yellow', ` IN FOR ${name.slice(0, 12)}:`)),
      ...rows,
      row(' ' + (pages > 1 ? btn('data-more', fg('cyan', `MORE ${listPage + 1}/${pages}`)) + ' ' : '') +
        btn('data-cancel', fg('black', ' CANCEL '), 'bg-white')),
      blank(),
    ];
  }

  const plays = p.natural === p.pos ? fg('white', ` ${p.pos}`) : fg('red', ` ${p.natural} playing ${p.pos}`);
  return [
    row(fg('yellow', ' ' + name)),
    row(plays),
    row(fg('cyan', ' Rated ') + fg('white', p.base) + fg('cyan', ' today ') + fg(p.rating < p.base ? 'red' : 'white', p.rating)),
    row(fg('cyan', ' Fitness ') + fg(fitColour(p.fitness), `${p.fitness}%`)),
    moodRow(save, p.name),
    mode === 'swap'
      ? row(fg('yellow', ' Click a starter ▸'))
      : row(' ' + btn('data-mode="swap"', fg('black', ' SWAP '), 'bg-yellow') + ' ' +
        btn('data-mode="sub"', fg('black', ' SUB '), 'bg-green')),
    row(' ' + btn('data-cancel', fg('black', mode ? ' CANCEL ' : ' CLOSE '), 'bg-white')),
  ];
}

// a star's mood: he expects to start (dressing.js)
function moodRow(save, name) {
  if (!stars(save).includes(name)) return blank();
  const b = benched(save, name);
  if (b >= 4) return row(fg('red', ' ★ STAR · WANTS OUT'));
  if (b >= 2) return row(fg('red', ` ★ STAR · UNHAPPY`));
  return row(fg('green', ' ★ STAR · HAPPY'));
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

    return [
      bigRow(fg('yellow', ' PICK YOUR XI') + fg('white', `  ${tactics.formation}`)),
      row(fg('cyan', ' ' + '   ' + 'PLAYER'.padEnd(10) + 'RAT' + ' ' + 'FIT')),
      ...eleven.map(sheetRow),
      blank(),
      ...panel(save, eleven),
    ];
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) return;
    const eleven = userEleven(save);

    // the shape on a pitch, right of the sheet
    const box = document.createElement('div');
    box.className = 'sheet-pitch';
    box.innerHTML = lineupPitch(eleven, tacticsOf(save).formation, { selected, targets: mode === 'swap' });
    body.append(box);

    // the picked player's card beside the screen
    showFeature(selected !== null ? { player: eleven[selected].name, club: save.clubId } : null);

    const change = (names, focus, pick = null, latest = loadSave()) => {
      if (!latest || latest.clubId !== save.clubId) return;
      latest.xi = names;
      if (!writeSave(latest)) return;
      lastPick = pick;
      selected = null;
      mode = null;
      redraw(body, focus);
    };

    // a starter: in SWAP mode he trades places with the picked one;
    // otherwise clicking just picks him (or unpicks him)
    body.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
      const i = Number(b.dataset.slot);
      if (mode === 'swap' && selected !== null && selected !== i) {
        const names = eleven.map((p) => p.name);
        [names[selected], names[i]] = [names[i], names[selected]];
        change(names, `.row [data-slot="${i}"]`);
        return;
      }
      selected = selected === i ? null : i;
      mode = null;
      listPage = 0;
      redraw(body, `.row [data-slot="${i}"]`);
    }));

    body.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
      mode = b.dataset.mode;
      listPage = 0;
      redraw(body, mode === 'sub' ? '[data-in]' : `.row [data-slot="${selected}"]`);
    }));

    body.querySelectorAll('[data-in]').forEach((b) => b.addEventListener('click', () => {
      const names = eleven.map((p) => p.name);
      const slot = selected;
      names[slot] = b.dataset.in;
      change(names, `.row [data-slot="${slot}"]`);
    }));

    body.querySelector('[data-cancel]')?.addEventListener('click', () => {
      const slot = selected;
      if (mode) mode = null;
      else selected = null;
      redraw(body, slot === null ? '[data-auto]' : `.row [data-slot="${slot}"]`);
    });

    body.querySelector('[data-more]')?.addEventListener('click', () => {
      listPage += 1;
      if (listPage * LIST >= candidates(save, eleven).length) listPage = 0;
      redraw(body, '[data-more]');
    });

    body.querySelector('[data-auto]')?.addEventListener('click', () => {
      mode = 'auto';
      redraw(body, lastPick ? `[data-rotation="${lastPick.key}"]` : '[data-rotation]');
    });

    body.querySelectorAll('[data-rotation]').forEach(b => b.addEventListener('click', () => {
      // Recheck injuries and fitness when applying the preset. Merely
      // opening or cancelling Auto Pick never changes the saved team.
      const latest = loadSave();
      if (!latest || latest.clubId !== save.clubId) return;
      const before = userEleven(latest);
      const plan = plansFor(latest, before).find(p => p.key === b.dataset.rotation);
      const names = plan.xi.map(p => p.name);
      const starting = new Set(before.map(p => p.name));
      const added = new Set(names.filter(name => !starting.has(name)));
      const label = plan.key === 'strongest' ? 'BEST XI' : plan.key.toUpperCase();
      change(names, '[data-auto]', { key: plan.key, label, added, rested: plan.rested, original: lastPick?.original ?? before }, latest);
    }));
    if (mode === 'auto') {
      body.querySelectorAll('[data-rotation], [data-cancel]').forEach(b => b.addEventListener('keydown', e => {
        if (e.key === 'Escape') body.querySelector('[data-cancel]').click();
      }));
    }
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
  mode = null;
  location.hash = 'p330';
}

// redraw after a change, keeping keyboard focus somewhere sensible
function redraw(body, focusSelector) {
  body.innerHTML = PAGE.render().join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focusSelector)?.focus();
}

// leaving the page drops the pick
window.addEventListener('hashchange', () => {
  if (location.hash === '#p310') return;
  lastPick = null;
  selected = null;
  mode = null;
});
