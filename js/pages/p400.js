// P400: the matchday weather (Ceefax kept its weather on the 400s).
// Where the next match is, what the sky is doing there, what that means on
// the pitch, and a choice: the home club's city (default) or your own
// location, asked for only when you press MY LOCATION.
// A small SVG weather symbol sits top right, over the text grid.

import { row, bigRow, blank, fg, esc } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave } from '../save.js';
import { userFixture, MATCHDAYS } from '../game/season.js';
import { EFFECTS, matchImpact, penaltyNote, signedPercent } from '../game/weather.js';
import { tacticsOf } from '../game/club.js';
import { impactLine } from '../sky.js';
import {
  matchWeather, knownWeather, matchPlace, findMyPlace, setMyPlace, myPlace,
} from '../api/weather.js';

// A counterfactual is just one rule in isolation. Never change the
// fixture's weather, the location preference or the save in this view.
function scenarioRows(key) {
  const { note } = EFFECTS[key];
  const impact = matchImpact({ keys: [key] }, {});
  const buttons = Object.entries(EFFECTS).map(([k, { label }]) => {
    const selected = k === key;
    const colour = selected ? 'bg-yellow fg-black' : 'fg-cyan';
    return `<button type="button" class="tt-btn ${colour}" data-scenario="${k}" aria-pressed="${selected}">${label}</button>`;
  });
  const warning = penaltyNote(key) || 'No extra penalty for any tactic.';
  return row(`<span class="wx-line wx-choices">${buttons.join('')}</span>`) +
    '<div aria-live="polite">' + row(fg('white', ' ' + note)) +
    row(impactLine(impact, 'Base xG')) + row(fg('yellow', ' ' + warning)) + '</div>';
}

function reportFor(save) {
  // Kick-off locks the conditions. Switching location during play only
  // applies to future games.
  return save?.live?.match?.weather ?? knownWeather(save);
}

function choiceRow(local) {
  const btn = (key, label, on) =>
    `<button class="tt-btn ${on ? 'bg-yellow' : ''}" data-where="${key}" aria-pressed="${on}">` +
    `${fg(on ? 'black' : 'cyan', label)}</button>`;
  return row(' ' + btn('stadium', 'STADIUM', !local) + '  ' + btn('local', 'MY LOCATION', local));
}

// " Manchester · MUN v RMA" (31 columns at most: the symbol sits
// to the right)
function fixtureLine(save, where) {
  const fixture = save && !save.sacked && userFixture(save.season, save.clubId);
  const place = where.mode === 'local' ? 'Your town' : where.city;
  if (!fixture) return ` ${place} · no match coming up`;
  return ` ${place} · ${getClub(fixture.home).short} v ${getClub(fixture.away).short}`;
}

const PAGE = {
  title: 'Weather',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], links: [['Help', 101]] };
    if (save.sacked) return { back: ['Office', 100], links: [['Table', 301]] };
    if (save.live) return { back: ['Match', 302], links: [['Office', 100]] };
    const game = userFixture(save.season, save.clubId);
    return { back: game ? ['Match', 302] : ['Office', 100], next: ['Tactics', 330], links: [['Table', 301]] };
  },

  render(_subpage, preview) {
    const save = loadSave();
    const where = matchPlace(save);
    const live = save?.live;
    const w = reportFor(save);
    const local = where.mode === 'local';
    const mode = w?.mode ?? where.mode;
    const venue = mode === 'local' ? w?.place ?? where.city : where.host?.stadium ?? w?.place ?? where.city;
    const venueName = venue.length > 23 ? venue.replace(/ Stadium$/, '') : venue;
    const md = save?.clubId ? Math.min(save.season.played + 1, MATCHDAYS) : 1;
    const tactics = live?.match?.sides?.[live.side]?.tactics ?? tacticsOf(save ?? {});
    const impact = w && matchImpact(w, tactics);
    const origin = !w ? 'Checking weather…' : w.offline ? 'Offline estimate' : w.source ?? 'Weather API';
    const badge = live ? 'KICK-OFF' : w && !w.offline ? 'LIVE API' : 'WEATHER';
    const sky = w && w.keys.length ? w.label : w?.sky;
    const headline = w ? ` ${w.temp}°C · ${sky} · Wind ${w.wind} km/h` : '';
    const example = preview ?? (w?.keys.includes('rain') ? 'heat' : 'rain');
    return [
      row(fg('white', ' WEATHER REPORT'.padEnd(27) + `MATCHDAY ${String(md).padStart(2)}`), 'blue'),
      row(fg(w?.offline ? 'yellow' : 'cyan', ` ${badge} · ${esc(origin)}`)),
      bigRow(fg('yellow', ' ' + esc(venueName.toUpperCase().slice(0, 23)))),
      row(fg('white', esc(fixtureLine(save, { ...where, mode, city: w?.place ?? where.city }).slice(0, 31)))),
      row(fg('white', esc(headline.slice(0, 39)))),
      blank(),
      row(fg('cyan', ' WEATHER EFFECTS') + fg('white', '  vs a fine day')),
      row(impact ? impactLine(impact, 'Expected goals') : fg('white', ' Calculating match effects…')),
      impact ? row(fg('white', ' Base xG ' + signedPercent(impact.base)) +
        fg(impact.penalty ? 'yellow' : 'white', '  ·  Tactics ' + signedPercent(impact.penalty))) : blank(),
      row(fg(impact?.penalty ? 'yellow' : 'green', ' ' + esc(impact?.advice ?? ''))),
      blank(),
      row(fg('cyan', ' WHAT IF?') + fg('white', '            PREVIEW ONLY')),
      `<div data-wx-compare>${scenarioRows(example)}</div>`,
      blank(),
      row(fg('cyan', live ? ' LOCATION FOR FUTURE MATCHES' : ' WEATHER LOCATION')),
      choiceRow(local),
      row(fg('white', local ? ` ${esc(where.city.slice(0, 16))}, for every match.` : " The home club's city, every match.")),
      row(' <span class="fg-yellow" data-weather-message></span>'),
      row(fg('white', ' xG = expected goals.')),
    ];
  },

  mount(body) {
    const save = loadSave();
    // The router reuses #page. This message belongs only to this visit,
    // so a reply for an earlier page or weather choice can't redraw it.
    const message = body.querySelector('[data-weather-message]');
    const compare = body.querySelector('[data-wx-compare]');
    const active = () => compare.querySelector('[aria-pressed="true"]').dataset.scenario;
    compare.addEventListener('click', event => {
      const button = event.target.closest('[data-scenario]');
      if (!button || button.dataset.scenario === active()) return;
      compare.innerHTML = scenarioRows(button.dataset.scenario);
      compare.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
    });
    let locating = false;
    const redraw = (focus, text = message.textContent) => {
      if (!message.isConnected) return;
      body.innerHTML = PAGE.render(0, active()).join('');
      body.querySelector('[data-weather-message]').textContent = text;
      PAGE.mount(body);
      if (focus) body.querySelector(focus)?.focus();
    };

    // the symbol, top right
    const w = reportFor(save);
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
