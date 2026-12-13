// P190: the head coaches. Every club's manager, his shape and how his team
// plays (clubs.json "coach"), ten clubs to a subpage: two for the Super
// League, then two for the Second Division. The shape and style
// are what you meet on the pitch: scout.js and squad.js read them.
// Your own club shows the name on your pass and your formation.

import { row, blank, fg, esc, subpageNav } from '../teletext.js';
import { getClub, everyClubId, tierOf, divisionName } from '../data.js';
import { loadSave } from '../save.js';
import { managerLabel } from '../manager.js';
import { STYLES } from '../game/scout.js';

const PER_PAGE = 10;

// cut at a space, so no word is chopped: "Energetic press, quick…"
function clip(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length).replace(/[ ,·]+$/, '') + '…';
}

// "Mauricio Pochettino" -> "M. Pochettino" when the full name is too long
const fitName = (name, max) => {
  if (name.length <= max) return name;
  const parts = name.split(' ');
  return `${parts[0][0]}. ${parts.slice(1).join(' ')}`.slice(0, max);
};

const pages = () => Math.ceil(everyClubId().length / PER_PAGE);

// " BAR Hansi Flick       4-2-3-1 PRESSING"
// "     Germany · Very high line, hard press"
function coachRows(save, id) {
  const club = getClub(id);
  const mine = save?.clubId === id && !save.sacked;
  const coach = club.coach ?? { name: '?', formation: '4-3-3', style: club.style, nat: '', blurb: '' };
  const name = mine ? `<span class="coach-entry">${managerLabel()}</span>` : esc(fitName(coach.name, 17).padEnd(17));
  const shape = mine ? save.tactics?.formation ?? coach.formation : coach.formation;
  const style = mine ? 'YOUR WAY' : STYLES[coach.style]?.label ?? '';
  const about = mine ? 'Your rules, your squad.' : [coach.nat, coach.blurb].filter(Boolean).join(' · ');
  return [
    row(' ' + fg(mine ? 'green' : 'cyan', club.short) + ' ' +
      fg(mine ? 'green' : 'white', name) + ' ' +
      fg('yellow', shape.padEnd(7)) + ' ' + fg('magenta', style)),
    row(fg('white', '     ' + esc(clip(about, 34)))),
  ];
}

const PAGE = {
  title: 'Coaches',
  get nav() {
    const save = loadSave();
    if (!save?.clubId) return { back: ['Index', 100], links: [['Clubs', 200]] };
    return { back: ['Office', 100], links: [['Jobs', 180], ['Tactics', 330]] };
  },

  render(sub = 1) {
    const save = loadSave();
    const total = pages();
    const page = Math.min(Math.max(1, sub), total);
    const ids = everyClubId().slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const rows = [
      // the division of this subpage's clubs (Super League first)
      row(fg('white', ` ${divisionName(tierOf(ids[0])).toUpperCase()}`.padEnd(23) + 'SHAPE   STYLE'), 'blue'),
      ...ids.flatMap((id) => coachRows(save, id)),
    ];
    while (rows.length < 22) rows.push(blank());
    return [...rows, subpageNav(page, total)];
  },
};

export default PAGE;
