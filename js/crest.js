// A club badge inside a text row: a picture two columns wide and one row
// tall (two in a double-height row). teletext.css .crest sizes it.
// Used by the league table (P301) and the match preview (P302).

import { getClub } from './data.js';

export function crest(id) {
  const club = getClub(id);
  const stripe = club?.colours?.find(c => /^#[0-9a-f]{6}$/i.test(c));
  const ink = stripe ? ` style="--crest-ink:${stripe}"` : '';
  return `<span class="crest"${ink}>${club?.badge ? `<img src="${club.badge}/tiny" alt="" decoding="async">` : ''}</span>`;
}
