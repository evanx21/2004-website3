// One-shot inserts on the seven pitch rows, between the score and the feed.
// The pixels are drawn locally, using the same grid on a phone and a TV.
import { getClub, tierOf, divisionName } from './data.js';
import { getReplay } from './game/live.js';
import { shortName } from './game/squad.js';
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
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31],
  F:[31,16,16,30,16,16,16], W:[17,17,17,21,21,21,10],
  G:[15,16,16,23,17,17,15], H:[17,17,17,31,17,17,17],
  I:[31,4,4,4,4,4,31], L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17], N:[17,25,25,21,19,19,17],
  O:[14,17,17,17,17,17,14], P:[30,17,17,30,16,16,16],
  R:[30,17,17,30,20,18,17], S:[15,16,16,14,1,1,30],
  T:[31,4,4,4,4,4,4], V:[17,17,17,17,17,10,4],
  Y:[17,17,10,4,4,4,4], '!':[4,4,4,4,4,0,4],
  '↑':[4,14,31,4,4,4,4], '↓':[4,4,4,4,31,14,4],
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

function show(view, { kind, html, announcement, side }) {
  view.querySelector('.match-moment')?.remove();
  const panel = document.createElement('div');
  panel.className = 'match-moment ' + kind;
  if (side) panel.style.setProperty('--scoring-kit', `var(--${side})`);
  panel.innerHTML = html;
  view.append(panel);
  const status = document.querySelector('#status');
  if (status) status.textContent = announcement;
  return panel;
}

function scoreline({ match: { score }, home, away }) {
  return `${getClub(home).short} ${score.home}–${score.away} ${getClub(away).short}`;
}

function fullTime(view, replay) {
  const { score } = replay.match;
  const save = loadSave();
  if (!save || save.clubId !== replay[replay.side]) return;
  const season = save.season;
  // The title takes precedence, even if the final match ended in a draw.
  const champions = season.played === MATCHDAYS && table(season)[0]?.id === save.clubId;
  const margin = score[replay.side] - score[replay.side === 'home' ? 'away' : 'home'];
  const kind = champions ? 'champions' : margin > 0 ? 'victory' : margin < 0 ? 'defeat' : 'draw';
  const title = kind.toUpperCase();
  const line = champions ? `${divisionName(tierOf(save.clubId))} · ${seasonLabel(season)}` : scoreline(replay);
  show(view, {
    kind, announcement: title + ' ' + line,
    html: `<div class="moment-type">${champions ? cup : ''}
      <div class="moment-copy">${headline(title)}<b>${esc(line)}</b></div>
    </div>${champions || margin > 0 ? confetti : ''}`,
  });
}

function goalCard(replay, goal) {
  const { side, minute } = goal;
  const { score, sides } = replay.match;
  const scorer = sides[side].scorers.at(-1);
  const name = scorer?.name ?? goal.player;
  const assist = scorer?.assist ? 'Assist · ' + shortName(scorer.assist) : '';
  const number = team => `<b class="${side === team ? 'just-scored' : ''}">${score[team]}</b>`;
  return {
    kind: 'goal', side,
    announcement: `Goal! ${name} ${minute}′. ${scoreline(replay)}. ${assist}`,
    html: `<div class="goal-display">
      ${headline('GOAL!')}
      <div class="moment-score">
        <span>${esc(getClub(replay.home).short)}</span>${number('home')}–${number('away')}<span>${esc(getClub(replay.away).short)}</span>
      </div>
      <div class="goal-scorer"><b>${esc(minute)}′</b><span>${esc(name)}</span></div>
      ${assist ? `<div class="goal-assist">${esc(assist)}</div>` : ''}
    </div>`,
  };
}

function subCard(replay, changes) {
  const { side, minute } = changes[0];
  const club = getClub(replay[side]).short;
  const time = minute === 'HT' ? 'HT' : minute + '′';
  const title = changes.length > 1 ? 'Substitutions' : changes[0].type === 'injury' ? 'Injury sub' : 'Substitution';
  const column = (key, label) => `<div class="sub-${key}">
    ${headline(label)}
    ${changes.map(c => `<span>${esc(shortName(c[key]))}</span>`).join('')}
  </div>`;
  return {
    kind: 'sub', side,
    announcement: `${club} ${title} ${time}. ` + changes.map(c => `${c.off} off, ${c.on} on.`).join(' '),
    html: `<div class="sub-board${changes.length > 2 ? ' compact' : ''}">
      <div class="sub-heading"><b>${esc(club)}</b>${title}<b>${esc(time)}</b></div>
      ${column('off', '↓OFF')}${column('on', '↑ON')}
    </div>`,
  };
}

export function setupMoments() {
  // The clock doesn't tick while the manager makes changes. Track the length
  // of the event log instead, starting after any events restored from a save.
  const seen = new WeakMap();
  let timer, active;
  const pending = [];
  function clear() {
    clearTimeout(timer);
    active?.remove();
    active = null;
    pending.length = 0;
  }
  function present() {
    const next = pending.shift();
    if (!next?.view.isConnected) return clear();
    active = show(next.view, next.card);
    timer = setTimeout(present, next.duration);
  }
  document.addEventListener('ttfc:page', () => {
    clear();
    if (!document.querySelector('#p302-live')) return;
    const replay = getReplay();
    if (replay && !seen.has(replay.match)) seen.set(replay.match, replay.events.length);
    const view = document.querySelector('#p302-live + .match-view');
    if (replay?.done && view) fullTime(view, replay);
  });
  document.addEventListener('ttfc:minute', () => {
    const replay = getReplay();
    if (!replay || replay.paused) return clear();
    const { match, done, events, speed } = replay;
    const previous = seen.get(match);
    seen.set(match, events.length);
    const view = document.querySelector('#p302-live + .match-view');
    if (!view) return clear();
    if (done) {
      clear();
      fullTime(view, replay);
      return;
    }
    if (previous == null || previous === events.length) return;
    const fresh = events.slice(previous);
    const fast = speed === 'fast';
    // Keep a goal in sync with the score. Consecutive changes share a board
    // by club, and cannot interrupt a goal in the same minute.
    const goal = fresh.find(e => e.type === 'goal');
    if (goal) {
      clear();
      pending.push({ view, card: goalCard(replay, goal), duration: fast ? 1200 : 2300 });
    }
    for (const side of ['home', 'away']) {
      const changes = fresh.filter(e => e.side === side && e.off && e.on);
      if (!changes.length) continue;
      const duration = (fast ? 1150 : 1950) + (changes.length - 1) * 400;
      pending.push({ view, card: subCard(replay, changes), duration });
    }
    if (!active && pending.length) present();
  });
}
