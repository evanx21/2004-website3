// The title screen samples five grounds, independently of the save and P400.
import { currentWeather } from './api/weather.js';
import { describe, EFFECTS, matchImpact, penaltyNote, signedPercent } from './game/weather.js';
import { esc } from './teletext.js';

// Public stadium coordinates, rounded to the nearest 0.001 degree.
const GROUNDS = [
  ['London', 'Emirates Stadium', 51.555, -0.108], // https://en.wikipedia.org/wiki/Emirates_Stadium
  ['Madrid', 'Santiago Bernabéu', 40.453, -3.688], // https://en.wikipedia.org/wiki/Santiago_Bernab%C3%A9u_Stadium
  ['Milan', 'San Siro', 45.478, 9.124], // https://en.wikipedia.org/wiki/San_Siro
  ['Munich', 'Allianz Arena', 48.219, 11.625], // https://en.wikipedia.org/wiki/Allianz_Arena
  ['Paris', 'Parc des Princes', 48.841, 2.253], // https://www.geonames.org/6457251
];

const cloud = 'M6.5 16a4.5 4.5 0 0 1-.2-9 6 6 0 0 1 11.5 1.2A4 4 0 1 1 18 16Z';
function symbol(w, failed) {
  if (!w) return failed ? 'M4 4l16 16M9 6a6 6 0 0 1 9.6 4 4 4 0 0 1 2.6 6M5 9a5 5 0 0 0 2 9h7'
    : 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2';
  if (w.code >= 95) return cloud + ' M12 13l-2.5 5h5L12 22';
  if (w.keys.includes('snow')) return cloud + ' M7 19h.1M12 21h.1M17 19h.1';
  if (w.keys.includes('rain')) return cloud + ' M8 19l-1 2m6-2-1 2m6-2-1 2';
  if (w.code === 45 || w.code === 48) return cloud + ' M4 19h16M7 22h10';
  if (w.code === 0) return 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5';
  if (w.code <= 2) return 'M7 13a6 6 0 0 1 11.5 1A3 3 0 1 1 19 20H6a3.5 3.5 0 0 1 1-7ZM4 10a4.5 4.5 0 0 1 8-4M8 1v1M2 3l1 1M1 8h1M14 3l-1 1';
  return cloud;
}

function icon(w, failed) {
  return `<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${symbol(w, failed)}"/></svg>`;
}

function details(w) {
  const { goals, drain } = matchImpact(w, {});
  const advice = w.keys.map(key =>
    `<p>${EFFECTS[key].note} ${penaltyNote(key, 'your expected goals')}</p>`
  ).join('') || `<p>No weather penalty today. If it rains, ${penaltyNote('rain', 'your expected goals')}</p>`;
  return `<div class="forecast-readout">${icon(w)}<strong>${w.temp}°C</strong>
    <span>${esc(w.sky)} · Wind ${w.wind} km/h</span></div>
    <h3>Change from a clear day</h3>
    <div class="forecast-impact"><span>Expected goals<b>${signedPercent(goals)}</b></span>
      <span>Energy use<b>${signedPercent(drain)}</b></span></div>
    ${advice}<small>Live API · ${esc(w.source)}</small>`;
}

export function setupStadiums() {
  const strip = document.querySelector('#conditions');
  const dialog = document.querySelector('#forecast');
  if (!strip || !dialog || strip.childElementCount) return;
  dialog.setAttribute('closedby', 'any');
  dialog.addEventListener('keydown', event => event.stopPropagation());

  const loaders = GROUNDS.map(([city, stadium, lat, lon]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'city';
    button.setAttribute('aria-haspopup', 'dialog');
    strip.append(button);
    let panel;
    let state = 'idle';
    let report;

    function draw() {
      const failed = state === 'error';
      const value = report ? `${report.temp}°C` : failed ? '—' : '…';
      button.dataset.state = state === 'idle' ? 'loading' : state;
      button.innerHTML = `<span>${city}</span>${icon(report, failed)}<b>${value}</b>`;
      button.setAttribute('aria-label', `${city} weather, ${report ? value + ', ' + report.sky : failed ? 'unavailable' : 'loading'}`);
      // Other cities can finish loading while a different dialog is open.
      if (!panel?.isConnected || !dialog.open) return;
      if (report) panel.innerHTML = details(report);
      else if (failed) {
        panel.innerHTML = '<p>Weather data is unavailable.</p><button type="button" class="forecast-retry">Try again</button>';
        panel.querySelector('button').onclick = load;
      } else panel.textContent = 'Checking the weather…';
    }

    async function load() {
      if (state === 'loading') return;
      state = 'loading';
      draw();
      try {
        const now = await currentWeather(lat, lon);
        if (![now.temp, now.wind, now.code].every(Number.isFinite)) throw new Error('Incomplete report');
        report = describe(now);
        state = 'ready';
      } catch {
        report = null;
        state = 'error';
      }
      draw();
    }

    button.onclick = () => {
      dialog.innerHTML = `<button type="button" class="forecast-close" aria-label="Close weather details" autofocus>×</button>
        <small class="forecast-place">${stadium}</small><h2 id="forecast-title">${city}</h2>
        <div class="forecast-body" role="status"></div>`;
      dialog.querySelector('.forecast-close').onclick = () => dialog.close();
      panel = dialog.querySelector('.forecast-body');
      dialog.setAttribute('aria-labelledby', 'forecast-title');
      dialog.showModal();
      draw();
      if (state === 'idle') load();
    };
    draw();
    return load;
  });

  const loadAll = () => loaders.forEach(load => load());
  if (!window.IntersectionObserver) return loadAll();
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return;
    observer.disconnect();
    loadAll();
  }, { rootMargin: '100px' });
  observer.observe(strip);
}
