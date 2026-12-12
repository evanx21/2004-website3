// P301: the league tables. Subpage 1 is your division, subpage 2 the other
// one. 23 rows: the title band, the column headings, 20 clubs, the subpage
// arrows. Green numbers go up, red ones go down (game/divisions.js).

import { row, bigRow, fg, esc, link, blank, subpageNav } from '../teletext.js';
import { data, tierOf, divisionName, getClub } from '../data.js';
import { MOVE } from '../game/divisions.js';
import { loadSave } from '../save.js';
import { MATCHDAYS, table, seasonLabel } from '../game/season.js';
import { shownPlayed } from '../game/live.js';
import { openClub } from './p305.js';

// " 1 [badge] Real Madrid      10  1  1 +21  31" = 39 columns. Every club
// plays each round, so P (played) is in the title band, not on each row.
// The badge is a picture two columns wide (teletext.css .crest).
const crest = (id) => {
  const badge = getClub(id)?.badge;
  return `<span class="crest">${badge ? `<img src="${badge}/tiny" alt="" decoding="async">` : ''}</span>`;
};

function line(pos, r) {
  const gd = r.gf - r.ga;
  const numbers = ' ' +
    r.name.padEnd(15) + ' ' +
    String(r.w).padStart(2) + ' ' +
    String(r.d).padStart(2) + ' ' +
    String(r.l).padStart(2) + ' ' +
    (gd > 0 ? '+' + gd : String(gd)).padStart(3) + ' ' +
    String(r.pts).padStart(3);
  return { pos: ' ' + String(pos).padStart(2) + ' ', rest: esc(numbers) };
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
        const inner = fg(mine ? 'black' : mark || colour, pos) + crest(r.id) + fg(colour, rest);
        const button = `<button class="tt-btn club-line" data-club="${r.id}" aria-label="${esc(r.name)}, place ${i + 1}, ` +
          `${r.pts} points: open the club">${inner}</button>`;
        return row(button, mine ? 'yellow' : '');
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
