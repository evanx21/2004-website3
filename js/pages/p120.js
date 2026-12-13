// P120: this week's news. One story before every matchday, two answers,
// and each answer costs something (game/events.js). Once you've answered,
// the choice is locked and the outcome shows underneath.

import { row, bigRow, blank, fg, esc, meter } from '../teletext.js';
import { loadSave, writeSave } from '../save.js';
import { MATCHDAYS } from '../game/season.js';
import { thisWeek, story, choose } from '../game/events.js';
import { confidence, morale, moraleWord } from '../game/board.js';
import { getSquad } from '../data.js';
import { showFeature } from '../wings.js';
import { offerAlert } from '../manager.js';

// split text into rows of at most `width` characters
function wrap(text, width = 38) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && (line + ' ' + word).length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const pad = (rows, n) => [...rows, ...Array(Math.max(0, n - rows.length)).fill(blank())];

function option(week, o, i) {
  const picked = week.choice === i;
  const locked = week.choice !== null;
  const cls = picked ? 'bg-yellow' : '';
  const colour = picked ? 'black' : locked ? 'white' : 'cyan';
  return [
    row(' ' + `<button class="tt-btn ${cls}" data-choice="${i}"${locked && !picked ? ' disabled' : ''}` +
      ` aria-pressed="${picked}">${fg(colour, (picked ? '✓ ' : '▶ ') + esc(o.label))}</button>`),
    row(fg(locked && !picked ? 'white' : 'green', '   ' + esc(o.hint))),
  ];
}

function quiet(save) {
  const text = save?.sacked ? 'You no longer have a club.'
    : save?.live ? 'The match has started. Good luck!'
      : 'The season is over. Nothing to report.';
  return [row(fg('white', ' ' + text))];
}

const PAGE = {
  title: 'News',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], next: ['Start', 200] };
    if (save.sacked) return { back: ['Office', 100], next: ['New job', 180], links: [['Career', 150]] };
    return { back: ['Office', 100], next: ['This week', 110], links: [['Rumours', 121]] };
  },

  render() {
    const save = loadSave();
    if (!save?.clubId) {
      return [bigRow(fg('yellow', ' THIS WEEK')), blank(), row(fg('white', ' Pick a club first on page 200.'))];
    }
    const before = save.week;
    const week = thisWeek(save);
    if (save.week !== before) writeSave(save);
    const md = Math.min(save.season.played + 1, MATCHDAYS);
    const header = row(fg('white', ' NEWS'.padEnd(26) + `MATCHDAY ${String(md).padStart(2)}`), 'blue');
    if (!week) return [header, blank(), ...quiet(save)];

    const news = story(save, week);
    const c = confidence(save);
    const m = morale(save);
    const title = news.title.length <= 38 ? bigRow(fg('yellow', ' ' + esc(news.title)))
      : row(fg('yellow', ' ' + esc(news.title.slice(0, 38))));

    return [
      header,
      offerAlert(save),
      title,
      blank(),
      ...pad(wrap(news.text).map((l) => row(fg('white', ' ' + esc(l)))), 3),
      blank(),
      ...option(week, news.options[0], 0),
      blank(),
      ...option(week, news.options[1], 1),
      blank(),
      ...pad(week.outcome ? wrap(week.outcome).map((l) => row(fg('yellow', ' ' + esc(l)))) : [], 2),
      blank(),
      row(fg('cyan', ' BOARD  ') + meter(c, 'Board confidence') + fg('white', ` ${String(c).padStart(3)}%`)),
      row(fg('cyan', ' MORALE ') + meter(m, 'Morale') + fg('white', ` ${String(m).padStart(3)}%  ${moraleWord(m)}`)),
      blank(),
      row(week.choice === null ? fg('white', ' Pick an answer. It cannot be undone.')
        : fg('green', ' NEXT ▶ goes back to this week.')),
    ];
  },

  mount(body) {
    // a story about one player puts his card beside the screen
    const save = loadSave();
    const name = save?.week?.player;
    if (name) {
      const club = getSquad(save.clubId).some((p) => p.name === name) ? save.clubId : save.week.buyer;
      showFeature({ player: name, club });
    }
    body.querySelectorAll('[data-choice]:not([disabled])').forEach((b) => b.addEventListener('click', () => {
      const save = loadSave();
      if (!save) return;
      choose(save, Number(b.dataset.choice));
      writeSave(save);
      body.innerHTML = PAGE.render().join('');
      PAGE.mount(body);
      body.querySelector('[aria-pressed="true"]')?.focus();
    }));
  },
};

export default PAGE;
