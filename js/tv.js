// The TV set itself: power, REVEAL, mute and the green on-screen display.

import { isMuted, setMuted } from './sound.js';

const screen = document.querySelector('#screen');
const leds = document.querySelectorAll('.tv-panel .led');
const osd = document.querySelector('#osd');

let on = true;
let osdTimer = null;

export function isOn() {
  return on;
}

export function powerOnAnimation() {
  screen.classList.add('powering-on');
  screen.addEventListener('animationend', () => screen.classList.remove('powering-on'), { once: true });
}

export function togglePower() {
  on = !on;
  screen.inert = !on;
  screen.classList.toggle('off', !on);
  for (const led of leds) led.classList.toggle('standby', !on);
  if (on) powerOnAnimation();
}

// REVEAL shows text hidden with conceal(), e.g. quiz answers
export function toggleReveal() {
  screen.classList.toggle('revealed');
}

export function resetReveal() {
  screen.classList.remove('revealed');
}

export function toggleMute() {
  setMuted(!isMuted());
  document.dispatchEvent(new Event('ttfc:sound'));
  showOsd(isMuted() ? 'MUTE' : 'SOUND ON');
}

function showOsd(text) {
  osd.textContent = text;
  osd.classList.add('show');
  clearTimeout(osdTimer);
  osdTimer = setTimeout(() => osd.classList.remove('show'), 1400);
}
