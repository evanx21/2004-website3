// Remote control buttons and keyboard shortcuts.
// Both end up calling press(), so a key press also "presses" the button
// on the remote you can see.

import { goTo, typeDigit, step, pressFastext } from './router.js';
import { isOn, togglePower, toggleReveal, toggleMute } from './tv.js';
import { click } from './sound.js';

const remote = document.querySelector('.remote');

// keyboard key -> remote button selector
const KEYS = {
  r: '[data-fastext="0"]',
  g: '[data-fastext="1"]',
  y: '[data-fastext="2"]',
  b: '[data-fastext="3"]',
  '+': '[data-action="next"]',
  '=': '[data-action="next"]', // same key as + without shift
  '-': '[data-action="prev"]',
  PageUp: '[data-action="prev"]',
  PageDown: '[data-action="next"]',
  i: '[data-action="index"]',
  v: '[data-action="reveal"]',
  m: '[data-action="mute"]',
  p: '[data-action="power"]',
};

export function setupRemote() {
  remote.addEventListener('click', (event) => {
    const button = event.target.closest('.rbtn');
    if (button) press(button);
  });
  document.addEventListener('keydown', onKey);
}

function press(button) {
  const { digit, action, fastext } = button.dataset;

  // with the TV off, only the power button does anything
  if (!isOn() && action !== 'power') return;
  click(action === 'power' ? 600 : 1400);

  if (digit) typeDigit(digit);
  else if (fastext) pressFastext(Number(fastext));
  else if (action === 'power') togglePower();
  else if (action === 'next') step(1);
  else if (action === 'prev') step(-1);
  else if (action === 'index') goTo(100);
  else if (action === 'reveal') toggleReveal();
  else if (action === 'mute') toggleMute();
}

function onKey(event) {
  // don't steal keys while the user is typing in a form field
  const tag = event.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target.isContentEditable) return;
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (event.key.startsWith('Arrow')) {
    event.preventDefault();
    const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
    moveFocus(forward ? 1 : -1);
    return;
  }

  let selector = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (/^[0-9]$/.test(event.key)) selector = `[data-digit="${event.key}"]`;
  if (!selector) return;

  event.preventDefault();
  const button = remote.querySelector(selector);
  flash(button);
  press(button);
}

// show the remote button going down when the matching key is pressed
function flash(button) {
  button.classList.add('pressed');
  setTimeout(() => button.classList.remove('pressed'), 120);
}

// arrow keys walk through the links and buttons on the screen
function moveFocus(direction) {
  const items = [...document.querySelectorAll('#page a, #page button, #fastext button')];
  if (items.length === 0) return;
  const i = items.indexOf(document.activeElement);
  const next = i === -1 ? 0 : (i + direction + items.length) % items.length;
  items[next].focus();
}
