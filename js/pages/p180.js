// P180: the job centre. Who is looking for a head coach, how big a name each
// club wants, and your chance if you apply (game/jobs.js). Your reputation
// (game/reputation.js) is the number that matters.
// Apply when you are out of work or the season is over; in a job, the list
// is only to look at. Click a club to pick it, then APPLY. An offer can be
// taken: the new job starts next summer, with the new season.

import { row, bigRow, blank, fg, esc, meter, navChanged } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave, writeSave } from '../save.js';
import { MATCHDAYS } from '../game/season.js';
import { reputation, repWord, repLog } from '../game/reputation.js';
import { openings, needFor, chanceFor, canApply, apply } from '../game/jobs.js';
import { clearReplay } from '../game/live.js';
import { takeJob } from './p200.js';
import { nextDivisions } from '../game/divisions.js';

let picked = null;

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;
const fit = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

function situation(save) {
  if (save.sacked) return ['OUT OF WORK', ' Clubs look at your name. Apply below.'];
  if (save.season.played >= MATCHDAYS) return ['SEASON OVER', ' Stay for a new season, or move on.'];
  return ['IN A JOB', ' You can apply when the season ends.'];
}

// " ▶ Aston Villa       60  ▮▮▮▮▯▯▯ 45%"  and under it why the job is open
function openingRows(save, id, why, tried) {
  const club = getClub(id);
  const on = picked === id;
  const name = (on ? '▶ ' : '  ') + fit(club.name, 15).padEnd(15);
  const need = needFor(id);
  const right = tried === 'offer' ? fg('green', 'OFFER!')
    : tried === 'no' ? fg('red', 'NO THANKS')
      : meter(chanceFor(id), 'Chance', 'short') + fg('white', ` ${String(chanceFor(id)).padStart(2)}%`);
  const open = canApply(save) && !tried;
  return [
    row(' ' + btn(`data-pick="${id}"${open || tried === 'offer' ? '' : ' disabled'} aria-pressed="${on}"`,
      fg(on ? 'black' : tried ? 'white' : 'cyan', esc(name)), on ? 'bg-yellow' : '') +
      fg(need <= reputation() ? 'green' : 'yellow', String(need).padStart(4)) + '  ' + right),
    row(fg('white', '    ' + esc(fit(why, 35)))),
  ];
}

// three rows at the bottom: the pick and APPLY, an offer to take, or news
function answerRows(save, jobs) {
  if (!picked) {
    const last = repLog().slice(-1)[0];
    return [
      row(fg('cyan', ' WANTS') + fg('white', ' = the name a club asks for.')),
      row(fg('white', ' Beat the odds and win: your name grows.')),
      last ? row(fg('white', ` Last change: ${esc(last.why)} `) + fg(last.delta >= 0 ? 'green' : 'red', `${last.delta >= 0 ? '+' : ''}${Math.round(last.delta)}`)) : blank(),
    ];
  }
  const club = getClub(picked);
  if (jobs.tried[picked] === 'offer') {
    return [
      row(fg('green', esc(fit(` ${club.name} want you!`, 39)))),
      row(fg('white', ' The job starts next summer.')),
      row(' ' + btn('data-accept', fg('black', ' TAKE THE JOB ▶ '), 'bg-green') + '  ' +
        btn('data-cancel', fg('black', ' NOT YET '), 'bg-white')),
    ];
  }
  return [
    row(fg('yellow', esc(fit(` ${club.name}: chance ${chanceFor(picked)}%.`, 39)))),
    row(fg('white', ' One interview each. A no is final.')),
    row(' ' + btn('data-apply', fg('black', ' APPLY ▶ '), 'bg-green') + '  ' +
      btn('data-cancel', fg('black', ' CANCEL '), 'bg-white')),
  ];
}

const PAGE = {
  title: 'Job centre',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    return { back: ['Office', 100], links: [['Career', 150]] };
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [row(fg('white', ' JOB CENTRE'), 'blue'), blank(), row(fg('white', ' Pick your first club on page 200.'))];
    }
    const jobs = openings(save);
    writeSave(save); // the list is kept, so it stays the same
    const [title, line] = situation(save);
    const rep = reputation();

    return [
      row(fg('white', ' JOB CENTRE'.padEnd(30) + 'HEAD COACH'), 'blue'),
      blank(),
      bigRow(fg(save.sacked ? 'red' : 'yellow', ' ' + title)),
      row(fg('cyan', ' YOUR NAME ') + meter(rep, 'Reputation', 'short') + fg('white', ` ${String(rep).padStart(2)} `) + fg('yellow', repWord(rep))),
      row(fg('white', line)),
      blank(),
      row(fg('cyan', ' CLUB'.padEnd(18) + 'WANTS  CHANCE')),
      ...jobs.ids.flatMap((id) => openingRows(save, id, jobs.why[id], jobs.tried[id])),
      blank(),
      ...answerRows(save, jobs),
    ];
  },

  mount(body) {
    body.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.pick);
      picked = picked === id ? null : id;
      redraw(body, `[data-pick="${id}"]`);
    }));
    body.querySelector('[data-cancel]')?.addEventListener('click', () => {
      const id = picked;
      picked = null;
      redraw(body, `[data-pick="${id}"]`);
    });
    body.querySelector('[data-apply]')?.addEventListener('click', () => {
      const save = loadSave();
      if (!canApply(save)) return;
      const answer = apply(save, picked);
      writeSave(save);
      if (answer === 'no') picked = null;
      redraw(body, answer === 'offer' ? '[data-accept]' : '[data-pick]');
    });
    body.querySelector('[data-accept]')?.addEventListener('click', () => {
      const save = loadSave();
      if (save.jobs?.tried[picked] !== 'offer') return;
      const id = picked;
      picked = null;
      clearReplay();
      // the old season is played out, then promotion and relegation
      takeJob(id, save.season.number + 1, { moves: save.moves, divisions: nextDivisions(save) });
    });
  },
};

function redraw(body, focus) {
  body.innerHTML = PAGE.render().join('');
  PAGE.mount(body);
  navChanged();
  body.querySelector(focus)?.focus();
}

window.addEventListener('hashchange', () => { picked = null; });

export default PAGE;
