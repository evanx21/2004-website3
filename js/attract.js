// The title screen's "attract mode": one attacking move, played on the P302
// pitch over and over and finished with a goal, like an arcade machine
// waiting for someone to put a coin in.

import { matchView, updateMatchView } from './pitch.js';

const TICK = 650; // ms per step
const FORMATIONS = { home: '4-3-3', away: '4-4-2' };

// where the ball goes: x along the pitch (home attacks to the right), y across
const MOVE = [
  { x: 0.5, y: 0.5, side: null },
  { x: 0.4, y: 0.52, side: 'home' },
  { x: 0.36, y: 0.2, side: 'home' },
  { x: 0.52, y: 0.12, side: 'home' },
  { x: 0.6, y: 0.42, side: 'home' },
  { x: 0.72, y: 0.82, side: 'home' },
  { x: 0.85, y: 0.74, side: 'home' },
  { x: 0.88, y: 0.46, side: 'home' },
  { x: 0.99, y: 0.53, side: 'home', goal: true },
  { x: 0.99, y: 0.53, side: 'home', goal: true },
  { x: 0.99, y: 0.53, side: 'home', goal: true },
  { x: 0.99, y: 0.53, side: 'home', goal: true },
];

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function state(step, scorer) {
  const ball = MOVE[step % MOVE.length];
  return {
    ball,
    step,
    tick: TICK,
    formations: FORMATIONS,
    goal: ball.goal ? { name: scorer, minute: "90'", side: 'home' } : null,
  };
}

// The picture, drawn over 7 empty rows under the logo (see .match-view.attract)
export function attractView(homeColour, awayColour) {
  return matchView(state(0, ''), homeColour, awayColour)
    .replace('class="match-view"', 'class="match-view attract"');
}

// Play the move on a loop until the page changes. scorer: who scores it.
export function startAttract(view, scorer) {
  if (!view || reduceMotion.matches) return;
  let step = 0;
  const tick = () => {
    if (!view.isConnected) return; // the page has changed: stop
    if (view.closest('.screen.off') || document.hidden) { setTimeout(tick,TICK); return; }
    step += 1;
    const next = state(step, scorer);
    updateMatchView(view, next);
    const goals = view.parentElement.querySelector('.goals');
    const tally = next.goal ? '1' : '0';
    if (goals && goals.textContent !== tally) goals.textContent = tally;
    setTimeout(tick, TICK);
  };
  setTimeout(tick, TICK);
}
