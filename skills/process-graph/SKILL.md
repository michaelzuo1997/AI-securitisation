---
name: process-graph
description: Draw a pipeline, process flow, system architecture, payment waterfall or dependency graph in the house template (SVG for GitHub/markdown, HTML for docs/web). Use when asked for a pipeline, data flow, process, or architecture diagram/graph, to draw a waterfall or priority of payments whose steps are already known, or to map eligibility criteria (ECs), pool parameters (PPs) or other tests to the collateral data fields they are built from, given a node table. Only draws: to read or model a deal document, use read-deal-doc first.
---

# process-graph

Write a tiny `.dgm` spec, then render it. This skill only draws. If the content still has to be worked out from a deal document, do that with `read-deal-doc` first; it decides the steps, conditions and events and calls this skill for the pictures.

**Never hand-write SVG or pick colors**: all styling comes from `template-style.json` in this folder.

## Steps
1. Decide the one claim the diagram makes; include only the nodes and edges that claim needs (≤ ~12 nodes; split larger systems). For a priority of payments, use the waterfall type below instead.
2. Write the spec to `diagrams/<topic>/specs/<name>.dgm` (see Where files go).
3. Render: `node ~/.claude/skills/process-graph/render.mjs diagrams/<topic>/specs/<name>.dgm [--html] [-o outdir]`
   - Specs in a `specs/` folder render to the `images/` folder beside it; anywhere else, next to the spec. `-o` overrides both.
   - `.svg` → commit and embed in markdown: `![Title](images/name.svg)`
   - `--html` → adds a standalone page for docs/web.
4. Fix any error or `check` line the renderer prints and re-run. Errors stop the render; `check` lines mark something drawn but misleading, such as a label hidden behind a box.
5. Look at the picture, not just the exit code. To turn an SVG into a PNG you can open (use its own width and height; Quick Look crops wide ones):
   `"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --window-size=<w>,<h> --screenshot=out.png file.svg`

## Where files go
```
diagrams/
  README.md          index: each diagram with links to its picture and spec
  <topic>/           one per deal, system or subject, e.g. crusade-2016-1
    <notes>.md       write-ups that embed the pictures, if another skill or the user makes them
    specs/           .dgm files, the ones to edit
    images/          rendered .svg / .html, never edited by hand
```
- Reuse an existing topic folder if one fits. Number the files when they have a reading order (`1-available-income.dgm`).
- After adding, renaming or removing a diagram, update `diagrams/README.md` (create it if missing).
- If the user names a location, or the project already keeps diagrams elsewhere, follow that instead.

## Spec grammar (one statement per line, `#` comments)
```
title <text>
dir LR | TB                      # LR for pipelines/architecture; TB for layered stacks and for pools (inputs across the top, then down)
<id> [<unit>] <Label>            # node
<a> -> <b> : <label>             # sync / data flow (solid); ": <label>" is optional
<a> ..> <b> : <label>            # async / scheduled / external (dashed, accent)
group "<Name>": <id> <id> ...    # boundary panel (VPC, team, platform)
align top                        # LR only: rows line up; lines skipping columns run between rows
column <n>: <id> <id> ...        # fix these nodes in column n (0 = first); lines must go to a later column
```

## Units (fixed; do not invent others)
| unit | use for |
|---|---|
| `service` | APIs, apps, services; a waterfall step |
| `store` | databases, buckets, datasets; a money pool or account |
| `queue` | topics, streams, event buses; a test or threshold |
| `job` | workers, batch / ML / transform steps; a calculated amount or ratio |
| `external` | third-party or upstream sources; money or data coming in |
| `actor` | users, teams, clients; a party paid |

## Rules
- No captions: everything the reader needs goes in node or edge labels.
- Label an edge only when it adds something the shapes don't show, such as order, condition or timing ("pays 1st", "if shortfall", "polls 5m"). Otherwise leave it unlabelled: no "adds", "paid to", "writes".
- One stage at a time: a line that skips a stage can run through the box in between. Put thresholds in their own boxes rather than on long lines; a diagram of ratios and tests may go past 12 nodes for this.
- Labels 1–3 words; node labels ≤ ~22 chars (wrapped to 2 lines max).
- How a pool is built (available income, available principal): show only where its cash comes from, not how it is spent. `dir TB`, sources across the top, every line flowing into the pool, all ending at the one total ("Total Available Income") unless the document says otherwise. A conditional source (a draw from another pool or a facility, a first-date-only amount) is its own source box with the condition on its line ("if Shortfall (First)"); define the condition in a note. Never draw the payments, required amounts or shortfall calculations as boxes.
- In TB each box sits under the middle of its inputs; a line that skips a stage runs down a lane on the right.
- Return flows (e.g. cash back for goods) are allowed: write them as normal edges; they loop under (LR) or beside (TB) and do not affect layout.
- Separate phases (e.g. day-1 setup vs recurring) get separate diagrams.
- Declare nodes in flow order; edges should mostly go forward one stage.
- One accent meaning only: dashed accent = async. No legends needed.
- To restyle all diagrams, edit `template-style.json` only.

## Waterfalls (priority of payments)
Add `type waterfall` to the spec for anything paid in order from one pool. Money runs top to bottom: each step is paid from what the step above left over. The units, `dir` and the ~12-node limit above do not apply here.
```
type waterfall
title <text>
pool <id> <Label>                     # where the money starts
pay <id> <Payment> -> <Party>         # one payment to a party
pay <id> <Payment> => <Pool>          # transfer into a pool or account
check <id> <What is read>             # checkpoint: cash left after the steps above is read here
note <text>                           # numbered note in a panel on the right: abbreviations, comments
note @<id> @<id> <text>               # note about those shapes: its number is also put on each of them
- <item>                              # lines under a note: dot points
(i) <item>                            #   or numbered items: (i), (a), (b)(ii) ...
par <id> <step ref> ... end           # pari passu: contents sit side by side
section <id> <Label> ... end          # stretch of the waterfall, e.g. before / after a cut-off
if <id> <Question?> ... else ... end  # two branches that rejoin
if <id> <Question?> ... end           # no else: steps are skipped
if <id> <Question?>                   # "yes" leaves the flow; "else [label]" carries on
  exit <Where it goes>
else
  ...
end
event <id> <Label>                    # something that happens; drawn in the side column
<event> ..> <step> : <label>          # event affects that step or question
<step> ..> <event> : <label>          # step can cause that event
<check> ..> <event> : <label>         # what the check finds can cause that event
```
What the shapes mean (drawn for you):
| shape | meaning |
|---|---|
| downward arrow | paid later, from what is left |
| side by side in a panel | pari passu: paid together, any shortfall shared pro rata |
| dark box + strip | one payment; blue strip = to a party, pale strip = into a pool |
| blue pill, CHECK | the cash left after the steps above is read here |
| yellow diamond | IF/ELSE condition |
| dotted box | leaves this flow |
| red shape, dashed red line | event, and what it affects |

Rules:
- One `pay` per payment you are given, in the order given. Never group ("fees", "(f)–(j)"): tax, each fee and each class get their own box.
- One diagram per waterfall; use `section` for cut-offs inside it. After rendering, look at the picture and check no step is missing.
- Equal-ranking payments go in `par`, never stacked: stacking means one is paid before the other.
- Conditions are `if` questions, not words inside a payment. Events change the answer to an `if`; link them to it.
- A step whose position depends on a condition appears at each position, inside an `if`, with the same clause reference.
- A condition on only part of a payment: `exit` that part and use `else all other amounts`, so it doesn't read as if nothing is paid.
- Start each label with its clause or step reference, if it has one, e.g. "(c)(ii) Trustee fee". Labels too long for their shape stop the render: shorten them.
- Keep full trigger definitions out of the diagram; they belong in the text beside it.
- Put a `check` wherever the cash left so far is read to size a step (a cap such as "lesser of the amount and what is left"), to test a condition, or to find a shortfall that causes an event or is carried in a ledger. Put it just above the step it sizes, or just below the steps whose shortfall it measures. A test read from figures other than cash (dates, ratios, balances) is an `if`, not a `check`.
- A note about particular shapes names them with `@id`, so their badge leads the reader from the note to the shape and back.
- When a note has a clear structure (a list of conditions, the parts of a formula), write it as items: `-` for dot points, or the document's own `(a)`, `(i)`, `(b)(ii)`.
- Write a formula over several classes or items by naming the set first: "for Class B, C, D, E, G: total Stated Amount, divided by, for all Notes except the Commission Notes: total Stated Amount". Never "Stated Amount of Classes B, C, D, E, G ÷ …".
- Spell out every abbreviation used in a label in a `note` ("CNPA = Commission Note Principal Amount"). Comments the reader needs beside the picture, such as a cap that defines the amount due, also go in notes, kept short; full definitions stay in the text.
- Ledgers (balances carried between periods, each with its credits and debits) are not drawn in the waterfall: draw them as a separate `type ledger` diagram (below).

Example using every construct: `examples/waterfall.dgm`.

## Ledgers (balances carried between periods)
Add `type ledger`. Not a flow: each ledger is a T-account panel in the waterfall style, debits (decreases) on the left, credits (increases) on the right, balance carried forward underneath.
```
type ledger
title <text>
ledger <id> <Ledger name>
  cr <id> <Entry> : <clause or detail>    # credit: increases the balance (CR +)
  dr <id> <Entry> : <clause or detail>    # debit: reduces the balance (DR −)
  none dr <why>                           # no entry of that kind: dotted box
end
note @<id> ...                            # notes panel, as in waterfalls
```
Rules:
- Draw only what the document itself calls a ledger. Other balances carried between periods go in a table in the model, not a ledger diagram.
- Every ledger has at least one `cr` and one `dr` line (or `none`).
- One card per entry that moves the balance; put the clause after `:`.
- Spell out every abbreviation in a note, with a badge on the ledger or entry it explains. Spell it out in panel titles too.

## Notes (every diagram type)
`note <text>` adds a numbered note in a NOTES panel on the right. `note @id @id <text>` also puts the note's number on those shapes. Lines under a note starting `-`, `(i)`, `(b)(ii)` or `(c)–(f)` are listed as items.

## Dependency graphs (tests mapped to collateral data)
Shows what each test is built from, down to the data fields, for modelling. Input: a markdown node table, one row per built node, written before you draw (by `read-deal-doc` for a deal):
```
| Buildable node | Depth | Scope | Expression | Dependencies |
| `balloon_share` | 2 | LOAN | `balloon_amt / total_payments` | `balloon_amt` (0), `total_payments` (1) |
```
Don't write these specs by hand; generate them, so every input is drawn:
```
python3 ~/.claude/skills/process-graph/scripts/node-graph.py <file.md> --tests ec_ --label "Tests: ECs" --title "<title>" -o diagrams/<topic>/specs/<n>-ec-nodes.dgm
node ~/.claude/skills/process-graph/render.mjs diagrams/<topic>/specs/<n>-ec-nodes.dgm
```
What the chart follows:
- One chart per test family: ECs in one, PPs in another (`--tests ec_`, `--tests pp_`). Never mix families.
- Every test of the family together in the first column, its depth in its label. Then one column and one group per depth, never mixing depths, fields (depth 0) last on the right.
- A line for every dependency, fields included. Each arrow points from a node to an input. Lines into the same box merge into one just before it.
- POOL nodes are labelled "(pool)", OBLIGOR nodes "(borrower)"; inputs not in the table are dashed.
- The ~12-node limit does not apply; split by family, never by leaving lines out.

The script writes `align top` and one `column n:` per depth; the renderer then routes lines between rows so none runs through a box.

## Example
```
title Order service architecture
dir LR
web  [actor]    Web client
gw   [service]  API gateway
ord  [service]  Order service
bus  [queue]    Order events
db   [store]    Orders DB
web -> gw : HTTPS
gw -> ord : REST
ord -> db
ord ..> bus
group "Cloud VPC": gw ord bus db
```
More: `examples/` in this folder.
