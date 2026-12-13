// The controls: keyboard shortcuts, and the power and sound buttons on the
// TV itself (any element with data-action). There is no remote on screen any
// more; the coloured keys are the BACK / NEXT row at the bottom of the page,
// and page numbers can be typed or picked from the tiles beside the TV.

import { goTo, typeDigit, step, pressFastext } from './router.js';
import { isOn, togglePower, toggleReveal, toggleMute } from './tv.js';
import { click } from './sound.js';

// keyboard key -> what it does
const KEYS = {
  r: { fastext: 0 },
  g: { fastext: 1 },
  y: { fastext: 2 },
  b: { fastext: 3 },
  '+': { action: 'next' },
  '=': { action: 'next' }, // same key as + without shift
  '-': { action: 'prev' },
  PageUp: { action: 'prev' },
  PageDown: { action: 'next' },
  i: { action: 'index' },
  v: { action: 'reveal' },
  m: { action: 'mute' },
  p: { action: 'power' },
};

export function setupRemote() {
  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) press(button.dataset);
    // hidden text on a page (P101's quiz): click its box to reveal it
    if (event.target.closest('[data-reveal]')) toggleReveal();
  });
  document.addEventListener('keydown', onKey);
}

function press({ digit, action, fastext }) {
  // with the TV off, only the power button does anything
  if (!isOn() && action !== 'power') return;
  click(action === 'power' ? 600 : 1400);

  if (digit != null) typeDigit(digit);
  else if (fastext != null) pressFastext(Number(fastext));
  else if (action === 'power') togglePower();
  else if (action === 'next') step(1);
  else if (action === 'prev') step(-1);
  else if (action === 'index') goTo(100);
  else if (action === 'reveal') toggleReveal();
  else if (action === 'mute') toggleMute();
}

function onKey(event) {
  if (document.querySelector('dialog[open]')) return;
  if (document.body.dataset.view === 'home' && /^(Arrow|Page)/.test(event.key)) return;
  // don't steal keys while the user is typing in a form field
  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.matches?.('.ft-log') && /^(ArrowUp|ArrowDown|PageUp|PageDown)$/.test(event.key)) return;

  if (event.key.startsWith('Arrow')) {
    event.preventDefault();
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    moveFocus(forward ? 1 : -1);
    return;
  }

  let command = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (/^[0-9]$/.test(event.key)) command = { digit: event.key };
  if (!command) return;

  event.preventDefault();
  press(command);
}

// arrow keys walk through the links and buttons on the screen
function moveFocus(direction) {
  const items = [...document.querySelectorAll('#page a, #page button, #fastext button')];
  if (items.length === 0) return;
  const i = items.indexOf(document.activeElement);
  const next = i === -1 ? 0 : (i + direction + items.length) % items.length;
  items[next].focus();
}
