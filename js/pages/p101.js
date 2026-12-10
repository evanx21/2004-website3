// P101: how to play (subpage 1) and how it works / credits (subpage 2).

import { row, bigRow, blank, fg, link, conceal, subpageNav } from '../teletext.js';

// one line of the controls table: remote button | what it does | keyboard key
function control(button, meaning, key) {
  return row(' ' + fg('cyan', button.padEnd(9)) + fg('white', meaning.padEnd(14)) + fg('yellow', key));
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
    link('2 SET YOUR LINEUP', 330, 'white'),
    link('3 PLAY THE MATCH', 302, 'white'),
    link('4 FACE THE PRESS', 340, 'white'),
    link('5 CHECK THE TABLE', 301, 'white'),
    row(fg('green', ' Twelve matchdays make a season.')),
    blank(),
    row(fg('yellow', ' REMOTE   DOES          KEYBOARD')),
    control('0-9', 'Go to page', '0-9'),
    control('P+ P-', 'Next/previous', '+ -'),
    control('COLOURS', 'Fastext links', 'R G Y B'),
    control('', 'Move cursor', 'Arrows, Enter'),
    control('REVEAL', 'Hidden text', 'V'),
    control('MUTE', 'Sound', 'M'),
    blank(),
    row(fg('magenta', ' QUIZ: When did BBC Ceefax close?')),
    row(fg('white', ' Press REVEAL: ') + conceal(fg('yellow', '23 October 2012'))),
    blank(),
  ];
}

function howItWorks() {
  return [
    bigRow(fg('cyan', ' HOW IT WORKS')),
    blank(),
    ...credit('CLUBS, BADGES AND STADIUMS', 'TheSportsDB', 'https://www.thesportsdb.com'),
    ...credit('MATCHDAY WEATHER', 'CSE 2004 Weather + Geocoding APIs'),
    ...credit('PRESS CONFERENCE REPORTER', 'CSE 2004 OpenAI API'),
    ...credit('SEASON-END BACK PAGE', 'CSE 2004 OpenAI Images API'),
    ...credit('SQUADS AND PLAYER RATINGS', 'EA SPORTS FC 27 ratings', 'https://www.ea.com/games/ea-sports-fc/ratings'),
    ...credit('TYPEFACES', 'JetBrains Mono + Bedstead for blocks'),
    blank(),
    row(fg('green', ' No accounts and no emails. Your save')),
    row(fg('green', ' stays in this browser.')),
    blank(),
    row(fg('white', ' Plain HTML, CSS and JavaScript.')),
  ];
}

export default {
  title: 'How to play',
  fastext: [['Index', 100], ['Clubs', 200], ['Table', 301], ['Tactics', 330]],
  subpages: 2,

  render(sub) {
    const rows = sub === 1 ? howToPlay() : howItWorks();
    // pad so the subpage arrows always sit on the last line.
    // 21 rows, but the double-height title counts twice = 22 lines, + arrows = 23
    while (rows.length < 21) rows.push(blank());
    return [...rows, subpageNav(sub, 2)];
  },
};
