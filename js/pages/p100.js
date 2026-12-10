// P100: the index. Later this becomes the club's home page once you pick one.

import { row, bigRow, blank, fg, link, mosaic, blockText } from '../teletext.js';

// the logo is drawn with mosaic blocks: 32 characters wide, 3 rows tall.
// columns 0-23 are "TELETEXT", 26-31 are "FC"
const logo = mosaic(blockText('TELETEXT FC'));

export default {
  title: 'Index',
  fastext: [['Clubs', 200], ['Live', 302], ['Table', 301], ['Help', 101]],

  render() {
    return [
      row('', 'blue'),
      ...logo.map((line) => row('    ' + fg('white', line.slice(0, 24)) + fg('yellow', line.slice(24)), 'blue')),
      row('', 'blue'),
      row(fg('cyan', ' Football management, one page at a time'), 'blue'),
      blank(),
      bigRow(fg('yellow', ' NO CLUB IN CHARGE')),
      row(fg('white', ' The board wants Europe. The fans want')),
      row(fg('white', ' miracles. Start by picking a club.')),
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
