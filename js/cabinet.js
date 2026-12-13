import { getClub, tierOf } from './data.js';
import { loadCareer } from './game/career.js';
import { loadSave } from './save.js';
import { ordinal, table, seasonLabel } from './game/season.js';
import { esc } from './teletext.js';

// Stepped edges, woven ribbons and a metal plate at the foot of the cup.
function cup(tier, empty = false) {
  return `<svg viewBox="0 0 64 62" class="cup-art cup-${tier}${empty ? ' cup-empty' : ''}" aria-hidden="true" shape-rendering="crispEdges">
    <path fill="#2844cf" d="M10 18h7v13h-3v9l-4-4-4 3v-9h4z"/>
    <path fill="#e84233" d="M54 18h-7v13h3v9l4-4 4 3v-9h-4z"/>
    <g stroke="#17172b" stroke-width="2" fill="var(--gold)">
      <path fill-rule="evenodd" d="M5 8h54v13l-7 8h-9v-5h7l4-5v-6H10v6l4 5h7v5h-9l-7-8z"/>
      <path d="M14 4h36v8h-2v13h-3v6h-5v4h-5v9h5v4H24v-4h5v-9h-5v-4h-5v-6h-3V12h-2z"/>
      <path fill="#6d4432" d="M19 47h26v5h3v6H16v-6h3z"/>
    </g>
    <path fill="var(--shade)" d="M40 13h7v11h-3v6h-5v4h-6v-4h4v-5h3zM15 9h34v3H15zM31 35h3v8h-3z"/>
    <path fill="#fffce0" d="M16 5h25v2H16zM19 14h4v9h-4zM22 23h3v5h-3zM24 50h16v5H24z"/>
    <path fill="#23213a" d="M31 15h2v3h4v3h-2v5h-2v-2h-2v2h-2v-5h-2v-3h4z"/>
  </svg>`;
}

function display(entry) {
  const tier = entry.tier ?? 1;
  const name = getClub(entry.clubId)?.name || 'Former club';
  return `<li>${cup(tier)}
    <small>${esc(entry.season)} · ${tier === 2 ? '2nd Division' : 'Super League'}</small>
    <b>${esc(name)}</b>
    <span>${entry.pts} pts · ${entry.w}W ${entry.d}D ${entry.l}L</span>
  </li>`;
}

function render() {
  const saved = loadSave();
  const titles = loadCareer().filter(e => e.place === 1 && e.md >= (e.of ?? 12)).reverse();
  const silver = titles.filter(t => t.tier === 2).length;
  let status = 'Choose a club on P200 to start your first season.';
  if (saved?.clubId && !saved.sacked) {
    const { clubId, season } = saved;
    const rank = table(season).findIndex(r => r.id === clubId) + 1;
    const place = season.played ? ordinal(rank) : 'Pre-season';
    status = `${getClub(clubId).name} · ${seasonLabel(season)} · ${place} · ${season.played}/${season.rounds.length} played`;
  } else if (saved?.sacked) status = 'Find your next club on P180.';
  const division = saved?.clubId ? tierOf(saved.clubId) : 1;
  return `<header><h2 id="cups-title">Trophy cabinet</h2>
    <button type="button" data-cups-close aria-label="Close trophy cabinet" autofocus>×</button></header>
    <div class="cup-summary"><b>${titles.length-silver} Super League</b><b>${silver} 2nd Division</b></div>
    ${titles.length ? `<ul>${titles.map(display).join('')}</ul>` :
    `<div class="cup-vacant">${cup(division,true)}<b>Your first cup awaits</b>
    <p>Finish a season in first place to put your club on the shelf.</p></div>`}
    <footer>${esc(status)}</footer>`;
}

export function setupCabinet() {
  const dialog = document.createElement('dialog');
  dialog.id = 'trophy-cabinet';
  dialog.setAttribute('aria-labelledby','cups-title');
  document.body.append(dialog);
  document.addEventListener('click', e => {
    if (e.target.closest('[data-cabinet]') && !dialog.open) {
      dialog.innerHTML = render();
      dialog.showModal();
      dialog.scrollTop = 0;
    } else if (dialog.open && (e.target.closest('[data-cups-close]') || e.target === dialog)) {
      dialog.close();
    }
  });
  document.addEventListener('ttfc:page', () => { if (dialog.open) dialog.close(); });
}
