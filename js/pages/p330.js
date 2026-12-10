// P330: tactics. Four choices, each a row of buttons; the one in use is
// highlighted. The bottom line sums up what the whole plan does.

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { tacticsOf, reslot, markPrep, prep } from '../game/club.js';
import { FORMATIONS, INSTRUCTIONS, tacticEffect } from '../game/tactics.js';

const GROUPS = [
  { key: 'formation', title: 'FORMATION' },
  { key: 'mentality', title: 'MENTALITY' },
  { key: 'pressing', title: 'PRESSING' },
  { key: 'tempo', title: 'TEMPO' },
];

function options(group) {
  if (group === 'formation') {
    return Object.entries(FORMATIONS).map(([key, f]) => ({ key, label: key, note: f.note }));
  }
  return INSTRUCTIONS[group];
}

function groupRows(group, title, current) {
  const list = options(group);
  const buttons = list.map((o) => {
    const on = o.key === current;
    return `<button class="tt-btn ${on ? 'bg-yellow' : ''}" data-group="${group}" data-key="${o.key}" ` +
      `aria-pressed="${on}">${fg(on ? 'black' : 'white', o.label)}</button>`;
  }).join('  ');
  const note = list.find((o) => o.key === current)?.note ?? '';
  return [
    row(fg('cyan', ' ' + title)),
    row(' ' + buttons),
    row(fg('green', ' ' + esc(note))),
  ];
}

// "+12%" / "-4%"
const percent = (factor) => {
  const n = Math.round((factor - 1) * 100);
  return (n > 0 ? '+' : '') + n + '%';
};

const PAGE = {
  title: 'Tactics',
  // NEXT confirms the plan and goes to the match
  nav: {
    back: ['Pick XI', 310],
    next: ['Match', confirmTactics],
    links: [['Table', 301]],
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' TACTICS')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const tactics = tacticsOf(save);
    const effect = tacticEffect(tactics);
    const done = prep(save).tactics;

    return [
      bigRow(fg('yellow', ' TACTICS')),
      ...GROUPS.flatMap((g) => [blank(), ...groupRows(g.key, g.title, tactics[g.key])]),
      blank(),
      row(fg('white', ' Your goals ') + fg('yellow', percent(effect.own)) +
        fg('white', '  theirs ') + fg('yellow', percent(effect.opp)) +
        fg('white', '  legs ') + fg(effect.tire > 0 ? 'red' : 'green', (effect.tire > 0 ? '-' : '+') + Math.abs(effect.tire))),
      row(done ? fg('green', ' ✓ Tactics confirmed') : fg('white', ' NEXT ▶ confirms these tactics')),
    ];
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) return;

    body.querySelectorAll('[data-group]').forEach((b) => b.addEventListener('click', () => {
      const { group, key } = b.dataset;
      if (group === 'formation') save.xi = reslot(save, key); // keep your players, new slots
      save.tactics = { ...tacticsOf(save), [group]: key };
      writeSave(save);
      body.innerHTML = PAGE.render().join('');
      PAGE.mount(body);
      body.querySelector(`[data-group="${group}"][data-key="${key}"]`)?.focus();
    }));

  },
};

export default PAGE;

function confirmTactics() {
  const save = loadSave();
  if (!save?.clubId) return;
  markPrep(save, 'tactics');
  writeSave(save);
  location.hash = 'p302';
}

