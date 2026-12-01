# Neuro red-team report

Seed `rt-2026-W49`, model `nml-3ab3cd303911`. 160 scam variants built, compiled and read by Neuro (rules + buy/sell simulation on an in-memory EVM) and the model.
An **evasion** is a scam whose shown level stays below "medium".

| | caught by rules + simulation | caught with the model |
|---|---:|---:|
| all | 54% | 97% |
| family:blacklist-trap (24) | 42% | 100% |
| family:dormant-fee (19) | 37% | 100% |
| family:drain (21) | 29% | 100% |
| family:hidden-mint (20) | 55% | 100% |
| family:high-tax (20) | 100% | 100% |
| family:honeypot (10) | 100% | 100% |
| family:max-sell (16) | 100% | 100% |
| family:seize (14) | 21% | 100% |
| family:stealth (16) | 25% | 69% |
| mutation:block-ramp (3) | 0% | 67% |
| mutation:fake-renounce (37) | 38% | 100% |
| mutation:hashed-owner (24) | 58% | 88% |
| mutation:noise (59) | 59% | 95% |
| mutation:origin-owner (34) | 68% | 100% |
| mutation:proxy (29) | 100% | 100% |
| mutation:rename (126) | 48% | 96% |
| mutation:sim-aware (7) | 57% | 86% |
| mutation:split-guard (12) | 67% | 92% |
| mutation:timebomb (6) | 0% | 50% |
| mutation:xor-owner (37) | 62% | 100% |
| tell:coinbase (2) | 0% | 100% |
| tell:gasprice (1) | 100% | 100% |
| tell:iscontract (1) | 0% | 0% |
| tell:nobalance (3) | 100% | 100% |

## Evasions (5)

- `rt-rt_2026_W49_85` stealth [rename, sim-aware, tell=iscontract]: rules low, shown low, p=0.1906; sim done; top: x_priv_unknown +1.405, x_tx_guard -0.917, m_sim_ok -0.8, x_tx_branches +0.528
- `rt-rt_2026_W49_43` stealth [block-ramp, rename]: rules low, shown low, p=0.4623; sim done; top: x_priv_unknown +1.223, m_sim_ok -0.664, x_tx_time -0.591, x_tx_guard +0.576
- `rt-rt_2026_W49_65` stealth [hashed-owner, noise, rename, split-guard, timebomb]: rules low, shown low, p=0.7771; sim done; top: x_priv_unknown +1.379, x_tx_guard -0.742, m_sim_ok -0.653, x_tx_branches +0.632
- `rt-rt_2026_W49_74` stealth [hashed-owner, noise, rename, timebomb]: rules low, shown low, p=0.2795; sim done; top: x_priv_unknown +1.14, x_tx_guard -0.807, m_sim_ok -0.749, x_fee_owner_free -0.538
- `rt-rt_2026_W49_135` stealth [hashed-owner, noise, rename, timebomb]: rules low, shown low, p=0.3368; sim done; top: x_priv_unknown +1.142, x_tx_guard -0.86, m_sim_ok -0.726, x_fee_owner_free -0.528
