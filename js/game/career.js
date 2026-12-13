// The manager's career: finished seasons, dismissals and moves, kept in its
// own localStorage key so it survives a new game or a change of club.
//
//   [{ clubId, season: '2026/27', place, pts, w, d, l, gf, ga,
//      target, targetShort, met, sacked, movedTo, md, of, tier, at }]
// tier = 2 for a Second Division season (only Super League titles count)
// of = matchdays in that season (seasons were 12 long before they were 38)

const KEY = 'ttfc-career';
const KEEP = 60;

export function loadCareer() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addCareer(entry) {
  const list = [...loadCareer(), { ...entry, at: Date.now() }].slice(-KEEP);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage blocked: the record lasts as long as the tab
  }
}

// Totals for the top of P150. A season counts if it was played to the end,
// even if the board sacked you after the last game.
export function careerSummary(list = loadCareer()) {
  const full = list.filter((e) => e.md >= (e.of ?? 12));
  const titles = full.filter((e) => e.place === 1 && (e.tier ?? 1) === 1);
  return {
    seasons: full.length,
    titles: titles.length,
    sackings: list.filter((e) => e.sacked).length,
    titleClubs: new Set(titles.map((e) => e.clubId)).size,
    targetsMet: list.filter((e) => e.met).length,
  };
}
