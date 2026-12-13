// P150: your career. Every finished season and every sacking, newest first
// (game/career.js), and one long-term goal: win the title with as many of
// the 20 clubs as you can.

import { row, bigRow, blank, fg, esc, meter } from '../teletext.js';
import { getClub, allClubIds } from '../data.js';
import { loadSave } from '../save.js';
import { managerHeader } from '../manager.js';
import { loadCareer, careerSummary } from '../game/career.js';
import { ordinal, seasonLabel } from '../game/season.js';
import { reputation, repWord } from '../game/reputation.js';

const SHOWN = 12;

// " 26/27  ARS   1st  28  top 3    ★ TITLE"
function entryRow(e) {
  const short = getClub(e.clubId)?.short ?? '???';
  const season = e.season.replace(/^\d\d/, '');
  const mark = e.movedTo ? fg('cyan', '→ ' + getClub(e.movedTo).short)
    : e.sacked ? fg('red', 'SACKED')
    : e.place === 1 && e.tier === 2 ? fg('green', '★ 2ND DIV')
    : e.place === 1 ? fg('yellow', '★ TITLE')
      : e.met ? fg('green', '✓') : fg('red', '✗');
  return row(' ' + fg('white', season) + '  ' + fg('cyan', short) + '  ' +
    fg('white', ordinal(e.place).padStart(4) + String(e.pts).padStart(4)) + '  ' +
    fg('yellow', esc(e.targetShort.padEnd(9))) + mark);
}

export default {
  title: 'Career',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200], links: [['Help', 101]] };
    return { back: ['Office', 100], links: [['Table', 301], ['Help', 101]] };
  },

  render() {
    const list = loadCareer();
    const sum = careerSummary(list);
    const save = loadSave();
    const now = save?.clubId && !save.sacked
      ? row(fg('green', ` Now: ${getClub(save.clubId).short}, ${seasonLabel(save.season)}, MD ${save.season.played}`))
      : row(fg('green', ' Now: out of work. Find a job on 180.'));

    const rows = [
      managerHeader('CAREER RECORD'),
      row(' <button class="tt-btn fg-yellow" type="button" data-cabinet>★ TROPHY CABINET ▶</button>'),
      bigRow(fg('yellow', ` ${sum.titles} TITLE${sum.titles === 1 ? '' : 'S'}`) +
        fg('white', ` · ${sum.seasons} SEASON${sum.seasons === 1 ? '' : 'S'}`)),
      row(fg('white', ` Targets met ${sum.targetsMet} · Sacked ${sum.sackings}`)),
      row(fg('cyan', ` Champions with ${sum.titleClubs} of ${allClubIds().length} clubs.`)),
      row(fg('cyan', ' REPUTATION ') + meter(reputation(), 'Reputation', 'short') +
        fg('white', ` ${String(reputation()).padStart(2)} `) + fg('yellow', repWord())),
    ];

    if (!list.length) {
      return [
        ...rows,
        row(fg('white', ' No finished seasons yet.')),
        row(fg('white', ' Finish one (or get the sack) and')),
        row(fg('white', ' it is written here for good.')),
        blank(),
        now,
      ];
    }

    const shown = [...list].reverse().slice(0, SHOWN);
    return [
      ...rows,
      row(fg('cyan', ' YEAR   CLUB  POS PTS  TARGET')),
      ...shown.map(entryRow),
      ...Array(SHOWN - shown.length).fill(blank()),
      list.length > SHOWN ? row(fg('white', ` ...and ${list.length - SHOWN} older`)) : blank(),
      now,
    ];
  },
};
