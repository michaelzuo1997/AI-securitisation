#!/usr/bin/env node
// process-graph renderer: .dgm spec -> branded SVG (+ optional HTML).
// Usage: node render.mjs <spec.dgm> [more.dgm ...] [--html] [-o outdir] [--style path.json]
// Node built-ins only. All styling comes from template-style.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWaterfall, waterfallSVG } from './waterfall.mjs';
import { parseLedger, ledgerSVG } from './ledger.mjs';
import { noteParser, drawNotes, checkNoteIds } from './notes.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UNITS = ['service', 'store', 'queue', 'job', 'external', 'actor'];

// ---------- CLI ----------
const argv = process.argv.slice(2);
const opt = { html: false, out: null, style: path.join(HERE, 'template-style.json'), files: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--html') opt.html = true;
  else if (a === '-o') opt.out = argv[++i];
  else if (a === '--style') opt.style = argv[++i];
  else opt.files.push(a);
}
if (!opt.files.length) {
  console.error('usage: node render.mjs <spec.dgm> [--html] [-o outdir] [--style file.json]');
  process.exit(2);
}
const S = JSON.parse(fs.readFileSync(opt.style, 'utf8'));
const C = (k) => S.color[k] ?? k; // color key -> hex (raw hex passes through)

// ---------- parse ----------
function parse(src, file) {
  const g = { title: '', dir: 'LR', nodes: new Map(), edges: [], groups: [], warn: [], pins: [], alignTop: false, notes: [] };
  const takeNote = noteParser(g.notes);
  const fail = (n, msg) => { throw new Error(`${file}:${n}: ${msg}`); };
  src.split(/\r?\n/).forEach((raw, i) => {
    const n = i + 1;
    const line = raw.replace(/\s+#.*$/, '').trim();
    if (!line || line.startsWith('#')) return;
    let m;
    if (takeNote(line, n)) return;
    if ((m = line.match(/^title\s+(.+)$/))) g.title = m[1];
    else if ((m = line.match(/^dir\s+(LR|TB)$/))) g.dir = m[1];
    else if (/^align\s+top$/.test(line)) g.alignTop = true;
    else if ((m = line.match(/^column\s+(\d+)\s*:\s*(.+)$/))) g.pins.push({ rank: +m[1], ids: m[2].split(/[\s,]+/).filter(Boolean), n });
    else if ((m = line.match(/^group\s+"([^"]+)"\s*:\s*(.+)$/))) g.groups.push({ name: m[1], ids: m[2].split(/[\s,]+/).filter(Boolean), n });
    else if ((m = line.match(/^([\w-]+)\s+(->|\.\.>)\s+([\w-]+)\s*(?::\s*(.+))?$/))) g.edges.push({ from: m[1], to: m[3], async: m[2] === '..>', label: m[4] || '', n });
    else if ((m = line.match(/^([\w-]+)\s+\[(\w+)\]\s+(.+)$/))) {
      if (!UNITS.includes(m[2])) fail(n, `unknown unit [${m[2]}]; use one of: ${UNITS.join(', ')}`);
      if (g.nodes.has(m[1])) fail(n, `duplicate node id "${m[1]}"`);
      g.nodes.set(m[1], { id: m[1], unit: m[2], label: m[3], order: g.nodes.size });
    } else fail(n, `cannot parse: ${raw.trim()}`);
  });
  for (const e of g.edges) for (const id of [e.from, e.to]) if (!g.nodes.has(id)) fail(e.n, `unknown node "${id}"`);
  checkNoteIds(g.notes, (id) => g.nodes.has(id), fail);
  for (const gr of g.groups) for (const id of gr.ids) if (!g.nodes.has(id)) fail(gr.n, `unknown node "${id}" in group`);
  for (const p of g.pins) for (const id of p.ids) {
    if (!g.nodes.has(id)) fail(p.n, `unknown node "${id}" in column`);
    g.nodes.get(id).pin = p.rank;
  }
  return g;
}

// ---------- layout ----------
function layout(g) {
  const { nodeW: W, nodeH: H, gapX, gapY } = S.shape;
  const nodes = [...g.nodes.values()];
  // longest-path ranking over forward edges only; back edges (return flows, found by DFS
  // in declaration order) are drawn but do not affect placement
  const state = new Map(), back = new Set();
  const visit = (id) => {
    state.set(id, 1);
    for (const e of g.edges) if (e.from === id) {
      const s = state.get(e.to);
      if (s === 1) back.add(e); else if (!s) visit(e.to);
    }
    state.set(id, 2);
  };
  nodes.forEach((v) => { if (!state.get(v.id)) visit(v.id); });
  const fwd = g.edges.filter((e) => !back.has(e));
  nodes.forEach((v) => (v.rank = 0));
  for (let k = 0; k < nodes.length; k++) {
    let changed = false;
    for (const e of fwd) {
      const a = g.nodes.get(e.from), b = g.nodes.get(e.to);
      if (b.rank < a.rank + 1) { b.rank = a.rank + 1; changed = true; }
    }
    if (!changed) break;
  }
  // "column n: ids" fixes a node's column; every forward line must still go to a later column
  if (g.pins.length) {
    nodes.forEach((v) => { if (v.pin !== undefined) v.rank = v.pin; });
    for (const e of fwd) if (g.nodes.get(e.to).rank <= g.nodes.get(e.from).rank)
      throw new Error(`line ${e.from} -> ${e.to} does not go to a later column; check the column statements`);
  }
  const ranks = [];
  nodes.forEach((v) => (ranks[v.rank] ||= []).push(v));
  const maxCount = Math.max(...ranks.map((r) => (r ? r.length : 0)));
  const LR = g.dir === 'LR';
  const stepMain = (LR ? W : H) + (LR ? gapX : gapY * 2);
  const stepCross = (LR ? H + gapY : W + gapY);
  ranks.forEach((r, ri) => {
    if (!r) return;
    r.sort((a, b) => a.order - b.order);
    const off = g.alignTop ? 0 : ((maxCount - r.length) * stepCross) / 2;
    r.forEach((v, j) => {
      const main = ri * stepMain, cross = off + j * stepCross;
      v.x = LR ? main : cross;
      v.y = LR ? cross : main;
      v.w = W; v.h = H;
    });
  });
  // TB: place each box under the middle of its inputs, so lines drop straight down and lines into
  // different boxes don't share a run; then push apart any boxes that would overlap
  if (!LR) {
    for (let ri = 1; ri < ranks.length; ri++) {
      const r = ranks[ri]; if (!r) continue;
      for (const v of r) {
        const srcs = fwd.filter((e) => e.to === v.id).map((e) => g.nodes.get(e.from)).filter((u) => u.rank < ri);
        if (srcs.length) v.x = srcs.reduce((t, u) => t + u.x + u.w / 2, 0) / srcs.length - v.w / 2;
      }
      r.sort((p, q) => p.x - q.x);
      for (let j = 1; j < r.length; j++) r[j].x = Math.max(r[j].x, r[j - 1].x + r[j - 1].w + gapY);
    }
  }
  // groups: padded panel around members, with room for the label on top
  const gp = 18, lab = 22;
  for (const gr of g.groups) {
    const ms = gr.ids.map((id) => g.nodes.get(id));
    gr.x = Math.min(...ms.map((v) => v.x)) - gp;
    gr.y = Math.min(...ms.map((v) => v.y)) - gp - lab;
    gr.w = Math.max(...ms.map((v) => v.x + v.w)) + gp - gr.x;
    gr.h = Math.max(...ms.map((v) => v.y + v.h)) + gp - gr.y;
  }
  // shift so everything starts below the title
  const titleH = g.title ? S.font.titleSize + 34 : 0;
  const pad = S.shape.pad;
  const boxes = [...nodes, ...g.groups];
  const minX = Math.min(...boxes.map((b) => b.x)), minY = Math.min(...boxes.map((b) => b.y));
  const dx = pad - minX, dy = pad + titleH - minY;
  boxes.forEach((b) => { b.x += dx; b.y += dy; });
  g.width = Math.max(...boxes.map((b) => b.x + b.w)) + pad;
  g.height = Math.max(...boxes.map((b) => b.y + b.h)) + pad;
  if (g.title) g.width = Math.max(g.width, pad * 2 + textW(g.title, S.font.titleSize, 0.5));
  if (LR && g.alignTop) gridRoute(g);
  else if (LR) assignLanes(g);
  else sideRoute(g);
  return g;
}

// LR only: forward edges bend halfway across the gap. Unrelated edges whose vertical runs would
// overlap there get separate lanes (e.mx), ordered to cross as little as possible.
function assignLanes(g) {
  const half = S.shape.gapX / 2, mid = (v) => v.y + v.h / 2;
  const gaps = new Map();
  for (const e of g.edges) {
    const a = g.nodes.get(e.from), b = g.nodes.get(e.to);
    if (b.x <= a.x + a.w) continue;
    e.mx = a.x + a.w + half;
    if (!gaps.has(e.mx)) gaps.set(e.mx, []);
    gaps.get(e.mx).push({ e, from: mid(a), to: mid(b) });
  }
  // merge items into connected sets
  const cluster = (items, linked) => items.reduce((sets, it) => {
    const hit = sets.filter((s) => s.some((o) => linked(o, it)));
    return [...sets.filter((s) => !hit.includes(s)), [...hit.flat(), it]];
  }, []);
  const permute = (xs) => (xs.length < 2 ? [xs] : xs.flatMap((x, i) => permute(xs.filter((_, j) => j !== i)).map((r) => [x, ...r])));
  for (const [mx, items] of gaps) {
    // a trunk = edges sharing a source or target; they may share a line
    const trunks = cluster(items, (o, i) => o.e.from === i.e.from || o.e.to === i.e.to)
      .map((es) => ({ es, lo: Math.min(...es.flatMap((i) => [i.from, i.to])), hi: Math.max(...es.flatMap((i) => [i.from, i.to])) }))
      .filter((t) => t.hi > t.lo);
    for (const set of cluster(trunks, (o, t) => o.lo <= t.hi && t.lo <= o.hi)) {
      if (set.length < 2) continue;
      const hits = (y, t) => y >= t.lo && y <= t.hi;
      const crossings = (order) => order.reduce((n, l, i) => n + order.slice(i + 1).reduce((m, r) =>
        m + r.es.filter((k) => hits(k.from, l)).length + l.es.filter((k) => hits(k.to, r)).length, 0), 0);
      const orders = set.length <= 6 ? permute(set) : [set];
      const best = orders.reduce((b, o) => (crossings(o) < crossings(b) ? o : b));
      const step = Math.min(16, (half * 0.8) / (set.length - 1));
      best.forEach((t, i) => t.es.forEach((k) => (k.e.mx = mx + (i - (set.length - 1) / 2) * step)));
    }
  }
}

// TB: a line that skips a stage would run through the boxes between, so it leaves its box on the
// right, runs down a lane beside the column and enters its target from the right. Shorter spans get
// the inner lanes; the picture widens to fit.
function sideRoute(g) {
  const N = (id) => g.nodes.get(id), step = 16;
  const skips = g.edges.filter((e) => N(e.to).rank - N(e.from).rank > 1)
    .sort((p, q) => (N(p.to).rank - N(p.from).rank) - (N(q.to).rank - N(q.from).rank));
  const lanes = [];
  for (const e of skips) {
    const a = N(e.from), b = N(e.to), lo = a.rank, hi = b.rank;
    const between = [...g.nodes.values()].filter((v) => v.rank >= lo && v.rank <= hi);
    const edge = Math.max(...between.map((v) => v.x + v.w));
    // lines from one source share a lane
    let L = lanes.find((l) => l.from === e.from);
    if (!L) {
      let k = 0;
      while (lanes.some((l) => l.k === k && l.lo < hi && lo < l.hi)) k++;
      L = { k, lo, hi, from: e.from, edge }; lanes.push(L);
    }
    L.lo = Math.min(L.lo, lo); L.hi = Math.max(L.hi, hi); L.edge = Math.max(L.edge, edge);
    e.side = L;
  }
  for (const e of skips) {
    const a = N(e.from), b = N(e.to), x = Math.max(...lanes.filter((l) => l.k === e.side.k).map((l) => l.edge)) + 28 + e.side.k * step;
    const ya = a.y + a.h / 2, yb = b.y + b.h / 2 + (e.side.k - (lanes.length - 1) / 2) * 6;
    e.route = [[a.x + a.w, ya], [x, ya], [x, yb], [b.x + b.w + 2, yb]];
    e.labelAt = [x + 6, (ya + yb) / 2];
    g.width = Math.max(g.width, x + 40 + S.shape.pad);
  }
}

// LR + "align top": rows line up across columns, so the space between two rows is free in every
// column. Lines leave a box at its centre; a line that skips columns runs along the channel
// between two rows, never through a box. All lines into one box join a single trunk just before
// it and enter as one line. Gaps widen to fit their lanes.
function gridRoute(g) {
  const { nodeW: W, nodeH: H, gapX, gapY } = S.shape, step = H + gapY, L = 12, OFF = 6;
  const nodes = [...g.nodes.values()], top = Math.min(...nodes.map((v) => v.y));
  const mid = (v) => v.y + v.h / 2, row = (v) => Math.round((v.y - top) / step);
  const N = (id) => g.nodes.get(id);
  const fwd = g.edges.filter((e) => N(e.to).rank > N(e.from).rank);
  const nR = Math.max(...nodes.map((v) => v.rank)) + 1;
  const skips = fwd.filter((e) => N(e.to).rank - N(e.from).rank > 1);
  const isSkip = (e) => skips.includes(e);
  const groupBy = (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.values()]; };
  const lanes = (items, key, lo, hi) => {
    const placed = [];
    for (const its of groupBy(items, key).sort((p, q) => Math.min(...p.map(lo)) - Math.min(...q.map(lo)))) {
      const l = Math.min(...its.map(lo)), h = Math.max(...its.map(hi));
      let lane = 0;
      while (placed.some((p) => p.lane === lane && p.l <= h && l <= p.h)) lane++;
      placed.push({ l, h, lane }); its.forEach((it) => (it.lane = lane));
    }
    return placed.length ? Math.max(...placed.map((p) => p.lane)) + 1 : 0;
  };
  // channel next to the source, on the side of the target; never above row 0
  for (const e of skips) {
    const a = N(e.from), b = N(e.to), down = mid(b) >= mid(a) || row(a) === 0;
    e.chanRow = down ? row(a) + 1 : row(a);
  }
  for (const es of groupBy(skips, (e) => e.chanRow)) {
    const w = es.map((e) => ({ e })), n = lanes(w, (it) => it.e.from, (it) => N(it.e.from).rank, (it) => N(it.e.to).rank - 1);
    const d = Math.min(6, (gapY * 0.7) / Math.max(1, n - 1));
    w.forEach((it) => (it.e.cy = top + it.e.chanRow * step - gapY / 2 + (it.lane - (n - 1) / 2) * d));
  }
  // exit and entry heights: centre, unless a box's exit and its row neighbour's entry share the gap
  for (const e of fwd) { e.sy = mid(N(e.from)); e.ty = mid(N(e.to)); }
  for (let k = 0; k < nR - 1; k++) {
    const inGap = (e) => N(e.to).rank === k + 1;
    for (const A of nodes.filter((v) => v.rank === k)) {
      const T = nodes.find((v) => v.rank === k + 1 && row(v) === row(A));
      if (!T) continue;
      const outs = fwd.filter((e) => e.from === A.id), ins = fwd.filter((e) => e.to === T.id && inGap(e));
      if (!outs.length || !ins.length || (outs.length === 1 && ins.length === 1 && outs[0] === ins[0])) continue;
      outs.forEach((e) => (e.sy = mid(A) - OFF)); ins.forEach((e) => (e.ty = mid(T) + OFF));
    }
  }
  const arrive = (e) => (isSkip(e) ? e.cy : e.sy);
  const gaps = [];
  for (let k = 0; k < nR - 1; k++) {
    const ex = skips.filter((e) => N(e.from).rank === k).map((e) => ({ e }));
    const nEx = lanes(ex, (it) => it.e.from, (it) => Math.min(it.e.sy, it.e.cy), (it) => Math.max(it.e.sy, it.e.cy));
    ex.forEach((it) => (it.e.exLane = it.lane));
    // one trunk per target that has a line arriving off its entry height
    const trunks = groupBy(fwd.filter((e) => N(e.to).rank === k + 1), (e) => e.to)
      .map((es) => ({ es, ty: es[0].ty, ys: es.map(arrive) }))
      .filter((t) => t.ys.some((y) => Math.abs(y - t.ty) > 0.5));
    trunks.forEach((t) => { t.lo = Math.min(t.ty, ...t.ys); t.hi = Math.max(t.ty, ...t.ys); });
    // t left of u: u's arriving runs cross t's trunk; t's entry run crosses u's trunk
    const inside = (y, t) => y > t.lo + 0.5 && y < t.hi - 0.5;
    const cross = (o) => o.reduce((n, t, i) => n + o.slice(i + 1).reduce((m, u) => m + u.ys.filter((y) => inside(y, t)).length + (inside(t.ty, u) ? 1 : 0), 0), 0);
    let ord = trunks.sort((p, q) => p.ty - q.ty);
    for (let pass = 0; pass < 40; pass++) {
      let better = false;
      for (let i = 0; i + 1 < ord.length; i++) {
        const t = [...ord]; [t[i], t[i + 1]] = [t[i + 1], t[i]];
        if (cross(t) < cross(ord)) { ord = t; better = true; }
      }
      if (!better) break;
    }
    ord.forEach((t, i) => t.es.forEach((e) => (e.trunk = i)));
    gaps.push({ w: Math.max(gapX, 14 + nEx * L + 10 + ord.length * L + 16), nEx });
  }
  const colX = [0];
  for (let k = 0; k < nR - 1; k++) colX.push(colX[k] + W + gaps[k].w);
  const x0 = Math.min(...nodes.map((v) => v.x));
  nodes.forEach((v) => (v.x = x0 + colX[v.rank]));
  const gp = 18;
  for (const gr of g.groups) {
    const ms = gr.ids.map((id) => N(id));
    gr.x = Math.min(...ms.map((v) => v.x)) - gp;
    gr.w = Math.max(...ms.map((v) => v.x + v.w)) + gp - gr.x;
  }
  g.width = Math.max(...[...nodes, ...g.groups].map((b) => b.x + b.w)) + S.shape.pad;
  if (g.title) g.width = Math.max(g.width, S.shape.pad * 2 + textW(g.title, S.font.titleSize, 0.5));
  const gapStart = (k) => x0 + colX[k] + W;
  for (const e of fwd) {
    const a = N(e.from), b = N(e.to), k = b.rank - 1;
    const tx = e.trunk === undefined ? null : gapStart(k) + 14 + gaps[k].nEx * L + 10 + e.trunk * L;
    const start = [a.x + a.w, e.sy], end = [b.x - 2, e.ty];
    if (isSkip(e)) {
      const vx1 = gapStart(a.rank) + 14 + e.exLane * L;
      e.route = [start, [vx1, e.sy], [vx1, e.cy], [tx, e.cy], [tx, e.ty], end];
    } else e.route = tx === null ? [start, end] : [start, [tx, e.sy], [tx, e.ty], end];
  }
}

// ---------- helpers ----------
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const textW = (s, size, k = 0.56) => s.length * size * k;
function wrap(label, maxW, size) {
  const words = label.split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (textW(t, size) > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------- draw ----------
function drawNode(v) {
  const u = S.units[v.unit], sw = S.shape.stroke, r = S.shape.radius;
  const fill = C(u.fill), stroke = u.stroke ? C(u.stroke) : 'none';
  const dash = u.dash ? ' stroke-dasharray="5 4"' : '';
  const { x, y, w, h } = v;
  let shape = '';
  if (v.unit === 'store') {
    const ry = 7;
    shape = `<path d="M${x} ${y + ry} A${w / 2} ${ry} 0 0 1 ${x + w} ${y + ry} V${y + h - ry} A${w / 2} ${ry} 0 0 1 ${x} ${y + h - ry} Z" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>` +
      `<path d="M${x} ${y + ry} A${w / 2} ${ry} 0 0 0 ${x + w} ${y + ry}" fill="none" stroke="${stroke}" stroke-width="${sw}"/>`;
  } else if (v.unit === 'actor') {
    shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${fill}"/>`;
  } else {
    shape = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${dash}/>`;
    if (v.unit === 'job') shape += `<rect x="${x}" y="${y}" width="6" height="${h}" fill="${C(u.bar || 'accent')}"/>`;
    if (v.unit === 'queue') for (let i = 1; i <= 3; i++) shape += `<line x1="${x + w - 8 * i}" y1="${y + 8}" x2="${x + w - 8 * i}" y2="${y + h - 8}" stroke="${stroke}" stroke-width="1" opacity="0.5"/>`;
  }
  const size = S.font.size, lines = wrap(v.label, w - (v.unit === 'queue' ? 40 : 20), size);
  if (lines.length > 2 || lines.some((l) => textW(l, size) > w - 8)) throw new Error(`node "${v.id}": label "${v.label}" does not fit in two lines (it would break as "${lines.join(' / ')}"); shorten it`);
  const lh = size * 1.25, cy = y + h / 2 + (v.unit === 'store' ? 3 : 0) - ((lines.length - 1) * lh) / 2;
  const cx = x + w / 2 + (v.unit === 'job' ? 3 : 0) - (v.unit === 'queue' ? 10 : 0);
  const text = lines.map((l, i) => `<text x="${cx}" y="${cy + i * lh}" dy="0.35em" text-anchor="middle" fill="${C(u.text)}" font-size="${size}" font-weight="500">${esc(l)}</text>`).join('');
  return `<g data-unit="${v.unit}">${shape}${text}</g>`;
}

// edge.curve: forward elbows become smooth S-curves; edge.corner: radius for elbow corners
function edgePath(pts, forward) {
  const f = (p) => `${+p[0].toFixed(1)} ${+p[1].toFixed(1)}`;
  if (pts.length === 2) return `M${f(pts[0])} L${f(pts[1])}`;
  if (S.edge.curve && forward) return `M${f(pts[0])} C${f(pts[1])} ${f(pts[2])} ${f(pts[3])}`;
  const r = S.edge.corner || 0;
  let d = `M${f(pts[0])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, c, n] = [pts[i - 1], pts[i], pts[i + 1]];
    const d1 = Math.hypot(c[0] - p[0], c[1] - p[1]), d2 = Math.hypot(n[0] - c[0], n[1] - c[1]);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    if (!rr) { d += ` L${f(c)}`; continue; }
    const a = [c[0] + ((p[0] - c[0]) * rr) / d1, c[1] + ((p[1] - c[1]) * rr) / d1];
    const b = [c[0] + ((n[0] - c[0]) * rr) / d2, c[1] + ((n[1] - c[1]) * rr) / d2];
    d += ` L${f(a)} Q${f(c)} ${f(b)}`;
  }
  return d + ` L${f(pts[pts.length - 1])}`;
}

function drawEdge(g, e) {
  const a = g.nodes.get(e.from), b = g.nodes.get(e.to);
  const color = C(e.async ? S.edge.async : S.edge.color);
  const marker = e.async ? 'url(#arr-async)' : 'url(#arr)';
  const dash = e.async ? ' stroke-dasharray="6 4"' : '';
  const LR = g.dir === 'LR', ls = S.font.labelSize;
  let pts, lx, ly, anchor = 'middle';
  const forward = LR ? b.x > a.x + a.w : b.y > a.y + a.h;
  if (e.route) {
    pts = e.route;
    if (e.labelAt) { [lx, ly] = e.labelAt; anchor = 'start'; }
    else { const q = pts.length > 2 ? 2 : 0; lx = (pts[q][0] + pts[q + 1][0]) / 2; ly = pts[q][1] - 5; }
  } else if (LR && forward) {
    const x1 = a.x + a.w, y1 = a.y + a.h / 2, x2 = b.x - 2, y2 = b.y + b.h / 2;
    const mx = e.mx;
    pts = y1 === y2 ? [[x1, y1], [x2, y2]] : [[x1, y1], [mx, y1], [mx, y2], [x2, y2]];
    // fan-out edges share the source-side segment, so label them on the target side
    const fanOut = g.edges.filter((o) => o.from === e.from).length > 1;
    // a straight edge's label moves off the midpoint only when a sibling forward edge bends there
    const bends = (o) => {
      const p = g.nodes.get(o.from), q = g.nodes.get(o.to);
      return o !== e && q.x > p.x + p.w && p.y + p.h / 2 !== q.y + q.h / 2;
    };
    const bendOut = g.edges.some((o) => o.from === e.from && bends(o));
    const bendIn = g.edges.some((o) => o.to === e.to && bends(o));
    const nearSource = (x1 + mx) / 2, nearTarget = (mx + x2) / 2;
    lx = y1 !== y2 ? (fanOut ? nearTarget : nearSource) : bendOut ? nearTarget : bendIn ? nearSource : (x1 + x2) / 2;
    ly = (y1 === y2 || !fanOut ? y1 : y2) - 7;
  } else if (!LR && forward) {
    const x1 = a.x + a.w / 2, y1 = a.y + a.h, x2 = b.x + b.w / 2, y2 = b.y - 2;
    const my = y1 + S.shape.gapY;
    pts = x1 === x2 ? [[x1, y1], [x2, y2]] : [[x1, y1], [x1, my], [x2, my], [x2, y2]];
    const fanOut = g.edges.filter((o) => o.from === e.from).length > 1;
    lx = (fanOut ? x2 : x1) + 8; ly = (fanOut && x1 !== x2 ? (my + y2) / 2 : (y1 + my) / 2) + 4; anchor = 'start';
  } else { // backward / same-rank edge: loop under (LR) or beside (TB)
    if (LR) {
      // offset ends so chained return flows through one node stay visibly separate
      const x1 = a.x + a.w * 0.35, y1 = a.y + a.h, x2 = b.x + b.w * 0.65, y2 = b.y + b.h + 2;
      const low = Math.max(y1, y2) + S.shape.gapY / 1.5;
      pts = [[x1, y1], [x1, low], [x2, low], [x2, y2]]; lx = (x1 + x2) / 2; ly = low - 6;
    } else {
      const x1 = a.x + a.w, y1 = a.y + a.h * 0.35, x2 = b.x + b.w + 2, y2 = b.y + b.h * 0.65;
      const right = Math.max(x1, x2) + S.shape.gapY;
      pts = [[x1, y1], [right, y1], [right, y2], [x2, y2]]; lx = right + 6; ly = (y1 + y2) / 2; anchor = 'start';
    }
  }
  const d = edgePath(pts, forward && !e.route);
  // things that render but mislead: a line through an unrelated box, or a label hidden by one
  const hits = (x0, y0, x1, y1, v) => x0 < v.x + v.w && x1 > v.x && y0 < v.y + v.h && y1 > v.y;
  const name = `${e.from} ${e.async ? '..>' : '->'} ${e.to}`;
  for (const v of g.nodes.values()) {
    if (v !== a && v !== b && pts.some((p, i) => i && hits(Math.min(p[0], pts[i - 1][0]), Math.min(p[1], pts[i - 1][1]), Math.max(p[0], pts[i - 1][0]) + 0.1, Math.max(p[1], pts[i - 1][1]) + 0.1, v)))
      g.warn.push(`line ${name} runs through box "${v.id}"; add a step between or split the diagram`);
    if (e.label) {
      const tw = textW(e.label, ls, 0.5), tx = anchor === 'middle' ? lx - tw / 2 : lx;
      if (hits(tx + 2, ly - ls * 0.7, tx + tw - 2, ly, v)) g.warn.push(`label "${e.label}" on ${name} is covered by box "${v.id}"; shorten it or move it into a box`);
    }
  }
  const label = e.label ? `<text x="${lx}" y="${ly}" text-anchor="${anchor}" fill="${C(S.edge.label)}" font-size="${ls}">${esc(e.label)}</text>` : '';
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${S.edge.width ?? S.shape.stroke}" stroke-linecap="round" stroke-linejoin="round"${dash} marker-end="${marker}"/>${label}`;
}

function drawGroup(gr) {
  return `<rect x="${gr.x}" y="${gr.y}" width="${gr.w}" height="${gr.h}" fill="${C(S.group.fill)}" stroke="${C(S.group.stroke)}" stroke-width="1"/>` +
    `<text x="${gr.x + 12}" y="${gr.y + 17}" fill="${C(S.group.label)}" font-size="${S.font.labelSize}" font-weight="600" letter-spacing="0.08em">${esc(gr.name.toUpperCase())}</text>`;
}

function toSVG(g) {
  const pad = S.shape.pad, ts = S.font.titleSize;
  // TB labels sit right of their line and can stick out past the last box
  if (g.dir === 'TB') for (const e of g.edges) if (e.label && !e.route) {
    const a = g.nodes.get(e.from);
    g.width = Math.max(g.width, a.x + a.w / 2 + 8 + textW(e.label, S.font.labelSize, 0.5) + pad);
  }
  const nb = drawNotes(g.notes, Object.fromEntries([...g.nodes.values()].map((v) => [v.id, v])), { S: { ...S, notes: S.waterfall.notes }, C, esc },
    g.width - pad + (S.waterfall.notes ? S.waterfall.notes.gap : 48), pad + (g.title ? ts + 34 : 0));
  if (g.notes.length) { g.width = nb.right + pad; g.height = Math.max(g.height, nb.bottom + pad); }
  g.width = Math.max(g.width, pad * 2 + g.title.length * ts * 0.5); // never clip the title
  const arrow = (id, col) => `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="${S.edge.arrow ?? 8}" markerHeight="${S.edge.arrow ?? 8}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${col}"/></marker>`;
  const title = g.title
    ? `<text x="${pad}" y="${pad + ts * 0.8}" font-family="${esc(S.font.title)}" font-size="${ts}" fill="${C(S.title.color)}">${esc(g.title)}</text>` +
      `<rect x="${pad}" y="${pad + ts * 0.8 + 12}" width="48" height="3" fill="${C(S.title.rule)}"/>`
    : '';
  const desc = `${g.title || 'Process graph'}: ${g.edges.map((e) => `${g.nodes.get(e.from).label} ${e.label || 'to'} ${g.nodes.get(e.to).label}`).join('; ')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(g.width)} ${Math.ceil(g.height)}" width="${Math.ceil(g.width)}" height="${Math.ceil(g.height)}" role="img" aria-label="${esc(desc)}" font-family="${esc(S.font.body)}">
<title>${esc(g.title || 'Process graph')}</title>
<defs>${arrow('arr', C(S.edge.color))}${arrow('arr-async', C(S.edge.async))}</defs>
<rect width="100%" height="100%" fill="${C('bg')}"/>
${title}
${g.groups.map(drawGroup).join('\n')}
${nb.under}
${g.edges.map((e) => drawEdge(g, e)).join('\n')}
${[...g.nodes.values()].map(drawNode).join('\n')}
${nb.out}
</svg>
`;
}

function toHTML(g, svg) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(g.title || 'Process graph')}</title>
<style>body{margin:0;padding:40px;background:${C('panel')};font-family:${S.font.body};color:${C('ink')}}
figure{margin:0 auto;max-width:${Math.ceil(g.width)}px;background:${C('bg')};border-top:4px solid ${C('primary')}}
figure svg{display:block;width:100%;height:auto}</style>
</head><body><figure>${svg}</figure></body></html>
`;
}

// ---------- main ----------
let failed = false;
for (const f of opt.files) {
  try {
    const src = fs.readFileSync(f, 'utf8');
    const flow = /^\s*type\s+waterfall\s*$/m.test(src), ledger = /^\s*type\s+ledger\s*$/m.test(src);
    const g = flow ? parseWaterfall(src, f) : ledger ? parseLedger(src, f) : layout(parse(src, f));
    const svg = flow ? waterfallSVG(g, S, C, esc) : ledger ? ledgerSVG(g, S, C, esc) : toSVG(g);
    // <topic>/specs/x.dgm renders to <topic>/images/; any other spec renders beside itself
    const here = path.dirname(path.resolve(f));
    const dir = opt.out || (path.basename(here) === 'specs' ? path.join(here, '..', 'images') : path.dirname(f));
    fs.mkdirSync(dir, { recursive: true });
    const base = path.join(dir, path.basename(f).replace(/\.dgm$/, ''));
    fs.writeFileSync(base + '.svg', svg);
    if (opt.html) fs.writeFileSync(base + '.html', toHTML(g, svg));
    console.log(`ok ${base}.svg${opt.html ? ' (+ .html)' : ''}`);
    for (const w of new Set(g.warn)) console.error(`  check ${path.basename(f)}: ${w}`);
  } catch (err) { const m = String(err.message || err); console.error(m.includes(f) ? m : `${f}: ${m}`); failed = true; }
}
process.exit(failed ? 1 : 0);
