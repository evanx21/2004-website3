// The fixture ticket and P302 share a report with the weather page. The
// pitch uses the saved match report from kick-off, even after a reload.
import { knownWeather, matchWeather } from './api/weather.js';
import { getClub } from './data.js';
import { userFixture } from './game/season.js';
import { loadSave, atTitle } from './save.js';
import { row, fg, esc } from './teletext.js';

const ZONES = {
  GB: 'Europe/London', FR: 'Europe/Paris', ES: 'Europe/Madrid',
  IT: 'Europe/Rome', DE: 'Europe/Berlin', MC: 'Europe/Monaco',
};

function atNight(w, host) {
  // The user's own weather can travel with them, the stadium clock cannot.
  if (w.mode !== 'local' && typeof w.daytime === 'boolean') return !w.daytime;
  const timeZone = ZONES[host?.country] || ZONES.GB;
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit', hourCycle: 'h23', timeZone,
  }).format(new Date()));
  return hour < 7 || hour >= 18;
}

function conditions(w, host) {
  const night = atNight(w, host);
  const keys = w.keys ?? [];
  const fall = keys.includes('snow') ? 'snow' : keys.includes('rain') ? 'rain' : '';
  const clear = w.code <= 2;
  const icon = fall || (clear ? (night ? 'moon' : 'sun') : 'cloud');
  const label = fall === 'snow' ? 'Snow' : fall === 'rain' ? 'Rain' :
    w.code === 45 || w.code === 48 ? 'Fog' : !clear ? 'Cloudy' : night ? 'Clear' : 'Sunny';
  return { night, icon, label };
}

const CLOUD = 'M6 16a4.5 4.5 0 0 1 0-9 6.3 6.3 0 0 1 12 1 4 4 0 1 1 0 8Z';
const SYMBOLS = {
  sun: 'M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  moon: 'M21 14A9 9 0 1 1 10 3a8 8 0 0 0 11 11Z',
  cloud: CLOUD,
  rain: CLOUD + 'M7 19l-1 3m6-3-1 3m6-3-1 3',
  snow: 'M12 2v20M8 4l4 4 4-4M8 20l4-4 4 4M3 7l18 10M3 17 21 7M3 12l4-3-1-5M21 12l-4 3 1 5',
};

function ticketWeather() {
  const slot = document.querySelector('#fixture-pass .ticket-weather');
  if (!slot || document.body.dataset.view !== 'tv' || atTitle()) return;
  const save = loadSave();
  if (!save?.clubId || save.sacked) return;
  const fixture = userFixture(save.season, save.clubId);
  if (!fixture) return;
  const w = save.live ? save.live.match.weather : knownWeather(save);
  if (!w) {
    if (save.live) { slot.hidden = true; return; }
    slot.textContent = 'Checking weather…';
    slot.removeAttribute('title');
    slot.hidden = false;
    // On completion ttfc:weather reads the current fixture again. Never
    // paint the response directly into a ticket that may have changed.
    matchWeather(save);
    return;
  }
  const host = getClub(fixture.home);
  const { icon, label, night } = conditions(w, host);
  const local = w.mode === 'local' || (!w.mode && w.place !== host.city);
  const origin = local ? 'Your town' : host.city;
  const title = [origin, label, w.temp + '°C', night && 'Floodlights', w.offline && 'Offline estimate']
    .filter(Boolean).join(' · ');
  if (slot.title === title) return;
  slot.title = title;
  slot.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${SYMBOLS[icon]}"/></svg>` +
    `<b>${esc(w.temp)}°C</b><span>${local ? 'Local' : label}</span>` +
    (w.offline ? '<small>Est.</small>' : '');
  slot.hidden = false;
}

export function setupSky() {
  for (const event of ['ttfc:ticket', 'ttfc:page', 'ttfc:weather']) {
    document.addEventListener(event, ticketWeather);
  }
}

// Keep tactical warnings visible in the 40-column teletext grid. P400
// carries the full report and location controls.
export function weatherRow(w, host) {
  if (!w) return row(fg('white', ' Checking the weather...'));
  const { night, label } = conditions(w, host);
  const place = w.mode === 'local' ? 'Your town' : host.city;
  const temp = ` ${w.temp}°C `;
  const effect = w.keys.length ? w.label : label.toUpperCase();
  const room = 39 - effect.length - temp.length;
  const heading = w.offline ? ' EST. ' : place.length + 9 <= room ? ' WEATHER ' : ' ';
  const name = place.slice(0, room - heading.length);
  const lights = night && heading.length + name.length + 6 <= room ? fg('cyan', ' NIGHT') : '';
  return row(`<a class="tt-link" href="#p400" title="Match conditions · P400">` +
    `${fg('cyan', heading)}${fg('white', esc(name + temp))}` +
    `${fg(w.keys.length ? 'yellow' : 'green', esc(effect))}${lights}</a>`);
}

// Only P302 receives these classes. The home page exhibition keeps its
// original pitch, and no game state or result depends on the lighting.
export function withSky(html, weather, homeId) {
  if (!weather) return html;
  const { night, icon } = conditions(weather, getClub(homeId));
  const classes = ['match-view', 'wx-ground', 'wx-' + icon];
  if (night) classes.push('wx-night');
  return html.replace('class="match-view"', `class="${classes.join(' ')}"`);
}
