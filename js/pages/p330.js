// P330: tactics.
// Left: the four choices, each a ◀ ▶ stepper, then three bars for what the
// whole plan does (attack, defence, legs) and a note on the last choice.
// Right: your eleven on a pitch (lineup.js) in the formation, pushed up or
// dropped by the pressing, with arrows for the runs the mentality asks for.
// Bottom: what the scout says about the next opponent: ✓ if your plan hits
// their weak spot, ✗ if it plays into their hands (game/scout.js).

import { row, bigRow, blank, fg, esc, meter, navChanged } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { calendar, MATCH_DAY } from '../game/calendar.js';
import { knownWeather, matchWeather } from '../api/weather.js';
import { matchImpact, signedPercent } from '../game/weather.js';
import { tacticsOf, reslot, markPrep, prep, userEleven } from '../game/club.js';
import { FORMATIONS, INSTRUCTIONS, tacticEffect } from '../game/tactics.js';
import { STYLES, styleOf, matchup } from '../game/scout.js';
import { userFixture } from '../game/season.js';
import { getClub } from '../data.js';
import { shortName, shapeOf } from '../game/squad.js';
import { lineupPitch } from '../lineup.js';
import { familiarity, familiarEffect, known } from '../game/dressing.js';

const GROUPS = [
  { key: 'formation', title: 'FORMATION' },
  { key: 'mentality', title: 'MENTALITY' },
  { key: 'pressing', title: 'PRESSING' },
  { key: 'tempo', title: 'TEMPO' },
];

// how the choices look on the pitch
const SHIFT = { low: -3, normal: 0, high: 5 };              // metres the team moves up
const REACH = { defensive: 0.5, balanced: 1, attacking: 1.6 }; // length of the runs

let last = 'formation'; // the group changed last: its note shows

function options(group) {
  if (group === 'formation') {
    return Object.entries(FORMATIONS).map(([key, f]) => ({ key, label: key, note: f.note }));
  }
  return INSTRUCTIONS[group];
}

// " ◀ HIGH PRESS ▶": step back or on through the group's choices
function stepper(group, title, current) {
  const list = options(group);
  const i = Math.max(0, list.findIndex((o) => o.key === current));
  const label = list[i].label;
  const width = 10;
  const left = Math.floor((width - label.length) / 2);
  const shown = ' '.repeat(left) + label + ' '.repeat(width - label.length - left);
  const arrow = (step, char) => `<button class="tt-btn" data-group="${group}" data-step="${step}" ` +
    `aria-label="${title}: ${step > 0 ? 'next' : 'previous'}">${fg('cyan', char)}</button>`;
  return [
    row(fg('cyan', ' ' + title)),
    row(' ' + arrow(-1, '◀') + ' ' + `<span class="bg-yellow">${fg('black', esc(shown))}</span>` + ' ' + arrow(1, '▶')),
  ];
}

// "+12%" / "-4%"
const percent = (n) => (n > 0 ? '+' : '') + n + '%';

// four bars, 50 = no change: more goals for you, fewer for them, fresher
// legs, and how well the players know this shape (it counts in the first two)
function effectRows(effect, fam) {
  const shape = familiarEffect(fam);
  const own = Math.round((effect.own * shape.own - 1) * 100);
  const opp = Math.round((1 - effect.opp * shape.opp) * 100);
  const bar = (title, value, text, label) =>
    row(fg('cyan', ' ' + title.padEnd(8)) + meter(50 + value * 2.5, label, 'short') + fg('white', ' ' + text));
  return [
    bar('ATTACK', own, percent(own), 'Attack'),
    bar('DEFENCE', opp, percent(opp), 'Defence'),
    bar('LEGS', -effect.tire * 1.5, effect.tire > 0 ? `-${effect.tire}` : `+${-effect.tire}`, 'Fresh legs'),
    row(fg('cyan', ' KNOWN   ') + meter(fam, 'Formation known', 'short') +
      fg(fam >= 60 ? 'white' : 'red', ` ${fam}%${fam < 45 ? ' NEW' : ''}`)),
  ];
}

// the note for the last thing changed, in two rows of 20
function noteRows(tactics) {
  const note = options(last).find((o) => o.key === tactics[last])?.note ?? '';
  const words = note.split(' ');
  const lines = [''];
  for (const word of words) {
    const now = lines.at(-1);
    if (now && (now + ' ' + word).length > 20) lines.push(word);
    else lines[lines.length - 1] = now ? `${now} ${word}` : word;
  }
  return [0, 1].map((i) => (lines[i] ? row(fg('green', ' ' + esc(lines[i]))) : blank()));
}

const coachName = (id) => {
  const name = getClub(id)?.coach?.name;
  return name ? shortName(name).slice(0, 12) : 'Their coach';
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
    // " SCOUT MUN Pochettino · 4-2-3-1 PRESSING": their coach and his way
    row(fg('cyan', ' SCOUT ') + fg('magenta', getClub(opponent).short) +
      fg('white', ` ${coachName(opponent)} · ${shapeOf(opponent)} `) + fg('yellow', style.label)),
    row(verdict),
  ];
}

// Keep the weather multiplier separate from the formation's attack bar.
function weatherLink(weather, tactics) {
  if (!weather) return fg('cyan', 'Weather 400 ▶');
  const impact = matchImpact(weather, tactics);
  const text = `Weather xG ${signedPercent(impact.goals)} ▶`;
  return fg(impact.penalty ? 'yellow' : 'cyan', text);
}

const PAGE = {
  title: 'Tactics',
  get nav() {
    const save = loadSave();
    const saturday = save?.clubId && calendar(save).day === MATCH_DAY;
    return {
      back: ['Pick XI', 310],
      next: [saturday ? 'Match' : 'This week', confirmTactics],
      links: saturday ? [['Table', 301]] : [['Table', 301], ['Preview', 302]],
    };
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' TACTICS')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const tactics = tacticsOf(save);
    const done = prep(save).tactics;

    return [
      bigRow(fg('yellow', ' TACTICS')),
      ...GROUPS.flatMap((g) => [...stepper(g.key, g.title, tactics[g.key]), blank()]),
      ...effectRows(tacticEffect(tactics), familiarity(save, tactics.formation)),
      ...noteRows(tactics),
      ...scoutRows(save, tactics),
      row((done ? fg('green', ' ✓ Plan confirmed   ') : fg('white', ' NEXT ▶ to confirm  ')) +
        `<a class="tt-link" data-tactic-weather href="#p400">${weatherLink(knownWeather(save), tactics)}</a>`),
    ];
  },

  mount(body) {
    const save = loadSave();
    if (!save?.clubId) return;
    const tactics = tacticsOf(save);
    const weather = body.querySelector('[data-tactic-weather]');
    if (weather && !knownWeather(save)) matchWeather(save).then(w => {
      if (weather.isConnected) weather.innerHTML = weatherLink(w, tactics);
    });

    // the plan on a pitch, right of the choices
    const box = document.createElement('div');
    box.className = 'sheet-pitch tactics-pitch';
    box.innerHTML = lineupPitch(userEleven(save), tactics.formation, {
      shift: SHIFT[tactics.pressing] ?? 0,
      reach: REACH[tactics.mentality] ?? 1,
      line: true,
    });
    body.append(box);
    // a face takes you to the team sheet
    box.querySelectorAll('[data-slot]').forEach((g) => g.addEventListener('click', () => { location.hash = 'p310'; }));

    body.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
      const { group, step } = b.dataset;
      const list = options(group);
      const i = list.findIndex((o) => o.key === tacticsOf(save)[group]);
      const key = list[(i + Number(step) + list.length) % list.length].key;
      known(save); // the shape they know is the one before this change
      if (group === 'formation') save.xi = reslot(save, key); // keep your players, new slots
      save.tactics = { ...tacticsOf(save), [group]: key };
      last = group;
      writeSave(save);
      body.innerHTML = PAGE.render().join('');
      PAGE.mount(body);
      navChanged();
      body.querySelector(`[data-group="${group}"][data-step="${step}"]`)?.focus();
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
