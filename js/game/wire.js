// The transfer wire (P121): what the other clubs are up to in the market,
// told the way football news is told online: rumours from sources you can
// and can't trust, talks, and the famous last word on a done deal,
// "HERE WE GO!".
//
//   save.wire = { week, items, stories, odds }
//     week    - "season/md" this edition is for (a new one every matchday)
//     stories - rumours still running: { player, pos, from, to, fee,
//               source, stage: 'linked' | 'talks', untouchable }
//     items   - this week's lines: a story plus kind ('done', 'talks',
//               'linked', 'dead', 'you')
//     odds    - the bookies' price on you being the next manager sacked
//
// How a rumour plays out: the better the source, the likelier it is to
// move on from 'linked' to 'talks'. Talks become a deal only while a window
// is open (transfers.js); then the player really moves (save.moves) and the
// clubs are changed for the rest of the game. Clubs never sell one of their
// two best players (the same rule you face on P160): those stories end with
// "not for sale". Stories about your own players are just talk; real bids
// for them come in the weekly news (events.js).

import { getSquad, getClub, allClubIds, secondClubIds, tierOf } from '../data.js';
import { windowOpen, price, MAX_SQUAD, MIN_SQUAD } from './transfers.js';
import { target, confidence } from './board.js';

export const SOURCES = {
  insider: { name: 'THE INSIDER', stars: 4, truth: 0.9 },
  paper: { name: 'THE CHRONICLE', stars: 3, truth: 0.6 },
  tabloid: { name: 'DAILY BLAST', stars: 1, truth: 0.3 },
  itk: { name: '@ITK_KEV', stars: 0, truth: 0.1 },
};
const SOURCE_POOL = ['insider', 'paper', 'paper', 'tabloid', 'tabloid', 'tabloid', 'itk', 'itk'];

const MIN_POS = { GK: 2, DF: 6, MF: 6, FW: 3 };
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const weekTag = (save) => `${save.season.number}/${save.season.played}`;

// This week's wire, made on first look. Changes the save (and, in a window,
// the squads): the caller writes it.
export function wire(save) {
  if (save.wire?.week === weekTag(save) || save.sacked) return save.wire ?? null;
  const open = windowOpen(save);
  const stories = save.wire?.stories ?? [];
  const items = [];

  for (const s of stories) {
    if (s.from === save.clubId) {
      s.stage = 'dead'; // talk about your players fades after a week
      continue;
    }
    if (s.stage === 'linked') {
      if (s.untouchable || Math.random() > SOURCES[s.source].truth) {
        s.stage = 'dead';
        items.push({ ...s, kind: 'dead' });
      } else {
        s.stage = 'talks';
        items.push({ ...s, kind: 'talks', wait: !open });
      }
    } else if (s.stage === 'talks' && open) {
      if (Math.random() < 0.8 && move(save, s)) {
        s.stage = 'done';
        items.push({ ...s, kind: 'done', source: 'insider' });
      } else {
        s.stage = 'dead';
        items.push({ ...s, kind: 'dead' });
      }
    }
  }

  // each window week brings a surprise, straight to HERE WE GO
  if (open) {
    for (let i = 0; i < 1; i++) {
      const s = rumour(save, [...stories, ...items], false);
      if (s && move(save, s)) items.push({ ...s, kind: 'done', source: 'insider', stage: 'done' });
    }
  }

  // fresh rumours, so there is always something to read
  const live = stories.filter((s) => s.stage === 'linked' || s.stage === 'talks');
  for (let i = 0; items.length < 6 && i < 12; i++) {
    const mine = !items.some((x) => x.kind === 'you') && Math.random() < 0.2; // one a week at most
    const s = rumour(save, [...stories, ...items], mine);
    if (!s) continue;
    live.push(s);
    items.push({ ...s, kind: s.from === save.clubId ? 'you' : 'linked' });
  }

  const order = { done: 0, you: 1, talks: 2, linked: 3, dead: 4 };
  save.wire = {
    week: weekTag(save),
    items: items.sort((a, b) => order[a.kind] - order[b.kind]).slice(0, 6),
    stories: live.slice(-8),
    odds: sackOdds(confidence(save)),
  };
  return save.wire;
}

// A new rumour: a good player, wanted by a club at least as big as his.
// mine: about one of your players instead.
function rumour(save, taken, mine) {
  const busy = new Set(taken.map((s) => s.player));
  const clubs = allClubIds().filter((id) => id !== save.clubId);
  // a Second Division club now and then: its best young player wants a step up
  const below = secondClubIds().filter((id) => id !== save.clubId);
  const from = mine ? save.clubId : below.length && Math.random() < 0.3 ? pick(below) : pick(clubs);
  const good = tierOf(from) === 2 ? 74 : 78;
  const players = getSquad(from).filter((p) => p.rating >= good && !busy.has(p.name));
  if (!players.length) return null;
  const p = pick(players);
  const size = target(from).place;
  // a big name goes to a club as big or bigger; a Second Division talent
  // to a Super League side that isn't one of the giants
  const buyers = tierOf(from) === 2
    ? clubs.filter((id) => target(id).place >= 5)
    : clubs.filter((id) => id !== from && target(id).place <= size + 2);
  if (!buyers.length) return null;
  const to = pick(buyers);
  const { cost, untouchable } = price(save, from, p);
  return { player: p.name, pos: p.pos, from, to, fee: cost, source: pick(SOURCE_POOL), stage: 'linked', untouchable };
}

// The deal goes through, if both squads can take it.
function move(save, s) {
  if (s.untouchable || s.from === save.clubId || s.to === save.clubId) return false;
  const seller = getSquad(s.from);
  const buyer = getSquad(s.to);
  const p = seller.find((x) => x.name === s.player);
  if (!p || seller.length <= MIN_SQUAD || buyer.length >= MAX_SQUAD) return false;
  if (seller.filter((x) => x.pos === p.pos).length <= MIN_POS[p.pos]) return false;
  const { name, pos, role, rating, nat, born } = p; // nat, born: academy kids (contracts.js)
  (save.moves ??= []).push({ player: { name, pos, role, rating, nat, born }, from: s.from, to: s.to });
  return true;
}

// the bookies' odds on you being the next manager out
export function sackOdds(conf) {
  if (conf >= 80) return '50/1';
  if (conf >= 65) return '20/1';
  if (conf >= 50) return '10/1';
  if (conf >= 35) return '4/1';
  if (conf >= 20) return '6/4';
  return '1/3';
}

export const clubShort = (id) => getClub(id)?.short ?? '???';
