// P200: club select. One subpage per country (England, Spain, Italy,
// Germany, France) for the Super League, then the same for the Second
// Division; the tabs at the top jump between them.
// Point at a club (mouse, Tab or arrow keys) to see its badge and details;
// click or press Enter to take the job.

import { row, bigRow, blank, fg, esc, link, subpageNav, teletextColour, ratingBar } from '../teletext.js';
import { data, getClub } from '../data.js';
import { scoutingReport } from '../scouting.js';
import { getTeam } from '../api/sportsdb.js';
import { loadSave, writeSave, newGame, showTitle } from '../save.js';
import { managerButton } from '../manager.js';
import { clearReplay } from '../game/live.js';
import { showFeature } from '../wings.js';
import { STYLES } from '../game/scout.js';

// the club list always takes this many rows, so the info below it
// stays in the same place (and clear of the badge) on every subpage
const LIST_ROWS = 7;
const PROMPT = fg('green', ' Click or press Enter to take charge');

export default {
  title: 'Club select',
  get nav() {
    return { back: loadSave()?.clubId ? ['Office', 100] : ['Index', 100], links: [['Help', 101]] };
  },

  render(sub) {
    const sacked = loadSave()?.sacked;
    const all = groups();
    // The wall links to a club ID. Numbered TV pages still select a country.
    const requested = all.findIndex(group => group.clubs.some(c => c.id === sub));
    const id = requested < 0 ? '' : sub;
    sub = requested < 0 ? Math.min(Math.max(1, sub), all.length) : requested + 1;
    const league = all[sub - 1];
    const list = league.clubs.map(clubButton);
    while (list.length < LIST_ROWS) list.push(blank());

    return [
      bigRow(fg('yellow', sacked ? ' START A NEW CAREER' : ' CHOOSE YOUR CLUB')),
      row(fg('white', ` ${(league.tier === 2 ? data.secondName : data.competition).toUpperCase()} ${data.season}`) +
        fg('yellow', ` · ${league.name.toUpperCase()}`), 'blue'),
      countryTabs(sub, league.tier),
      row(' ' + managerButton()),
      row(fg('cyan', ' CLUB'.padEnd(27)) + '<span class="scout-wide fg-cyan">SQUAD RATING</span>'),
      ...list,
      `<div id="club-info" data-requested="${id}"></div>`, // 5 details rows and a confirmation row
      blank(),
      sacked ? link('CONTINUE CAREER AT JOB CENTRE', 180, 'green') : divisionHint(league.tier),
      blank(),
      subpageNav(sub, all.length),
    ];
  },

  mount(body) {
    const badgeBox = document.createElement('div');
    badgeBox.className = 'badge-box scout-compact';
    body.append(badgeBox);

    const buttons = [...body.querySelectorAll('[data-club]')];
    for (const button of buttons) {
      const id = Number(button.dataset.club);
      button.addEventListener('focus', () => preview(body, id));
      // Moving the pointer to YES or NO can cross other clubs.
      button.addEventListener('pointermove', () => {
        if (!body.querySelector('[data-answer]')) preview(body, id);
      });
      button.addEventListener('click', () => {
        preview(body, id);
        askToConfirm(body, id);
      });
    }

    const chosen = Number(body.querySelector('#club-info').dataset.requested) || loadSave()?.clubId;
    const start = buttons.find(b => Number(b.dataset.club) === chosen) ?? buttons[0];
    preview(body, Number(start.dataset.club));
  },
};

// A career can start in either division: say so, so nobody misses it.
function divisionHint(tier) {
  if (tier === 2) return row(fg('green', ' The top 3 go up to the Super League.'));
  if (!data.second.length) return blank();
  return row(fg('white', ' Start lower and climb: ') +
    `<button class="tt-btn bg-green" data-sub="${data.leagues.length + 1}">${fg('black', ' 2ND DIV ▶ ')}</button>`);
}

// Subpages 1-5: the Super League by country. 6-10: the Second Division.
const groups = () => [
  ...data.leagues.map((l) => ({ ...l, tier: 1 })),
  ...data.second.map((l) => ({ ...l, tier: 2 })),
];

// " ENG  ESP  ITA  GER  FRA   2ND DIV ▶", with the current country
// highlighted and a jump to the other division.
// Clicking one uses the router's subpage buttons ([data-sub]).
function countryTabs(sub, tier) {
  const first = tier === 2 ? data.leagues.length : 0;
  const list = tier === 2 ? data.second : data.leagues;
  const tabs = list.map((league, i) => {
    const label = ` ${league.key.toUpperCase()} `;
    if (first + i + 1 === sub) return `<span class="fg-black bg-yellow">${label}</span>`;
    return `<button class="tt-btn fg-cyan" data-sub="${first + i + 1}" aria-label="${league.name}">${label}</button>`;
  });
  const jump = !data.second.length ? ''
    : tier === 2
      ? `<button class="tt-btn fg-yellow" data-sub="1" aria-label="${data.competition}">◀ SUPER</button>`
      : `<button class="tt-btn fg-yellow" data-sub="${data.leagues.length + 1}" aria-label="${data.secondName}">2ND DIV ▶</button>`;
  return row(' ' + tabs.join('') + '  ' + jump);
}

function clubButton(club) {
  return row(
    `<button class="tt-btn line-btn job-option" data-club="${club.id}">` +
    ` ${fg('cyan', club.short)} ${fg('white', esc(club.name.padEnd(22)))}` +
    `<span class="scout-wide">${ratingBar(club.strength, 'Strength')} ${fg('yellow', club.strength)}</span></button>`
  );
}

// ---------- preview: badge + info ----------

async function preview(body, id) {
  const info = body.querySelector('#club-info');
  if (info.dataset.preview === String(id)) return;
  info.dataset.preview = id;
  for (const button of body.querySelectorAll('[data-club]')) {
    button.setAttribute('aria-current', String(button.dataset.club === String(id)));
  }
  const club = getClub(id);
  const badgeBox = body.querySelector('.badge-box');

  // Give each preview its own details node. A late reply can update only
  // that club, never the confirmation buttons or a newly opened page.
  const details = document.createElement('div');
  info.replaceChildren(details);
  info.insertAdjacentHTML('beforeend', row(PROMPT));
  drawInfo(details, club);
  showBadge(badgeBox, club, club.badge);

  try {
    const team = await getTeam(id, { urgent: true });
    if (!details.isConnected) return;
    drawInfo(details, club, team);
    if (team.badge && team.badge !== club.badge) showBadge(badgeBox, club, team.badge);
  } catch {
    // The local stadium, colours and badge are already on screen.
  }
}

function showBadge(box, club, url) {
  const badge = new Image();
  badge.className = 'badge';
  badge.alt = `${club.name} badge`;
  badge.onerror = () => {
    if (url !== club.badge && badge.isConnected) showBadge(box, club, club.badge);
    else badge.replaceWith(club.short);
  };
  badge.src = `${url}/small`;
  box.replaceChildren(badge);
}

function drawInfo(details, club, team) {
  const colour = teletextColour(team?.colours[0] || club.colours[0]);
  const report = scoutingReport(club.id);
  const { player, goal, difficulty } = report;
  const { coach } = club;
  const stadium = team?.stadium || club.stadium;
  const town = city(team?.location) || club.city;
  const home = `${stadium}, ${town}`;
  const place = home.length <= 38 ? home : `${club.stadium}, ${club.city}`;
  showFeature({ club: club.id, scout: { ...report, stadium, town } });

  // Keep the same five rows even where the TV has no room for its wings.
  const compact = (html) => `<span class="scout-compact">${html}</span>`;
  const wide = (html) => `<span class="scout-wide">${html}</span>`;
  const style = STYLES[coach?.style]?.label ?? '';
  details.innerHTML = [
    row(' ' + fg(colour, esc(club.name.toUpperCase().padEnd(26))) +
      compact(fg('yellow', `STRENGTH ${club.strength}`)) +
      wide(fg('yellow', style))),
    row(compact(fg('white', ' ' + esc(place))) +
      wide(fg('cyan', ' Tactics ') + fg('white', esc(coach?.blurb ?? '')))),
    row(coach ? fg('cyan', ' Coach   ') + fg('white', esc(coach.name.padEnd(22))) +
      fg('yellow', ` ${esc(coach.formation)}`) : ''),
    row(player ? fg('cyan', ' Key man ') + fg('white', esc(player.name.padEnd(22))) +
      fg('yellow', ` ${esc(player.role || player.pos)} ${player.rating}`) : ''),
    row(compact(fg('cyan', ' Difficulty ') + fg('yellow', difficulty.padEnd(8)) +
      fg('cyan', 'Target ') + fg('white', goal.short.toUpperCase()))),
  ].join('');
}

// "Holloway, London, England" -> "London"
function city(location) {
  const parts = (location || '').split(',').map((part) => part.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : parts[0] ?? '';
}

// ---------- taking the job ----------

function askToConfirm(body, id) {
  const club = getClub(id);
  const current = loadSave();
  const question = current?.clubId
    ? ` Replace save with ${club.short}?`
    : ` Take charge of ${club.short}?`;

  const lastRow = body.querySelector('#club-info > .row');
  lastRow.innerHTML =
    fg('yellow', question.padEnd(26)) +
    '<button class="tt-btn fg-green" data-answer="yes">YES</button>   ' +
    '<button class="tt-btn fg-red" data-answer="no">NO</button>';

  lastRow.querySelector(current?.clubId ? '[data-answer="no"]' : '[data-answer="yes"]').focus();
  lastRow.querySelector('[data-answer="yes"]').addEventListener('click', () => startCareer(id));
  lastRow.querySelector('[data-answer="no"]').addEventListener('click', () => {
    lastRow.innerHTML = PROMPT;
    body.querySelector(`[data-club="${id}"]`).focus();
  });
}

// Club select starts from scratch. Only the Job Centre handles offers.
function startCareer(id) {
  // All clubs have a local kit colour. Starting a game never waits for the API.
  const colour = teletextColour(getClub(id).colours[0]);
  if (!writeSave(newGame(id, colour))) return;
  clearReplay();
  showTitle(false);
  location.hash = 'p100';
}
