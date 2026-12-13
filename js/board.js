// Front cover, club carousel and page index.
import { data, getClub } from './data.js';
import { esc } from './teletext.js';
import { loadSave, atTitle, showTitle } from './save.js';
import { getReplay, pause } from './game/live.js';
import { seasonLabel, MATCHDAYS } from './game/season.js';
import { goTo } from './router.js';
import { isMuted } from './sound.js';
import { setupStadiums } from './stadiums.js';
import { isOn, togglePower } from './tv.js';

const $ = (s) => document.querySelector(s);
const guide = $('#guide');
const wall = $('#badge-wall');
const play = $('#play-now');
const headline = $('.lede');
const intro = headline.innerHTML;
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const pages = {
  100:'Office',101:'How to play',110:'This week',120:'News',121:'Transfer wire',130:'Squad',
  140:'Contracts',150:'Career',160:'Transfers',170:'Boardroom',180:'Job centre',190:'Coaches',
  200:'Club select',301:'League table',302:'Live match',305:'Club profile',310:'Team sheet',
  330:'Tactics',400:'Weather',
};

function changeView() {
  const save = loadSave();
  const club = save?.clubId && getClub(save.clubId);
  const home = document.body.dataset.view === 'home';
  if (guide.open) guide.close();
  if ($('#forecast').open) $('#forecast').close();
  if (!isOn()) togglePower();
  if (home) {
    play.href = club ? '#p100' : '#p200';
    play.querySelector('span').textContent = club ? 'Continue' : 'Play now';
    if (club) {
      const replay = getReplay();
      const progress = save.sacked ? 'Looking for a new club' : replay && !replay.done ? 'Match paused'
        : save.season.played >= MATCHDAYS ? 'Season over' : 'Matchday ' + (save.season.played + 1);
      headline.innerHTML = `<strong>${esc(club.name)}</strong> · ${seasonLabel(save.season)} · ${progress}<br>Your career is saved in this browser.`;
    } else headline.innerHTML = intro;
  }
  if (!home) $('#screen').focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
}

// The five country groups are interleaved to show a cross-section in the
// first row. Each card deep-links to that club, not just its country.
function drawClubs(tier) {
  const groups = tier === 1 ? data.leagues : data.second;
  const clubs = groups.flatMap((g,i) => g.clubs.map((c,j) => ({...c, country:g.name, flag:g.key, order:j*groups.length+i})));
  const featured = ['ARS','RMA','INT','BVB','PSG','LIV'];
  const order = c => featured.includes(c.short) ? featured.indexOf(c.short) : featured.length + c.order;
  clubs.sort((a,b) => order(a)-order(b));
  const tabs = document.querySelectorAll('.wall-tabs button');
  tabs.forEach(tab => {
    const selected = Number(tab.dataset.tier) === tier;
    tab.setAttribute('aria-selected',selected);
    tab.tabIndex = selected ? 0 : -1;
    if (selected) wall.setAttribute('aria-labelledby',tab.id);
  });
  wall.innerHTML = clubs.map(c => {
    const kit = c.colours.find(v => !/^#(?:f{6}|0{6})$/i.test(v)) || '#3a4960';
    return `<a class="sticker" href="#p200/${c.id}" style="--kit:${kit}" aria-label="${esc(c.name)}, ${esc(c.country)}">
      <span class="swatch" data-code="${c.short}"><span class="flag ${c.flag}"></span><strong>${c.short}</strong><img alt="" loading="lazy" src="${c.badge}/small"></span>
      <span class="club-label">${esc(c.name)}<svg class="ico" aria-hidden="true"><use href="#arrow"/></svg></span></a>`;
  }).join('');
  wall.scrollLeft = 0;
}

function slide(dir) {
  const step = wall.children[1].offsetLeft - wall.children[0].offsetLeft;
  const max = wall.scrollWidth - wall.clientWidth;
  let left = wall.scrollLeft + dir * step * Math.round(wall.clientWidth / step);
  if (dir === 1 && wall.scrollLeft > max-3) left = 0;
  if (dir === -1 && wall.scrollLeft < 3) left = max;
  wall.scrollTo({left,behavior:reduce.matches ? 'instant':'smooth'});
}

function openGuide() {
  const active = loadSave()?.clubId && !atTitle();
  const list = active ? Object.keys(pages) : [100,101,200,400];
  $('#guide-list').innerHTML = list.map(n => {
    const label = !active && n == 100 ? 'Home' : pages[n];
    return `<a href="#p${n}"><b>${n}</b>${label}</a>`;
  }).join('') + (active ? '<a href="#p100" data-home><b>OUT</b>Save &amp; exit</a>' :
    '<a href="#p100/2"><b>TV</b>Classic TV</a>') + '<a href="#p101/2"><b>INFO</b>Credits</a>';
  $('.guide-hint').textContent = active ? 'Type any three-digit page number while playing.' : 'Pick a club to open training, transfers and matchday pages.';
  guide.showModal();
}

function syncSound() {
  $('#sound use').setAttribute('href',isMuted() ? '#silence':'#volume');
  $('#sound').setAttribute('aria-label',isMuted() ? 'Enable sound':'Mute sound');
}

export function setupBoard() {
  const programme = $('#programme');
  const articles = programme.querySelectorAll('article');
  const turn = programme.querySelector('[data-turn]');
  const back = programme.querySelector('[data-back-page]');
  let current = 0;
  function openPage(index) {
    current = index;
    articles.forEach((article, i) => { article.hidden = i !== index; });
    programme.dataset.sheet = String(index + 1);
    programme.querySelector('.programme-turn span').textContent = `0${index + 1} / 0${articles.length}`;
    back.disabled = !index;
    turn.textContent = index === articles.length - 1 ? 'Finish ✓' : 'Next page →';
    programme.scrollTop = 0;
  }
  turn.onclick = () => current === articles.length - 1 ? programme.close() : openPage(current + 1);
  back.onclick = () => openPage(current - 1);
  programme.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft' && current) openPage(current - 1);
    if (e.key === 'ArrowRight' && current < articles.length - 1) openPage(current + 1);
  });
  programme.querySelector('[data-end-programme]').onclick = () => programme.close();
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-about]')) return;
    openPage(0);
    programme.showModal();
  });
  document.addEventListener('ttfc:page',changeView);
  document.addEventListener('ttfc:sound',syncSound);
  syncSound();
  $('#guide-button').onclick = openGuide;
  $('[data-close]').onclick = () => guide.close();
  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.addEventListener('click',e => {
      const r = dialog.getBoundingClientRect();
      if (e.target === dialog && (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom)) dialog.close();
    });
  });
  document.addEventListener('click',e => {
    const a=e.target.closest('a[href^="#p"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    if (guide.open) guide.close();
    if (a.hasAttribute('data-home') || ((a === play || a.id === 'game-play-now' || a.id === 'sticky' && atTitle()) && loadSave()?.clubId)) {
      e.preventDefault();
      const leaving = a.hasAttribute('data-home');
      if (leaving) pause();
      showTitle(leaving && Boolean(loadSave()?.clubId));
      goTo(100);
    }
  });
  document.addEventListener('error',e => {
    if (e.target.matches?.('.swatch img, .wing-badge img')) e.target.remove();
  },true);
  drawClubs(1);
  const tabs = [...document.querySelectorAll('.wall-tabs button')];
  tabs.forEach((t,i) => {
    t.onclick = () => drawClubs(Number(t.dataset.tier));
    t.onkeydown = e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      tabs[1-i].click();
      tabs[1-i].focus();
    };
  });
  $('.prev').onclick = () => slide(-1);
  $('.next').onclick = () => slide(1);
  setupStadiums();
}
