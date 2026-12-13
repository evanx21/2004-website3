// P301: the league tables. Subpage 1 is your division, subpage 2 the other
// one. 23 rows: the title band, the column headings, 20 clubs, the subpage
// arrows. Green numbers go up, red ones go down (game/divisions.js).

import { row, bigRow, fg, esc, link, blank, subpageNav } from '../teletext.js';
import { data, tierOf, divisionName } from '../data.js';
import { crest } from '../crest.js';
import { MOVE } from '../game/divisions.js';
import { loadSave } from '../save.js';
import { MATCHDAYS, table, seasonLabel } from '../game/season.js';
import { shownPlayed } from '../game/live.js';
import { openClub } from './p305.js';

// " 1 [badge] Real Madrid      10  1  1 +21  31" = 39 columns. Every club
// plays each round, so P (played) is in the title band, not on each row.
// The badge is a picture two columns wide (crest.js).

// ▲ / ▼ / · in column 3: how the club moved in the last round. Drawn in
// CSS (.move), so the arrow is a clean triangle in any font.
function moveMark(before, now) {
  if (before === undefined || before === now) return '<span class="move same" aria-hidden="true"></span>';
  return `<span class="move ${now < before ? 'up' : 'down'}" aria-hidden="true"></span>`;
}

function line(pos, r) {
  const gd = r.gf - r.ga;
  const numbers = ' ' +
    r.name.padEnd(15) + ' ' +
    String(r.w).padStart(2) + ' ' +
    String(r.d).padStart(2) + ' ' +
    String(r.l).padStart(2) + ' ' +
    (gd > 0 ? '+' + gd : String(gd)).padStart(3) + ' ' +
    String(r.pts).padStart(3);
  return { pos: ' ' + String(pos).padStart(2), rest: esc(numbers) };
}

// the two divisions: yours first, then the other one
function divisions(save) {
  const mine = { season: save.season, tier: tierOf(save.clubId) };
  if (!save.other) return [mine];
  return [mine, { season: save.other, tier: mine.tier === 2 ? 1 : 2 }];
}

// green numbers for the places that go up, red for the ones that go down
function zone(tier, pos, size) {
  if (tier === 2 && pos <= MOVE) return 'green';
  if (tier === 1 && data.second.length && pos > size - MOVE) return 'red';
  return null;
}

// { place: class } for the rows with a zone line under them
function zoneEdges(tier, size) {
  if (tier === 2) return { [MOVE]: 'zone-up' };
  if (data.second.length) return { [size - MOVE]: 'zone-down' };
  return {};
}

export default {
  title: 'League table',
  get nav() {
    return loadSave()?.clubId
      ? { back: ['Office', 100], links: [['Fixtures', 302]] }
      : { back: ['Index', 100], next: ['Start', 200] };
  },

  render(sub = 1) {
    const save = loadSave();
    if (!save) {
      return [
        bigRow(fg('yellow', ` ${data.competition.toUpperCase()}`)),
        blank(),
        row(fg('white', ' No season yet. Pick a club to start.')),
        blank(),
        link('CLUB SELECT', 200),
      ];
    }

    const all = divisions(save);
    const page = Math.min(Math.max(1, sub), all.length);
    const { season, tier } = all[page - 1];
    // the other division's round is played at kick-off: don't show it early
    const played = page === 1 ? shownPlayed(save.season) : Math.min(season.played, shownPlayed(save.season));
    const standings = table(season, played);
    // places a round ago, for the ▲ ▼ arrows
    const before = played > 1
      ? new Map(table(season, played - 1).map((r, i) => [r.id, i + 1]))
      : new Map();
    // a line under the last place that goes up, and above the first that goes down
    const lineAfter = played > 0 ? zoneEdges(tier, standings.length) : {};
    const when = played === 0 ? 'PRE-SEASON' : played === MATCHDAYS ? 'FINAL' : `AFTER ${played}/${MATCHDAYS}`;
    const name = divisionName(tier).toUpperCase();

    const rows = [
      row(fg('white', ` ${name} ${seasonLabel(season)}`.padEnd(39 - when.length) + when), 'blue'),
      row(fg('cyan', '       ' + 'CLUB'.padEnd(15) + '  W  D  L  GD PTS')),
      ...standings.map((r, i) => {
        const { pos, rest } = line(i + 1, r);
        const mine = r.id === save.clubId;
        const mark = played > 0 && zone(tier, i + 1, standings.length);
        // the leader gets a green number, like a title race graphic
        const colour = mine ? 'black' : i === 0 && played > 0 ? 'green' : 'white';
        const inner = fg(mine ? 'black' : mark || colour, pos) + moveMark(before.get(r.id), i + 1) + crest(r.id) + fg(colour, rest);
        const moved = before.has(r.id) && before.get(r.id) !== i + 1
          ? `, ${before.get(r.id) > i + 1 ? 'up' : 'down'} from ${before.get(r.id)}` : '';
        const button = `<button class="tt-btn club-line" data-club="${r.id}" aria-label="${esc(r.name)}, place ${i + 1}${moved}, ` +
          `${r.pts} points: open the club">${inner}</button>`;
        const cls = ['row', mine && 'bg-yellow mine', lineAfter[i + 1]].filter(Boolean).join(' ');
        return `<div class="${cls}">${button}</div>`;
      }),
    ];
    if (all.length > 1) rows.push(subpageNav(page, all.length));
    return rows;
  },

  // click a club for its squad and usual eleven (P305)
  mount(body) {
    body.querySelectorAll('[data-club]').forEach((b) => b.addEventListener('click', () => openClub(b.dataset.club)));
  },
};
