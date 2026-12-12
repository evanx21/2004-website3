// P330: tactics. Four choices, each a row of buttons; the one in use is
// highlighted. The bottom lines sum up what the whole plan does, and what
// the scout says about the next opponent: ✓ if your plan hits their weak
// spot, ✗ if it plays into their hands (game/scout.js).

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { calendar, MATCH_DAY } from '../game/calendar.js';
import { tacticsOf, reslot, markPrep, prep } from '../game/club.js';
import { FORMATIONS, INSTRUCTIONS, tacticEffect } from '../game/tactics.js';
import { STYLES, styleOf, matchup } from '../game/scout.js';
import { userFixture } from '../game/season.js';
import { getClub } from '../data.js';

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

// two rows: the opponent's style, then how your plan fares against it
function scoutRows(save, tactics) {
  const fixture = !save.sacked && userFixture(save.season, save.clubId);
  if (!fixture) return [blank(), blank()];
  const opponent = fixture.home === save.clubId ? fixture.away : fixture.home;
  const key = styleOf(opponent);
  const style = STYLES[key];
  if (!style) return [blank(), blank()];
  const { result } = matchup(tactics, key);
  const verdict =
    result === 'hit' ? fg('green', ` ✓ Weak spot hit: ${style.counter.name}.`) :
    result === 'miss' ? fg('red', ` ✗ ${style.feeds.name} suits them. Change it!`) :
    fg('yellow', ' TIP ') + fg('white', style.tip);
  return [
    row(fg('cyan', ' SCOUT ') + fg('magenta', getClub(opponent).short) + fg('white', ': ' + style.blurb)),
    row(verdict),
  ];
}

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
      ...scoutRows(save, tactics),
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
  // the match is on Saturday: until then, back to the week
  location.hash = calendar(save).day === MATCH_DAY ? 'p302' : 'p110';
}

