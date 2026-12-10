// A tiny "click" for remote buttons, made with the Web Audio API
// (no sound files needed). Mute is remembered between visits.

let audio = null;
let muted = readMuted();

function readMuted() {
  try {
    return localStorage.getItem('ttfc-muted') === 'yes';
  } catch {
    return false;
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = value;
  try {
    localStorage.setItem('ttfc-muted', value ? 'yes' : 'no');
  } catch {
    // private mode etc. - mute just won't be remembered
  }
}

export function click(pitch = 1400) {
  if (muted) return;
  // browsers only allow audio after the user has pressed something,
  // so the AudioContext is created on the first click
  audio ??= new AudioContext();

  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;

  osc.type = 'square';
  osc.frequency.value = pitch;
  gain.gain.setValueAtTime(0.03, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

  osc.connect(gain).connect(audio.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}
