// The signal light on the TV's front panel. Every request to an outside
// service goes through tracked(), so the panel shows which service the set
// is talking to right now ("RECEIVING · OPEN-METEO") and whether the answer
// came back ("LIVE · OPEN-METEO · 14:02") or not ("NO SIGNAL").
// Answers kept in localStorage make no request, so the light stays as it was.

const NAMES = [
  ['thesportsdb', 'TheSportsDB'],
  ['open-meteo', 'Open-Meteo'],
  ['bigdatacloud', 'BigDataCloud'],
  ['cse2004', 'CSE 2004 API'],
];

const nameOf = (url) => NAMES.find(([host]) => url.includes(host))?.[1] ?? 'the web';
const clock = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

function show(state, text) {
  const signal = document.querySelector('#signal');
  if (!signal) return;
  signal.dataset.state = state;
  signal.querySelector('.signal-text').textContent = text;
}

export async function tracked(url, options) {
  const name = nameOf(url);
  show('rx', `Receiving · ${name}`);
  try {
    const response = await fetch(url, options);
    show(response.ok ? 'ok' : 'err', response.ok ? `Live · ${name} · ${clock()}` : `No signal · ${name}`);
    return response;
  } catch (error) {
    show('err', `No signal · ${name}`);
    throw error;
  }
}
