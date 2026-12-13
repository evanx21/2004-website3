// A club badge inside a text row: a picture two columns wide and one row
// tall (two in a double-height row). teletext.css .crest sizes it.
// Used by the league table (P301) and the match preview (P302).

import { getClub } from './data.js';

export function crest(id) {
  const badge = getClub(id)?.badge;
  return `<span class="crest">${badge ? `<img src="${badge}/tiny" alt="" decoding="async">` : ''}</span>`;
}
