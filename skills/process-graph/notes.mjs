// Notes panel shared by every diagram type: numbered notes on the right for abbreviations and comments.
//   note <text>                 a note
//   note @id @id <text>         a note about those shapes: its number is also put on each of them
//   - <item> / (i) <item>       lines under a note: dot points or numbered items, e.g. (a), (b)(ii)

const ITEM = /^(-|(?:\([a-z]+\)(?:[–-]\([a-z]+\))?)+)\s+(.+)$/; // -, (a), (b)(ii), (c)–(f)

// Returns a line handler: call it on every non-blank line; it returns true if it took the line.
export function noteParser(notes) {
  let open = false;
  return (line, n) => {
    let m;
    if ((m = line.match(/^note\s+(.+)$/))) {
      let t = m[1]; const at = [];
      while ((m = t.match(/^@([\w-]+)\s+(.+)$/))) { at.push(m[1]); t = m[2]; }
      notes.push({ text: t, at, items: [], n });
      return (open = true);
    }
    if (open && (m = line.match(ITEM))) {
      notes[notes.length - 1].items.push({ mark: m[1] === '-' ? '•' : m[1], text: m[2] });
      return true;
    }
    open = false;
    return false;
  };
}

// box: id -> { x, y, w, h, diamond? }. Draws the panel at (nx, top) and a badge on every shape a note names.
// Returns { under, out, right, bottom } (svg strings to place under / over the drawing).
export function drawNotes(notes, box, { S, C, esc }, nx, top) {
  if (!notes.length) return { under: '', out: '', right: 0, bottom: 0 };
  const font = S.font, NT = (S.notes || (S.waterfall && S.waterfall.notes)) || { w: 340, gap: 48 };
  const nw = NT.w, ip = 16, lh = font.labelSize * 1.45, br = 9, size = font.labelSize;
  const textW = (s, k = 0.54) => s.length * size * k;
  const wrap = (s, max) => s.split(/\s+/).reduce((ls, w) => {
    const cur = ls[ls.length - 1];
    if (cur !== undefined && textW(`${cur} ${w}`) <= max) ls[ls.length - 1] = `${cur} ${w}`; else ls.push(w);
    return ls;
  }, []);
  const badge = (x, y, i) => `<circle cx="${x}" cy="${y}" r="${br}" fill="${C('accent')}"/><text x="${x}" y="${y}" dy="0.35em" text-anchor="middle" fill="${C('bg')}" font-size="${size - 1}" font-weight="700">${i}</text>`;
  const t = (x, y, s, fill, w = 400) => `<text x="${x}" y="${y}" dy="0.35em" fill="${C(fill)}" font-size="${size}" font-weight="${w}">${esc(s)}</text>`;
  const out = [], tx = nx + ip + 26, seen = {};
  let y = top + 44;
  notes.forEach((nt, i) => {
    out.push(badge(nx + ip + br, y, i + 1));
    const ls = wrap(nt.text, nx + nw - ip - tx);
    ls.forEach((l, j) => out.push(t(tx, y + j * lh, l, 'ink')));
    y += ls.length * lh;
    const mw = Math.max(0, ...nt.items.map((it) => (it.mark === '•' ? 12 : textW(it.mark, 0.42) + 8)));
    for (const it of nt.items) {
      const il = wrap(it.text, nx + nw - ip - tx - mw);
      out.push(t(tx, y, it.mark, 'accent', 600));
      il.forEach((l, j) => out.push(t(tx + mw, y + j * lh, l, 'ink')));
      y += il.length * lh;
    }
    y += 12;
    for (const id of nt.at) {
      const b = box[id]; if (!b) continue;
      const k = (seen[id] = (seen[id] || 0) + 1), off = (k - 1) * (br * 2 + 4);
      const bx = b.diamond ? b.x + b.w * 0.75 + 6 - off : b.x + b.w - off, by = b.diamond ? b.y + b.h * 0.25 - 6 : b.y;
      out.push(badge(bx, by, i + 1));
    }
  });
  const nh = y - top + 4;
  const under = `<rect x="${nx}" y="${top}" width="${nw}" height="${nh}" fill="${C(S.group.fill)}" stroke="${C(S.group.stroke)}" stroke-width="1"/>` +
    `<text x="${nx + ip}" y="${top + 20}" fill="${C(S.group.label)}" font-size="${size}" font-weight="700" letter-spacing="0.06em">NOTES</text>`;
  return { under, out: out.join(''), right: nx + nw, bottom: top + nh };
}

export function checkNoteIds(notes, has, fail) {
  for (const nt of notes) for (const id of nt.at) if (!has(id)) fail(nt.n, `note points at unknown id "${id}"`);
}
