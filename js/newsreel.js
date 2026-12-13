// The TV's running headlines. Only read what the manager has already seen:
// the other results for the current round exist as soon as the game starts.
import { loadSave, atTitle } from './save.js';
import { getClub, divisionName, tierOf } from './data.js';
import { userFixture, table, ordinal, seasonLabel } from './game/season.js';
import { matchDate, short } from './game/dates.js';
import { target } from './game/board.js';
import { windowOpen } from './game/transfers.js';
import { activeApproach } from './game/jobs.js';
import { knownWeather } from './api/weather.js';

const name = id => getClub(id).name;
const result = m => `${name(m.home)} ${m.hg}–${m.ag} ${name(m.away)}`;

function headlines(save, fixture, weather) {
  const { clubId, season, live, sacked, jobs, moves } = save;
  const club = name(clubId);
  const division = divisionName(tierOf(clubId));
  const lines = [];
  const offer = activeApproach(save);
  if (offer) lines.push(`${name(offer.clubId)} want you · Reply on page 180 before MD ${offer.expires}`);
  if (sacked) lines.push(`${club} part company with manager`);
  if (live) {
    const goal = live.match.events.filter(e => e.type === 'goal').pop();
    if (goal) lines.push(`${goal.player} scores for ${name(live[goal.side])} · ${goal.minute}'`);
    else lines.push(`${name(live.home)} v ${name(live.away)} at ${getClub(live.home).stadium}`);
  } else if (!season.played) {
    lines.push(season.number === 1 ? `${club} appoint new manager` : `${division} · ${seasonLabel(season)} opens`);
  }

  if (season.played) {
    const md = season.played - 1;
    const last = userFixture(season, clubId, md);
    const positions = table(season);
    const [first] = positions;
    const place = positions.findIndex(row => row.id === clubId) + 1;
    lines.push(`FT · ${result(last)}`);
    lines.push(fixture ? `${name(first.id)} top the ${division} on ${first.pts} pts`
      : `${name(first.id)} win the ${division} · ${first.pts} pts`);
    if (place > 1) lines.push(`${club} ${ordinal(place)} · ${positions[place - 1].pts} pts`);
    const elsewhere = season.rounds[md].filter(m => m.home !== clubId && m.away !== clubId && m.hg !== null)
      .sort((a,b) => b.hg + b.ag - a.hg - a.ag)[0];
    if (elsewhere) lines.push(`FT · ${result(elsewhere)}`);
  } else if (!sacked) {
    lines.push(`${club} board target ${target(clubId).short}`);
  }

  if (!sacked && fixture) {
    if (!live) lines.push(`${short(matchDate(season, fixture.md))} · ${name(fixture.home)} v ${name(fixture.away)}`);
    // Never broadcast the user's selected town or an offline estimate as real weather.
    if (weather && !weather.offline && Number.isFinite(weather.temp)) {
      const city = getClub(fixture.home).city;
      const where = weather.place === city ? city : 'Match conditions';
      lines.push(`${where} · ${weather.sky} · ${weather.temp}°C`);
    }
    lines.push(`Transfer window ${windowOpen(save) ? 'open' : 'closed'}`);
  } else if (sacked) {
    const offer = jobs?.ids?.find(id => jobs.tried?.[id] === 'offer');
    lines.push(offer ? `${name(offer)} offer you the job` : 'Manager vacancies · Page 180');
  } else {
    lines.push(`Season review · ${seasonLabel(season)} · Page 302`);
  }
  // Moves tagged with null are academy call-ups or expired contracts.
  const signing = moves?.slice().reverse().find(m => m.from && m.to);
  if (signing) lines.push(`Last deal · ${signing.player.name} joined ${name(signing.to)} from ${name(signing.from)}`);
  return lines;
}

export function setupNewsreel() {
  const ticker = document.querySelector('.ticker');
  const promos = ticker.querySelector('.ticker-track');
  const feed = document.createElement('div');
  feed.className = 'wire-feed';
  feed.innerHTML = `<button type="button" class="wire-switch"><i aria-hidden="true"></i><b></b></button>
    <div class="wire-window"><div class="wire-loop"></div></div>`;
  const button = feed.querySelector('button');
  const label = button.querySelector('b');
  const viewport = feed.querySelector('.wire-window');
  const loop = feed.querySelector('.wire-loop');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let lastEdition = '';
  let pending;

  function labelButton() {
    button.title = feed.classList.contains('still') ? 'Play headlines' : 'Pause headlines';
    button.setAttribute('aria-label', [label.textContent, button.title].filter(Boolean).join(' · '));
  }
  function setPaused(paused) {
    // A paused strip can be read by swiping. Match the crawl to that offset
    // when playback resumes, so the headline under the reader never jumps.
    const width = loop.offsetWidth / 2;
    const offset = width && (viewport.getBoundingClientRect().left - loop.getBoundingClientRect().left) % width;
    feed.classList.toggle('still', paused);
    labelButton();
    viewport.tabIndex = paused ? 0 : -1;
    viewport.scrollLeft = paused ? offset : 0;
    if (!paused && width) {
      const animation = loop.getAnimations()[0];
      if (animation) animation.currentTime = animation.effect.getTiming().duration * offset / width;
    }
  }
  setPaused(reduce.matches);
  reduce.addEventListener('change', () => setPaused(reduce.matches));
  button.onclick = () => setPaused(!feed.classList.contains('still'));
  viewport.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation();
  });

  function refresh() {
    clearTimeout(pending);
    pending = null;
    const save = document.body.dataset.view === 'tv' && !atTitle() && loadSave();
    if (!save?.clubId || !getClub(save.clubId)) {
      if (feed.isConnected) {
        ticker.replaceChildren(promos);
        ticker.setAttribute('aria-hidden', 'true');
        ticker.removeAttribute('role');
        ticker.removeAttribute('aria-label');
      }
      lastEdition = '';
      return;
    }

    const { clubId, season, live, jobs } = save;
    const fixture = userFixture(season, clubId);
    const weather = live ? live.match.weather : knownWeather(save);
    const score = live?.match.score;
    // Preserve the scroll position between pages and throughout quiet minutes.
    const key = JSON.stringify([clubId, season.number, season.played, fixture?.home, fixture?.away,
      score, save.sacked, save.moves?.length, jobs?.tried, activeApproach(save)?.clubId, weather?.sky, weather?.temp, weather?.offline]);
    if (key === lastEdition) return;
    const lines = headlines(save, fixture, weather);
    lastEdition = key;
    label.textContent = live
      ? `${getClub(live.home).short} ${score.home}–${score.away} ${getClub(live.away).short}`
      : 'News';
    labelButton();
    const group = document.createElement('div');
    for (const line of lines) {
      const item = document.createElement('span');
      item.textContent = line;
      group.append(item);
    }
    const copy = group.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    loop.replaceChildren(group, copy);
    loop.style.animationDuration = Math.max(28, lines.join('     ').length / 5.5) + 's';
    viewport.scrollLeft = 0;
    for (const animation of loop.getAnimations()) animation.currentTime = 0;
    if (!feed.isConnected) {
      ticker.removeAttribute('aria-hidden');
      ticker.setAttribute('role', 'region');
      ticker.setAttribute('aria-label', 'Football headlines');
      ticker.replaceChildren(feed);
    }
  }

  document.addEventListener('ttfc:page', refresh);
  // Coalesce the save, navigation and clock notifications for the same turn.
  for (const event of ['ttfc:save', 'ttfc:nav', 'ttfc:minute', 'ttfc:weather']) {
    document.addEventListener(event, () => { pending ??= setTimeout(refresh, 120); });
  }
}
