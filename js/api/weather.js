// Matchday weather: where, then what the sky is doing there.
//
//   geocode('Naples', 'IT')  -> { name, lat, lon }      city name -> place
//   placeName(lat, lon)      -> 'St. Louis'             place -> city name
//   currentWeather(lat, lon) -> { temp, rain, wind, code, sky, source }
//
// All three ask the course APIs first (cse2004.com, proxies for Google
// Weather and Google Geocoding; no key needed). If one doesn't answer, a
// free service stands in: Open-Meteo for the weather and the city search,
// BigDataCloud for naming a GPS position. If the weather still can't be
// found, matchWeather() makes an offline guess. Only this file knows any
// of that.
//
// Places are cached for a month and the weather for 30 minutes, so flicking
// between pages doesn't ask the same question twice.

import { getClub } from '../data.js';
import { userFixture } from '../game/season.js';
import { estimate, describe } from '../game/weather.js';
import { distanceKm, derby } from '../game/home.js';

import { tracked } from './signal.js';

const GEOCODE = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const REVERSE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
const COURSE_WEATHER = 'https://cse2004.com/api/weather';
const COURSE_GEOCODE = 'https://cse2004.com/api/geocode';

const MONTH = 30 * 24 * 60 * 60 * 1000;
const HALF_HOUR = 30 * 60 * 1000;
const TIMEOUT = 6000;

// ---------- the three questions ----------

// Full country names: Google reads "Barcelona, ES" as the Brazilian state
// of Espírito Santo.
const COUNTRIES = { GB: 'UK', ES: 'Spain', IT: 'Italy', DE: 'Germany', FR: 'France', MC: 'Monaco' };

// "Naples", "IT" -> the Naples in Italy, not the one in Florida. The answer
// must be in the right country, or we ask the backup service instead.
export function geocode(city, country) {
  return cached(`geo-${city}-${country}`, MONTH, async () => {
    try {
      const address = `${city}, ${COUNTRIES[country] ?? country}`;
      const data = await getJson(`${COURSE_GEOCODE}?address=${encodeURIComponent(address)}`);
      const match = (data.results ?? []).find((r) => (r.address_components ?? [])
        .some((c) => c.types.includes('country') && c.short_name === country));
      const { lat, lng } = match?.geometry?.location ?? {};
      if (typeof lat !== 'number') throw new Error(`No ${city} in ${country}`);
      return { name: city, lat, lon: lng };
    } catch {
      const url = `${GEOCODE}?name=${encodeURIComponent(city)}&count=1&language=en&format=json&countryCode=${country}`;
      const place = (await getJson(url)).results?.[0];
      if (!place) throw new Error(`No place called ${city}`);
      return { name: place.name, lat: place.latitude, lon: place.longitude };
    }
  });
}

// The town at a GPS position. Google lists the parts of an address; the town
// is the "locality" ("postal_town" in the UK).
export function placeName(lat, lon) {
  return cached(`rev-${lat}-${lon}`, MONTH, async () => {
    try {
      const data = await getJson(`${COURSE_GEOCODE}?latlng=${lat},${lon}`);
      const parts = (data.results ?? []).flatMap((r) => r.address_components ?? []);
      const town = parts.find((c) => c.types.includes('locality')) ??
        parts.find((c) => c.types.includes('postal_town'));
      if (!town) throw new Error('No town here');
      return town.long_name;
    } catch {
      const data = await getJson(`${REVERSE}?latitude=${lat}&longitude=${lon}&localityLanguage=en`);
      return data.city || data.locality || 'Your town';
    }
  });
}

export function currentWeather(lat, lon) {
  return cached(`wx-${lat}-${lon}`, HALF_HOUR, () => courseWeather(lat, lon).catch(() => openMeteo(lat, lon)));
}

// The course API answers in US units (°F, mph, inches) with Google's
// condition names; the game works in °C, km/h, mm and WMO weather codes.
async function courseWeather(lat, lon) {
  const data = await getJson(`${COURSE_WEATHER}?latitude=${lat}&longitude=${lon}`);
  const temp = data.temperature;
  const wind = data.wind?.speed;
  const rain = data.precipitation?.qpf;
  if (typeof temp?.degrees !== 'number') throw new Error('No temperature in the answer');
  return {
    temp: Math.round(temp.unit === 'CELSIUS' ? temp.degrees : (temp.degrees - 32) * 5 / 9),
    wind: Math.round((wind?.value ?? 0) * (wind?.unit === 'KILOMETERS_PER_HOUR' ? 1 : 1.609)),
    rain: (rain?.quantity ?? 0) * (rain?.unit === 'MILLIMETERS' ? 1 : 25.4),
    code: wmoCode(data.weatherCondition?.type ?? ''),
    sky: data.weatherCondition?.description?.text,
    source: 'CSE 2004 Weather',
  };
}

async function openMeteo(lat, lon) {
  const url = `${FORECAST}?latitude=${lat}&longitude=${lon}` +
    '&current=temperature_2m,precipitation,weather_code,wind_speed_10m&wind_speed_unit=kmh';
  const now = (await getJson(url)).current;
  return {
    temp: Math.round(now.temperature_2m),
    rain: now.precipitation,
    wind: Math.round(now.wind_speed_10m),
    code: now.weather_code,
    source: 'Open-Meteo',
  };
}

// Google's condition type ("LIGHT_RAIN", "SNOW_SHOWERS" ...) -> WMO code.
// "CHANCE_OF_SHOWERS" means it isn't raining yet, so it counts as cloud.
function wmoCode(type) {
  if (type.startsWith('CHANCE_OF')) return 3;
  if (type.includes('THUNDER')) return 95;
  if (type.includes('SNOW') || type.includes('HAIL')) return 73;
  if (type.includes('RAIN') || type.includes('SHOWER')) return 61;
  if (type === 'CLEAR') return 0;
  if (type === 'MOSTLY_CLEAR' || type === 'PARTLY_CLOUDY') return 2;
  return 3; // cloudy, windy or anything new
}

// ---------- your own location (P400) ----------
// Only asked for when you press MY LOCATION. The position is rounded to
// about 1 km and kept in this browser, never in the save.

const HOME_KEY = 'ttfc-my-place';

export function myPlace() {
  try {
    return JSON.parse(localStorage.getItem(HOME_KEY));
  } catch {
    return null;
  }
}

// Only save a location if the user still wants it when the lookup finishes.
export function setMyPlace(place) {
  try {
    if (place) localStorage.setItem(HOME_KEY, JSON.stringify(place));
    else localStorage.removeItem(HOME_KEY);
  } catch {
    // Storage unavailable: keep using the stadium.
  }
}

export function findMyPlace() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('This browser cannot share its location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const lat = Math.round(pos.coords.latitude * 100) / 100;
      const lon = Math.round(pos.coords.longitude * 100) / 100;
      const name = await placeName(lat, lon).catch(() => 'Your town');
      resolve({ name, lat, lon });
    }, () => reject(new Error('Location blocked.')), { timeout: 10000, maximumAge: HALF_HOUR });
  });
}

// ---------- the weather for your next match ----------

// Where the next match is played: your own location if you chose it on
// P400, otherwise the home club's city.
export function matchPlace(save) {
  const fixture = save && userFixture(save.season, save.clubId);
  const host = getClub(fixture ? fixture.home : save?.clubId);
  const mine = myPlace();
  if (mine) return { mode: 'local', city: mine.name, place: mine, host };
  return { mode: 'stadium', city: host?.city ?? 'London', country: host?.country ?? 'GB', host };
}

// The weather for the next match: { place, temp, rain, wind, code, offline,
// keys, label, text }. Never fails: with no connection it makes a believable
// guess for the time of year (game/weather.js estimate) and says so.
let last = null; // { key, report } so pages can draw it straight away

export async function matchWeather(save) {
  const where = matchPlace(save);
  const key = `${where.mode}-${where.city}-${save?.season?.played}`;
  try {
    const place = where.place ?? await geocode(where.city, where.country);
    const now = await currentWeather(place.lat, place.lon);
    last = { key, report: describe({ ...now, place: where.city, offline: false }) };
  } catch {
    last = { key, report: describe({ ...estimate(where.city, save?.season?.played ?? 0), place: where.city, offline: true }) };
  }
  document.dispatchEvent(new Event('ttfc:weather'));
  return last.report;
}

// For kick-off: the weather we already have, or at most `wait` ms of
// asking, then the offline guess. The match never waits long.
export async function weatherNow(save, wait = 3000) {
  const known = knownWeather(save);
  if (known) return known;
  const late = new Promise((resolve) => setTimeout(resolve, wait, null));
  const report = await Promise.race([matchWeather(save), late]);
  if (report) return report;
  const where = matchPlace(save);
  return describe({ ...estimate(where.city, save?.season?.played ?? 0), place: where.city, offline: true });
}

// ---------- the away trip ----------

// How far the away side travels to the next match, in km (0 in a derby).
// Uses the same city lookups as the weather, so it is usually instant.
const trips = new Map(); // "home-away" -> km

export async function tripKm(homeId, awayId) {
  const key = `${homeId}-${awayId}`;
  if (trips.has(key)) return trips.get(key);
  if (derby(homeId, awayId)) {
    trips.set(key, 0);
    return 0;
  }
  const [a, b] = [getClub(homeId), getClub(awayId)];
  const [from, to] = await Promise.all([geocode(a.city, a.country), geocode(b.city, b.country)]);
  const km = distanceKm(from, to);
  trips.set(key, km);
  return km;
}

export const knownTrip = (homeId, awayId) => trips.get(`${homeId}-${awayId}`) ?? null;

// The last answer for this match, if we have one (pages draw this first,
// then call matchWeather() and redraw).
export function knownWeather(save) {
  const where = matchPlace(save);
  const key = `${where.mode}-${where.city}-${save?.season?.played}`;
  return last?.key === key ? last.report : null;
}

// ---------- helpers ----------

async function getJson(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    const response = await tracked(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`Weather service answered ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function cached(key, life, load) {
  const storageKey = `ttfc-cache-${key}`;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (saved && Date.now() - saved.time < life) return saved.value;
  } catch {
    // no storage or bad JSON: ask again
  }
  const value = await load();
  try {
    localStorage.setItem(storageKey, JSON.stringify({ time: Date.now(), value }));
  } catch {
    // storage full or blocked: fine, we just ask again next time
  }
  return value;
}
