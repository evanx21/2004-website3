// The ticket beside the TV (#sticky): what the manager should do next,
// read from the save. Clicking it turns the TV to that page.
// Redrawn whenever the TV draws a new page and when a page says its state
// changed (kick-off, full time).

import { loadSave, atTitle } from './save.js';
import { getClub, allClubIds } from './data.js';
import { getTeam } from './api/sportsdb.js';
import { MATCHDAYS, userFixture, seasonLabel } from './game/season.js';
import { getReplay } from './game/live.js';
import { calendar, MATCH_DAY, DAY_NAMES } from './game/calendar.js';

const sticky = document.querySelector('#sticky');

function note() {
  const save = loadSave();
  const club = save?.clubId && getClub(save.clubId);
  if (!club) return ['To do', 'Take a job', 'Page 200: pick from 20 clubs', 200];
  if (atTitle()) return ['Saved game', club.name, `${seasonLabel(save.season)} · press Continue`, 100];
  if (save.sacked) return ['Job hunt', `Sacked by ${club.short}`, 'Page 200: find a new club', 200];

  const replay = getReplay();
  if (replay && !replay.done) {
    return ['Match on', `${getClub(replay.home).short} v ${getClub(replay.away).short}`, 'Back to the touchline: 302', 302];
  }
  if (save.season.played >= MATCHDAYS) return ['Season over', club.name, 'Page 302: the review', 302];

  const fixture = userFixture(save.season, save.clubId);
  const home = fixture.home === save.clubId;
  const opponent = getClub(home ? fixture.away : fixture.home);
  const day = calendar(save).day;
  if (day === MATCH_DAY) return [`Matchday ${save.season.played + 1}`, `v ${opponent.name}`, `${home ? 'Home' : 'Away'} · kick off on 302`, 302];
  return [`${DAY_NAMES[day]} · MD ${save.season.played + 1}`, `v ${opponent.name} on Sat`, 'Plan the week: page 110', 110];
}

function update() {
  if (!sticky) return;
  let tag;
  let title;
  let line;
  let page;
  try {
    [tag, title, line, page] = note();
  } catch {
    return; // data not loaded or an odd save: leave the note as it is
  }
  sticky.querySelector('.sticky-tag').textContent = tag;
  sticky.querySelector('.sticky-title').textContent = title;
  sticky.querySelector('.sticky-line').textContent = line;
  sticky.href = `#p${page}`;
}

// The badge wall: all 20 clubs as tipped stickers. Each shows its short name
// at once and swaps in its badge image. The image address is kept in
// data/clubs.json ("badge"), so the wall doesn't have to ask TheSportsDB's
// rate-limited lookup for 20 clubs; only a club without one is looked up.
function badgeWall() {
  const wall = document.querySelector('#badge-wall');
  if (!wall) return;
  const tilt = [-6, 4, -2, 7, -5, 3, -7, 5, -3, 6];
  wall.innerHTML = allClubIds().map((id, i) => {
    const club = getClub(id);
    return `<a class="badge-sticker" href="#p200" data-club="${id}" style="--r:${tilt[i % tilt.length]}deg"` +
      ` title="${club.name}" aria-label="${club.name}"><span>${club.short}</span></a>`;
  }).join('');

  const show = (sticker, badge) => {
    if (!badge) return;
    const img = new Image();
    img.alt = '';
    img.onload = () => sticker.replaceChildren(img);
    img.src = `${badge}/small`;
  };
  wall.querySelectorAll('[data-club]').forEach((sticker) => {
    const id = Number(sticker.dataset.club);
    const known = getClub(id).badge;
    if (known) show(sticker, known);
    else getTeam(id).then((team) => show(sticker, team.badge)).catch(() => {}); // offline: the name stays
  });
}

export function setupBoard() {
  update();
  badgeWall();
  new MutationObserver(update).observe(document.querySelector('#page'), { childList: true });
  document.addEventListener('ttfc:nav', update);
}
