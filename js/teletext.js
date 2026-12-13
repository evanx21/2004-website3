// Small helpers for building teletext rows as HTML strings.
// A page's render() returns an array of these rows (23 rows max).

export const WIDTH = 40;

export function esc(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// One normal row. bg colours the whole row, like a teletext "new background".
export function row(html = '', bg = '') {
  const cls = bg ? `row bg-${bg}` : 'row';
  return `<div class="${cls}">${html}</div>`;
}

// A double-height row. It uses two lines of the page.
export function bigRow(html, bg = '') {
  const cls = bg ? `row dh bg-${bg}` : 'row dh';
  return `<div class="${cls}"><span>${html}</span></div>`;
}

// A row of mosaic blocks (see mosaic() below). These rows are exactly 1em
// tall so blocks in one row touch the blocks in the next.
export function blockRow(html, bg = '') {
  const cls = bg ? `row blocks bg-${bg}` : 'row blocks';
  return `<div class="${cls}">${html}</div>`;
}

export function blank() {
  return row();
}

export function fg(colour, text) {
  return `<span class="fg-${colour}">${text}</span>`;
}

export function conceal(text) {
  return `<span class="conceal">${text}</span>`;
}

// An index line:  " CLUB SELECT ..................... 200"
export function link(label, page, colour = 'cyan') {
  const dots = '.'.repeat(WIDTH - 2 - label.length - 2 - 3);
  return row(
    ` <a class="tt-link" href="#p${page}">` +
    `${fg(colour, label)} ${fg('white', dots)} ${fg('yellow', page)}</a>`
  );
}

// A 10-character bar for a 0-100 value (board confidence, morale):
// green when healthy, yellow when worrying, red when in trouble.
export function meter(value, label = '', size = '') {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  const colour = v >= 60 ? 'green' : v >= 30 ? 'yellow' : 'red';
  return `<span class="meter ${size}" role="img" aria-label="${esc(label)} ${v}%">` +
    `<span class="bg-${colour}" style="width:${v}%"></span></span>`;
}

// A rating as a 10-character gauge: 60 is empty, 95 is full. Gold for a
// star (85+), green for a good player (78+), cyan below that.
export function ratingBar(rating, label = 'Rating') {
  const v = Math.max(0, Math.min(100, Math.round(((rating - 60) / 35) * 100)));
  const colour = rating >= 85 ? 'yellow' : rating >= 78 ? 'green' : 'cyan';
  return `<span class="meter rating-bar" role="img" aria-label="${esc(label)} ${rating}">` +
    `<span class="bg-${colour}" style="width:${v}%"></span></span>`;
}

// Form as five little rounded chips, newest on the right: W green, D
// yellow, L red. Each chip is one character wide, with a gap after it.
export function formChips(results) {
  const colour = { W: 'green', D: 'yellow', L: 'red' };
  const label = results.length ? `Form: ${results.join(' ')}` : 'No games yet';
  return `<span class="form" role="img" aria-label="${label}">` +
    results.map((r) => `<span class="form-chip bg-${colour[r]}">${r}</span>`).join(' ') + '</span>';
}

// "1/3 ◀ ● ○ ○ ▶" for pages with more than one subpage: a dot for each
// subpage (click one to jump there), right-aligned and set apart from the
// fastext row under it (see .sub-nav). The router listens for clicks on
// [data-sub].
export function subpageNav(sub, total) {
  const prev = sub > 1 ? sub - 1 : total;
  const next = sub < total ? sub + 1 : 1;
  const dots = total <= 12
    ? Array.from({ length: total }, (_, i) => i + 1).map((n) =>
      `<button class="tt-btn sub-dot${n === sub ? ' on' : ''}" data-sub="${n}" ` +
      `aria-label="Subpage ${n}"${n === sub ? ' aria-current="page"' : ''}><i></i></button>`).join('')
    : '';
  return `<div class="row sub-nav">` +
    `<span class="sub-count">${sub}/${total}</span>` +
    `<button class="tt-btn sub-arrow" data-sub="${prev}" aria-label="Previous subpage">◀</button>` +
    dots +
    `<button class="tt-btn sub-arrow" data-sub="${next}" aria-label="Next subpage">▶</button>` +
    `</div>`;
}

// ---------- Colours ----------

// Teletext only has these 8 colours. Anything else gets the nearest one.
const PALETTE = {
  black: [0, 0, 0],
  red: [255, 0, 0],
  green: [0, 255, 0],
  yellow: [255, 255, 0],
  blue: [0, 0, 255],
  magenta: [255, 0, 255],
  cyan: [0, 255, 255],
  white: [255, 255, 255],
};

export function nearestColour(r, g, b) {
  let best = 'black';
  let bestDistance = Infinity;
  for (const [name, [pr, pg, pb]] of Object.entries(PALETTE)) {
    const distance = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
    if (distance < bestDistance) {
      best = name;
      bestDistance = distance;
    }
  }
  return best;
}

// "#EF0107" -> "red". Black can't be seen on a black screen, so it becomes white.
export function teletextColour(hex = '') {
  const match = hex.trim().match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!match) return 'white';
  const [r, g, b] = match.slice(1).map((part) => parseInt(part, 16));
  const colour = nearestColour(r, g, b);
  return colour === 'black' ? 'white' : colour;
}

// ---------- Mosaic (block) graphics ----------
//
// A mosaic character splits one cell into 2 x 3 blocks. Unicode has all of
// them ("sextants", U+1FB00 onwards) and Bedstead can draw them.
// mosaic() takes a picture made of '#' and '.' and turns every 2x3 group of
// pixels into one character.

export function mosaic(bitmap) {
  const lines = [];
  for (let y = 0; y < bitmap.length; y += 3) {
    let line = '';
    for (let x = 0; x < bitmap[0].length; x += 2) {
      let bits = 0;
      // bit order: top-left, top-right, middle-left, middle-right, bottom-left, bottom-right
      const cells = [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 2]];
      cells.forEach(([dx, dy], i) => {
        if (bitmap[y + dy]?.[x + dx] === '#') bits += 2 ** i;
      });
      line += sextant(bits);
    }
    lines.push(line);
  }
  return lines;
}

export function sextant(bits) {
  if (bits === 0) return ' ';
  if (bits === 63) return '█';
  // Unicode skips the two "half block" shapes because they already exist
  if (bits === 21) return '▌';
  if (bits === 42) return '▐';
  let index = bits - 1;
  if (bits > 21) index -= 1;
  if (bits > 42) index -= 1;
  return String.fromCodePoint(0x1fb00 + index);
}

// A 5x7 pixel alphabet, only the letters the logos need so far.
const LETTERS = {
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  ' ': ['....', '....', '....', '....', '....', '....', '....'],
};

// Builds a bitmap for mosaic(). Adds an empty line above and below so the
// 7 pixel rows become 9 = exactly 3 rows of mosaic characters.
export function blockText(text) {
  const lines = ['', '', '', '', '', '', ''];
  for (const char of text) {
    const glyph = LETTERS[char];
    const gap = char === ' ' ? '' : '.';
    glyph.forEach((pixels, y) => {
      lines[y] += pixels + gap;
    });
  }
  const empty = '.'.repeat(lines[0].length);
  return [empty, ...lines, empty];
}

// Tell the router a page's BACK / NEXT buttons may have changed
// (e.g. at kick-off or full time), so it redraws the bottom row.
export function navChanged() {
  document.dispatchEvent(new Event('ttfc:nav'));
}
