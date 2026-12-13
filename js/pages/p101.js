// P101: how to play (subpage 1) and how it works / credits (subpage 2).

import { row, bigRow, blank, fg, link, conceal, subpageNav } from '../teletext.js';
import { loadSave } from '../save.js';

// one line of the controls table: keyboard key | what it does
function control(key, meaning) {
  return row(' ' + fg('yellow', key.padEnd(9)) + fg('white', meaning));
}

// one credit: what we use it for, then where it comes from
function credit(use, source, url) {
  const name = url
    ? `<a class="tt-link" href="${url}" target="_blank" rel="noopener">${fg('white', source)}</a>`
    : fg('white', source);
  return [row(fg('yellow', ' ' + use)), row('   ' + name)];
}

function howToPlay() {
  return [
    bigRow(fg('cyan', ' HOW TO PLAY'), ''),
    blank(),
    link('1 PICK A CLUB', 200, 'white'),
    link('2 PLAN THE WEEK: TRAIN OR REST', 110, 'white'),
    link('3 ANSWER THE NEWS', 120, 'white'),
    link('4 PICK YOUR XI OR ROTATE', 310, 'white'),
    link('5 BEAT THEIR STYLE', 330, 'white'),
    link('6 PLAY THE MATCH LIVE', 302, 'white'),
    link('7 CHECK FOR JOB OFFERS', 180, 'green'),
    row(fg('white', ' Also: buy ') + fg('yellow', '160') + fg('white', ' · sell ') + fg('yellow', '130') +
      fg('white', ' · table ') + fg('yellow', '301')),
    blank(),
    row(' <span class="fg-black bg-red"> ◀ BACK </span>' + fg('white', ' and ') +
      '<span class="fg-black bg-green"> NEXT ▶ </span>' + fg('white', ' lead the way.')),
    row(fg('white', ' Click anything that lights up.')),
    blank(),
    row(fg('cyan', ' KEY      DOES')),
    control('R  G', 'Back / next'),
    control('0-9', 'Go to any page'),
    control('V', 'Reveal hidden text'),
    blank(),
    row(fg('magenta', ' QUIZ: When did BBC Ceefax close?')),
    row(fg('white', ' Press V or click: ') +
      `<span class="reveal-box" data-reveal>${conceal(fg('yellow', '23 October 2012'))}</span>`),
  ];
}

function howItWorks() {
  return [
    bigRow(fg('cyan', ' HOW IT WORKS')),
    blank(),
    ...credit('CLUBS, BADGES AND STADIUMS (LIVE)', 'TheSportsDB', 'https://www.thesportsdb.com'),
    ...credit('MATCHDAY WEATHER AND PLACES (LIVE)', 'CSE 2004 Weather + Geocoding APIs'),
    ...credit('BACKUP WHEN THE COURSE API IS DOWN', 'Open-Meteo, BigDataCloud', 'https://open-meteo.com'),
    ...credit('PLAYER PHOTOS', 'TheSportsDB, checked by birth date'),
    ...credit('SQUADS AND PLAYER RATINGS', 'EA SPORTS FC 27 ratings', 'https://www.ea.com/games/ea-sports-fc/ratings'),
    ...credit('TYPEFACES', 'Plex, Grotesk, Barlow and Bedstead'),
    blank(),
    row(fg('green', ' Letter tiles set in Rubik Mono One.')),
    row(' <button class="tt-btn fg-yellow" type="button" data-about aria-haspopup="dialog">ABOUT · Evan Xia’s matchday notes ▶</button>'),
    blank(),
    row(fg('white', ' No accounts. Your save stays in this')),
    row(fg('white', ' browser. Plain HTML, CSS and JS.')),
  ];
}

export default {
  title: 'How to play',
  get nav() {
    const club = loadSave()?.clubId;
    return club
      ? { back: ['Office', 100], links: [['Table', 301]] }
      : { back: ['Index', 100], next: ['Start', 200], links: [['Table', 301]] };
  },
  subpages: 2,

  render(sub) {
    const rows = sub === 1 ? howToPlay() : howItWorks();
    // pad so the subpage arrows always sit on the last line.
    // 21 rows, but the double-height title counts twice = 22 lines, + arrows = 23
    while (rows.length < 21) rows.push(blank());
    return [...rows, subpageNav(sub, 2)];
  },
};
