# File templates

Drop a section only if the deal has nothing for it. Rename steps and pools to the deal's own terms: some deals have one combined waterfall, more than two pools, or tests with other names.

## waterfall-model.md

```markdown
# <Deal>: cashflow model

Source: <document>, clauses <x–y>. What this covers, and which waterfall applies after default (modelled or not).

Every formula, with where it leads: [formulas.md](formulas.md).
Which receivables may be in the pool: [collateral-tests.md](collateral-tests.md).

**How to read it.** <types used in the tables> <diagram key>

## Notes (tranches)
| Class | Face value at issue | Currency | Investors | Proceeds used for | Interest rank | Principal | Rank after default | Losses | Reinstated |
| Class | Interest type | Benchmark | Margin | Can it change, and from when |      (fixed or floating; benchmark e.g. BBSW, AONIA; step-ups; fallback)
Subordination, face values and currency notes; "Not stated" plus where to find it when the document lacks them.

## Key dates
The four-part rule in one line.
| Date | Meaning or value | What it decides |     (standard: monthly cycle, closing, loan batch)
| Date | Value | What changes |                   (custom structuring dates)
To confirm: dates whose effect is defined in another document.
Not key dates: near misses, each with the part of the rule it fails.

## Scope: receivable-level data
Loan-level fields taken as given.

## <Pool name>                                  (one section per pool)
![<Pool>](images/1-<pool>.svg)
| Entity | Type | Definition | Clause |

## <Waterfall name> (clause <n>)                 (one section per waterfall)
![<Waterfall>](images/3-<waterfall>.svg)
At every step: paid = min(amount due, money left after earlier steps).
| Step | Amount due | Type | To | Condition, cap or dependency | Sharing |

## Loss allocation (clause <n>)                  (if losses are written off against classes)
| Order | Reduces | Until | Reinstated at |

## Events
The event rule in one line: anything that changes the order, structure, timing or amount of a payment. Switches (step-down, amortisation, regime change) are events: no separate flags table. Spell out a combined condition's parts in Test dates.
| # | Event | Trigger | How triggered | Changes | Steps affected | Effective from | Reversible? | Source |
  How triggered: formula, date, choice, external. Changes: order, structure, timing, amount.
Not events: items checked and ruled out, each with why (a formula rule, or no change to cash).
Money that bypasses the waterfalls, if any.

## Test dates
| Condition | Tested on | Figures used | Source |   (one row per condition, even inside a combined test)
| Event | Takes effect | Source |                   (one row per trigger: grace periods, notice, "at any time")
One worked example where the wrong date pays the wrong class.

## <Ledger name> (clause <n>)                     (one per ledger the document defines)
What it records as credit (increase) and debit (decrease); ![<Ledger>](images/<n>-<ledger>.svg)

## Balances carried between periods
| Balance | Kind | Level | Increase (+) | Decrease (−) | Read by | Source |      (Kind: defined in the document, or modelling tracker)

## Calculation order
Numbered steps, and why the pools are or are not circular.

## Points to confirm
Numbered. What is unclear or missing, the clause, the effect on the money, the reading used here.
```

Example waterfall rows:

| Step | Amount due | Type | To | Condition, cap or dependency | Sharing |
|---|---|---|---|---|---|
| (c)(ii) | Trustee's fee | payment | Trustee | – | Pari passu with all of (c) |
| (k) | Unreimbursed Principal Draws | transfer | Total Available Principal | – | – |

Example event rows:

| # | Event | Trigger | How triggered | Changes | Steps affected | Effective from | Reversible? | Source |
|---|---|---|---|---|---|---|---|---|
| E3 | Benchmark Event | Benchmark permanently discontinued; Fallback Rate applies | external | Amount at every interest step; timing of when the rate is known | Interest steps | Permanent Fallback Effective Date | No | 16.1 |
| E4 | Manager replaced | Manager Termination Event; Trustee acts as Manager | external, then choice | Amount and payee of the Manager's fee | Manager fee step | Successor appointed | No | 11.7 |

Example test date rows:

| Condition | Tested on | Figures used | Source |
|---|---|---|---|
| Step-down: Subordinated Notes ≥ 19% | Determination Date | Balances that day, so before the coming payment | p18 |
| Step-down: no unreimbursed Charge-Offs | Payment Date | That day's balances. Before or after that day's Charge-Offs: not stated, see Points to confirm | p18 |

## formulas.md

````markdown
# <Deal>: every formula and where it ends up

Source and page convention. How many are printed as equations, and how many are written in words.

## 1. How a formula can reach the waterfall
Link types with one example each from this deal.

## 2. Ratios that act as switches
![Ratios and tests](images/<n>-ratio-tests.svg)
### <Ratio> (p<n>)
```
           <numerator in words>
<Ratio> =  --------------------
           <denominator in words>
```
Tested when, on figures from when. Threshold (if it changes over time, a table of the Payment Dates each limit covers) and what it switches. At exactly the threshold. Permanent or reversible. Worked example.

## 3. Formulas that set an amount
| Item | Formula | Leads to | Source |      (money in, money due, carried balances, sales)

## 4. Formulas that act as permissions
| Item | Formula | Source |                 (formulas behind what may be bought; the tests themselves go in collateral-tests.md)

## 5. Formulas that do not reach the waterfall
| Item | Where it goes | Source |

## 6. Formulas this document points to but does not contain
| Missing | Needed for | Where it is |
````

## collateral-tests.md

```markdown
# <Deal>: Eligibility Criteria and Pool Parameters

Source: <schedules and clauses>. Which receivables bring the cash in; [waterfall-model.md](waterfall-model.md) covers where it goes.

## 1. Index: every criterion and parameter
Totals per flag, adding up to the count in the document.
| Ref in document | Test in a few words | Flag | Modelled as |     (one row each, in document order)

## 2. Two sides of the same collateral
EC against PP: question, applied to, tested when, again later?, which purchases, who confirms, if failed.
![Collateral tests](images/<n>-collateral-tests.svg)

## 3. Eligibility Criteria: MEASURED
| EC | Test and limit | Loan fields needed |

## 4. Eligibility Criteria: RECORDED
| EC | Test | Field and passing value |

## 5. Eligibility Criteria: NOT QUANTIFIABLE
| EC | What it requires | Why it cannot be measured | Nearest field, if any |

## 6. Pool Parameters
| PP | Group | Limit | Loan fields needed | Related EC |
How an EC and a PP work together: always fine / allowed but counted / never bought.
One worked example of a purchase that passes every EC and fails a PP.

## 7. Loan fields the model needs
| Field | Used by EC | Used by PP | Also used in the cashflow model |

## 8. How the tests reach the waterfalls
Permission to buy, buy-back or damages after a breach, effect on collections and ratios.

## 9. Points to confirm
```

Example index rows:

| Ref in document | Test in a few words | Flag | Modelled as |
|---|---|---|---|
| Sch. 1(c), p48 | Governed by Australian State or Territory law | NOT QUANTIFIABLE | Assumed to pass |
| Sch. 1(g), p48 | Remaining term ≤ 85 months | MEASURED | Calculated |
| Sch. 2(c), p50 | Loans over $150,000 ≤ 1.5% of pool | MEASURED | Calculated |

## collateral-nodes.md

```markdown
# <Deal>: Eligibility Criteria and Pool Parameters as nodes

Has client data been seen, or are field names assumed?

## 1. The rule
Node types (FIELD, BUILT, LIMIT, EXTERNAL, VERIFY), scope (LOAN, OBLIGOR, POOL, DEAL) and how depth is calculated. A diagram of depth, columns 0, 1, 2, …

## 2. Worked breakdown: one PP
| Part | Node | Depth | Scope | Type | How |       (part 1: which loans count; part 2: how much of the pool)
A few made-up loans worked through by hand.

## 3. Fields needed
| Field | In the data? | Used by | If missing |

## 4. Buildable nodes, LOAN and OBLIGOR scope
| Buildable node | Depth | Scope | Expression | Dependencies |     (one stand-alone expression each, in depth order)

## 5. Buildable nodes, POOL scope
| Buildable node | Depth | Scope | Expression | Dependencies |     (sums first, then shares, then tests)

## 6. Every EC as nodes
![Every EC and what it is built from](images/<n>-ec-nodes.svg)   (drawn by process-graph)
| EC | Nodes, from field to result | Scope of the test | Depth of result | Status |

## 7. Every PP as nodes
![Every PP and what it is built from](images/<n>-pp-nodes.svg)   (drawn by process-graph)
| PP | Part 1, LOAN: which loans count? | Part 2, POOL: how much? | Depth of result |

## 8. To verify with the client
| Ref in document | Ask the client | Field likely? |

## 9. Traps when building
Test date, blanks, rounding, buckets. What the expressions were tested on.
```

Words that signal a formula hidden in prose: aggregate, sum, less, plus, exceeds, insufficient, lesser of, greater of, not greater than, proportion, rateably, until reduced to zero, up to, limited to.
