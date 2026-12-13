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
import { getClub, getSquad, allClubIds, photoOf, allPlayerNames } from './data.js';
import { shortName, shapeOf } from './game/squad.js';
import { INSTRUCTIONS, DEFAULT_TACTICS } from './game/tactics.js';
import { STYLES } from './game/scout.js';
import { subsLeft } from './game/engine.js';
import { userFixture, MATCHDAYS } from './game/season.js';
import { getReplay } from './game/live.js';

const left = document.querySelector('#wing-left');
const right = document.querySelector('#wing-right');
const page = document.querySelector('#page');

let feature = null; // { club, player? } chosen by the page on screen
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

// A collection number, independent of the player's actual shirt number.
let album;
function player(p, glow = 'white', clubId) {
  if (!p) return '';
  const photo = photoOf(p.name);
  const face = photo ? `<img src="${photo}/small" alt="" decoding="async" data-face>` : NOBODY;
  const club = getClub(clubId);
  const kit = club?.colours?.find(c => /^#[0-9a-f]{6}$/i.test(c) && !/^#(ffffff|000000)$/i.test(c));
  if (!album) album = new Map([...allPlayerNames()].sort().map((name,i)=>[name,i+1]));
  const serial = String(album.get(p.name) ?? 'YTH').padStart(3,'0');
  const trim = kit ? `;--kit-ink:${kit}` : '';
  const number = document.body.dataset.view === 'tv'
    ? `<span class="album-number"><b>${esc(club?.short || 'FC')}</b> Nº ${serial}</span>` : '';
  return `<div class="wing-player" style="--glow:var(--tt-${glow})${trim}">` + number +
    `<div class="wing-photo">${face}<span class="wing-chip"><b>${p.rating}</b>${p.pos}</span></div>` +
    `<div class="wing-name">${esc(shortName(p.name))}</div></div>`;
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
  // always a card slot, so the legs bars line up
  const card = `<i class="lp-card ${off ? 'red' : us.booked.includes(p.name) ? 'yellow' : 'none'}"></i>`;
  return `<li class="${off ? 'off' : ''}"><span class="lp-pos">${p.pos}</span>` +
    `<span class="lp-name">${esc(shortName(p.name))}</span>${card}` +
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
const side = (clubId, save, glow, tag) => (tag ? label(tag) : '') + badge(clubId) + player(star(clubId, save), glow, clubId);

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
  const number = Number(location.hash.match(/^#p(\d{3})$/)?.[1] ?? 100);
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
  if (feature?.player && feature.club) {
    const p = find(feature.player, feature.club, save);
    const theirs = feature.club !== mine;
    return [
      badge(mine ?? feature.club, true),
      (theirs ? badge(feature.club) : '') + player(p, theirs ? 'white' : glow, feature.club),
    ];
  }
  if (feature?.club) return [label('SCOUTING') + badge(feature.club, true), label('KEY MAN') + player(star(feature.club, save),'white',feature.club)];

  // no club yet, or the title screen: two clubs, face to face
  if (!mine || atTitle()) {
    const [a, b] = mine ? [mine, pair()[1] === mine ? pair()[0] : pair()[1]] : pair();
    return [side(a, save, mine ? glow : 'cyan'), side(b, save, 'magenta')];
  }
  if (save.sacked) return [badge(mine, true) + label('SACKED'), ''];

  // a match on: home on the left, away on the right, each as its bench
  // sees it (formation, plan, legs and cards)
  const replay = getReplay();
  if (replay && !replay.done && number === 302) {
    return [livePanel(replay, 'home', save), livePanel(replay, 'away', save)];
  }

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
  for (const wing of [left,right]) {
    if (home) wing.removeAttribute('aria-hidden');
    else wing.setAttribute('aria-hidden','true');
  }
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
    if (wing.innerHTML === content) { wing.classList.remove('fading'); continue; }
    // the live panels change every minute: swap them in place, no fade
    if (content.startsWith('<div class="live-panel') && wing.firstElementChild?.classList.contains('live-panel')) {
      wing.innerHTML = content;
      continue;
    }
    wing.classList.add('fading');
    setTimeout(() => {
      if (shown !== key) return;
      wing.innerHTML = content;
      // no photo after all (offline, or gone from TheSportsDB): the outline
      wing.querySelectorAll('img[data-face]').forEach((img) => {
        img.addEventListener('error', () => img.replaceWith(document.createRange().createContextualFragment(NOBODY)));
      });
      wing.classList.remove('fading');
    }, home ? 0 : 160);
  }
}

export function setupWings() {
  if (!page) return;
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
