// P301: the Super League table. Exactly 23 rows:
// a double-height title (2), the column headings (1) and 20 clubs.

import { row, bigRow, fg, esc, link, blank } from '../teletext.js';
import { data } from '../data.js';
import { loadSave } from '../save.js';
import { MATCHDAYS, table, seasonLabel } from '../game/season.js';
import { shownPlayed } from '../game/live.js';

// " 1 Real Madrid      12 10  1  1 +21  31" = 39 characters
function line(pos, r) {
  const gd = r.gf - r.ga;
  return ' ' +
    String(pos).padStart(2) + ' ' +
    r.name.padEnd(15) + ' ' +
    String(r.p).padStart(2) + ' ' +
    String(r.w).padStart(2) + ' ' +
    String(r.d).padStart(2) + ' ' +
    String(r.l).padStart(2) + ' ' +
    (gd > 0 ? '+' + gd : String(gd)).padStart(3) + ' ' +
    String(r.pts).padStart(3);
}

export default {
  title: 'League table',
  get nav() {
    return loadSave()?.clubId
      ? { back: ['Office', 100], links: [['Fixtures', 302]] }
      : { back: ['Index', 100], next: ['Start', 200] };
  },

  render() {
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

    const played = shownPlayed(save.season);
    const standings = table(save.season, played);
    const when = played === 0 ? 'PRE-SEASON' : played === MATCHDAYS ? 'FINAL' : `AFTER ${played}/${MATCHDAYS}`;

    return [
      bigRow(fg('yellow', ` SUPER LEAGUE ${seasonLabel(save.season)}`) + fg('cyan', ` ${when}`)),
      row(fg('cyan', '    ' + 'CLUB'.padEnd(15) + '  P  W  D  L  GD PTS')),
      ...standings.map((r, i) => {
        const text = esc(line(i + 1, r));
        if (r.id === save.clubId) return row(fg('black', text), 'yellow');
        // the leader gets a green number, like a title race graphic
        return row(fg(i === 0 && played > 0 ? 'green' : 'white', text));
      }),
    ];
  },
};
