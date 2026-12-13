#!/usr/bin/env python3
"""Write a dependency-graph spec (.dgm) from a node table in a markdown file.

The table has one row per built node:
    | `node` | depth | scope | `expression` | `input` (depth), `input` (depth), ... |
scope is LOAN, OBLIGOR or POOL. Inputs not in the table are drawn as given (dashed): depth 0 are
fields. Pick the tests to draw with --tests, a name prefix such as ec_ or pp_. The chart holds
those tests and everything they are built from: tests together in the first column, then one
column and one group per depth, fields last on the right. Each arrow points from a node to one
of its inputs. Render the spec with render.mjs.

Usage: python3 node-graph.py <file.md> --tests ec_ --title "Every EC ..." -o specs/9-ec-nodes.dgm
"""
import argparse, re

ap = argparse.ArgumentParser()
ap.add_argument('md'); ap.add_argument('--tests', required=True); ap.add_argument('--title', required=True)
ap.add_argument('-o', '--out', required=True)
ap.add_argument('--label', default='Tests', help='name of the first column, e.g. "Tests: ECs"')
args = ap.parse_args()
md = open(args.md).read()
rows = re.findall(r'^\| `(\w+)` \| (\d+) \| (LOAN|OBLIGOR|POOL) \| `(.*?)` \| (.*?) \|$', md, re.M)
if not rows: raise SystemExit(f'{args.md}: no node table rows found')
node = {n: dict(d=int(d), sc=sc, deps=re.findall(r'`(\w+)` \((\d+)\)', dp)) for n, d, sc, e, dp in rows}
PREFIX = args.tests

def spec(title, names, path, field_label):
    test = lambda n: n.startswith(PREFIX)
    depth = {n: node[n]['d'] for n in names}
    given = set()
    for n in names:
        for x, d in node[n]['deps']:
            if x not in depth: depth[x] = int(d); given.add(x)
    edges = [(n, x) for n in names for x, _ in node[n]['deps']]          # node -> input
    top = max(d for n, d in depth.items() if not test(n))
    colof = lambda n: 0 if test(n) else 1 + top - depth[n]
    cols = {}
    for n in depth: cols.setdefault(colof(n), []).append(n)
    # row order: barycentre sweeps, tests first
    order = {n: i for i, n in enumerate(sorted(depth, key=lambda n: (top - depth[n], not test(n), n)))}
    for c in cols: cols[c].sort(key=lambda n: order[n])
    def sweep(cs, nbrs):
        for c in cs:
            for n in cols[c]:
                ys = [order[m] for m in nbrs(n)]
                if ys: order[n] = sum(ys) / len(ys)
            cols[c].sort(key=lambda n: order[n])
            for i, n in enumerate(cols[c]): order[n] = i
    col = colof
    def crossings():  # pairs of lines between the same two columns that cross
        pos = {n: i for c in cols for i, n in enumerate(cols[c])}
        es = [(col(a), col(b), pos[a], pos[b]) for a, b in edges]
        return sum(1 for i, p in enumerate(es) for q in es[i + 1:]
                   if p[:2] == q[:2] and (p[2] - q[2]) * (p[3] - q[3]) < 0)
    best = (crossings(), {c: list(v) for c, v in cols.items()})
    for _ in range(40):
        sweep(sorted(cols)[1:], lambda n: [a for a, b in edges if b == n])
        sweep(sorted(cols, reverse=True)[1:], lambda n: [b for a, b in edges if a == n])
        if crossings() < best[0]: best = (crossings(), {c: list(v) for c, v in cols.items()})
    cols = best[1]
    # then swap neighbours while it helps
    better = True
    while better:
        better = False
        for c in cols:
            for i in range(len(cols[c]) - 1):
                before = crossings(); cols[c][i], cols[c][i + 1] = cols[c][i + 1], cols[c][i]
                if crossings() < before: better = True
                else: cols[c][i], cols[c][i + 1] = cols[c][i + 1], cols[c][i]
    tag = {'OBLIGOR': ' (borrower)', 'POOL': ' (pool)'}
    out = [f'title {title}', 'dir LR', 'align top']
    for c in sorted(cols):
        for n in cols[c]:
            if n in given:
                unit, lab = 'external', n + ('' if depth[n] == 0 else ' (loan)')
            else:
                unit = 'queue' if test(n) else 'job'
                lab = f'{n} (depth {depth[n]})' if test(n) else n + tag.get(node[n]['sc'], '')
            out.append(f'{n} [{unit}] {lab.replace("weighted_total", "weighted_ total")}')
    out += [f'{a} -> {b}' for a, b in edges]
    for c in sorted(cols):
        out.append(f'column {c}: ' + ' '.join(cols[c]))
        if c == 0: out.append(f'group "{args.label}": ' + ' '.join(cols[c])); continue
        d = top + 1 - c
        out.append(f'group "Depth {d}{field_label if d == 0 else ""}": ' + ' '.join(cols[c]))
    open(path, 'w').write('\n'.join(out) + '\n')

def closure(roots):
    seen, todo = [], list(roots)
    while todo:
        n = todo.pop(0)
        if n in node and n not in seen:
            seen.append(n); todo += [x for x, _ in node[n]['deps']]
    return seen

roots = [n for n in node if n.startswith(PREFIX)]
if not roots: raise SystemExit(f'no node starts with {PREFIX!r}')
spec(args.title, closure(roots), args.out, ' · fields')
print('wrote', args.out)
