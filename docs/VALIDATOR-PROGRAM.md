# ZETAPHY validator delegation program

Thai: [VALIDATOR-PROGRAM.th.md](VALIDATOR-PROGRAM.th.md)

The community fund delegates ZTPHY to independent validators, so that voting power does not stay with the project's
first node. **Nobody picks validators by hand.** The rules below are read from the chain by
[`zetaphy-network/scripts/validator-program.js`](../zetaphy-network/scripts/validator-program.js). The numbers are in
[`validator-program.json`](../zetaphy-chain/mainnet/zetaphy_3659-1/validator-program.json), and anyone can run the
script and get the same answer.

## Who qualifies

All of these must hold on the chain on the day of a round:

| Rule | Value | How it is read |
|---|---|---|
| In the active set, not jailed | — | `/cosmos/staking/v1beta1/validators` |
| Uptime over the slashing window (10,000 blocks) | at least 95% | `missed_blocks_counter` of its signing info |
| Signing for | at least 14 days | the time of its signing info's `start_height` |
| Commission | at most 10% | `commission_rates.rate` |
| Commission max change | at most 2% a day | `commission_rates.max_change_rate` (it cannot raise fees on delegators overnight) |
| Self-delegation (the operator's own stake) | at least 1,000 ZTPHY | the operator account's own delegation |
| Voting power | under 10% of all bonded stake | `tokens` / total bonded |
| Not the project's own validator | `zetaphyvaloper1l9fxu7…` | the exclude list |

## How much

| Part | ZTPHY |
|---|---|
| Every validator that qualifies | 10,000 |
| + its operator account is quantum-locked to an ML-DSA controller (`gov.sh quantum-lock`, `zetaphy pq native`) | + 5,000 |
| + it runs a Neuro runner with a WorkerReputation score of at least 500 (of 1,000): the operator account itself, or a runner whose worker key signed a proof for this validator (below) | + 5,000 |

At most 10 validators per round, the largest amounts first. The power cap (3333 bps from 4 validators on) still
applies, and the fund never delegates past it.

## A round

On Oracle Cloud Shell:

1. **[read]** `node zetaphy-network/scripts/validator-program.js`. This prints PASS or "no" with the reason for each
   validator, then one `gov.sh` line per delegation. Add `--json` for the full result.
2. **[change the chain]** On the machine with the multisig's tools, each printed line writes one **unsigned**
   transaction from the Community multisig (2 of 3, `zetaphy120nk9d5qk29r0r8r86hudd3cfkwlfwvf034rd7`). Two members
   sign it (`zetaphyd tx sign …`, then `tx multisign`), and `gov.sh broadcast signed.json` sends it. The script
   signs nothing.
3. Commit the round's output under `docs/validator-program/` (date, results, transaction hashes), so anyone can check
   it against the chain.

A validator that later stops qualifying (jailed, uptime, commission raised past the cap) is undelegated at the next round.

## How a validator joins

1. Run a validator. One command does it, and Oracle's Always Free tier costs nothing:
   [app.sawasdeecoin.com/validators.html](https://app.sawasdeecoin.com/validators.html) → "Free on Oracle".
2. Stay up for 14 days with the rules above.
3. Optional, for more: quantum-lock the operator account, and run a Neuro runner on the same machine
   (`curl -fsSL https://raw.githubusercontent.com/pospos191-alt/zetaphy/main/install.sh | sudo MONIKER=<name> bash -s -- runner validator`
   installs both). The runner has its own key, so link it to the validator. On the runner's machine,
   `sudo -u zetaphy-runner env ZETAPHY_HOME=/var/lib/zetaphy-runner node /opt/zetaphy/zetaphy-network/scripts/validator-program.js prove <zetaphyvaloper1…>` prints a one-line proof (a signature,
   with no key in it). Paste it into the application, and it goes into `runnerProofs` in the config. The script checks
   the signature itself, so a proof can't be faked.
4. Apply with the "Validator program" issue form on GitHub. The form only tells us where to look. The rules decide, and
   a validator that qualifies is included even without applying.

## What this is not

- Not a promise of income: delegated stake earns what the chain pays (fees and any rewards governance sets), and the
  fund can undelegate at any round.
- Not for sale: no one can pay to be included, and no one from the project will ask a validator for money or keys.
