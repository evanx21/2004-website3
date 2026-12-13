// One manager follows every appointment. Reuse the original pass nickname
// so an existing career keeps its name without touching the match save.
import { loadSave, atTitle } from './save.js';
import { esc, row, fg } from './teletext.js';
import { activeApproach } from './game/jobs.js';
import { getClub } from './data.js';

const KEY = 'ttfc-manager-nickname';
const DEFAULT = 'Gaffer';
const tidy = value => value.trim().replace(/\s+/g, ' ').slice(0, 18);
let name = '';
try { name = tidy(localStorage.getItem(KEY) || ''); } catch {}
if (name.includes('@')) name = '';

export function managerLabel() {
  return `<bdi data-manager-label>${esc(name || DEFAULT)}</bdi>`;
}

export function managerButton() {
  return `<button class="tt-btn coach-edit" data-edit-coach title="Edit manager name" aria-haspopup="dialog">Coach ${managerLabel()} ✎</button>`;
}

export function managerHeader(title) {
  return row(`<span class="coach-header">${fg('white', title)}${managerButton()}</span>`, 'blue');
}

export function offerAlert(save) {
  const offer = activeApproach(save);
  if (!offer) return row();
  const club = getClub(offer.clubId);
  return row(` <a href="#p180" class="tt-link" data-offer>${fg('black', '<span class="bg-yellow"> JOB OFFER </span>')}` +
    fg('white', ` ${club.short} · Reply before MD ${offer.expires}`) + fg('yellow', ' ▶') + '</a>');
}

export function setupManager() {
  const pass = document.querySelector('#manager-name');
  const card = document.querySelector('#coach-card');
  const input = card.querySelector('#coach-input');
  const note = card.querySelector('#coach-note');
  const skip = card.querySelector('#coach-skip');
  const confirm = card.querySelector('#coach-confirm');
  const hint = note.textContent;
  function sync() {
    pass.value = name || DEFAULT;
    pass.title = pass.value + ' · Edit manager name';
    for (const label of document.querySelectorAll('[data-manager-label]')) label.textContent = pass.value;
  }
  function remember(value) {
    name = tidy(value) || DEFAULT;
    try { localStorage.setItem(KEY, name); } catch { /* still available in this tab */ }
    sync();
  }
  function preview() {
    const words = tidy(input.value).split(' ');
    const initials = [words[0], words.length > 1 ? words.at(-1) : ''].map(w => Array.from(w)[0]).join('');
    card.querySelector('#coach-initials').textContent = initials.toUpperCase() || 'FC';
    input.removeAttribute('aria-invalid');
    note.textContent = hint;
  }
  function open() {
    if (card.open) return;
    input.value = name;
    skip.textContent = name ? 'Cancel' : 'Use ' + DEFAULT;
    confirm.textContent = name ? 'Save name' : 'Continue ▶';
    card.querySelector('h2').textContent = name ? 'Manager details' : "Who's in charge?";
    preview();
    card.showModal();
    input.select();
  }
  input.addEventListener('input', preview);
  card.querySelector('form').addEventListener('submit', event => {
    event.preventDefault();
    const value = tidy(input.value);
    if (!value || value.includes('@')) {
      note.textContent = value ? 'Use a nickname without @.' : 'Enter a name or use ' + DEFAULT + '.';
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    remember(value);
    card.close();
  });
  skip.addEventListener('click', () => card.close());
  card.addEventListener('close', () => { if (!name) remember(DEFAULT); });
  document.addEventListener('click', e => {
    if (e.target.closest('[data-edit-coach]')) open();
  });
  // Ask at the first club selection, including deep links. An unnamed older
  // save can also pick a name, without interrupting a match or a replay.
  document.addEventListener('ttfc:page', ({detail}) => {
    if (card.open) { card.close(); return; }
    if (name || document.body.dataset.view !== 'tv') return;
    const save = loadSave();
    if (save?.live || detail.number === 302) return;
    if (detail.number === 200 || (save?.clubId && !atTitle())) open();
  });

  sync();
  pass.addEventListener('focus', () => pass.select());
  pass.addEventListener('change', () => {
    if (pass.value.includes('@')) sync();
    else remember(pass.value);
  });
  pass.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Escape') sync();
    if (e.key === 'Escape' || e.key === 'Enter') pass.blur();
  });
}
