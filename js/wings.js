// The wings: the screen is widescreen, the teletext page sits in the middle,
// and the spaces either side show pictures for what is on the page:
// club badges and player photos (data/photos.json, from TheSportsDB).
//
//   your club + your best player   |  page  |  the next opponent + his best
//
// During a live match on P302 the wings turn into the two benches' view,
// like a manager's touchline screen: each side's formation and plan, and
// every player on the pitch with his legs left and his cards (livePanel).
//
// A page can put someone in the right wing instead (a player in contract
// talks, a transfer target, a club on P200) with showFeature(). Redrawn
// whenever the TV draws a page or a page says its state changed.

import { loadSave, atTitle } from './save.js';
import { getClub, getSquad, allClubIds, photoOf, bioOf, ageOf } from './data.js';
import { shortName, shapeOf } from './game/squad.js';
import { INSTRUCTIONS, DEFAULT_TACTICS } from './game/tactics.js';
import { STYLES } from './game/scout.js';
import { subsLeft } from './game/engine.js';
import { albumNumber } from './scouting.js';
import { statsOf, average } from './game/stats.js';
import { userFixture, MATCHDAYS, seasonLabel } from './game/season.js';
import { getReplay } from './game/live.js';

const left = document.querySelector('#wing-left');
const right = document.querySelector('#wing-right');
const page = document.querySelector('#page');

let feature = null; // { club, player? } chosen by the page on screen
const rendered = new WeakMap();
let shown = '';     // what the wings show now, so nothing redraws for no reason

// e.g. showFeature({ player: 'Pedri', club: 133739 }) or showFeature(null)
export function showFeature(f) {
  feature = f;
  update();
}

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// a head and shoulders, for players without a photo
const NOBODY = '<svg viewBox="0 0 100 110" aria-hidden="true">' +
  '<circle cx="50" cy="34" r="20"/><path d="M8 110c0-30 18-48 42-48s42 18 42 48z"/></svg>';

function badge(clubId, big = false) {
  const club = getClub(clubId);
  if (!club) return '';
  const img = club.badge ? `<img src="${club.badge}/small" alt="" decoding="async">` : '';
  return `<div class="wing-badge${big ? ' big' : ''}">${img}<span>${esc(club.short)}</span></div>`;
}

// The title screen still links straight to P200. Inside the TV the same
// portrait is a two-sided collection card with a profile or season totals.
function player(p, glow = 'white', clubId, save) {
  if (!p) return '';
  const photo = photoOf(p.name);
  const face = photo ? `<img src="${esc(photo)}/small" alt="" decoding="async" data-face>` : NOBODY;
  const club = getClub(clubId);
  const kit = club?.colours?.find(c => /^#[0-9a-f]{6}$/i.test(c) && !/^#(ffffff|000000)$/i.test(c));
  const style = `--glow:var(--tt-${glow})${kit ? ';--kit-ink:' + kit : ''}`;
  const name = shortName(p.name);
  const chip = `<span class="wing-chip"><b>${p.rating}</b>${p.pos}</span>`;
  if (document.body.dataset.view !== 'tv') {
    return `<div class="wing-player" style="${style}"><div class="wing-photo">${face}${chip}</div>` +
      `<div class="wing-name">${esc(name)}</div></div>`;
  }

  const number = `<span class="album-number"><b>${esc(club?.short || 'FC')}</b> Nº ${albumNumber(p.name)}</span>`;
  return `<button type="button" class="wing-player" data-flip aria-pressed="false" ` +
    `title="Flip ${esc(p.name)}’s card" style="${style};--letters:${name.length}">` +
    `<span class="player-front">${number}` +
    `<span class="wing-photo">${face}${chip}<span class="flip-tab">↻ FLIP</span></span>` +
    `<span class="wing-name">${esc(name)}</span></span>` +
    `<span class="player-back" aria-hidden="true">${number}${reverse(p, save)}</span></button>`;
}

function reverse(p, save) {
  const age = ageOf(p, save?.season?.number);
  const { nat, born } = bioOf(p);
  const line = save?.season && statsOf(save, p.name);
  const facts = line
    ? [['Apps', line.apps], ['Minutes', line.mins], ['Goals', line.goals], ['Assists', line.assists], ['Avg. mark', average(line)]]
    : [['Rating', p.rating], ['Position', p.pos], ['Role', p.role], ['Age', age], ['Born', born?.slice(0, 4)]];
  const bio = [nat, line && age ? 'Age ' + age : null].filter(Boolean).join(' · ');
  return `<strong>${esc(p.name)}</strong><span class="player-bio">${esc(bio)}</span>` +
    `<span class="card-season">${line ? seasonLabel(save.season) : 'PROFILE'} <b>↻</b></span>` +
    facts.map(([label, value]) => `<span class="card-fact">${label}<b>${esc(value ?? '–')}</b></span>`).join('');
}

function flipCard(event) {
  const card = event.target.closest('[data-flip]');
  if (!card) return;
  const toBack = card.getAttribute('aria-pressed') === 'false';
  card.setAttribute('aria-pressed', String(toBack));
  card.querySelector('.player-front').setAttribute('aria-hidden', String(toBack));
  card.querySelector('.player-back').setAttribute('aria-hidden', String(!toBack));
}

function report(clubId, scouting) {
  const { rank, size, stadium, town, difficulty, goal } = scouting;
  const club = getClub(clubId);
  return '<div class="scout-report">' +
    `<div class="scout-heading">Scout report</div>${badge(clubId, true)}` +
    `<div class="scout-rank"><span>Strength<b>${club.strength}</b></span><span>XI rank<b>${rank}/${size}</b></span></div>` +
    `<div class="scout-home"><small>Home ground</small>${esc(stadium)}<em>${esc(town)}</em></div>` +
    `<div class="scout-level" data-level="${difficulty}"><small>Difficulty</small><b>${difficulty}</b></div>` +
    `<div class="scout-goal"><small>Board target</small><b>${esc(goal.short)}</b></div></div>`;
}

// a club's best player (your players' growth counts)
function star(clubId, save) {
  const plus = (name) => (clubId === save?.clubId ? save.squadState?.[name]?.plus ?? 0 : 0);
  return getSquad(clubId)
    .map((p) => ({ ...p, rating: p.rating + plus(p.name) }))
    .sort((a, b) => b.rating - a.rating)[0];
}

function find(name, clubId, save) {
  const p = getSquad(clubId).find((x) => x.name === name);
  return p && { ...p, rating: p.rating + (clubId === save?.clubId ? save.squadState?.[name]?.plus ?? 0 : 0) };
}

// ---------- the live match: one side's touchline screen ----------

const ORDER = { GK: 0, DF: 1, MF: 2, FW: 3 };
const legsColour = (n) => (n >= 75 ? 'green' : n >= 55 ? 'yellow' : 'red');
const instruction = (group, key) => INSTRUCTIONS[group].find((i) => i.key === key)?.label ?? '';

// your side: the shape and the three instructions you set on P330.
// theirs: the shape and the way they play (the scout's word for it).
function planOf(us, clubId, mine) {
  if (mine) {
    const t = { ...DEFAULT_TACTICS, ...(us.tactics ?? {}) };
    return `<div class="lp-shape">${esc(t.formation)}</div>` +
      '<div class="lp-chips">' +
      // "NORMAL" alone could be either: say which
      [instruction('mentality', t.mentality),
        t.pressing === 'normal' ? 'MID PRESS' : instruction('pressing', t.pressing),
        `${instruction('tempo', t.tempo)} TEMPO`]
        .map((text) => `<span>${esc(text)}</span>`).join('') + '</div>';
  }
  const style = STYLES[us.style];
  return `<div class="lp-shape">${esc(shapeOf(clubId))}</div>` +
    (style ? `<div class="lp-chips"><span>${esc(style.label)}</span></div><div class="lp-note">${esc(style.blurb)}</div>` : '');
}

// one player on the pitch: position, name, cards, a bar of the legs he has left
function legsRow(p, us) {
  const off = us.sentOff.includes(p.name);
  const legs = Math.round(p.energy ?? 100);
  const surname = shortName(p.name);
  // always a card slot, so the legs bars line up
  const card = `<i class="lp-card ${off ? 'red' : us.booked.includes(p.name) ? 'yellow' : 'none'}"></i>`;
  return `<li class="${off ? 'off' : ''}"><span class="lp-pos">${p.pos}</span>` +
    `<span class="lp-name" title="${esc(p.name)}" style="--letters:${surname.length}">${esc(surname)}</span>${card}` +
    `<span class="lp-legs" title="${legs}%"><b class="bg-${off ? 'white' : legsColour(legs)}" style="width:${off ? 0 : legs}%"></b></span></li>`;
}

function livePanel(replay, sideKey, save) {
  const us = replay.match.sides[sideKey];
  const clubId = replay[sideKey];
  const club = getClub(clubId);
  const mine = clubId === save?.clubId;
  const players = [...us.eleven].sort((a, b) => ORDER[a.pos] - ORDER[b.pos]);
  const tired = players.filter((p) => !us.sentOff.includes(p.name) && (p.energy ?? 100) < 55).length;
  const foot = mine
    ? `SUBS LEFT <b>${subsLeft(replay.match, sideKey)}</b>${tired ? ` · <em>${tired} TIRED</em>` : ''}`
    : (tired ? `<em>${tired} TIRED</em>` : 'LEGS OK');
  return `<div class="live-panel${mine ? ' mine' : ''}">` +
    `<div class="lp-head">${club?.badge ? `<img src="${club.badge}/tiny" alt="">` : ''}` +
    `<span>${esc(club?.short ?? '')}</span><small>${sideKey.toUpperCase()}</small></div>` +
    planOf(us, clubId, mine) +
    `<ul class="lp-list">${players.map((p) => legsRow(p, us)).join('')}</ul>` +
    `<div class="lp-foot">${foot}</div></div>`;
}

const label = (text) => `<div class="wing-label">${esc(text)}</div>`;
const side = (clubId, save, glow, tag) => (tag ? label(tag) : '') + badge(clubId) + player(star(clubId, save), glow, clubId, save);

// two clubs for the front page and the title screen, chosen once
const pair = (() => {
  let ids = null;
  return () => {
    if (!ids) {
      const all = allClubIds();
      const a = all[Math.floor(Math.random() * all.length)];
      const rest = all.filter((id) => id !== a);
      ids = [a, rest[Math.floor(Math.random() * rest.length)]];
    }
    return ids;
  };
})();

// A returning manager's own club takes the left side of the demo.
export function demoPair(save) {
  const a = save?.clubId || 133604; // Arsenal
  const b = a === 133738 ? 133604 : 133738; // Real Madrid
  return [a,b];
}

function view() {
  const number = Number(document.body.dataset.page);
  const save = loadSave();
  const mine = save?.clubId;
  const glow = save?.colour ?? 'cyan';

  // a page has picked someone to show on the right
  if (document.body.dataset.view === 'home') {
    // The two portraits and the score use the same teams as the demo.
    const [a,b] = demoPair(save);
    const pick = (id, colour) => {
      const club = getClub(id);
      return `<a class="screen-club" aria-label="View ${esc(club.name)}" href="#p200/${id}">${side(id,save,colour)}</a>`;
    };
    return [pick(a,'yellow'),pick(b,'cyan')];
  }
  if (feature?.scout) {
    return [report(feature.club, feature.scout),
      label('KEY MAN') + player(feature.scout.player, 'white', feature.club)];
  }
  if (feature?.player && feature.club) {
    const p = find(feature.player, feature.club, save);
    const theirs = feature.club !== mine;
    return [
      badge(mine ?? feature.club, true),
      (theirs ? badge(feature.club) : '') + player(p, theirs ? 'white' : glow, feature.club, save),
    ];
  }
  if (feature?.club) return [label('SCOUTING') + badge(feature.club, true), label('KEY MAN') + player(star(feature.club, save),'white',feature.club,save)];

  // no club yet, or the title screen: two clubs, face to face
  if (!mine || atTitle()) {
    const [a, b] = mine ? [mine, pair()[1] === mine ? pair()[0] : pair()[1]] : pair();
    return [side(a, save, mine ? glow : 'cyan'), side(b, save, 'magenta')];
  }
  // Keep both clubs on screen through the final whistle. The scorecard
  // shows the best player from each side until the manager moves on.
  const replay = number === 302 && page.querySelector('#p302-live') && getReplay();
  if (replay) {
    return ['home', 'away'].map(key => {
      if (!replay.done) return livePanel(replay, key, save);
      const id = replay[key];
      const best = save.lastMatch?.report?.ratings[key]?.[0];
      const featured = best && find(best.name, id, save);
      const mark = featured ? ' · ' + best.rating.toFixed(1) : '';
      return label(key.toUpperCase() + mark) + badge(id) +
        player(featured || star(id, save), id === mine ? glow : 'white', id, save);
    });
  }
  if (save.sacked) return [badge(mine, true) + label('SACKED'), ''];

  // otherwise: you, and who you play next
  const fixture = save.season.played < MATCHDAYS && userFixture(save.season, mine);
  if (!fixture) return [side(mine, save, glow, 'YOU'), label('SEASON OVER')];
  const home = fixture.home === mine;
  const them = home ? fixture.away : fixture.home;
  return [side(mine, save, glow, 'YOU'), side(them, save, 'white', `NEXT · ${home ? 'HOME' : 'AWAY'}`)];
}

function update() {
  if (!left || !right) return;
  const home = document.body.dataset.view === 'home';
  if (!home && document.body.dataset.view !== 'tv') return;
  let html;
  try {
    html = view();
  } catch {
    return; // data not loaded yet
  }
  const key = html.join('|');
  if (key === shown) return;
  shown = key;
  for (const [wing, content] of [[left, html[0]], [right, html[1]]]) {
    // Keep a flipped card and its focus when only the other wing changes,
    // e.g. when a stadium lookup comes back after a club preview.
    if (rendered.get(wing) === content) { wing.classList.remove('fading'); continue; }
    // the live panels change every minute: swap them in place, no fade
    if (content.startsWith('<div class="live-panel') && wing.firstElementChild?.classList.contains('live-panel')) {
      rendered.set(wing, content);
      wing.innerHTML = content;
      continue;
    }
    wing.classList.add('fading');
    setTimeout(() => {
      if (shown !== key) return;
      rendered.set(wing, content);
      wing.innerHTML = content;
      // Only the home links, scouting report and collection cards are interactive or informative.
      if (home || wing.querySelector('[data-flip], .scout-report')) wing.removeAttribute('aria-hidden');
      else wing.setAttribute('aria-hidden', 'true');
      // no photo after all (offline, or gone from TheSportsDB): the outline
      wing.querySelectorAll('img[data-face]').forEach((img) => {
        img.addEventListener('error', () => img.replaceWith(document.createRange().createContextualFragment(NOBODY)));
      });
      wing.classList.remove('fading');
    }, home ? 0 : 160);
  }
}

// The portrait set has no side columns. The CARDS key brings up the same
// two-sided cards without squeezing the 40-column page or moving the remote.
function smallScreenAlbum() {
  const dialog = document.createElement('dialog');
  dialog.id = 'pocket-album';
  dialog.setAttribute('aria-labelledby','pocket-title');
  dialog.innerHTML = '<header><h2 id="pocket-title">Player cards</h2>' +
    '<button type="button" aria-label="Close player cards" autofocus>×</button></header>' +
    '<div class="pocket-cards"></div><p>Tap a card to turn it over.</p>';
  document.getElementById('screen').append(dialog);
  const cards = dialog.querySelector('.pocket-cards');
  document.getElementById('open-album').onclick = () => {
    const items = [...document.querySelectorAll('.wing [data-flip]')];
    if (!items.length) return;
    cards.replaceChildren(...items.map(item => item.cloneNode(true)));
    dialog.showModal();
  };
  dialog.querySelector('header button').onclick = () => dialog.close();
  dialog.addEventListener('click', e => {
    if (e.target === dialog) dialog.close();
    else flipCard(e);
  });
  dialog.addEventListener('error', e => {
    if (e.target.matches?.('[data-face]')) e.target.outerHTML = NOBODY;
  },true);
  const close = () => { if (dialog.open) dialog.close(); };
  document.addEventListener('ttfc:page',close);
  matchMedia('(max-width:760px) and (max-aspect-ratio:8/5)').addEventListener('change',close);
}

export function setupWings() {
  if (!page) return;
  smallScreenAlbum();
  left?.addEventListener('click', flipCard);
  right?.addEventListener('click', flipCard);
  new MutationObserver(update).observe(page, { childList: true });
  document.addEventListener('ttfc:nav', update);
  // every minute of a live match (P302 sends it)
  document.addEventListener('ttfc:minute', update);
  // a new page starts with nothing featured
  window.addEventListener('hashchange', () => {
    feature = null;
  });
  update();
}
