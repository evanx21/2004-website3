// P100: the index. Later this becomes the club's home page once you pick one.

import { row, bigRow, blockRow, blank, fg, link, mosaic, blockText } from '../teletext.js';
import { getClub } from '../data.js';
import { loadSave } from '../save.js';

// the logo is drawn with mosaic blocks: 32 characters wide, 3 rows tall.
// columns 0-23 are "TELETEXT", 26-31 are "FC"
const logo = mosaic(blockText('TELETEXT FC'));

// what the board wants depends on how strong the club is (20 clubs, 77-88)
function expectation(strength) {
  if (strength >= 86) return 'the title';
  if (strength >= 84) return 'a top-four finish';
  if (strength >= 82) return 'a top-half finish';
  return 'a giant-killing or two';
}

// 3 lines (the double-height title counts twice) above the index links
function welcome() {
  const save = loadSave();
  const club = save && getClub(save.clubId);
  if (!club) {
    return [
      bigRow(fg('yellow', ' NO CLUB IN CHARGE')),
      row(fg('white', ' The Super League finally happened.')),
      row(fg('white', ' Only on Teletext. Pick a club.')),
    ];
  }
  return [
    bigRow(fg(save.colour ?? 'white', ' ' + club.name.toUpperCase())),
    row(fg('white', ' New manager: you.')),
    row(fg('white', ` The board expects ${expectation(club.strength)}.`)),
  ];
}

export default {
  title: 'Index',
  fastext: [['Clubs', 200], ['Live', 302], ['Table', 301], ['Help', 101]],

  render() {
    return [
      row('', 'blue'),
      ...logo.map((line) => blockRow('    ' + fg('white', line.slice(0, 24)) + fg('yellow', line.slice(24)), 'blue')),
      row('', 'blue'),
      row(fg('cyan', ' Football management, one page at a time'), 'blue'),
      blank(),
      ...welcome(),
      blank(),
      link('CLUB SELECT', 200),
      link('HOW TO PLAY', 101),
      link('LEAGUE TABLE', 301),
      link('FIXTURES AND LIVE MATCH', 302),
      link('TACTICS', 330),
      link('PRESS ROOM', 340),
      blank(),
      row(fg('green', ' Type a page number on the remote, or')),
      row(fg('green', ' use the coloured keys below.')),
    ];
  },
};
