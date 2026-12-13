// The match picture on P302: a pitch drawn in SVG, tilted back in 3D like a
// TV camera angle, with both teams as coloured dots and the ball.
// It sits on top of 7 empty rows of the page (like the badge on P200), so the
// 40-column text grid around it is unchanged.
//
// Coordinates are in metres: the pitch is 105 x 68, home attacks to the right.

import { slotsFor } from './game/tactics.js';

const LENGTH = 105;
const WIDTH = 68;

// Each side's formation comes from game/tactics.js: 11 slots with a kick-off
// spot (x, y) and a push forward/back when attacking/defending.

// How far up the pitch each unit stands, given the ball's distance from the
// team's own goal (bx, metres). With the ball, the team pushes up and the
// forwards run beyond it; without it, they drop into a compact block between
// the ball and their goal. [offset from the ball, nearest to own goal, furthest]
const LINES = {
  att: { DF: [-24, 16, 62], MF: [-8, 28, 80], FW: [10, 42, 95] },
  def: { DF: [-14, 8, 44], MF: [-4, 18, 58], FW: [6, 28, 70] },
};

// Where all 22 players and the ball are at one step of the replay.
// ball = { x, y, side } with x, y from 0 to 1 and side = who has it.
export function positions(ball, step, formations = {}, squads) {
  const bx = ball.x * LENGTH;
  const by = ball.y * WIDTH;

  const team = (side) => {
    const mirrored = side === 'away';
    // work in the team's own frame: its goal at x = 0, attacking to the right
    const ownBx = mirrored ? LENGTH - bx : bx;
    const phase = ball.side == null ? null : ball.side === side ? 'att' : 'def';

    const squad = squads?.[side];
    const spots = slotsFor(formations[side]).map((p, i) => {
      if (squad?.sentOff.includes(squad.eleven[i]?.name)) return null;
      let x;
      let y;
      if (!phase) {
        // kick-off: everyone in their own half, on their formation spot
        x = p.x;
        y = p.y;
      } else if (p.pos === 'GK') {
        x = phase === 'att' ? clamp(5 + (ownBx - 30) * 0.15, 4, 16) : clamp(3 + ownBx * 0.06, 2.5, 8);
        y = 34 + (by - 34) * 0.15;
      } else {
        const [offset, low, high] = LINES[phase][p.pos];
        x = clamp(ownBx + offset, low, high) + p.push[phase];
        // spread wide when attacking, squeeze towards the ball when defending
        y = phase === 'att'
          ? 34 + (p.y - 34) * 1.1 + (by - 34) * 0.15
          : 34 + (p.y - 34) * 0.75 + (by - 34) * 0.35;
      }
      const wobble = (k) => (phase ? Math.sin(step * 1.7 + i * 3.1 + k) : 0);
      return [
        clamp(x + wobble(mirrored ? 2 : 0), 1, LENGTH - 1),
        clamp(y + wobble(mirrored ? 5 : 3), 1, WIDTH - 1),
      ];
    });

    return mirrored ? spots.map(spot => spot && [LENGTH - spot[0], spot[1]]) : spots;
  };

  const home = team('home');
  const away = team('away');

  if (ball.side) {
    const attackers = ball.side === 'home' ? home : away;
    const defenders = ball.side === 'home' ? away : home;
    const ahead = ball.side === 'home' ? 1 : -1; // direction of attack

    // offside: no attacker gets beyond the last defender, unless the ball is
    // already there. (Measured along the attack, so it works for both sides.)
    const forward = (x) => x * ahead;
    const lastDefender = Math.max(...defenders.slice(1).filter(Boolean).map(([x]) => forward(x)));
    const limit = Math.max(lastDefender - 0.5, forward(bx));
    attackers.forEach((spot, i) => {
      if (spot && forward(spot[0]) > limit) attackers[i] = [limit * ahead, spot[1]];
    });

    // someone is on the ball, and the nearest opponent closes them down
    const onPitch = (x) => clamp(x, 1, LENGTH - 1);
    attackers[nearest(attackers, bx, by)] = [onPitch(bx - 1.8 * ahead), by + 0.6];
    defenders[nearest(defenders, bx, by)] = [onPitch(bx + 2.6 * ahead), by - 1.2];
  }

  return { home, away, ball: [bx, by] };
}

// the outfield player (not the keeper, index 0) closest to a point
function nearest(spots, x, y) {
  let best = 0;
  for (let i = 1; i < spots.length; i++) {
    if (!spots[i]) continue;
    const d = (s) => (s[0] - x) ** 2 + (s[1] - y) ** 2;
    if (!best || d(spots[i]) < d(spots[best])) best = i;
  }
  return best;
}

const at = spot => spot ? `transform: translate(${spot[0].toFixed(2)}px, ${spot[1].toFixed(2)}px)` : 'display:none';

// The HTML for the picture. homeColour / awayColour are teletext colour names.
export function matchView(state, homeColour, awayColour) {
  const p = positions(state.ball, state.step, state.formations, state.sides);
  const stripes = Array.from({ length: 10 }, (_, i) =>
    `<rect class="stripe${i % 2}" x="${i * 10.5}" y="0" width="10.5" height="${WIDTH}"/>`).join('');
  const dots = (side) => p[side].map((spot) =>
    `<circle class="player ${side}" r="2" style="${at(spot)}"/>`).join('');

  return `
<div class="match-view" aria-hidden="true"
     style="--home: var(--tt-${homeColour}); --away: var(--tt-${awayColour})">
  <div class="pitch-3d">
    <svg viewBox="-3 -3 ${LENGTH + 6} ${WIDTH + 6}">
      ${stripes}
      <g class="lines">
        <rect x="0" y="0" width="${LENGTH}" height="${WIDTH}"/>
        <line x1="${LENGTH / 2}" y1="0" x2="${LENGTH / 2}" y2="${WIDTH}"/>
        <circle cx="${LENGTH / 2}" cy="${WIDTH / 2}" r="9.15"/>
        <rect x="0" y="13.84" width="16.5" height="40.32"/>
        <rect x="${LENGTH - 16.5}" y="13.84" width="16.5" height="40.32"/>
        <rect x="0" y="24.84" width="5.5" height="18.32"/>
        <rect x="${LENGTH - 5.5}" y="24.84" width="5.5" height="18.32"/>
        <rect x="-2" y="30.34" width="2" height="7.32"/>
        <rect x="${LENGTH}" y="30.34" width="2" height="7.32"/>
      </g>
      <g class="spots">
        <circle cx="${LENGTH / 2}" cy="${WIDTH / 2}" r="0.5"/>
        <circle cx="11" cy="${WIDTH / 2}" r="0.5"/>
        <circle cx="${LENGTH - 11}" cy="${WIDTH / 2}" r="0.5"/>
      </g>
      ${dots('home')}
      ${dots('away')}
      <g class="ball" style="${at(p.ball)}"><circle class="halo" r="3.2"/><circle r="1.4"/></g>
    </svg>
  </div>
  <div class="goal-banner" hidden><strong>GOAL!</strong><span></span></div>
</div>`;
}

// Move everything to the next step. CSS transitions do the smooth movement;
// tick (ms) is how long until the next step, so the dots arrive just in time.
// goal = { name, minute, side } shows the GOAL! banner, null hides it.
export function updateMatchView(view, state) {
  const p = positions(state.ball, state.step, state.formations, state.sides);
  view.style.setProperty('--tick', `${state.tick}ms`);

  const home = view.querySelectorAll('.player.home');
  const away = view.querySelectorAll('.player.away');
  p.home.forEach((spot, i) => home[i].setAttribute('style', at(spot)));
  p.away.forEach((spot, i) => away[i].setAttribute('style', at(spot)));
  view.querySelector('.ball').setAttribute('style', at(p.ball));

  const banner = view.querySelector('.goal-banner');
  const caption = state.goal ? `${state.goal.name} ${state.goal.minute}` : '';
  if (state.goal && (banner.hidden || banner.lastChild.textContent !== caption)) {
    banner.lastChild.textContent = caption;
    banner.style.setProperty('--team', `var(--${state.goal.side})`);
    banner.hidden = false; // un-hiding restarts the CSS pop-in animation
  } else if (!state.goal) {
    banner.hidden = true;
  }
  view.classList.toggle('scored', Boolean(state.goal));
}

function clamp(value, low, high) {
  return Math.min(high, Math.max(low, value));
}
