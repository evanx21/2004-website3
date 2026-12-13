// What the weather does to a match. Pure game rules: the data comes from
// api/weather.js.
//
// A report looks like
//   { place, temp, rain, wind, code, sky, source, offline,  <- the service
//     keys: ['rain', 'wind'], sky: 'Rain', label: 'RAIN · WIND' }
//
// Each condition changes the whole game a little (goals, tiredness) and
// punishes one tactic, so the plan for a wet night is not the plan for a
// hot afternoon:
//   rain  - a slick pitch: short passing (SLOW tempo) breaks down
//   wind  - long balls (FAST tempo) hang and drift
//   heat  - legs tire faster, HIGH PRESS suffers most
//   snow  - a heavy pitch and few goals
//   cold  - a cagey game
//
// Notes fit after " RAIN  " on one row (32 columns).

export const EFFECTS = {
  rain: {
    label: 'RAIN', goals: 1.04, drain: 1,
    hurts: { group: 'tempo', key: 'slow', own: 0.92 },
    note: 'Slick pitch. Passes skid away.',
    tip: 'Avoid SLOW tempo in the wet.',
  },
  wind: {
    label: 'WIND', goals: 0.97, drain: 1,
    hurts: { group: 'tempo', key: 'fast', own: 0.92 },
    note: 'Long balls hang and drift.',
    tip: 'Windy: avoid FAST tempo.',
  },
  heat: {
    label: 'HEAT', goals: 1, drain: 1.3,
    hurts: { group: 'pressing', key: 'high', own: 0.94 },
    note: 'Legs tire about 30% faster.',
    tip: 'HIGH PRESS will burn your legs out.',
  },
  snow: {
    label: 'SNOW', goals: 0.85, drain: 1.1,
    hurts: { group: 'tempo', key: 'fast', own: 0.94 },
    note: 'Heavy pitch. Goals are rare.',
    tip: 'Snow: FAST tempo gets bogged down.',
  },
  cold: {
    label: 'COLD', goals: 0.95, drain: 1,
    hurts: null,
    note: 'A cold, cagey night.',
    tip: 'Expect a tight game.',
  },
};

// WMO weather codes, as used by Open-Meteo
const SNOW = [71, 73, 75, 77, 85, 86];
const RAIN = [51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99];

function sky(code) {
  if (code === 0) return 'Clear';
  if (code <= 2) return 'Sunny spells';
  if (code === 3) return 'Cloudy';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (SNOW.includes(code)) return 'Snow';
  if (code >= 95) return 'Thunder';
  if (code >= 80) return 'Showers';
  return 'Rain';
}

// Raw numbers -> the full report.
export function describe(raw) {
  const keys = [];
  if (SNOW.includes(raw.code)) keys.push('snow');
  else if (RAIN.includes(raw.code) || raw.rain >= 0.3) keys.push('rain');
  if (raw.wind >= 28) keys.push('wind');
  if (raw.temp >= 26) keys.push('heat');
  if (raw.temp <= 3 && !keys.includes('snow')) keys.push('cold');
  // "RAIN · WIND", or "RAIN·WIND·COLD" when three need to fit in 15 columns
  const names = keys.map((k) => EFFECTS[k].label);
  const label = names.join(' · ').length <= 15 ? names.join(' · ') : names.join('·');
  return { ...raw, keys, sky: raw.sky || sky(raw.code), label: keys.length ? label : 'FINE' };
}

// ---------- the effects (engine.js) ----------

const effects = (weather) => (weather?.keys ?? []).map((k) => EFFECTS[k]).filter(Boolean);

// multiplies the goals of both sides
export const goalFactor = (weather) => effects(weather).reduce((f, e) => f * e.goals, 1);

// multiplies how fast players tire
export const drainFactor = (weather) => effects(weather).reduce((f, e) => f * e.drain, 1);

// multiplies the goals of a side playing these tactics in this weather
export function weatherEdge(tactics, weather) {
  if (!tactics) return 1;
  return effects(weather).reduce((f, e) => (e.hurts && tactics[e.hurts.group] === e.hurts.key ? f * e.hurts.own : f), 1);
}

// The conditions your tactics walk into: [{ label, tip, ... }] for each one
// (tips fit after " ✗ " on one row)
// that punishes what you picked.
export function weatherWarnings(tactics, weather) {
  return effects(weather).filter((e) => e.hurts && tactics?.[e.hurts.group] === e.hurts.key);
}

// Isolate the weather multipliers in expectedGoals and the per-minute
// energy drain. These figures are relative to the same team on a fine day.
export function matchImpact(weather, tactics) {
  const warnings = weatherWarnings(tactics, weather);
  const tempo = warnings.some(e => e.hurts.group === 'tempo');
  const press = warnings.some(e => e.hurts.group === 'pressing');
  let advice;
  if (tempo && press) advice = 'Set NORMAL tempo and press.';
  else if (tempo) advice = 'Switch to NORMAL tempo.';
  else if (press) advice = 'Switch to NORMAL pressing.';
  else if (weather?.keys.includes('heat')) advice = 'Plan early substitutions.';
  else if (weather?.keys.includes('cold') && weather.keys.length === 1) advice = 'Expect a tight game.';
  else advice = `Keep ${(tactics?.tempo ?? 'normal').toUpperCase()} tempo.`;
  const base = goalFactor(weather);
  const edge = weatherEdge(tactics, weather);
  return {
    goals: percent(base * edge),
    base: percent(base),
    drain: percent(drainFactor(weather)),
    penalty: percent(edge),
    advice,
  };
}

const percent = factor => Math.round((factor - 1) * 100);
export const signedPercent = n => (n > 0 ? '+' : '') + n + '%';

export function penaltyNote(key, metric = 'xG') {
  const { hurts } = EFFECTS[key];
  if (!hurts) return '';
  const tactic = hurts.group === 'tempo' ? hurts.key.toUpperCase() + ' tempo' : 'HIGH PRESS';
  return `${tactic} cuts ${metric} by ${-percent(hurts.own)}%.`;
}

// ---------- no connection ----------

// A believable guess for this time of year in a European city, the same
// every time for the same city and matchday.
const MONTHLY = [4, 5, 8, 11, 15, 19, 22, 21, 17, 13, 8, 5]; // °C, Jan-Dec

export function estimate(city, md) {
  let seed = [...`${city}-${md}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const month = new Date().getMonth();
  const temp = Math.round(MONTHLY[month] + (random() - 0.5) * 8);
  const wet = random() < (month <= 2 || month >= 9 ? 0.45 : 0.3);
  const wind = Math.round(6 + random() * 30);
  const code = wet ? (temp <= 1 ? 73 : 61) : random() < 0.5 ? 3 : 1;
  return { temp, rain: wet ? 1 : 0, wind, code };
}
