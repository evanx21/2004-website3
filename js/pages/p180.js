// P180: clubs can approach a manager who's still in a job. Applications
// for other vacancies open only after dismissal or the end of the season.

import { row, bigRow, blank, fg, esc, meter, navChanged, teletextColour } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave, writeSave, showTitle } from '../save.js';
import { managerHeader } from '../manager.js';
import { MATCHDAYS, table, ordinal, seasonLabel } from '../game/season.js';
import { reputation, repWord, repLog } from '../game/reputation.js';
import { openings, needFor, chanceFor, canApply, apply, acceptJob, seasonForClub,
  activeApproach, declineApproach, recordMove } from '../game/jobs.js';
import { clearReplay } from '../game/live.js';

let picked = null;

const btn = (attrs, html, cls = '') => `<button class="tt-btn ${cls}" ${attrs}>${html}</button>`;
const fit = (text, max) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

function situation(save) {
  if (activeApproach(save)) return ['JOB OFFER', ' Your recent form caught their eye.'];
  if (save.sacked && save.season.played < MATCHDAYS) {
    return ['OUT OF WORK', ` ${seasonLabel(save.season)} · Take over for matchday ${save.season.played + 1}`];
  }
  if (save.sacked) return ['OUT OF WORK', ' Choose a vacancy to apply.'];
  if (save.season.played >= MATCHDAYS) return ['SEASON OVER', ' Stay for a new season, or move on.'];
  return ['IN A JOB', ' A strong run can bring a job offer.'];
}

function clubRecord(save, club) {
  if (save.season.played >= MATCHDAYS) return null;
  const season = seasonForClub(save, club.id);
  if (!season) return null;
  const rows = table(season);
  const place = rows.findIndex(r => r.id === club.id) + 1;
  const { pts, w, d, l } = rows[place - 1];
  const league = club.tier === 2 ? '2nd Div' : 'Super';
  return row(fg('cyan', ` ${league} · ${ordinal(place)} · ${pts} pts · ${w}W ${d}D ${l}L`));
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
  const approach = activeApproach(save);
  if (approach) {
    const club = getClub(approach.clubId);
    const reviewing = picked === club.id;
    const choice = reviewing
      ? btn('data-accept', fg('black', ' ACCEPT ▶ '), 'bg-green') + '  ' +
        btn('data-decline', fg('black', ' DECLINE '), 'bg-red') + '  ' +
        btn('data-later', fg('black', ' LATER '), 'bg-white')
      : btn('data-review', fg('black', ' REVIEW OFFER ▶ '), 'bg-green') + '  ' +
        btn('data-later', fg('black', ' LATER '), 'bg-white');
    return [
      row(fg('yellow', reviewing
        ? ` Leave ${getClub(save.clubId).short} for ${club.short} this week?`
        : esc(fit(` ${club.name} want you!`, 39)))),
      clubRecord(save, club),
      row(' ' + choice),
    ];
  }
  if (!picked) {
    const last = repLog().slice(-1)[0];
    return [
      row(fg('cyan', ' REP') + fg('white', ' is the club’s preferred reputation.')),
      row(fg('white', canApply(save) ? ' Select a club to see its record.' : ' Applications open at season end.')),
      last ? row(fg('white', ` Last change: ${esc(last.why)} `) + fg(last.delta >= 0 ? 'green' : 'red', `${last.delta >= 0 ? '+' : ''}${Math.round(last.delta)}`)) : blank(),
    ];
  }
  const club = getClub(picked);
  const record = clubRecord(save, club);
  if (jobs.tried[picked] === 'offer') {
    return [
      row(fg('green', esc(fit(` ${club.name} want you!`, 39)))),
      record ?? row(fg('white', ' The job starts next summer.')),
      row(' ' + btn('data-accept', fg('black', ' TAKE THE JOB ▶ '), 'bg-green') + '  ' +
        btn('data-cancel', fg('black', ' NOT YET '), 'bg-white')),
    ];
  }
  return [
    row(fg('yellow', esc(fit(` ${club.name}: chance ${chanceFor(picked)}%.`, 39)))),
    record ?? row(fg('white', ' One interview each. A no is final.')),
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
    const offer = activeApproach(save);
    if (!jobs.ids.includes(picked) || (!canApply(save) && picked !== offer?.clubId)) picked = null;
    writeSave(save); // the list is kept, so it stays the same
    const [title, line] = situation(save);
    const rep = reputation();

    return [
      managerHeader('JOB CENTRE'),
      blank(),
      bigRow(fg(save.sacked ? 'red' : offer ? 'green' : 'yellow', ' ' + title)),
      row(fg('cyan', ' REPUTATION ') + meter(rep, 'Reputation', 'short') + fg('white', ` ${String(rep).padStart(2)} `) + fg('yellow', repWord(rep))),
      row(fg('white', line)),
      blank(),
      row(fg('cyan', ' CLUB'.padEnd(19) + 'REP  CHANCE')),
      ...jobs.ids.flatMap((id) => openingRows(save, id, jobs.why[id], jobs.tried[id])),
      blank(),
      ...answerRows(save, jobs),
    ];
  },

  mount(body) {
    body.querySelector('[data-review]')?.addEventListener('click', () => {
      picked = activeApproach(loadSave())?.clubId ?? null;
      redraw(body, '[data-accept]');
    });
    body.querySelector('[data-decline]')?.addEventListener('click', () => {
      const save = loadSave();
      if (!declineApproach(save, picked) || !writeSave(save)) return;
      picked = null;
      redraw(body, '[data-edit-coach]');
    });
    body.querySelector('[data-later]')?.addEventListener('click', () => {
      picked = null;
      location.hash = 'p100';
    });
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
      const colour = teletextColour(getClub(picked).colours[0]);
      const next = acceptJob(save, picked, colour);
      if (!next || !writeSave(next)) return;
      recordMove(save, picked);
      picked = null;
      clearReplay();
      showTitle(false);
      location.hash = 'p100';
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
