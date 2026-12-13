#!/usr/bin/env node
// List every defined term with the page it is defined on and the pages that use it.
//   node terms.mjs deal.txt [filter]      deal.txt comes from pdf.swift text
// Finds "X means", "X has the meaning", "X, in respect of ..., means" and (a "X") style definitions.
import fs from 'node:fs';

const [file, filter] = process.argv.slice(2);
if (!file) { console.error('usage: terms.mjs deal.txt [filter]'); process.exit(1); }
const parts = fs.readFileSync(file, 'utf8').split(/=====PAGE (\d+)=====\n/);
const pages = [];
for (let i = 1; i < parts.length; i += 2) pages.push({ n: +parts[i], raw: parts[i + 1], flat: parts[i + 1].replace(/(\w)-\s*\n\s*(?=\w)/g, '$1-').replace(/\s+/g, ' ') });
if (!pages.length) { console.error(`${file}: no =====PAGE n===== markers; make it with pdf.swift text`); process.exit(1); }

const terms = new Map();
const add = (t, n) => { t = t.trim(); if (t.length > 1 && !terms.has(t)) terms.set(t, n); };
const NAME = "[A-Z][\\w’'&.$-]*(?: (?:(?:of|and|the|to|for|in|on|or) )?[A-Z(][\\w’'&.()-]*){0,7}";
const START = new RegExp(`^["“]?(?:The )?(${NAME})["”]?(?: (?:at any time|in relation to|in respect of|for|subsist)[^.]{0,90}?)?,? (?:means|has the (?:same )?meaning|have the meaning|subsist|are satisfied|is satisfied)`, 'gm');
for (const p of pages) {
  for (const m of p.raw.matchAll(START)) add(m[1], p.n);
  // "X" means ... in quotes, anywhere in a line: extraction often joins several definitions together
  for (const m of p.flat.matchAll(/[“"]([A-Z][^”"]{1,60})[”"](?:,? (?:in relation to|in respect of|for|at any time|with respect to)[^.”"]{0,90}?)?,? (?:means?|shall mean|refers to|has the|have the|is|are|occurs)(?![\w])/g)) add(m[1], p.n);
  for (const m of p.flat.matchAll(/\((?:an?|the|each,? an?)?\s*[“"]([A-Z][^”"]{2,60})[”"]\)/g)) {
    // 'clause 7.6 ("Application of ...")' quotes a heading, it does not define a term
    if (!/(?:clause|condition|section|schedule|paragraph|part)s? [\w.()]+ ?$/i.test(p.flat.slice(0, m.index))) add(m[1], p.n);
  }
}
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let unused = 0;
for (const [t, def] of [...terms].sort((a, b) => a[0].localeCompare(b[0]))) {
  if (filter && !t.toLowerCase().includes(filter.toLowerCase())) continue;
  // a longer defined term that contains this one ("Average X Ratio") is not a use of this one
  const longer = [...terms.keys()].filter(o => o !== t && o.includes(t)).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![\\w])${esc(t)}(?:s|es)?(?![\\w])`, 'g');
  let total = 0; const on = [];
  for (const p of pages) {
    let s = p.flat; for (const o of longer) s = s.split(o).join('§');
    const c = (s.match(re) || []).length; if (c) { on.push(p.n); total += c; }
  }
  const flag = total <= 1 ? '  <- NOT USED AGAIN' : '';
  if (flag) unused++;
  console.log(`${t}  | defined p${def} | ${total} mentions on p${on.join(',') || '-'}${flag}`);
}
console.log(`\n${terms.size} terms found, ${unused} not used again. Pattern matching can miss definitions: compare this count with the definitions clause.`);
