// Waterfall layout: money enters at the top and what is left flows down, step by step.
// Used by render.mjs for specs containing `type waterfall`. Grammar: see SKILL.md.

import { noteParser, drawNotes, checkNoteIds } from './notes.mjs';

// Sizes come from "waterfall" in template-style.json; colors from "color" and "units" there.

// ---------- parse ----------
export function parseWaterfall(src, file) {
  const g = { title: '', root: { kind: 'seq', kids: [] }, events: [], links: [], notes: [] };
  const ids = new Set();
  const fail = (n, msg) => { throw new Error(`${file}:${n}: ${msg}`); };
  const open = []; // { node, seq, n }
  const takeNote = noteParser(g.notes);
  const seq = () => (open.length ? open[open.length - 1].seq : g.root);
  const claim = (id, n) => { if (ids.has(id)) fail(n, `duplicate id "${id}"`); ids.add(id); };
  src.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1, line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#') || /^type\s+waterfall$/.test(line)) return;
    let m;
    if (takeNote(line, n)) return;
    if ((m = line.match(/^title\s+(.+)$/))) g.title = m[1];
    else if ((m = line.match(/^pool\s+([\w-]+)\s+(.+)$/))) { claim(m[1], n); seq().kids.push({ kind: 'pool', id: m[1], label: m[2] }); }
    else if ((m = line.match(/^pay\s+([\w-]+)\s+(.+?)\s+(->|=>)\s+(.+)$/))) { claim(m[1], n); seq().kids.push({ kind: 'pay', id: m[1], label: m[2], pool: m[3] === '=>', to: m[4] }); }
    else if ((m = line.match(/^check\s+([\w-]+)\s+(.+)$/))) { claim(m[1], n); seq().kids.push({ kind: 'check', id: m[1], label: m[2] }); }
    else if ((m = line.match(/^exit\s+(.+)$/))) {
      const top = open[open.length - 1];
      if (!top || top.node.kind !== 'if' || top.node.other) fail(n, '"exit" belongs directly under an "if"');
      top.node.exit = m[1];
    }
    else if ((m = line.match(/^(if|par|section)\s+([\w-]+)\s+(.+)$/))) {
      claim(m[2], n);
      const node = { kind: m[1], id: m[2], label: m[3], body: { kind: 'seq', kids: [] }, other: null };
      seq().kids.push(node); open.push({ node, seq: node.body, n });
    } else if ((m = line.match(/^else(?:\s+(.+))?$/))) {
      const top = open[open.length - 1];
      if (!top || top.node.kind !== 'if' || top.node.other) fail(n, '"else" without a matching "if"');
      top.seq = top.node.other = { kind: 'seq', kids: [] };
      top.node.elseLabel = m[1];
    } else if (line === 'end') {
      const top = open.pop();
      if (!top) fail(n, '"end" without a block to close');
      if (top.node.exit && top.node.body.kids.length) fail(top.n, 'an "if" with an "exit" cannot also hold steps; put them under "else"');
      if (top.node.kind !== 'if' && !top.node.body.kids.length) fail(top.n, `empty "${top.node.kind}"`);
      if (top.node.kind === 'if' && !top.node.exit && !top.node.body.kids.length) fail(top.n, '"if" needs steps or an "exit"');
    } else if ((m = line.match(/^event\s+([\w-]+)\s+(.+)$/))) { claim(m[1], n); g.events.push({ id: m[1], label: m[2] }); }
    else if ((m = line.match(/^([\w-]+)\s+\.\.>\s+([\w-]+)\s*(?::\s*(.+))?$/))) g.links.push({ from: m[1], to: m[2], label: m[3] || '', n });
    else fail(n, `cannot parse: ${raw.trim()}`);
  });
  if (open.length) fail(open[open.length - 1].n, `"${open[open.length - 1].node.kind}" is never closed with "end"`);
  checkNoteIds(g.notes, (id) => ids.has(id), fail);
  const isEvent = (id) => g.events.some((e) => e.id === id);
  for (const l of g.links) {
    for (const id of [l.from, l.to]) if (!ids.has(id)) fail(l.n, `unknown id "${id}"`);
    if (isEvent(l.from) === isEvent(l.to)) fail(l.n, 'a "..>" link must join an event and a step');
  }
  return g;
}

// ---------- render ----------
export function waterfallSVG(g, S, C, esc) {
  if (!S.waterfall) throw new Error('style file has no "waterfall" sizes; copy that block from template-style.json');
  const { card: CARD, diamond: DIAMOND, exit: EXIT, event: EVENT, gap: GAP } = S.waterfall;
  const out = [], under = [], pos = {}, box = {};
  const font = S.font, line = C(S.edge.color), red = C('alert'), sw = S.edge.width;
  const textW = (s, size, k = 0.54) => s.length * size * k;
  const wrap = (label, max, size, file = '') => {
    const lines = [];
    for (const w of label.split(/\s+/)) {
      const cur = lines[lines.length - 1];
      if (cur !== undefined && textW(`${cur} ${w}`, size) <= max) lines[lines.length - 1] = `${cur} ${w}`; else lines.push(w);
    }
    if (lines.length > 2) throw new Error(`label too long for its shape (shorten it): "${label}"`);
    return lines;
  };
  const text = (lines, x, y, size, fill, o = {}) => lines.map((l, i) =>
    `<text x="${x}" y="${y + (i - (lines.length - 1) / 2) * size * 1.25}" dy="0.35em" text-anchor="${o.anchor || 'middle'}" fill="${fill}" font-size="${size}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.spacing ? ` letter-spacing="${o.spacing}"` : ''}>${esc(l)}</text>`).join('');
  const path = (pts, o = {}) => {
    const r = S.edge.corner || 0, f = (p) => `${+p[0].toFixed(1)} ${+p[1].toFixed(1)}`;
    const P = pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
    let d = `M${f(P[0])}`;
    for (let i = 1; i < P.length - 1; i++) {
      const [p, c, q] = [P[i - 1], P[i], P[i + 1]];
      const d1 = Math.hypot(c[0] - p[0], c[1] - p[1]), d2 = Math.hypot(q[0] - c[0], q[1] - c[1]);
      const k = Math.min(r, d1 / 2, d2 / 2);
      d += ` L${f([c[0] + ((p[0] - c[0]) * k) / d1, c[1] + ((p[1] - c[1]) * k) / d1])} Q${f(c)} ${f([c[0] + ((q[0] - c[0]) * k) / d2, c[1] + ((q[1] - c[1]) * k) / d2])}`;
    }
    d += ` L${f(P[P.length - 1])}`;
    out.push(`<path d="${d}" fill="none" stroke="${o.event ? red : line}" stroke-width="${sw}"${o.event ? ' stroke-dasharray="6 4"' : ''}${o.arrow === false ? '' : ` marker-end="url(#${o.event ? 'arr-event' : 'arr'})"`}/>`);
  };
  const tag = (s, x, y, anchor = 'start', fill = C(S.edge.label)) => out.push(text([s], x, y, font.labelSize, fill, { anchor, weight: 600 }));

  // Each block: l / r = extent either side of its centre line, h = height, draw(cx, y).
  // Money enters at (cx, y) and leaves at (cx, y + h).
  const block = (n, par) => ({ seq: seqB, pool: poolB, pay: payB, check: checkB, par: parB, section: sectionB, if: ifB })[n.kind](n, par);

  function seqB(n, par) {
    const ks = n.kids.map((k) => block(k, par));
    ks.forEach((k, i) => (k.last = i === ks.length - 1));
    return {
      l: Math.max(0, ...ks.map((k) => k.l)), r: Math.max(0, ...ks.map((k) => k.r)),
      h: ks.reduce((a, k) => a + k.h, 0) + GAP * Math.max(0, ks.length - 1),
      draw(cx, y) { ks.forEach((k, i) => { if (i) { path([[cx, y - GAP], [cx, y - 2]]); } k.draw(cx, y); y += k.h + GAP; }); },
    };
  }
  function poolB(n) {
    const w = CARD.w, h = 56, ry = 7;
    return { l: w / 2, r: w / 2, h, draw(cx, y) {
      const x = cx - w / 2, f = C(S.units.store.fill), s = C(S.units.store.stroke);
      pos[n.id] = { x, cy: y + h / 2 }; box[n.id] = { x, y, w, h };
      out.push(`<path d="M${x} ${y + ry} A${w / 2} ${ry} 0 0 1 ${x + w} ${y + ry} V${y + h - ry} A${w / 2} ${ry} 0 0 1 ${x} ${y + h - ry} Z" fill="${f}" stroke="${s}" stroke-width="${S.shape.stroke}"/><path d="M${x} ${y + ry} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + ry}" fill="none" stroke="${s}" stroke-width="${S.shape.stroke}"/>` +
        text(wrap(n.label, w - 20, font.size), cx, y + h / 2 + 3, font.size, C(S.units.store.text), { weight: 600 }));
    } };
  }
  function payB(n, par) {
    const w = par ? CARD.parW : CARD.w, h = CARD.head + CARD.foot;
    const to = `${n.pool ? 'into' : 'to'} ${n.to}`;
    if (textW(to, font.labelSize, 0.5) > w - 8) throw new Error(`payee too long for its card (shorten it): "${n.to}"`);
    return { l: w / 2, r: w / 2, h, draw(cx, y) {
      const x = cx - w / 2, job = S.units.job, f = n.pool ? S.units.store : S.units.actor;
      pos[n.id] = { x, cy: y + h / 2 }; box[n.id] = { x, y, w, h };
      out.push(`<g data-id="${esc(n.id)}"><rect x="${x}" y="${y}" width="${w}" height="${CARD.head}" fill="${C(job.fill)}"/>` +
        `<rect x="${x}" y="${y + CARD.head}" width="${w}" height="${CARD.foot}" fill="${C(f.fill)}"${n.pool ? ` stroke="${C(f.stroke)}" stroke-width="1"` : ''}/>` +
        text(wrap(n.label, w - 16, font.size), cx, y + CARD.head / 2, font.size, C(job.text), { weight: 500 }) +
        text([to], cx, y + CARD.head + CARD.foot / 2, font.labelSize, C(f.text)) + '</g>');
    } };
  }
  // checkpoint: the point where the cash left after the steps above is read, to size a step or test a condition
  function checkB(n, par) {
    const K = S.waterfall.check || { w: 280, h: 40 }, w = par ? CARD.parW : K.w, h = K.h, r = h / 2;
    const lines = wrap(n.label, w - 62, font.labelSize);
    return { l: w / 2, r: w / 2, h, draw(cx, y) {
      const x = cx - w / 2;
      pos[n.id] = { x, cy: y + h / 2 }; box[n.id] = { x, y, w, h };
      out.push(`<g data-id="${esc(n.id)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${C(K.fill || 'bg')}" stroke="${C(K.stroke || 'accent')}" stroke-width="${S.shape.stroke}"/>` +
        `<text x="${x + 16}" y="${y + h / 2}" dy="0.35em" fill="${C(K.stroke || 'accent')}" font-size="${font.labelSize - 1}" font-weight="700" letter-spacing="0.06em">CHECK</text>` +
        text(lines, x + 58, y + h / 2, font.labelSize, C(K.text || 'primary'), { anchor: 'start', weight: 600 }) + '</g>');
    } };
  }
  function parB(n) {
    const ks = n.body.kids.map((k) => block(k, true));
    const p = 16, gap = n.body.kids.some((k) => k.kind === 'if') ? 40 : 12, top = 44, rail = 30, bot = 26;
    const w = ks.reduce((a, k) => a + k.l + k.r, 0) + gap * (ks.length - 1) + p * 2;
    const inner = Math.max(...ks.map((k) => k.h)), h = top + inner + bot;
    return { l: w / 2, r: w / 2, h, draw(cx, y) {
      const x = cx - w / 2;
      pos[n.id] = { x, cy: y + h / 2 }; box[n.id] = { x, y, w, h };
      under.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${C('bg')}" stroke="${C('accent')}" stroke-width="1"/>`);
      out.push(text([`${n.label} PARI PASSU, PRO RATA`], x + 12, y + 15, font.labelSize, C(S.group.label), { anchor: 'start', weight: 600, spacing: '0.06em' }));
      let k0 = x + p;
      const mids = ks.map((k) => { const m = k0 + k.l; k0 += k.l + k.r + gap; return m; });
      const yb = y + h - 12;
      path([[cx, y], [cx, y + rail]], { arrow: false });
      // straight rails: money splits across every cell at once, and what is left rejoins
      out.push(`<path d="M${mids[0]} ${y + rail} H${mids[mids.length - 1]} M${mids[0]} ${yb} H${mids[mids.length - 1]}" fill="none" stroke="${line}" stroke-width="${sw * 2}"/>`);
      ks.forEach((k, i) => {
        const y0 = y + top + inner - k.h; // line the payments up along the bottom row
        path([[mids[i], y + rail], [mids[i], y0 - 2]]);
        k.draw(mids[i], y0);
        path([[mids[i], y0 + k.h], [mids[i], yb]], { arrow: false });
      });
      path([[cx, yb], [cx, y + h]], { arrow: false });
    } };
  }
  function sectionB(n) {
    const b = block(n.body), p = 24, top = 52, bot = 24;
    return { l: b.l + p, r: b.r + p, h: top + b.h + bot, section: true, draw(cx, y) {
      const x = g.L, w = g.R - g.L, h = this.h; // every section spans the full content width
      pos[n.id] = { x, cy: y + h / 2 }; box[n.id] = { x, y, w, h };
      under.unshift(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${C(S.group.fill)}" stroke="${C(S.group.stroke)}" stroke-width="1"/>`);
      out.push(text([n.label], x + 16, y + 20, font.size + 2, C(S.group.label), { anchor: 'start', weight: 700 }));
      path([[cx, y], [cx, y + top - 2]]);
      b.draw(cx, y + top);
      if (!this.last) path([[cx, y + top + b.h], [cx, y + h]], { arrow: false });
    } };
  }
  function diamond(n, cx, y) {
    const { w, h } = DIAMOND;
    pos[n.id] = { x: cx - w / 2, cy: y + h / 2 }; box[n.id] = { x: cx - w / 2, y, w, h, diamond: true };
    out.push(`<path d="M${cx} ${y} L${cx + w / 2} ${y + h / 2} L${cx} ${y + h} L${cx - w / 2} ${y + h / 2} Z" fill="${C('decision')}" stroke="${C('primary')}" stroke-width="${S.shape.stroke}"/>` +
      text(wrap(n.label, w * 0.66, font.size), cx, y + h / 2, font.size, C('primary'), { weight: 600 }));
  }
  function ifB(n, par) {
    const D = DIAMOND, drop = 34;
    if (n.exit) { // yes leaves to the right for good; else carries on down
      const e = n.other && n.other.kids.length ? block(n.other, par) : null;
      return { l: Math.max(D.w / 2, e ? e.l : 0), r: Math.max(D.w / 2 + EXIT.gap + EXIT.w, e ? e.r : 0), h: D.h + (e ? drop + e.h : 0), draw(cx, y) {
        diamond(n, cx, y);
        const x = cx + D.w / 2 + EXIT.gap, cy = y + D.h / 2;
        path([[cx + D.w / 2, cy], [x - 2, cy]]); tag('IF yes', cx + D.w / 2 + 8, cy - 9);
        out.push(`<rect x="${x}" y="${cy - EXIT.h / 2}" width="${EXIT.w}" height="${EXIT.h}" fill="${C('bg')}" stroke="${C('primary')}" stroke-width="${S.shape.stroke}" stroke-dasharray="2 3"/>` + text(wrap(n.exit, EXIT.w - 16, font.size), x + EXIT.w / 2, cy, font.size, C('primary')));
        tag(n.elseLabel || 'ELSE', cx + 8, y + D.h + 12);
        if (e) { path([[cx, y + D.h], [cx, y + D.h + drop - 2]]); e.draw(cx, y + D.h + drop); }
      } };
    }
    if (!n.other) { // else skips the steps and rejoins below them
      const b = block(n.body, par), side = Math.max(D.w / 2, b.r) + 28, join = 22;
      return { l: Math.max(D.w / 2, b.l), r: side + 44, h: D.h + drop + b.h + join, draw(cx, y) {
        diamond(n, cx, y);
        const yb = y + this.h - 4;
        path([[cx, y + D.h], [cx, y + D.h + drop - 2]]); tag('IF yes', cx + 8, y + D.h + 12);
        b.draw(cx, y + D.h + drop);
        path([[cx, y + D.h + drop + b.h], [cx, y + this.h]], { arrow: false });
        path([[cx + D.w / 2, y + D.h / 2], [cx + side, y + D.h / 2], [cx + side, yb], [cx + 2, yb]]);
        tag('ELSE skip', cx + side + 6, y + D.h / 2 + 22);
      } };
    }
    const a = block(n.body, par), b = block(n.other, par), gap = 40, fork = 56, join = 34;
    const w = a.l + a.r + gap + b.l + b.r, tall = Math.max(a.h, b.h);
    return { l: w / 2, r: w / 2, h: D.h + fork + tall + join, draw(cx, y) {
      diamond(n, cx, y);
      const ax = cx - w / 2 + a.l, bx = cx + w / 2 - b.r, y0 = y + D.h, y1 = y0 + fork, yj = y + this.h - 14;
      path([[cx, y0], [cx, y0 + 18], [ax, y0 + 18], [ax, y1 - 2]]); tag('IF yes', ax + 10, y0 + 34);
      path([[cx, y0], [cx, y0 + 18], [bx, y0 + 18], [bx, y1 - 2]]); tag(n.elseLabel || 'ELSE', bx + 10, y0 + 34);
      a.draw(ax, y1); b.draw(bx, y1);
      path([[ax, y1 + a.h], [ax, yj], [cx, yj], [cx, y + this.h]], { arrow: false });
      path([[bx, y1 + b.h], [bx, yj], [cx, yj], [cx, y + this.h]], { arrow: false });
    } };
  }

  const pad = S.shape.pad, titleH = g.title ? font.titleSize + 34 : 0;
  const root = block(g.root);
  const left = g.events.length ? EVENT.lane + EVENT.w + EVENT.gap : 0;
  g.L = pad + left; g.R = g.L + root.l + root.r;
  const top = pad + titleH;
  root.draw(g.L + root.l, top);

  // events: a column on the left, level with the step they act on
  const ex = pad + EVENT.lane;
  const placed = g.events.map((e) => {
    const hit = g.links.find((l) => l.from === e.id) || g.links.find((l) => l.to === e.id);
    if (!hit) throw new Error(`event "${e.id}" is not linked to any step`);
    return { ...e, cy: pos[hit.from === e.id ? hit.to : hit.from].cy };
  }).sort((a, b) => a.cy - b.cy);
  placed.forEach((e, i) => { if (i) e.cy = Math.max(e.cy, placed[i - 1].cy + EVENT.h + 14); });
  const ev = Object.fromEntries(placed.map((e) => [e.id, e]));
  for (const l of g.links) {
    if (ev[l.from]) {
      const e = ev[l.from], t = pos[l.to], mx = ex + EVENT.w + EVENT.gap / 2;
      path(e.cy === t.cy ? [[ex + EVENT.w, e.cy], [t.x - 2, t.cy]] : [[ex + EVENT.w, e.cy], [mx, e.cy], [mx, t.cy], [t.x - 2, t.cy]], { event: true });
      if (l.label) tag(l.label, t.x - 12, t.cy - 9, 'end', red);
    } else {
      const s = pos[l.from], e = ev[l.to];
      path([[s.x, s.cy], [pad + 6, s.cy], [pad + 6, e.cy], [ex - 2, e.cy]], { event: true });
      if (l.label) tag(l.label, s.x - 12, s.cy - 9, 'end', red);
    }
  }
  for (const e of placed) {
    const x = ex, y = e.cy - EVENT.h / 2, w = EVENT.w, h = EVENT.h, k = 14;
    box[e.id] = { x, y, w: w - k, h };
    out.push(`<path d="M${x} ${y} H${x + w - k} L${x + w} ${e.cy} L${x + w - k} ${y + h} H${x} Z" fill="${C('bg')}" stroke="${red}" stroke-width="${S.shape.stroke}"/>` +
      text(wrap(e.label, w - 30, font.size), x + (w - k) / 2 + 2, e.cy, font.size, red, { weight: 600 }));
  }

  const NT = S.waterfall.notes || { gap: 48 };
  const nb = drawNotes(g.notes, box, { S: { ...S, notes: S.waterfall.notes }, C, esc }, g.R + NT.gap, top);
  under.push(nb.under); out.push(nb.out);
  const notesR = nb.right, notesB = nb.bottom;

  const W = Math.ceil(Math.max(g.R + pad, notesR + pad, pad * 2 + g.title.length * font.titleSize * 0.5)), H = Math.ceil(Math.max(top + root.h, notesB) + pad), ts = font.titleSize;
  g.width = W; g.height = H;
  const arrow = (id, col) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${S.edge.arrow}" markerHeight="${S.edge.arrow}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${col}"/></marker>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(g.title || 'Waterfall')}" font-family="${esc(font.body)}">
<title>${esc(g.title || 'Waterfall')}</title>
<defs>${arrow('arr', line)}${arrow('arr-event', red)}</defs>
<rect width="100%" height="100%" fill="${C('bg')}"/>
${g.title ? `<text x="${pad}" y="${pad + ts * 0.8}" font-family="${esc(font.title)}" font-size="${ts}" fill="${C(S.title.color)}">${esc(g.title)}</text><rect x="${pad}" y="${pad + ts * 0.8 + 12}" width="48" height="3" fill="${C(S.title.rule)}"/>` : ''}
${under.join('\n')}
${out.join('\n')}
</svg>
`;
}
