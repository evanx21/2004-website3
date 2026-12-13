// One-shot inserts on the seven pitch rows, between the score and the feed.
// The pixels are drawn locally, using the same grid on a phone and a TV.
import { getClub, tierOf, divisionName } from './data.js';
import { getReplay } from './game/live.js';
import { MATCHDAYS, seasonLabel, table } from './game/season.js';
import { loadSave } from './save.js';
import { esc } from './teletext.js';

const cup = `<svg class="prize-cup" viewBox="0 0 21 21" shape-rendering="crispEdges" aria-hidden="true">
  <path fill="#ffaf24" fill-rule="evenodd" d="M1 3h19v6h-2v2H3V9H1zM3 5v3h2v1h11V8h2V5z"/>
  <path fill="#dd7320" d="M5 2h11v8h-2v2h-2v4h3v3H6v-3h3v-4H7v-2H5z"/>
  <path fill="#ffda3e" d="M5 2h9v8h-2v2h-2v4H8v1h5v1H6v-2h3v-4H7v-2H5z"/>
  <path fill="#fff5b4" d="M4 1h13v2H4zM6 4h1v5H6zM1 1H0V0h1zM20 13h1v1h-1z"/>
  <path fill="#dd7320" d="M10 4h1v2h2v1h-1v2h-1V8h-1v1H9V7H8V6h2z"/>
  <path fill="#24224f" d="M5 17h11v2h1v2H4v-2h1z"/>
  <path fill="#ffda3e" d="M8 18h5v2H8zM2 12h1v3H2zM1 13h3v1H1zM18 0h1v1h-1z"/>
</svg>`;

// A permanent, non-animated memento on the final league review.
export const cupStamp = `<div class="season-cup" aria-hidden="true">${cup}</div>`;

// Five-bit rows for the lettering on a stadium's dot matrix display.
const letters = {
  A:[14,17,17,31,17,17,17], C:[15,16,16,16,16,16,15],
  G:[15,16,16,23,17,17,15], H:[17,17,17,31,17,17,17],
  I:[31,4,4,4,4,4,31], L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17], N:[17,25,25,21,19,19,17],
  O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30],
  T:[31,4,4,4,4,4,4], V:[17,17,17,17,17,10,4],
  Y:[17,17,10,4,4,4,4], '!':[4,4,4,4,4,0,4],
};

function headline(word) {
  const paths = ['', ''];
  [...word].forEach((letter, i) => {
    letters[letter].forEach((row, y) => {
      for (let x = 0; x < 5; x++) {
        if (row & (16 >> x)) paths[y < 3 ? 0 : 1] += `M${i * 6 + x} ${y}h1v1h-1z`;
      }
    });
  });
  const width = word.length * 6 - (word.endsWith('!') ? 3 : 1);
  return `<svg class="result-word" aria-hidden="true" viewBox="0 0 ${width} 7" shape-rendering="crispEdges">
    <title>${word}</title><path fill="#fffbe1" d="${paths[0]}"/><path fill="currentColor" d="${paths[1]}"/></svg>`;
}

// Deterministic confetti keeps the random number stream for play untouched.
const confetti = Array.from({length: 24}, (_, i) =>
  `<i style="left:${(i * 37) % 99}%;animation-delay:${i % 9 * 65}ms"></i>`).join('');

function show(view, kind, line, side = '') {
  const goal = kind === 'goal';
  const champions = kind === 'champions';
  const title = goal ? 'GOOOAL!' : champions ? 'CHAMPIONS' : 'VICTORY';
  view.querySelector('.match-moment')?.remove();
  const panel = document.createElement('div');
  panel.className = 'match-moment ' + kind;
  if (goal) panel.style.setProperty('--scoring-kit', `var(--${side})`);
  panel.innerHTML = `<div class="moment-type">${champions ? cup : ''}
      <div class="moment-copy">${headline(title)}<b>${esc(line)}</b></div>
    </div>${goal ? '' : confetti}`;
  view.append(panel);
  const status = document.querySelector('#status');
  if (status) status.textContent = title + ' ' + line;
  return panel;
}

function fullTime(view, replay) {
  const { score } = replay.match;
  const save = loadSave();
  if (!save || save.clubId !== replay[replay.side]) return;
  const season = save.season;
  // The title takes precedence, even if the final match ended in a draw.
  if (season.played === MATCHDAYS && table(season)[0]?.id === save.clubId) {
    show(view, 'champions', `${divisionName(tierOf(save.clubId))} · ${seasonLabel(season)}`);
  } else if (score[replay.side] > score[replay.side === 'home' ? 'away' : 'home']) {
    show(view, 'victory', `${getClub(replay.home).short} ${score.home}–${score.away} ${getClub(replay.away).short}`);
  }
}

export function setupMoments() {
  // The match object survives pause/resume, page changes and substitutions.
  // Only present newly played minutes, never a goal restored from a save.
  const seen = new WeakMap();
  document.addEventListener('ttfc:minute', () => {
    const replay = getReplay();
    if (!replay) return;
    const { match, done, paused, step, speed } = replay;
    const previous = seen.get(match);
    seen.set(match, match.t);
    if (paused || previous === match.t) return;
    const view = document.querySelector('#p302-live + .match-view');
    if (!view) return;
    if (done) {
      fullTime(view, replay);
      return;
    }
    if (previous !== match.t - 1) return;
    const goal = replay.events.find(e => e.t === step && e.type === 'goal');
    if (!goal) return;
    const team = getClub(replay[goal.side]);
    const panel = show(view, 'goal', `${team.short} · ${goal.player} ${goal.minute}'`, goal.side);
    // In fast mode the next tick arrives in 60ms, too soon to read a name.
    setTimeout(() => panel.remove(), speed === 'fast' ? 650 : 2300);
  });
}
