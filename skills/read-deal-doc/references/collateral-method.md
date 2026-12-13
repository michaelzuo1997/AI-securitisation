# Collateral tests: eligibility criteria and pool parameters

Read this whenever the deal has eligibility criteria (EC) or pool parameters (PP), also called portfolio parameters, concentration limits or collateral quality tests. It covers how to flag each one and how to break it into nodes that can be built from loan data. The file layouts are in `file-templates.md` (`collateral-tests.md`, `collateral-nodes.md`).

**Collateral tests.** The waterfalls say where the cash goes; these say which loans bring it in. They matter equally. *Eligibility criteria* (EC) test one loan; *pool parameters* (PP) test the mix. Capture **every** EC and PP, including those no model can use, each with its reference in the document (schedule, item letter, page) and one flag:

| Flag | Meaning | In a model |
|---|---|---|
| MEASURED | a number calculated from loan data and compared with a limit | calculate it |
| RECORDED | a category in the loan data, no number (currency, asset type, rate type) | filter on it |
| NOT QUANTIFIABLE | a legal fact, judgement or contract wording (governing law, compliance with laws, duty to insure) | can't be tested: show the flag and reference, assume it passes because the seller promises it |

- Judge by what is tested, not by whether a number appears. "The seller has the right to recover at least the balance" tests a right, so it is NOT QUANTIFIABLE. If a field only hints at the answer, name it as a hint and keep the flag.
- If one item has parts with different flags, split it and flag each part.
- For MEASURED and RECORDED items, name the loan fields needed, the limit, and what happens exactly at the limit.
- For the set, say: when it is tested and whether again later, which purchases it applies to (closing pool, later ones, or both), who confirms it, and what happens on a breach.
- Pair each EC with the PP on the same feature: the EC sets the outer limit for one loan, the PP limits how many may sit near it.

**Break every EC and PP into nodes.** Keep splitting until each node is one of: FIELD (a column in the loan data), BUILT (constructed from other nodes), LIMIT (a number in the document), EXTERNAL (one value from another document or the deal setup), or VERIFY (no known field: ask the client). "Balance of loans whose balloon exceeds 55%" is not a field, so build it: balloon ÷ total payments, compare with 55%, then take the balance if true and 0 if not.

Give every node two labels:
- **Scope:** what one row of it describes: LOAN, OBLIGOR, POOL or DEAL.
- **Depth:** how many building steps from the data. FIELD, LIMIT and EXTERNAL nodes are depth 0; a BUILT node is one more than its deepest input. Calculate it, don't choose it. Build in depth order, and treat a blocked node as blocking every node above it. A node shared by several tests (balloon share used at 55%, 71% and 89%) is built once, then each test has its own branch. Depths depend on the actual fields: if the data already holds a BUILT node, it drops to depth 0.

Recognising the scope is the key step:
- An EC ends in a pass or fail for one loan (LOAN scope), even when it adds up other loans of the same obligor first.
- A PP has two parts. Part 1, LOAN scope: *which loans count?* Part 2, POOL scope: *how much of the pool are they?* Scope changes where loan values are added up, and that sum is its own node. For an average, the divisor is the group's balance, not the pool's.

Say how likely each field is to exist in the data (likely, maybe, unlikely) and what to use if it is missing. Until real data is seen, these are guesses: say so. Every NOT QUANTIFIABLE item becomes a question for the client. Write each BUILT node as its own stand-alone expression, with no SELECT or FROM (`balloon_share = balloon_amt / total_payments`), in a table: node, depth, scope, expression, dependencies (each with its depth). Pass the table to `process-graph` to draw how the nodes connect (one chart for the ECs, one for the PPs); its layout rules are there. To test, assemble the expressions in depth order and run them on made-up loans, at each limit and just past it.
