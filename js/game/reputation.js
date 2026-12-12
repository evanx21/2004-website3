// The manager's reputation, 1-99: what the football world thinks of you.
// It lives in its own localStorage key (like the career record, career.js),
// so it follows you from club to club and decides which jobs you can get
// (jobs.js).
//
//   every match   (points - expected points) x 0.5: beat the odds, people notice
//   season end    title +10, target met +5, missed -3, and +1 for every place
//                 above the target
//   sacked        -6
//
//   ttfc-rep = { value, log: [{ delta, why }] }   value is kept to 0.1

const KEY = 'ttfc-rep';
const START = 45;
const LOG = 6;

function load() {
  try {
    const rep = JSON.parse(localStorage.getItem(KEY));
    if (rep && typeof rep.value === 'number') return rep;
  } catch {
    // fall through to a fresh start
  }
  return { value: START, log: [] };
}

export const reputation = () => Math.round(load().value);

export function changeRep(delta, why) {
  const rep = load();
  rep.value = Math.max(1, Math.min(99, rep.value + delta));
  if (why) rep.log = [...rep.log, { delta: Math.round(delta * 10) / 10, why }].slice(-LOG);
  try {
    localStorage.setItem(KEY, JSON.stringify(rep));
  } catch {
    // storage blocked: it lasts as long as the tab
  }
  return Math.round(rep.value);
}

export const repLog = () => load().log;

export function repWord(value = reputation()) {
  if (value >= 85) return 'World class';
  if (value >= 70) return 'Elite';
  if (value >= 55) return 'Respected';
  if (value >= 40) return 'Promising';
  if (value >= 25) return 'Journeyman';
  return 'Unknown';
}

// after every match (board.js): small steps, no log line
export const matchRep = (points, expected) => changeRep((points - expected) * 0.5);

// at the end of a season or a sacking (board.js); returns the change
export function seasonRep({ place, target, met, sacked }) {
  let delta = 0;
  if (place === 1) delta += 10;
  if (met) delta += 5 + Math.max(0, target - place);
  else delta -= 3;
  if (sacked) delta -= 6;
  const why = sacked ? 'Sacked' : place === 1 ? 'Champions!' : met ? 'Target met' : 'Target missed';
  changeRep(delta, why);
  return delta;
}
