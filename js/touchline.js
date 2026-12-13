// Matchday paper inserts. Keep the teletext screen and its remote independent.
import { getClub, photoOf } from './data.js';
import { esc } from './teletext.js';
import { loadSave } from './save.js';
import { getReplay } from './game/live.js';
import { subsLeft } from './game/engine.js';
import { matchNumbers } from './game/report.js';
import { ordinal } from './game/season.js';
import { shortName } from './game/squad.js';

const $ = selector => document.querySelector(selector);
const left = $('#match-left');
const right = $('#match-right');
const sides = ['home','away'];
const minute = m => /^\d/.test(m) ? m + '′' : m;
const badge = club => `<span class="paper-badge"><b>${esc(club.short)}</b>${club.badge ? `<img src="${esc(club.badge)}/small" alt="">` : ''}</span>`;
const header = (title,tag='') => `<h3 class="card-head">${title}<span>${tag}</span></h3>`;
let active, lastEvents, lastScore, summary, selected;

function scoreboard(replay) {
  const {score} = replay.match;
  const team = s => `<span>${badge(getClub(replay[s]))}${esc(getClub(replay[s]).short)}</span>`;
  return `<div class="slip-score">${team('home')}<b>${score.home}–${score.away}</b>${team('away')}</div>`;
}

function comparisons(match) {
  const stats = matchNumbers(match);
  return [['possession','Possession'],['shots','Shots'],['onTarget','On target'],['fouls','Fouls'],['yellow','Yellows'],['red','Reds']].map(([key,label]) => {
    const a = stats.home[key], b = stats.away[key], unit = key === 'possession' ? '%' : '';
    return `<div class="slip-stat"><b>${a}${unit}</b>${label}<b>${b}${unit}</b>
      <i style="--share:${a + b ? a * 100 / (a+b) : 0}%" class="${a+b ? '' : 'no-stats'}"></i></div>`;
  }).join('');
}

function timeline(replay) {
  const events = replay.events.filter(e => e.side && e.minute !== 'FT');
  const log = $('#touch-feed');
  if (lastEvents === events.length) return;
  const offset = log.scrollTop;
  const top = log.firstElementChild;
  const anchor = top?.offsetTop;
  for (const event of events.slice(lastEvents)) {
    const {type, side, text} = event;
    const row = document.createElement('li');
    row.className = 'log-' + type;
    const line = text.replace(/^(?:Change: |Coach: |GOAL! )/, '').replace(/(\d)-(\d)/g,'$1‑$2');
    row.innerHTML = `<b>${esc(minute(event.minute))}</b><div><small>${esc(getClub(replay[side]).short)} · ${esc(type === 'sub' ? 'Change' : type)}</small>${esc(line)}</div>`;
    log.prepend(row);
  }
  if (offset > 4 && top) log.scrollTop = offset + top.offsetTop - anchor;
  lastEvents = events.length;
  $('#bench-count').innerHTML = sides.map(s =>
    `<span>${esc(getClub(replay[s]).short)} <b>${subsLeft(replay.match,s)}</b></span>`
  ).join('');
}

function inPlay(r, reset) {
  if (reset) {
    lastEvents = lastScore = null;
    left.innerHTML = `<article class="card">${header('Match stats','<time id="slip-clock"></time>')}
      <div id="slip-teams"></div><div class="slip-bars"></div></article>`;
    right.innerHTML = `<article class="card">${header('Match log','P302')}
      <ol id="touch-feed" tabindex="0" aria-label="Match events, newest first"></ol>
      <div class="bench-footer">Subs left<div id="bench-count"></div></div></article>`;
  }
  const time = r.clock[r.step];
  $('#slip-clock').textContent = time === 'HT' ? 'HT' : (r.paused ? 'Ⅱ ' : '● ') + (r.match.t ? minute(time) : '0′');
  const score = scoreboard(r);
  if (lastScore !== score) {
    $('#slip-teams').innerHTML = score;
    lastScore = score;
  }
  $('.slip-bars').innerHTML = comparisons(r.match);
  timeline(r);
}

function showTeam(side) {
  selected = side;
  for (const button of left.querySelectorAll('[data-ratings]')) {
    button.setAttribute('aria-pressed',String(button.dataset.ratings === side));
  }
  const list = $('#ratings-list');
  list.innerHTML = summary.ratings[side].map(p =>
    `<li><span>${esc(p.name)}</span><small>${p.minutes}′</small><b>${p.rating.toFixed(1)}</b></li>`
  ).join('');
  list.scrollTop = 0;
}

function ratings(r) {
  const best = sides.flatMap(side => summary.ratings[side].map(p => ({...p, side})))
    .sort((a,b) => b.rating-a.rating || b.goals-a.goals || b.assists-a.assists)[0];
  const face = best && photoOf(best.name);
  const star = best ? `<div class="star-player">
    ${face ? `<img src="${esc(face)}/small" alt="">` : ''}${badge(getClub(r[best.side]))}
    <div><small>Player of the match</small><strong>${esc(best.name)}</strong>
    <b>★ ${best.rating.toFixed(1)}</b> · ${esc(getClub(r[best.side]).short)}</div></div>` : '';
  left.innerHTML = `<article class="card">${header('Ratings','/10')}${star}
    <div class="rating-tabs">${sides.map(side => `<button type="button" data-ratings="${side}">${esc(getClub(r[side]).short)}</button>`).join('')}</div>
    <ol id="ratings-list" tabindex="0" aria-label="Player ratings"></ol></article>`;
  showTeam(r.side);
}

function result(r, game) {
  const { previous, position, pts, tier, champions } = summary;
  const move = previous ? previous - position : 0;
  const change = !previous ? 'Opening round' : !move ? 'No change' : `${move > 0 ? '▲' : '▼'} ${Math.abs(move)} from ${ordinal(previous)}`;
  const goals = sides.flatMap(s => game.scorers[s].map(g => ({...g, side:s})))
    .sort((a,b) => r.clock.indexOf(a.minute) - r.clock.indexOf(b.minute));
  right.innerHTML = `<article class="card">${header('Full time','MD ' + (r.md+1))}${scoreboard(r)}
    <ul class="goal-list">${goals.map(g => `<li><b>${esc(minute(g.minute))}</b><span>${esc(shortName(g.name))}</span>${esc(getClub(r[g.side]).short)}</li>`).join('') || '<li>No goals</li>'}</ul>
    <a class="slip-rank" href="#p301"><small>${tier === 2 ? '2nd Division' : 'Super League'} ↗</small>
    <strong>${ordinal(position)} · ${pts} pts</strong>${champions ? '★ Champions' : change}</a></article>
    <button class="press-copy card" type="button" data-paper><small>Final edition · No. ${String(game.md+1).padStart(2,'0')}</small>
    <strong>The Teletext Times</strong><span>Read the paper →</span></button>`;
}

function refresh() {
  const r = document.body.dataset.view === 'tv' && $('#p302-live') && getReplay();
  const stage = r && (r.done ? 'full' : 'live');
  if (!stage) {
    if (active) {
      delete document.body.dataset.stage;
      left.hidden = right.hidden = true;
      active = summary = null;
    }
    return;
  }
  const reset = active !== r.match || document.body.dataset.stage !== stage;
  if (!reset && r.done) return;
  const game = r.done && loadSave()?.lastMatch;
  if (r.done && !game?.report) return;
  active = r.match;
  document.body.dataset.stage = stage;
  left.hidden = right.hidden = false;
  if (!r.done) return inPlay(r, reset);
  summary = game.report;
  ratings(r);
  result(r,game);
}

export function setupMatchDesk() {
  left.addEventListener('click', e => {
    const side = e.target.closest('[data-ratings]')?.dataset.ratings;
    if (side && side !== selected) showTeam(side);
  });
  left.addEventListener('error',e => {
    if (e.target.matches?.('.star-player > img')) e.target.remove();
  },true);
  new MutationObserver(refresh).observe($('#page'),{childList:true});
  for (const event of ['ttfc:minute','ttfc:page']) document.addEventListener(event,refresh);
  let timer;
  const receipt = $('#save-receipt');
  const show = (ok) => {
    clearTimeout(timer);
    receipt.classList.toggle('failed',!ok);
    receipt.textContent = ok ? '✓  Game saved' : 'Save failed. Check browser storage.';
    timer = setTimeout(() => { receipt.textContent = ''; },ok ? 1550 : 5000);
  };
  document.addEventListener('ttfc:save', e => {
    if (e.detail?.explicit || (!e.detail?.live && document.body.dataset.view === 'tv')) show(true);
  });
  document.addEventListener('ttfc:save-error', () => show(false));
}
