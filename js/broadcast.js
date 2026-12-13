// The two natural breaks in play share the live engine and the paper's scorebook.
import { esc } from './teletext.js';
import { photoOf, getClub } from './data.js';
import { matchNumbers, playerOfMatch } from './game/report.js';
import { subsLeft } from './game/engine.js';
import { ordinal } from './game/season.js';
import { activeApproach } from './game/jobs.js';

export const atInterval = replay =>
  !replay.done && replay.paused && replay.clock[replay.step] === 'HT';

// A goal or dismissal stays on the clock even after it scrolls out of
// the commentary. Stop at 45/90 during added time to avoid spoilers.
export function matchClockStrip(replay, home, away) {
  const position = s => Math.min(90, parseInt(s, 10) || (s === 'HT' ? 45 : 0)) / 90 * 100;
  const now = replay.match.t ? position(replay.clock[replay.step]) : 0;
  const marks = replay.events.filter(e => e.type === 'goal' || e.type === 'red').map(e => {
    const label = esc(`${e.minute}′ · ${getClub(replay[e.side]).short} · ${e.text}`);
    return `<i class="pin-${e.type} pin-${e.side}" title="${label}" style="left:${position(e.minute)}%"></i>`;
  });
  return `<div class="match-clock" aria-hidden="true">
    <b class="fg-${home}">${esc(getClub(replay.home).short)} ▶</b>
    <span style="--time:${now}%">${marks.join('')}</span>
    <b class="fg-${away}">◀ ${esc(getClub(replay.away).short)}</b>
  </div>`;
}

function image(url) {
  return url ? `<img class="broadcast-art" src="${esc(url)}/small" alt="">` : '';
}

function energy(squad) {
  const players = squad.eleven.filter(p => !squad.sentOff.includes(p.name));
  return Math.round(players.reduce((sum, p) => sum + p.energy, 0) / players.length);
}

function comparison(label, a, b, unit = '') {
  const share = a + b ? a / (a + b) * 100 : 0;
  return `<div class="break-stat">
    <b>${a}${unit}</b><span>${label}</span><b>${b}${unit}</b>
    <i aria-hidden="true" style="--home-share:${share}%" class="${a + b ? '' : 'empty'}"></i>
  </div>`;
}

function comparisons(match) {
  const { home, away } = matchNumbers(match);
  return [
    comparison('Possession', home.possession, away.possession, '%'),
    comparison('Shots', home.shots, away.shots),
    comparison('On target', home.onTarget, away.onTarget),
    comparison('Fouls', home.fouls, away.fouls),
    comparison('Yellow cards', home.yellow, away.yellow),
    comparison('Red cards', home.red, away.red),
  ].join('');
}

export function halfTimePanel(replay) {
  const { match, side, md } = replay;
  const team = key => {
    const club = getClub(replay[key]);
    return `<div class="break-team">${image(club.badge)}<b>${esc(club.short)}</b></div>`;
  };
  const shortcut = (panel, label) => `<button type="button" data-act="manage" data-panel="${panel}">${label}</button>`;
  return `<section class="interval-report" aria-label="Half-time match report">
    <div class="break-strap"><strong>Half time</strong><i></i>MD ${md + 1}</div>
    <div class="break-board">${team('home')}
      <div class="break-score"><b>${match.score.home}</b>–<b>${match.score.away}</b></div>
      ${team('away')}</div>
    <div class="break-stats">
      ${comparisons(match)}
      ${comparison('Avg. energy', energy(match.sides.home), energy(match.sides.away), '%')}
    </div>
    <div class="break-tools">
      ${shortcut('subs', 'Subs · ' + subsLeft(match, side))}
      ${shortcut('tactics', 'Tactics')}
      ${shortcut('talk', 'Team talk')}
    </div>
  </section>`;
}

function verdict(save, report) {
  if (save.sacked) return '<a href="#p180">Sacked · Find a new club ▶</a>';
  const offer = activeApproach(save);
  if (offer) return `<a href="#p180">${esc(getClub(offer.clubId).short)} want you · Job offer ▶</a>`;
  const team = getClub(report.managerId);
  const change = report.previous && report.previous - report.position;
  const rank = report.champions ? 'Champions' : ordinal(report.position);
  const arrow = change ? ` ${change > 0 ? '▲' : '▼'}${Math.abs(change)}` : '';
  return `<a href="#p301">${esc(team.short)} · ${rank}${arrow} · ${report.pts} ${report.pts === 1 ? 'pt' : 'pts'} ▶</a>`;
}

// Full time gives the pitch back to the result and the bottom nine lines
// to a choice of the sticker, final numbers or the complete match log.
export function finalPanels(save, replay) {
  const entries = replay.events.slice().reverse().map(e => {
    const minute = /^\d/.test(e.minute) ? e.minute + '′' : e.minute;
    const club = e.side ? getClub(replay[e.side]).short : '';
    return `<li><b>${esc(minute)}</b><span>${esc(club)}</span><div>${esc(e.text)}</div></li>`;
  });
  return finalAward(save, replay) +
    `<section hidden class="ft-stats" data-recap-panel="stats" aria-label="Full-time stats">${comparisons(replay.match)}</section>
    <ol hidden class="ft-log" data-recap-panel="log" tabindex="0" aria-label="Match log, newest first">${entries.join('')}</ol>`;
}

function finalAward(save, replay) {
  const { report, md } = save.lastMatch ?? {};
  const best = playerOfMatch(report);
  if (!best || md !== replay.md) return '';
  const club = getClub(replay[best.side]);
  const kit = club.colours?.find(c => /^#[0-9a-f]{6}$/i.test(c) && !/^#(ffffff|000000)$/i.test(c));
  const initials = best.name.split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('');
  const figures = [[best.minutes, 'MIN'], [best.goals, 'GOALS'], [best.assists, 'ASSISTS']];
  return `<section class="ft-star" data-recap-panel="star" aria-label="Player of the match" style="--kit:${kit ?? '#3045b7'}">
    <div class="ft-photo"><b aria-hidden="true">${esc(initials)}</b>${image(photoOf(best.name))}
      <span>${esc(club.short)}</span></div>
    <div class="ft-honours">
      <div class="ft-kicker">★ Player of the match</div>
      <strong style="--letters:${best.name.length}">${esc(best.name)}</strong>
      <div class="ft-numbers"><div class="ft-rating">${best.rating.toFixed(1)}<small>/10</small></div>
        ${figures.map(([n,label]) => `<span><b>${n}</b>${label}</span>`).join('')}
      </div>
    </div>
    <div class="ft-verdict">${verdict(save, report)}</div>
  </section>`;
}
