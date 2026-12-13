// P400: the matchday weather (Ceefax kept its weather on the 400s).
// Where the next match is, what the sky is doing there, what that means on
// the pitch, and a choice: the home club's city (default) or your own
// location, asked for only when you press MY LOCATION.
// A small SVG weather symbol sits top right, over the text grid.

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave } from '../save.js';
import { userFixture, MATCHDAYS } from '../game/season.js';
import { EFFECTS } from '../game/weather.js';
import {
  matchWeather, knownWeather, matchPlace, findMyPlace, setMyPlace, myPlace,
} from '../api/weather.js';

function effectRows(w) {
  if (!w.keys.length) return [row(fg('green', ' Fine conditions. No effect.'))];
  return w.keys.slice(0, 3).flatMap((k) => [
    row(fg('yellow', ' ' + EFFECTS[k].label.padEnd(6)) + fg('white', EFFECTS[k].note)),
    row(fg('green', '       ' + EFFECTS[k].tip)),
  ]);
}

const pad = (rows, n) => [...rows, ...Array(Math.max(0, n - rows.length)).fill(blank())];

function choiceRow(local) {
  const btn = (key, label, on) =>
    `<button class="tt-btn ${on ? 'bg-yellow' : ''}" data-where="${key}" aria-pressed="${on}">` +
    `${fg(on ? 'black' : 'cyan', label)}</button>`;
  return row(' ' + btn('stadium', 'STADIUM', !local) + '  ' + btn('local', 'MY LOCATION', local));
}

// " Manchester · MUN v RMA · MD 12" (31 columns at most: the symbol sits
// to the right)
function fixtureLine(save, where) {
  const fixture = save && !save.sacked && userFixture(save.season, save.clubId);
  const place = where.mode === 'local' ? 'Your weather' : where.city;
  if (!fixture) return ` ${place} · no match coming up`;
  return ` ${place} · ${getClub(fixture.home).short} v ${getClub(fixture.away).short} · MD ${fixture.md + 1}`;
}

const PAGE = {
  title: 'Weather',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], links: [['Help', 101]] };
    return { back: ['Office', 100], next: ['Tactics', 330], links: [['Table', 301]] };
  },

  render() {
    const save = loadSave();
    const where = matchPlace(save);
    const w = knownWeather(save);
    const local = where.mode === 'local';
    const md = save?.clubId ? Math.min(save.season.played + 1, MATCHDAYS) : 1;

    const top = [
      row(fg('white', ' MATCHDAY WEATHER'.padEnd(27) + `MATCHDAY ${String(md).padStart(2)}`), 'blue'),
      blank(),
      // the home club's stadium, or your town
      bigRow(fg('yellow', ' ' + esc((local ? where.city : where.host?.stadium ?? where.city).toUpperCase().slice(0, 30)))),
      row(fg('white', esc(fixtureLine(save, where)))),
    ];
    const body = w
      ? [
        row(fg('white', esc(` ${w.temp}°C · ${w.sky} · wind ${w.wind} km/h`.slice(0, 39)))),
        blank(),
        row(fg('cyan', ' ON THE PITCH')),
        ...pad(effectRows(w), 6),
      ]
      : [row(fg('white', ' Asking the weather service...')), blank(), blank(), ...pad([], 6)];

    return [
      ...top,
      ...body,
      blank(),
      row(fg('cyan', ' WHOSE WEATHER?')),
      choiceRow(local),
      row(fg('white', local ? ` ${esc(where.city.slice(0, 16))}, for every match.` : " The home club's city, every match.")),
      row(' <span class="fg-yellow" data-weather-message></span>'),
      blank(),
      row(fg('white', w?.offline
        ? ' No connection: a guess for the season.'
        : ` Data: ${w?.source ?? 'Open-Meteo'}`)),
    ];
  },

  mount(body) {
    const save = loadSave();
    // The router reuses #page. This message belongs only to this visit,
    // so a reply for an earlier page or weather choice can't redraw it.
    const message = body.querySelector('[data-weather-message]');
    let locating = false;
    const redraw = (focus, text = message.textContent) => {
      if (!message.isConnected) return;
      body.innerHTML = PAGE.render().join('');
      body.querySelector('[data-weather-message]').textContent = text;
      PAGE.mount(body);
      if (focus) body.querySelector(focus)?.focus();
    };

    // the symbol, top right
    const w = knownWeather(save);
    if (w) {
      const box = document.createElement('div');
      box.className = 'wx-icon';
      box.innerHTML = weatherIcon(w);
      body.append(box);
    } else {
      matchWeather(save).then(() => {
        if (!locating) redraw();
      });
    }

    body.querySelectorAll('[data-where]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.where === 'stadium') {
        setMyPlace(null);
        redraw('[data-where="stadium"]', '');
        return;
      }
      if (myPlace() || locating) return;
      locating = true;
      message.textContent = 'Asking your browser...';
      try {
        const place = await findMyPlace();
        if (!message.isConnected) return;
        setMyPlace(place);
        message.textContent = myPlace() ? `Found you: ${place.name}.` : 'Storage blocked. Using the stadium.';
      } catch (error) {
        message.textContent = `${error.message} Using the stadium.`;
      }
      redraw('[data-where="local"]');
    }));
  },
};

export default PAGE;

// ---------- the symbol ----------

// A small modern weather symbol in SVG: sun or cloud, plus rain, snow or
// wind marks. Drawn at 48 x 48.
function weatherIcon(w) {
  const keys = w.keys;
  const cloudy = w.code >= 3 || keys.includes('rain') || keys.includes('snow');
  const sun = '<circle cx="18" cy="18" r="8" fill="#ffd84a"/>' +
    Array.from({ length: 8 }, (_, i) => {
      const a = (i * Math.PI) / 4;
      const p = (r) => `${(18 + Math.cos(a) * r).toFixed(1)} ${(18 + Math.sin(a) * r).toFixed(1)}`;
      return `<path d="M${p(11)} L${p(15)}" stroke="#ffd84a" stroke-width="2" stroke-linecap="round"/>`;
    }).join('');
  const cloud = '<path d="M12 34 h24 a7 7 0 0 0 0-14 a10 10 0 0 0-19-2 a7 7 0 0 0-5 16 z" fill="#e8eef5"/>';
  const rain = [14, 22, 30].map((x) =>
    `<path d="M${x} 38 l-2 6" stroke="#6cb6ff" stroke-width="2" stroke-linecap="round"/>`).join('');
  const snow = [14, 22, 30].map((x, i) => `<circle cx="${x}" cy="${40 + (i % 2) * 3}" r="1.8" fill="#fff"/>`).join('');
  const wind = '<path d="M4 8 h14 a3 3 0 1 0-3-3 M2 13 h20" stroke="#bfe3ff" stroke-width="1.8" fill="none" stroke-linecap="round"/>';

  return `<svg viewBox="0 0 48 48" role="img" aria-label="${esc(w.sky)}">` +
    (cloudy ? (w.code <= 3 ? sun : '') + cloud : sun) +
    (keys.includes('rain') ? rain : '') +
    (keys.includes('snow') ? snow : '') +
    (keys.includes('wind') ? wind : '') +
    '</svg>';
}
