// The ticket beside the TV (#sticky): what the manager should do next,
// read from the save. Clicking it turns the TV to that page.
// Redrawn whenever the TV draws a new page and when a page says its state
// changed (kick-off, full time).

import { loadSave, atTitle } from './save.js';
import { getClub, allClubIds, secondClubIds } from './data.js';
import { getTeam } from './api/sportsdb.js';
import { MATCHDAYS, userFixture, seasonLabel } from './game/season.js';
import { getReplay } from './game/live.js';
import { calendar, MATCH_DAY, DAY_NAMES } from './game/calendar.js';

const sticky = document.querySelector('#sticky');
const play = document.querySelector('#game-play-now');

function note(save) {
  const club = save?.clubId && getClub(save.clubId);
  if (!club) return ['To do', 'Take a job', 'Page 200: pick from 40 clubs', 200];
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
  if (document.body.dataset.view !== 'tv') return;
  let tag;
  let title;
  let line;
  let page;
  try {
    const save = loadSave();
    if (save?.clubId && !atTitle()) return; // the active career has its own panels
    if (!document.querySelector('#game-badge-wall').childElementCount) badgeWall();
    play.href = save?.clubId && getClub(save.clubId) ? '#p100' : '#p200';
    play.textContent = !save?.clubId ? '▶ Play now' : atTitle() ? '▶ Continue' : '▶ Office';
    [tag, title, line, page] = note(save);
  } catch {
    return; // data not loaded or an odd save: leave the note as it is
  }
  sticky.querySelector('.sticky-tag').textContent = tag;
  sticky.querySelector('.sticky-title').textContent = title;
  sticky.querySelector('.sticky-line').textContent = line;
  sticky.href = `#p${page}`;
}

// The badge wall: one division's 20 clubs as tipped stickers, with a tab
// for each division. Each shows its short name at once and swaps in its
// badge image. The image address is kept in data/clubs.json ("badge"), so
// the wall doesn't have to ask TheSportsDB's rate-limited lookup; only a
// club without one is looked up.
// A sticker opens the preview on the relevant page of the club list.
const NOTES = {
  1: 'Manage a giant, or take a 2nd Division club up.',
  2: 'Start small: win promotion, then the title.',
};

function badgeWall(tier = 1) {
  const wall = document.querySelector('#game-badge-wall');
  if (!wall) return;
  const tilt = [-6, 4, -2, 7, -5, 3, -7, 5, -3, 6];
  const ids = tier === 2 ? secondClubIds() : allClubIds();
  wall.innerHTML = ids.map((id, i) => {
    const club = getClub(id);
    return `<a class="badge-sticker" href="#p200/${id}" data-club="${id}" style="--r:${tilt[i % tilt.length]}deg"` +
      ` title="${club.name}" aria-label="${club.name}"><span>${club.short}</span></a>`;
  }).join('');

  document.querySelectorAll('.poster-tabs [data-tier]').forEach((tab) =>
    tab.setAttribute('aria-selected', String(Number(tab.dataset.tier) === tier)));
  const note = document.querySelector('#game-wall-note');
  if (note) note.textContent = NOTES[tier];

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

export function setupPoster() {
  document.addEventListener('ttfc:page', update);
  document.querySelectorAll('.poster-tabs [data-tier]').forEach((tab) =>
    tab.addEventListener('click', () => badgeWall(Number(tab.dataset.tier))));
  document.addEventListener('ttfc:nav', update);
}
