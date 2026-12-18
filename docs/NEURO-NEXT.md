# Neuro: the next upgrade, measured

Thai: [NEURO-NEXT.th.md](NEURO-NEXT.th.md)

Neuro's own test results are public at `app.sawasdeecoin.com/neuro-accuracy.html` (from
`zetaphy-neuro/ml/metrics.json`). This plan starts from what they show, and each step says how its success is measured.

## Where Neuro is weaker today

| Finding (model nml-3ab3cd303911) | Number | Meaning |
|---|---|---|
| Test contracts are generated, not real | 1,200 of 1,867 rows are `synthetic-sol` | Real-world accuracy is lower than the held-out test (AUC 1.0) and is **not measured yet** |
| New trick, family `dormant-fee` | 66.2% caught at 1% false alarms | A fee that switches on later can be missed if the trick is new |
| Rules alone, family `blacklist-trap` | 37.9% (71.2% with the model) | Blacklists hidden behind a later switch get few rule warnings |
| Rules warn on safe contracts | 22.8% of safe test contracts | A warning means "look closer", not proof; too many warnings teach people to ignore them |

## Two kinds of change

| Kind | What it touches | How it reaches the network |
|---|---|---|
| **Model** | `zetaphy-neuro/ml/` (training data, model.json) | The weekly `neuro-ml.yml` run retrains and opens a PR only when the new model is better; no vote |
| **Code** (rules, chains, readers) | `zetaphy-neuro/src/` | A new skill id: one governance vote and the 48 h timelock (`scripts/neuro-skill-proposal.js`), as proposal #6 |

Batch code changes so the network votes once per round.

## Steps

### 1. Measure real-world accuracy (model side, no vote)
- Build a labelled set from real chains: tokens ThreatRegistry flagged on mainnet (with their Reason), known rug pulls with public post-mortems, and widely held tokens known to be safe.
- Add it to training as a separate **real** test split that is never trained on; report its numbers next to the synthetic ones on the accuracy page.
- Measured by: a "real contracts" row on `neuro-accuracy.html` with its sample size.

**Status (8 Dec 2026): the real test exists.** `ml/train/train.js` sets aside every row read from a real chain (`isReal`:
the public labelled lists and runner votes) whose id hash falls in the last 30%: those rows are never trained, calibrated or
put in the synthetic test. Training writes their numbers to `metrics.json` `real`, and `neuro-accuracy.html` shows a
"Test on real contracts" section (cases, risky / safe, AUC, caught at 1% and 5% false alarms) in 8 languages, or "not
measured yet" until the next weekly run. Still to add: rows from ThreatRegistry flags on mainnet and from public rug-pull
post-mortems (only sources with a permissive licence; `ml/data/import-public.js` lists the ones refused).

### 2. Close the weak families (model side, no vote)
- More `dormant-fee` and `blacklist-trap` variants in the generators and the red-team set (`ml/data/redteam`), including switches behind time, block or owner calls.
- Measured by: leave-one-family-out recall at 1% false alarms ≥ 90% for every family.

**Status (2026-12-01): generators done.** `ml/data/solgen.js` now writes 5 blacklist-trap variants (setter, batch,
whitelist "launch protection" mode, buyers auto-marked after N blocks, delayed setter) and 5 dormant-fee variants
(uncapped setter, on-switch, per-wallet fee, fee that turns itself on after a time or after N blocks). A local run
(no public data, 3 training seeds each) on the same rows:

| Family, leave-one-family-out, model at 1% false alarms | Old generator | New generator |
|---|---|---|
| dormant-fee | 34–100% (unstable) | 76–86% |
| blacklist-trap | 79–94% | 82–92% |
| phish-link (rules catch 100%, so rules + model stays 100%) | 97–100% | 63–70% |

What the new variants show: **the rules see almost none of the self-activating fees** (rules alone: 6% of the new
dormant-fee rows, 20% of the new blacklist-trap rows). The model learns them once they are in its training data
(held-out recall 100%), but a rule for fees and lists that switch on by time, block or a mode flag belongs in step 4.
The weekly `neuro-ml.yml` run trains on the new data and opens a model PR only if the candidate is better.

### 3. Fewer false warnings (code side, one vote)
- Each rule records its own false-alarm rate on the safe split; rules above 10% move from "warning" to "note", or get narrower.
- Measured by: rules-and-model false alarms on safe contracts from 22.8% to under 10%, recall kept ≥ 99%.

### 4. New risk types (code side, same vote)
- Upgradeable proxies whose implementation can change without a delay.
- Fees or limits that an owner can raise after launch (setter without a cap).
- Liquidity not locked, or held by one address.
- Fees and blacklists that switch on by themselves (after a time, after N blocks, or when an owner flips a mode flag): step 2's variants show the rules miss them.
- Measured by: each new type has generators, red-team variants and a leave-one-family-out row.

**Status (2026-12-09): code ready on a branch, not merged.** One change set for steps 3 and 4, measured on the
synthetic corpus (local run, no public data, same seed; held-out split; "alarm" = shown at medium or higher):

| | Before | After |
|---|---|---|
| False alarms on safe contracts, rules | 25.4% | 12.2% |
| False alarms on safe contracts, rules + model + checks | 25.4% | 12.2% |
| Scams caught, rules + model + checks | 99% | 99% |
| Scams caught, rules alone | 66% | 56% |
| Leave-one-family-out, rules + model + checks: dormant-fee | 47.9% | 73.2% |
| Leave-one-family-out, rules + model + checks: blacklist-trap | 45.5% | 54.5% |

- Step 3 (`src/analyze.js`): one owner power alone (mint, blacklist, pause, fee setter, trading switch, limit) is a
  "low" note; mint / blacklist / pause next to unnamed functions are medium; three or more trap powers together and
  seize stay high. Every false alarm in the corpus came from these single powers on honest families (capped mint,
  pausable, anti-whale, launch switch, compliance, small tax). The target of under 10% is not met yet (12.2%).
- Step 4 (`ml/flow.js`, `ml/checks.js`): new path check `switches-on-later` (medium): inside `transfer()` a branch on
  the time or block number where neither way reverts, so a fee or a mark turns itself on later. On the generators it
  fires on 12/12 of the time-fee, block-fee and auto-mark variants and on 0 rows of every honest family, vesting and
  rewards included (they read the time too, but in a `require()` or in arithmetic). It does not catch a sell window
  that closes (`require(... || now < t0 + N)`): in bytecode that looks the same as a vesting lock.
- The cost, said plainly: the network verdict uses the rules alone, and rules alone now catch fewer scams (66% → 56%):
  a token with only a blacklist and a fee setter is "low" for the rules. The web page and CLI show rules + model +
  checks, which stays at 99%.
- `ml/fl/gate.js`: a federated round is also refused when it lowers the mean score of the scam canaries by more than
  0.02 (a push-down that keeps recall above the threshold passed one round in the simulation before).
- Not merged before the first real-world numbers (weekly run, 14 Dec 2026). Then a skill vote
  (`neuro-skill-proposal.js write`), because `src/` changes the skill id.

**Status (18 Dec 2026): merged (#264, 15 Dec), first real numbers in.** The weekly run on 14 Dec 2026
([run 49391997348](https://github.com/pospos191-alt/zetaphy/actions/runs/49391997348)) tested on 127 real contracts that
were never trained on: AUC 0.953, caught 72.6% at 1% false alarms and 83.9% at 5% (synthetic test: AUC 0.9998). The
real-world numbers are clearly lower than the synthetic ones. The candidate was not better than the current model by the
rule the job uses, so no model PR was opened, and `ml/metrics.json` (current model) still has no `real` row: the accuracy
page shows "not measured yet" until a model that carries it is published. Still open: the skill vote for the new `src/`
skill id (owner's step; not checked on chain from here).

### 5. More chains for on-chain checks (governance, no code)
- Neuro's reader already handles more chains than NeuroJobs takes requests for. Add EVM chains with `gov.sh neuro approve-chain KEY` once their readers pass the same tests.

## Order

1. Steps 1 and 2: model only, through the weekly training PR. Start now.
2. Steps 3 and 4: one code release, then one vote (`neuro-skill-proposal.js write`, then the validator proposes and votes).
3. Step 5: a governance vote per chain, whenever a reader is ready.

Nothing here changes `ml/onchain/zk/**`, `ml/onchain/model*.json` or `contracts/NeuroScoreVerifier.sol`, which stay frozen.
