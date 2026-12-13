// The eleven on a vertical pitch (attacking upwards), drawn as SVG for the
// team sheet (P310) and tactics (P330). Each player is a round face (his
// photo from data/photos.json, or his initials) in a ring of his fitness
// colour, with his name and rating under it.
//
// options:
//   selected - slot index to ring in yellow (P310)
//   targets  - true: every other player pulses, "click me" (P310 SWAP)
//   shift    - metres the whole outfield moves up (+) or drops (-): pressing
//   reach    - how far each player's attacking run goes (x his push.att):
//              0 draws no runs; mentality sets it on P330
//   line     - true: a dashed line where the back four holds

import { esc } from './teletext.js';
import { photoOf } from './data.js';
import { shortName } from './game/squad.js';
import { slotsFor } from './game/tactics.js';

export const fitColour = (f) => (f >= 85 ? 'green' : f >= 70 ? 'yellow' : 'red');

// two letters for a player without a photo: "Lamine Yamal" -> "LY"
const initials = (name) => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// slot metres (pitch 105 x 68, attacking right) to SVG (68 wide, 105 tall)
const across = (slot) => slot.y;
const up = (x) => 98 - x * 1.72;

export function lineupPitch(eleven, formation, { selected = null, targets = false, shift = 0, reach = 0, line = false } = {}) {
  const slots = slotsFor(formation);
  const at = (slot) => (slot.pos === 'GK' ? slot.x : slot.x + shift);

  // attacking runs: an arrow from each player to where he goes
  const runs = reach > 0 ? slots.map((slot) => {
    const run = slot.push.att * reach;
    if (slot.pos === 'GK' || run < 1.5) return '';
    const x = across(slot);
    const from = up(at(slot)) - 7;
    const to = up(at(slot) + run) - 6;
    return to < from - 2 ? `<line x1="${x}" y1="${from.toFixed(1)}" x2="${x}" y2="${to.toFixed(1)}" marker-end="url(#run-head)"/>` : '';
  }).join('') : '';

  // the back line: where the deepest outfield players stand
  const backX = Math.min(...slots.filter((s) => s.pos !== 'GK').map(at));
  const backLine = line ? `<line class="back-line" x1="1" x2="67" y1="${up(backX).toFixed(1)}" y2="${up(backX).toFixed(1)}"/>` : '';

  const faces = slots.map((slot, i) => {
    const p = eleven[i];
    if (!p) return '';
    // Reserve space for neighbouring shirts even in a five-man line.
    const name = shortName(p.name).slice(0, 9);
    const gap = Math.min(21, ...slots.filter(other => other !== slot &&
      Math.abs(at(other) - at(slot)) < 5).map(other => Math.abs(across(slot) - across(other))));
    const width = Math.min(name.length * 2.05, gap - 1.8);
    const photo = photoOf(p.name);
    const face = photo
      ? `<image href="${photo}/tiny" x="-7" y="-6" width="14" height="14" preserveAspectRatio="xMidYMin slice" clip-path="url(#sheet-face)"/>`
      : ''; // Initials also cover a failed image request.
    const cls = ['sheet-dot', i === selected && 'on', p.natural !== p.pos && 'away',
      targets && selected !== null && i !== selected && 'target'].filter(Boolean).join(' ');
    return `<g class="${cls}" data-slot="${i}" role="button" aria-label="${esc(p.name)}" ` +
      `transform="translate(${across(slot)} ${up(at(slot)).toFixed(1)})">
      <circle class="ring" r="6.3" style="stroke: var(--tt-${fitColour(p.fitness)})"/>
      ${face}
      <text class="initials" y="1.4">${esc(initials(p.name))}</text>
      <text class="name" y="10.4" textLength="${width}" lengthAdjust="spacingAndGlyphs">${esc(name)}</text>
      <text class="rat" y="14.2">${p.rating}</text>
    </g>`;
  }).join('');

  return `<svg viewBox="-8 -8 84 125" aria-hidden="true">
    <defs>
      <clipPath id="sheet-face"><circle r="5.7"/></clipPath>
      <marker id="run-head" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="3.2" markerHeight="3.2" orient="auto">
        <path d="M0 0L6 3L0 6z"/>
      </marker>
    </defs>
    <rect class="grass" x="0" y="0" width="68" height="105"/>
    <g class="lines">
      <rect x="0" y="0" width="68" height="105"/>
      <line x1="0" y1="52.5" x2="68" y2="52.5"/>
      <circle cx="34" cy="52.5" r="9.15"/>
      <rect x="13.84" y="0" width="40.32" height="16.5"/>
      <rect x="13.84" y="88.5" width="40.32" height="16.5"/>
    </g>
    ${backLine}
    <g class="runs">${runs}</g>
    ${faces}
  </svg>`;
}
