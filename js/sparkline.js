// A player's last few match ratings as a small line chart, drawn over four
// empty rows of a page (P130). The line is SVG stretched to fit the box;
// the dots and numbers are HTML placed in %, so they stay round and sharp
// on the stretched teletext page.
//
// ratings: oldest first, e.g. [6.8, 7.4, 6.1, 8.2]
// top:     the row the box starts on (0 = the first row of the page)

const LOW = 5;  // the bottom of the chart
const HIGH = 9; // the top (anything higher sits at the top)

const colourOf = (r) => (r >= 7 ? 'green' : r >= 6 ? 'yellow' : 'red');

export function sparkline(ratings, top) {
  if (ratings.length < 2) return '';
  const x = (i) => (i / (ratings.length - 1)) * 100;
  const y = (r) => ((HIGH - Math.max(LOW, Math.min(HIGH, r))) / (HIGH - LOW)) * 100;
  const points = ratings.map((r, i) => `${x(i).toFixed(1)},${y(r).toFixed(1)}`).join(' ');
  const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;

  const dots = ratings.map((r, i) =>
    `<span class="spark-dot bg-${colourOf(r)}${i === ratings.length - 1 ? ' last' : ''}" ` +
    `style="left:${x(i)}%; top:${y(r)}%"><b>${r.toFixed(1)}</b></span>`).join('');

  return `<div class="spark" style="top: calc(${top}em * var(--row))" role="img" ` +
    `aria-label="Last ${ratings.length} match ratings: ${ratings.join(', ')}">` +
    `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">` +
    `<line class="spark-avg" x1="0" x2="100" y1="${y(avg).toFixed(1)}" y2="${y(avg).toFixed(1)}"/>` +
    `<polyline class="spark-fill" points="0,100 ${points} 100,100"/>` +
    `<polyline class="spark-line" points="${points}"/></svg>${dots}</div>`;
}
