// The manager's desk is a view of the existing save. Never generate fixtures,
// news, scores or training plans while painting it.
import { loadSave, atTitle } from './save.js';
import { getClub, tierOf, tableName } from './data.js';
import { esc } from './teletext.js';
import { table, userFixture, seasonLabel, ordinal } from './game/season.js';
import { matchDate, short } from './game/dates.js';
import { prep } from './game/club.js';
import { getReplay } from './game/live.js';
import { openClub } from './pages/p305.js';

const $ = s => document.querySelector(s);
const nick = $('#manager-name');
const nickKey = 'ttfc-manager-nickname';
const num = n => String(n).padStart(2,'0');
const compact = {
  ATH:'Athletic', ATM:'Atletico', MCI:'Man City', MUN:'Man Utd', TOT:'Spurs', BAY:'Bayern',
  RSO:'Sociedad', NFO:'Forest', VFB:'Stuttgart', SCF:'Freiburg', RBL:'Leipzig', LEV:'Leverkusen'
};
let lastRecord, lastTable, lastTasks, lastFixture;

// A nickname on the pass is optional. Keep it local and separate from the
// match save, which can change every second during live play.
function signature() {
  const read = () => {
    try { return localStorage.getItem(nickKey) || 'Gaffer'; }
    catch { return 'Gaffer'; }
  };
  nick.value = read();
  nick.addEventListener('focus', () => nick.select());
  nick.addEventListener('change', () => {
    const name = nick.value.trim().replace(/\s+/g,' ');
    nick.value = name.includes('@') ? read() : name || 'Gaffer';
    try { localStorage.setItem(nickKey, nick.value); } catch {}
  });
  nick.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') nick.value = read();
    if (e.key === 'Escape' || e.key === 'Enter') nick.blur();
  });
}

function crest(c) {
  return `<span class="paper-badge" aria-hidden="true"><b>${esc(c.short)}</b>` +
    (c.badge ? `<img src="${esc(c.badge)}/small" alt="" decoding="async">` : '') + '</span>';
}

function pass(save, club, row) {
  const label = seasonLabel(save.season);
  const key = [club.id,label,row.p,row.w,!!save.sacked].join('-');
  if (key === lastRecord) return;
  lastRecord = key;
  $('#pass-id').textContent = club.short + ' / ' + String(club.id).slice(-3);
  $('.pass-crest').innerHTML = crest(club);
  $('#pass-club').textContent = club.name;
  $('#pass-club').title = club.name;
  $('#pass-record').innerHTML = [['Season',label],['Played',row.p],['Win rate',(row.p ? Math.round(row.w*100/row.p) : 0)+'%']]
    .map(([k,v]) => `<span>${k}<b>${v}</b></span>`).join('');
  $('#appointment').textContent = save.sacked ? 'Released' : 'Appointed';
}

function standings(save, rows, index) {
  const tier = tierOf(save.clubId);
  const key = [save.clubId,tier,save.season.number,save.season.played].join('-');
  if (key === lastTable) return;
  lastTable = key;
  const list = index > 4 ? [...rows.slice(0,5), rows[index]] : rows.slice(0,5);
  const label = tier === 2 ? '2nd Division' : 'Super League';
  $('#positions').innerHTML = `<div class="table-key"><span>#</span><span>${label}</span><span>GD</span><span>Pts</span></div>` +
    list.map((row,i) => {
      const club = getClub(row.id);
      const gd = row.gf-row.ga;
      const rank = i === 5 ? index+1 : i+1;
      const label = esc(tableName(row.id));
      const title = compact[club.short] ? `<span class="full-name">${label}</span><span class="compact-name">${compact[club.short]}</span>` : label;
      return `<button type="button" class="position${row.id === save.clubId ? ' mine' : ''}" data-club="${row.id}" title="View ${esc(club.name)}">
        <b>${rank}</b><span>${crest(club)}<strong>${title}</strong></span><small>${gd>0 ? '+' : ''}${gd}</small><b>${row.pts}</b>
      </button>`;
    }).join('');
}

function agenda(save, index) {
  const md = save.season.played;
  const day = save.cal?.md === md ? save.cal.day : 0;
  const ready = prep(save);
  const started = !!save.live;
  const training = day>0 || (save.cal?.md === md && save.cal.planned);
  const answered = save.week?.md === md && save.week.choice != null;
  const end = md >= save.season.rounds.length;
  let items = [
    ['Plan training',110,training || started,'Mon'],
    ['Review news',120,answered || started,'Wed'],
    ['Pick your XI',310,ready.xi || started,'Fri'],
    ['Set tactics',330,ready.tactics || started,'Fri'],
    ['Kick off',302,started,'Sat']
  ];
  let heading = 'This week';
  if (save.sacked || end) {
    heading = save.sacked ? 'Next steps' : 'Season end';
    items = [
      [ordinal(index+1)+' in the table',301,true,'301'],
      ['Board verdict',170,true,'170'],
      ['Career record',150,false,'150'],
      save.sacked ? ['Find a club',180,false,'180'] : ['Season review',302,false,'302']
    ];
  }
  if (started) items[4][0] = 'Kicked off';
  const count = items.filter(x=>x[2]).length;
  const key = JSON.stringify([heading,items]);
  if (lastTasks === key) return;
  lastTasks = key;
  $('#week-title').innerHTML = heading + ` <span>${count}/${items.length}</span>`;
  const next = items.findIndex(x=>!x[2]);
  $('#week-tasks').innerHTML = items.map(([title,number,done,dayLabel],i)=>
    `<li class="${done ? 'checked' : next === i ? 'due' : ''}"><a href="#p${number}">
     <span class="tick-box" aria-hidden="true">${done ? '<svg viewBox="0 0 20 19"><path d="m2 8 6 7L18 2" fill="none" stroke="currentColor" stroke-width="4"/></svg>' : ''}</span>
     ${done ? '<span class="sr-only">Done, </span>' : ''}<b>${esc(title)}</b><small>${dayLabel}</small></a></li>`
  ).join('');
}

function ticket(save) {
  const season = save.season;
  const match = userFixture(season,save.clubId);
  const el = $('#fixture-pass');
  const status = save.sacked ? 'released' : !match ? 'over' : 'next';
  const live = save.live ? getReplay() : null;
  const score = live && !live.done ? live.match.score : null;
  const key = [status,save.clubId,season.number,season.played,match?.home,match?.away,score?.home,score?.away,live?.paused].join('-');
  if (lastFixture === key) return;
  lastFixture = key;
  el.classList.toggle('is-live', !!score);
  const stub = text => `<span class="ticket-stub">${text} ▶</span>`;
  if (status !== 'next') {
    const jobs = !!save.sacked;
    el.href = jobs ? '#p180' : '#p302';
    el.innerHTML = `<span class="ticket-main"><span class="sticky-tag">${seasonLabel(season)}</span>
      <strong class="sticky-title">${jobs ? 'Job centre' : 'Season review'}</strong>
      <span class="sticky-line">${jobs ? 'Browse vacancies' : 'See your final results'}</span></span>${stub('GO')}`;
    return;
  }
  const a = getClub(match.home), b = getClub(match.away);
  const date = short(matchDate(season,match.md));
  const label = score ? (live.paused ? 'Paused' : 'Live') : date;
  el.href = '#p302';
  el.title = a.name+' v '+b.name+' · '+date+' · '+a.stadium;
  el.innerHTML = `<span class="fixture">
    <span class="fixture-top"><b>MD ${num(match.md+1)}</b> ${label}</span>
    <span class="versus">${crest(a)}<b>${esc(a.short)}</b><em>${score ? score.home+'–'+score.away : 'v'}</em><b>${esc(b.short)}</b>${crest(b)}</span>
    <span class="venue">${esc(a.stadium || a.city)}</span>
    </span>${stub(score ? 'Watch' : 'Match')}`;
}

function update() {
  const tv = document.body.dataset.view === 'tv';
  const save = tv && !atTitle() && loadSave();
  const club = save?.clubId && getClub(save.clubId);
  const active = Boolean(club && save.season);
  document.body.classList.toggle('career',active);
  for (const id of ['manager-pass','mini-table','week-list','fixture-pass']) {
    document.getElementById(id).hidden = !active;
  }
  for (const a of document.querySelectorAll('.page-tiles a')) {
    if (a.hash === '#p'+document.body.dataset.page) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  if (!active) return;
  const rows = table(save.season);
  const index = rows.findIndex(r=>r.id===save.clubId);
  if (index === -1) return;
  pass(save,club,rows[index]);
  standings(save,rows,index);
  agenda(save,index);
  ticket(save);
}

export function setupDesk() {
  signature();
  document.addEventListener('error',e=>{
    if (e.target.matches?.('.paper-badge img')) e.target.remove();
  },true);
  $('#positions').addEventListener('click',e=>{
    const button = e.target.closest('button[data-club]');
    if (!button) return;
    openClub(button.dataset.club);
  });
  let scheduled = false;
  function defer() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(()=>{ scheduled=false; update(); });
  }
  document.addEventListener('ttfc:page', update);
  document.addEventListener('ttfc:save', defer);
  document.addEventListener('ttfc:nav', defer);
}
