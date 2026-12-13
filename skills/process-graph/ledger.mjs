// Ledger diagram: each ledger drawn as a T-account, in the waterfall style.
// Debits (what reduces the balance) on the left, credits (what increases it) on the right.
//   type ledger
//   title <text>
//   ledger <id> <Ledger name>
//     cr <id> <Entry> [: <detail>]     credit: increases the balance
//     dr <id> <Entry> [: <detail>]     debit: reduces the balance
//     none <text>                     no debit (or credit) exists: dotted box
//   end
//   note ... (see notes.mjs)
import { noteParser, drawNotes, checkNoteIds } from './notes.mjs';

export function parseLedger(src, file) {
  const g = { title: '', ledgers: [], notes: [] }, ids = new Set();
  const fail = (n, msg) => { throw new Error(`${file}:${n}: ${msg}`); };
  const claim = (id, n) => { if (ids.has(id)) fail(n, `duplicate id "${id}"`); ids.add(id); };
  const takeNote = noteParser(g.notes);
  let cur = null;
  src.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1, line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#') || /^type\s+ledger$/.test(line)) return;
    let m;
    if (takeNote(line, n)) return;
    if ((m = line.match(/^title\s+(.+)$/))) g.title = m[1];
    else if ((m = line.match(/^ledger\s+([\w-]+)\s+(.+)$/))) {
      if (cur) fail(n, '"ledger" inside a ledger: close the first with "end"');
      claim(m[1], n); cur = { id: m[1], label: m[2], cr: [], dr: [], n }; g.ledgers.push(cur);
    } else if ((m = line.match(/^(cr|dr)\s+([\w-]+)\s+(.+?)(?:\s+:\s+(.+))?$/))) {
      if (!cur) fail(n, `"${m[1]}" outside a ledger`);
      claim(m[2], n); cur[m[1]].push({ id: m[2], label: m[3], detail: m[4] || '' });
    } else if ((m = line.match(/^none\s+(cr|dr)\s+(.+)$/))) {
      if (!cur) fail(n, '"none" outside a ledger');
      cur[m[1]].push({ none: true, label: m[2] });
    } else if (line === 'end') {
      if (!cur) fail(n, '"end" without a ledger');
      if (!cur.cr.length || !cur.dr.length) fail(cur.n, `ledger "${cur.id}" needs at least one cr and one dr line (use "none cr|dr <why>" if there is none)`);
      cur = null;
    } else fail(n, `cannot parse: ${raw.trim()}`);
  });
  if (cur) fail(cur.n, `ledger "${cur.id}" is never closed with "end"`);
  checkNoteIds(g.notes, (id) => ids.has(id), fail);
  return g;
}

export function ledgerSVG(g, S, C, esc) {
  const W = S.waterfall, CARD = W.card, font = S.font, line = C(S.edge.color), sw = S.edge.width;
  const pad = S.shape.pad, titleH = g.title ? font.titleSize + 34 : 0, top0 = pad + titleH;
  const textW = (s, size, k = 0.54) => s.length * size * k;
  const wrap = (label, max, size) => {
    const ls = [];
    for (const w of label.split(/\s+/)) {
      const c = ls[ls.length - 1];
      if (c !== undefined && textW(`${c} ${w}`, size) <= max) ls[ls.length - 1] = `${c} ${w}`; else ls.push(w);
    }
    if (ls.length > 2) throw new Error(`label too long for its shape (shorten it): "${label}"`);
    return ls;
  };
  const text = (lines, x, y, size, fill, o = {}) => lines.map((l, i) =>
    `<text x="${x}" y="${y + (i - (lines.length - 1) / 2) * size * 1.25}" dy="0.35em" text-anchor="${o.anchor || 'middle'}" fill="${fill}" font-size="${size}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}>${esc(l)}</text>`).join('');
  const out = [], under = [], box = {};
  const path = (pts, arrow = true) => out.push(`<path d="M${pts.map((p) => p.join(' ')).join(' L')}" fill="none" stroke="${line}" stroke-width="${sw}"${arrow ? ' marker-end="url(#arr)"' : ''}/>`);
  const tag = (s, x, y) => out.push(text([s], x, y, font.labelSize, C(S.edge.label), { anchor: 'start', weight: 700, spacing: '0.06em' }));

  // T-account: debits (decreases) on the left, credits (increases) on the right, balance underneath
  const headH = CARD.head, footH = CARD.foot, cardH = headH + footH, colW = CARD.w, gap = 12, ip = 24;
  const panelW = ip * 2 + colW * 2 + 48, L = pad, mid = L + panelW / 2;
  const card = (e, x, y, kind) => {
    if (e.none) {
      out.push(`<rect x="${x}" y="${y}" width="${colW}" height="${cardH}" fill="${C('bg')}" stroke="${C('primary')}" stroke-width="${S.shape.stroke}" stroke-dasharray="2 3"/>` +
        text(wrap(e.label, colW - 16, font.size), x + colW / 2, y + cardH / 2, font.size, C('primary')));
      return;
    }
    box[e.id] = { x, y, w: colW, h: cardH };
    const job = S.units.job, st = S.units.store, foot = e.detail || '';
    if (textW(foot, font.labelSize, 0.5) > colW - 8) throw new Error(`detail too long for its card (shorten it): "${e.detail}"`);
    out.push(`<rect x="${x}" y="${y}" width="${colW}" height="${headH}" fill="${C(job.fill)}"/>` +
      `<rect x="${x}" y="${y + headH}" width="${colW}" height="${footH}" fill="${C(st.fill)}" stroke="${C(st.stroke)}" stroke-width="1"/>` +
      text(wrap(e.label, colW - 16, font.size), x + colW / 2, y + headH / 2, font.size, C(job.text), { weight: 500 }) +
      text([foot], x + colW / 2, y + headH + footH / 2, font.labelSize, C(st.text), { weight: 600 }));
  };
  let y = top0;
  for (const l of g.ledgers) {
    const rows = Math.max(l.cr.length, l.dr.length);
    const yHead = y + 40, yRule = yHead + 30, yList = yRule + 16, yEnd = yList + rows * (cardH + gap) - gap + 16;
    const balH = 44, blockH = yEnd - y + 16 + balH + 20;
    under.push(`<rect x="${L}" y="${y}" width="${panelW}" height="${blockH}" fill="${C(S.group.fill)}" stroke="${C(S.group.stroke)}" stroke-width="1"/>`);
    out.push(text([l.label], L + 16, y + 20, font.size + 2, C(S.group.label), { anchor: 'start', weight: 700 }));
    box[l.id] = { x: L, y, w: panelW, h: 40 };
    const xD = L + ip, xC = mid + 24;
    out.push(text(['DEBIT (−)  decreases the balance'], xD, yHead + 12, font.labelSize, C(S.group.label), { anchor: 'start', weight: 700, spacing: '0.04em' }));
    out.push(text(['CREDIT (+)  increases the balance'], xC, yHead + 12, font.labelSize, C(S.group.label), { anchor: 'start', weight: 700, spacing: '0.04em' }));
    // the T
    out.push(`<path d="M${L + ip} ${yRule} H${L + panelW - ip} M${mid} ${yRule} V${yEnd}" fill="none" stroke="${C('primary')}" stroke-width="2"/>`);
    l.dr.forEach((e, i) => card(e, xD, yList + i * (cardH + gap), 'dr'));
    l.cr.forEach((e, i) => card(e, xC, yList + i * (cardH + gap), 'cr'));
    // balance carried forward
    const yb = yEnd + 16, ry = 7, w = panelW - ip * 2, x = L + ip, f = C(S.units.store.fill), st = C(S.units.store.stroke);
    out.push(`<path d="M${x} ${yb + ry} A${w / 2} ${ry} 0 0 1 ${x + w} ${yb + ry} V${yb + balH - ry} A${w / 2} ${ry} 0 0 1 ${x} ${yb + balH - ry} Z" fill="${f}" stroke="${st}" stroke-width="${S.shape.stroke}"/>` +
      text(['Balance carried forward = opening balance + credits − debits'], mid, yb + balH / 2 + 3, font.size, C(S.units.store.text), { weight: 600 }));
    box[l.id + ':bal'] = { x, y: yb, w, h: balH };
    y += blockH + 28;
  }
  const NT = S.waterfall.notes || { gap: 48 };
  const nb = drawNotes(g.notes, box, { S: { ...S, notes: S.waterfall.notes }, C, esc }, L + panelW + NT.gap, top0);
  under.push(nb.under); out.push(nb.out);
  const Wd = Math.ceil(Math.max(L + panelW + pad, nb.right + pad, pad * 2 + g.title.length * font.titleSize * 0.5));
  const H = Math.ceil(Math.max(y - 28, nb.bottom) + pad), ts = font.titleSize;
  g.width = Wd; g.height = H;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Wd} ${H}" width="${Wd}" height="${H}" role="img" aria-label="${esc(g.title || 'Ledgers')}" font-family="${esc(font.body)}">
<title>${esc(g.title || 'Ledgers')}</title>
<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${S.edge.arrow}" markerHeight="${S.edge.arrow}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${line}"/></marker></defs>
<rect width="100%" height="100%" fill="${C('bg')}"/>
${g.title ? `<text x="${pad}" y="${pad + ts * 0.8}" font-family="${esc(font.title)}" font-size="${ts}" fill="${C(S.title.color)}">${esc(g.title)}</text><rect x="${pad}" y="${pad + ts * 0.8 + 12}" width="48" height="3" fill="${C(S.title.rule)}"/>` : ''}
${under.join('\n')}
${out.join('\n')}
</svg>
`;
}
