// P200: club select. One subpage per country (England, Spain, Italy,
// Germany, France) for the Super League, then the same for the Second
// Division; the tabs at the top jump between them.
// Point at a club (mouse, Tab or arrow keys) to see its badge and details;
// click or press Enter to take the job.

import { row, bigRow, blank, fg, esc, subpageNav, teletextColour } from '../teletext.js';
import { data, getClub, getSquad } from '../data.js';
import { getTeam } from '../api/sportsdb.js';
import { loadSave, writeSave, newGame, showTitle } from '../save.js';
import { clearReplay } from '../game/live.js';
import { showFeature } from '../wings.js';
import { STYLES } from '../game/scout.js';

// the club list always takes this many rows, so the info below it
// stays in the same place (and clear of the badge) on every subpage
const LIST_ROWS = 8;

export default {
  title: 'Club select',
  get nav() {
    return { back: loadSave()?.clubId ? ['Office', 100] : ['Index', 100], links: [['Help', 101]] };
  },

  render(sub) {
    const all = groups();
    const league = all[Math.min(sub, all.length) - 1];
    const list = league.clubs.map(clubButton);
    while (list.length < LIST_ROWS) list.push(blank());

    return [
      bigRow(fg('yellow', ' CHOOSE YOUR CLUB')),
      row(fg('white', ` ${(league.tier === 2 ? data.secondName : data.competition).toUpperCase()} ${data.season}`) +
        fg('yellow', ` · ${league.name.toUpperCase()}`), 'blue'),
      countryTabs(sub, league.tier),
      blank(),
      ...list,
      '<div id="club-info"></div>', // 4 rows, filled in by drawInfo()
      ...Array.from({ length: 3 }, blank),
      divisionHint(league.tier),
      blank(),
      subpageNav(sub, all.length),
    ];
  },

  mount(body) {
    showing = null;
    const badgeBox = document.createElement('div');
    badgeBox.className = 'badge-box';
    body.append(badgeBox);

    const buttons = [...body.querySelectorAll('[data-club]')];
    for (const button of buttons) {
      const id = Number(button.dataset.club);
      button.addEventListener('focus', () => preview(body, id));
      button.addEventListener('mouseenter', () => preview(body, id));
      button.addEventListener('click', () => askToConfirm(body, id));
    }

    // start on your current club if it is in this league, otherwise the first one
    const saved = loadSave();
    const start = buttons.find((b) => Number(b.dataset.club) === saved?.clubId) ?? buttons[0];
    preview(body, Number(start.dataset.club));
    prefetch(buttons.map((b) => Number(b.dataset.club)));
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
    ` <button class="tt-btn" data-club="${club.id}">` +
    `${fg('cyan', club.short)} ${fg('white', club.name.padEnd(17))}</button>`
  );
}

// ---------- preview: badge + info ----------

let showing = null; // id of the club being previewed, to ignore late answers

async function preview(body, id) {
  if (showing === id) return;
  showing = id;
  showFeature({ club: id }); // its badge and best player beside the screen
  const club = getClub(id);
  const badgeBox = body.querySelector('.badge-box');

  drawInfo(body, club, null);
  badgeBox.innerHTML = row(fg('white', ' TUNING...'));

  let team;
  try {
    team = await getTeam(id, { urgent: true });
  } catch {
    // TheSportsDB still blocked after a few minutes of retrying
    if (showing !== id) return;
    showing = null;
    drawInfo(body, club, null, true);
    badgeBox.innerHTML = row(fg('red', ' NO SIGNAL'));
    return;
  }
  if (showing !== id) return;
  drawInfo(body, club, team);

  // the badge image from TheSportsDB; "/small" is their 200px version
  const badge = new Image();
  badge.className = 'badge';
  badge.alt = `${club.name} badge`;
  badge.onload = () => {
    if (showing === id) badgeBox.replaceChildren(badge);
  };
  badge.onerror = () => {
    if (showing === id) badgeBox.innerHTML = row(fg('red', ' NO SIGNAL'));
  };
  badge.src = `${team.badge}/small`;
}

function drawInfo(body, club, team, failed = false) {
  const info = body.querySelector('#club-info');
  const colour = team ? teletextColour(team.colours[0]) : 'white';
  const star = bestPlayer(club.id);
  let place = 'Checking the archives...';
  if (team) place = `${team.stadium}, ${city(team.location)}`;
  if (failed) place = 'No signal. Try again in a minute.';

  info.innerHTML = [
    row(' ' + fg(colour, club.name.toUpperCase().padEnd(26)) + fg('yellow', `STRENGTH ${club.strength}`)),
    row(fg('white', ' ' + esc(place.slice(0, 38)))),
    row(club.coach
      ? fg('cyan', ' Coach ') + fg('white', esc(`${club.coach.name} · ${club.coach.formation}`.slice(0, 23))) +
        fg('yellow', ' ' + (STYLES[club.coach.style]?.label ?? '').slice(0, 8))
      : fg('cyan', star ? ` Key man: ${esc(star.name)}`.slice(0, 39) : ' Squad list missing')),
    row(fg('green', ' Click or press Enter to take charge')),
  ].join('');
}

// "Holloway, London, England" -> "London"
function city(location = '') {
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 2] : parts[0] ?? '';
}

function bestPlayer(id) {
  return [...getSquad(id)].sort((a, b) => b.rating - a.rating)[0];
}

// ---------- taking the job ----------

function askToConfirm(body, id) {
  const club = getClub(id);
  const current = loadSave();
  const question = current?.clubId && current.clubId !== id
    ? ` Leave ${getClub(current.clubId)?.short} for ${club.short}?`
    : ` Take charge of ${club.short}?`;

  const lastRow = body.querySelectorAll('#club-info .row')[3];
  lastRow.innerHTML =
    fg('yellow', question.padEnd(26)) +
    '<button class="tt-btn fg-green" data-answer="yes">YES</button>   ' +
    '<button class="tt-btn fg-red" data-answer="no">NO</button>';

  lastRow.querySelector('[data-answer="yes"]').focus();
  lastRow.querySelector('[data-answer="yes"]').addEventListener('click', () => takeJob(id));
  lastRow.querySelector('[data-answer="no"]').addEventListener('click', () => {
    showing = null;
    body.querySelector(`[data-club="${id}"]`).focus();
  });
}

// A new job means a new season: fresh fixtures, empty table.
// The job centre (P180) starts it a season on, and keeps the transfers.
export async function takeJob(id, seasonNumber = 1, carry = {}) {
  let colour = 'white';
  try {
    colour = teletextColour((await getTeam(id)).colours[0]);
  } catch {
    // no API answer: plain white is fine
  }
  clearReplay();
  writeSave(newGame(id, colour, seasonNumber, undefined, carry));
  showTitle(false);
  location.hash = 'p100';
}

// ---------- warm the cache ----------

// Ask for every club in the list now, so moving through it feels instant.
// sportsdb.js spaces the requests out, and clubs already cached cost nothing.
function prefetch(ids) {
  for (const id of ids) {
    getTeam(id).catch(() => {}); // a failure here is fine; preview() reports its own
  }
}
