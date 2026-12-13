// A small, synthesised TV soundtrack. No audio downloads or game RNG draws.
let audio, bus, crowd;
let muted = false;
try { muted = localStorage.getItem('ttfc-muted') === 'yes'; } catch {}

export function isMuted() { return muted; }

export function setMuted(value) {
  muted = !!value;
  if (bus) bus.gain.value = muted ? 0 : 1;
  try { localStorage.setItem('ttfc-muted', muted ? 'yes' : 'no'); } catch {}
  if (!muted) unlock();
}

function unlock() {
  if (muted || audio?.state === 'running') return;
  try {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    if (!audio) {
      audio = new Context();
      bus = audio.createGain();
      bus.connect(audio.destination);
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch { /* Keep controls available on browsers without sound. */ }
}

function tone(start, end, duration, level, delay = 0, type = 'sine') {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const t = audio.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(start, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + duration);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(level, t + .004);
  gain.gain.setValueAtTime(level, t + duration * .55);
  gain.gain.exponentialRampToValueAtTime(.0001, t + duration);
  osc.connect(gain).connect(bus);
  osc.start(t);
  osc.stop(t + duration + .01);
}

export function click(pitch = 1400) {
  if (muted) return;
  unlock();
  if (audio && bus) tone(pitch, pitch * .46, .028, .015, 0, 'square');
}

function audible() {
  return !muted && audio?.state === 'running' && bus &&
    !document.hidden && !document.querySelector('#screen.off') && document.body.dataset.view === 'tv';
}

function cheer() {
  if (!audible()) return;
  if (!crowd) {
    crowd = audio.createBuffer(1, Math.ceil(1.48 * audio.sampleRate), audio.sampleRate);
    const data = crowd.getChannelData(0);
    let seed = 1994;
    for (let i = 0; i < data.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = seed / 2147483648 - 1;
    }
  }
  const t = audio.currentTime;
  for (const hz of [360,680,1170,2260]) {
    const noise = audio.createBufferSource();
    noise.buffer = crowd;
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.value = 1.6;
    band.frequency.setValueAtTime(hz, t);
    band.frequency.linearRampToValueAtTime(hz*1.36, t+.22);
    band.frequency.linearRampToValueAtTime(hz, t+1.35);
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0,t);
    gain.gain.linearRampToValueAtTime(.15, t+.12);
    gain.gain.linearRampToValueAtTime(.09, t+.58);
    gain.gain.exponentialRampToValueAtTime(.0001, t+1.45);
    noise.connect(band).connect(gain).connect(bus);
    noise.start();
  }
  [530,675,797].forEach((hz,i) => tone(hz,hz*1.46,.35+i*.08,.009,.07+i*.13));
}

function whistle() {
  if (!audible()) return;
  for (const [start,length] of [[0,.11],[.17,.11],[.34,.42]]) {
    tone(2450,2630,length,.025,start);
    tone(2490,2650,length,.013,start);
  }
}

export function setupAudio() {
  const button = document.querySelector('.tv-btn[data-action="mute"]');
  function update() {
    button.textContent = muted ? 'MUTED' : 'SOUND';
    button.setAttribute('aria-label', muted ? 'Enable sound (M)' : 'Mute sound (M)');
    button.setAttribute('aria-pressed',String(muted));
    button.title = button.getAttribute('aria-label');
  }
  update();
  document.addEventListener('ttfc:sound', update);
  document.addEventListener('pointerdown', unlock, {passive:true});
  document.addEventListener('keydown', unlock);
  document.addEventListener('click', e => {
    const el = e.target.closest('button, a[href^="#"]');
    if (!el || el.hasAttribute('data-action') || el.disabled || document.querySelector('#screen.off')) return;
    click(el.closest('#fastext') ? 1040 : 815);
  }, true);
  document.addEventListener('ttfc:goal', cheer);
  document.addEventListener('ttfc:result', whistle);
}
