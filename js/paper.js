// Saturday's football final. Freeze the facts at the final whistle.
import { loadSave } from './save.js';
import { getClub, tierOf, divisionName, tableName, photoOf } from './data.js';
import { shortName } from './game/squad.js';
import { matchDate } from './game/dates.js';
import { table, ordinal, userFixture, seasonLabel, clubsIn } from './game/season.js';
import { MOVE } from './game/divisions.js';
import { derby } from './game/home.js';
import { esc } from './teletext.js';

const KEY = 'ttfc-times';
const KEEP = 8;
const dateFormat = new Intl.DateTimeFormat('en-GB', {
  weekday:'long', day:'numeric', month:'long', year:'numeric', timeZone:'UTC'
});
const pad = n => String(n).padStart(2,'0');
const time = minute => String(minute).split('+').reduce((t,n) => t + Number(n),0);
const when = minute => String(minute).includes('+')
  ? `in the ${ordinal(Number(String(minute).split('+')[1]))} minute of added time`
  : `in the ${ordinal(Number(minute))} minute`;
const score = m => `${m.hg}–${m.ag}`;

function copy(save, report) {
  const { season, lastMatch:m, clubId } = save;
  const home = getClub(m.home), away = getClub(m.away);
  const us = getClub(clubId), tier = report?.tier ?? tierOf(clubId);
  const rows = table(season,m.md+1);
  const place = rows.findIndex(r => r.id === us.id) + 1;
  const points = rows[place-1].pts;
  const final = m.md+1 === season.rounds.length;
  const up = final && tier === 2 && place <= MOVE;
  const down = final && tier === 1 && place > rows.length-MOVE && !!save.other;
  const title = final && place === 1;
  const win = m.hg === m.ag ? null : m.hg > m.ag ? home : away;
  const beaten = win === home ? away : home;
  const upset = win && beaten.strength-win.strength >= 4;
  const margin = Math.abs(m.hg-m.ag);
  const local = derby(m.home,m.away);
  // Keep first-half stoppage time ahead of minute 46.
  const goals = ['home','away'].flatMap(side => (m.scorers?.[side] ?? []).map(g =>
    ({name:g.name, minute:g.minute, team:m[side], assist:g.assist})))
    .sort((a,b) => parseFloat(a.minute)-parseFloat(b.minute) || time(a.minute)-time(b.minute));
  const first = goals[0], last = goals.at(-1);
  const complete = goals.length === m.hg+m.ag;
  const late = complete && last && time(last.minute)>=85 &&
    (!win || (margin===1 && last.team===win.id));
  const top = [...(report?.ratings?.home ?? []), ...(report?.ratings?.away ?? [])]
    .filter(p => p.minutes && Number.isFinite(p.rating))
    .sort((a,b) => b.rating-a.rating || b.goals-a.goals || b.assists-a.assists)[0];
  const counts = new Map();
  for (const g of goals) counts.set(g.name,(counts.get(g.name)||0)+1);
  const [gun, tally] = [...counts].sort((a,b)=>b[1]-a[1])[0] || [];
  const lead = tableName(clubId), victor = win && tableName(win.id);
  const scorer = last && shortName(last.name);

  let headline;
  if (title) headline = `${lead} are champions!`;
  else if (down) headline = `${lead} go down`;
  else if (up) headline = `${lead} go up!`;
  else if (save.sacked) headline = `${lead} sack manager`;
  else if (late) headline = win ? `${scorer} wins it late!` : `${scorer} rescues a point`;
  else if (tally > 3) headline = `${shortName(gun)} hits ${tally}!`;
  else if (tally === 3) headline = `Hat-trick for ${shortName(gun)}`;
  else if (upset) headline = `${victor} stun ${tableName(beaten.id)}`;
  else if (margin >= 3) headline = `${victor} run riot`;
  else if (!win) headline = !m.hg ? `Stalemate in ${home.city}` : m.hg>=2 ? 'All square in a thriller' : 'One apiece at the whistle';
  else if (local) headline = `${victor} take the derby`;
  else if (complete && first?.team !== win.id) headline = `${victor} fight back`;
  else if (tally===2 && goals.find(g=>g.name===gun).team===win.id) headline = `${shortName(gun)} at the double`;
  else if (m.hg + m.ag === 1 && last) headline = `${scorer} settles it`;
  else if (!m.md) headline = `${victor} off the mark`;
  else headline = win === away ? `${victor} win on the road` : `${victor} hold firm at home`;

  const venue = home.stadium || home.city;
  let opening;
  if (!win && !m.hg) {
    opening = `Neither side found a way through at ${venue}, where ${home.name} and ${away.name} shared the points.`;
    const h = report?.stats?.home, a = report?.stats?.away;
    if (h && a && Number.isFinite(h.shots+a.shots))
      opening += ` The hosts had ${h.shots} ${h.shots===1 ? 'shot' : 'shots'} and the visitors ${a.shots}.`;
  } else if (late) {
    opening = `${last.name} ${win ? 'struck the winner' : 'equalised'} for ${getClub(last.team).name} ${when(last.minute)} at ${venue}.`;
    if (last.assist) opening += ` ${last.assist} supplied the final pass.`;
  } else if (complete && first && m.hg + m.ag === 1) {
    opening = `${first.name} scored the only goal at ${venue} ${when(first.minute)}, giving ${win.name} all three points against ${beaten.name}.`;
  } else if (complete && win && first?.team !== win.id) {
    opening = `${first.name} put ${beaten.name} ahead ${when(first.minute)} at ${venue}. But ${win.name} came back to win ${Math.max(m.hg,m.ag)}–${Math.min(m.hg,m.ag)}.`;
  } else if (complete && !win) {
    opening = `${last.name} levelled for ${getClub(last.team).name} ${when(last.minute)} as ${home.name} and ${away.name} shared ${goals.length} goals at ${venue}.`;
  } else {
    opening = win
      ? `${win.name} beat ${beaten.name} ${Math.max(m.hg,m.ag)}–${Math.min(m.hg,m.ag)} at ${venue}.`
      : `${home.name} and ${away.name} drew ${score(m)} at ${venue}.`;
    if (first && complete) opening += ` ${first.name} opened the scoring ${when(first.minute)}.`;
  }
  const previous = report?.previous;
  const verb = final ? 'finish' : !previous || place===previous ? 'stand' : place<previous ? 'climb to' : 'slip to';
  let closing = `${us.name} ${verb} ${ordinal(place)} in the ${divisionName(tier)} on ${points} ${points===1 ? 'point' : 'points'}.`;
  const next = userFixture(season,clubId,m.md+1);
  if (down) closing += ' They drop to the Second Division.';
  if (up) closing += ' Promotion to the Super League is theirs.';
  if (save.sacked) closing += ' The board dismissed the manager after the final whistle.';
  else if (next) closing += next.home === clubId
    ? ` Next up is a home game against ${getClub(next.away).name}.`
    : ` Next up is a trip to ${getClub(next.home).name}.`;
  const star = top?.name ?? (late ? last.name : gun);
  const elsewhere = season.rounds[m.md].filter(f=>f.home!==clubId && f.away!==clubId && f.hg!=null && f.ag!=null)
    .sort((a,b)=>b.hg+b.ag-a.hg-a.ag).slice(0,3)
    .map(f=>`${getClub(f.home).short} ${score(f)} ${getClub(f.away).short}`);
  return {
    md:m.md, date:dateFormat.format(matchDate(season,m.md)), year:seasonLabel(season),
    competition:divisionName(tier), headline, opening, closing, city:home.city, venue,
    home:home.name, away:away.name, score:score(m), star, rating:top?.rating.toFixed(1),
    goals:goals.map(g=>`${shortName(g.name)} ${g.minute}′ (${getClub(g.team).short})`),
    elsewhere, kicker:title ? 'Title special' : local || 'Match report'
  };
}

// Only keep typeset facts, never a second copy of the save or live match.
// The opening draw identifies a new career even if the same club is picked.
let archive = {key:'',issues:[]};
function collect(save, report = save?.lastMatch?.report) {
  if (!save?.lastMatch || save.live || !save.season?.played) return [];
  const {clubId,season,lastMatch:m} = save;
  if (m.md !== season.played-1 || ![m.home,m.away].includes(clubId) ||
      !getClub(m.home) || !getClub(m.away)) return [];
  const key = [clubId,season.number,...clubsIn(season)].join('.');
  if (archive.key !== key) {
    archive = {key,issues:[]};
    try {
      const previous = JSON.parse(localStorage.getItem(KEY));
      if (previous?.key===key && Array.isArray(previous.issues))
        archive.issues=previous.issues.filter(i=>i && i.md<m.md && Array.isArray(i.goals) && Array.isArray(i.elsewhere));
    } catch {} // Blocked storage still gets the in-memory edition.
  }
  const current = archive.issues.at(-1);
  if (current?.md===m.md && current.score===score(m)) return archive.issues;
  archive.issues = [...archive.issues.filter(i=>i.md<m.md),copy(save,report)].slice(-KEEP);
  try { localStorage.setItem(KEY,JSON.stringify(archive)); } catch {}
  return archive.issues;
}

const ball = `<svg aria-hidden="true" viewBox="0 0 60 60" fill="none" stroke="currentColor" stroke-width="2.8">
  <circle cx="30" cy="30" r="28"/>
  <path d="M30 1v16M2 22l15 5M58 22l-15 5M12 53l10-11M48 53L38 42"/>
  <path fill="currentColor" d="m30 17 13 10-5 15H22l-5-15zM23 3l7 6 7-6ZM3 23l1 11 6-9ZM57 23l-1 11-6-9ZM12 52l11 4-5-11ZM48 52l-11 4 5-11Z"/>
</svg>`;

function frontPage(i) {
  const photo = i.star && photoOf(i.star);
  const type = i.headline.length>30 ? 'small' : i.headline.length>21 ? 'medium' : 'large';
  return `<header>
    <div class="times-mast"><b>SPORT<br>FINAL</b><h2 id="times-masthead">The Teletext Times</h2><em>30p</em></div>
    <div class="times-dateline"><span>No. ${pad(i.md+1)}</span><span>${esc(i.date)}</span><span>${esc(i.year)}</span></div>
  </header>
  <div class="times-kicker"><span>${esc(i.competition)}</span><b>${esc(i.kicker)}</b></div>
  <h3 class="times-head ${type}">${esc(i.headline)}</h3>
  <div class="times-score"><b>${esc(i.home)}</b><strong>${esc(i.score)}</strong><b>${esc(i.away)}</b></div>
  <div class="times-story">
    <figure>
      <div class="times-photo">
        ${ball}
        ${photo ? `<img src="${esc(photo)}/small" alt="" decoding="async">` : ''}
        ${i.rating ? `<b>${esc(i.rating)}<small>/10</small></b>` : ''}
      </div>
      <figcaption><b>${i.rating ? 'Star player' : i.star ? 'Scorer' : 'Ground'}</b> ${esc(i.star || i.venue)}</figcaption>
    </figure>
    <div class="times-copy">
      <div class="times-location">From ${esc(i.city)}</div>
      <p>${esc(i.opening)}</p><p>${esc(i.closing)}</p>
      ${i.goals.length ? `<p class="times-goals"><b>Goals</b> ${i.goals.map(esc).join(' • ')}</p>` : ''}
    </div>
  </div>
  ${i.elsewhere.length ? `<div class="times-roundup"><b>Elsewhere</b>${i.elsewhere.map(s=>`<span>${esc(s)}</span>`).join('')}</div>` : ''}`;
}

export function setupPaper() {
  const dialog = document.createElement('dialog');
  dialog.id = 'times';
  dialog.setAttribute('aria-labelledby','times-masthead');
  dialog.innerHTML = `<div class="times-tools">
    <button type="button" data-times-prev aria-label="Earlier edition">◀ <span>Earlier</span></button>
    <span role="status"></span>
    <button type="button" data-times-next aria-label="Later edition"><span>Later</span> ▶</button>
    <button type="button" data-times-close aria-label="Close newspaper" autofocus>×</button>
    </div><article></article>`;
  document.body.append(dialog);
  const article = dialog.querySelector('article');
  const prev = dialog.querySelector('[data-times-prev]');
  const next = dialog.querySelector('[data-times-next]');
  let index, issues;
  function draw(to) {
    if (!issues?.[to]) return;
    index = to;
    const issue = issues[to];
    article.innerHTML = frontPage(issue);
    const photo = article.querySelector('img');
    if (photo) {
      const fallback = () => photo.remove();
      photo.addEventListener('error',fallback,{once:true});
      if (photo.complete && !photo.naturalWidth) fallback();
    }
    dialog.querySelector('[role=status]').textContent = `Matchday ${pad(issue.md+1)}`;
    prev.disabled = index===0;
    next.disabled = index===issues.length-1;
    dialog.scrollTop=0;
  }
  function open() {
    if (dialog.open) return;
    issues=collect(loadSave());
    if (!issues.length) return;
    draw(issues.length-1);
    dialog.showModal();
  }
  prev.onclick = ()=>draw(index-1);
  next.onclick = ()=>draw(index+1);
  dialog.querySelector('[data-times-close]').onclick = ()=>dialog.close();
  dialog.addEventListener('keydown',e=>{
    if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
      e.preventDefault();
      draw(index+(e.key==='ArrowLeft' ? -1 : 1));
    }
  });
  dialog.addEventListener('click',e=>{
    if (e.target!==dialog) return;
    const r=dialog.getBoundingClientRect();
    if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
  });
  document.addEventListener('ttfc:result',e=>collect(e.detail.save,e.detail.report));
  document.addEventListener('ttfc:page',()=>{ if (dialog.open) dialog.close(); });
  document.addEventListener('ttfc:paper',open);
  document.addEventListener('click',e=>{
    if (e.target.closest('[data-paper]')) { e.preventDefault(); open(); }
  });
  collect(loadSave());
}
