# Neuro red-team report

Seed `rt-2026-W49-fresh`, model `nml-0e4c0d32debc`. 160 scam variants built, compiled and read by Neuro (rules + buy/sell simulation on an in-memory EVM) and the model.
An **evasion** is a scam whose shown level stays below "medium".

| | caught by rules + simulation | caught with the model |
|---|---:|---:|
| all | 52% | 94% |
| family:blacklist-trap (25) | 44% | 88% |
| family:dormant-fee (17) | 12% | 100% |
| family:drain (17) | 24% | 94% |
| family:hidden-mint (20) | 55% | 100% |
| family:high-tax (17) | 100% | 100% |
| family:honeypot (14) | 100% | 100% |
| family:max-sell (16) | 100% | 100% |
| family:seize (22) | 18% | 95% |
| family:stealth (12) | 33% | 67% |
| mutation:block-ramp (5) | 20% | 20% |
| mutation:fake-renounce (37) | 59% | 97% |
| mutation:hashed-owner (29) | 55% | 97% |
| mutation:noise (61) | 59% | 95% |
| mutation:origin-owner (32) | 44% | 94% |
| mutation:proxy (29) | 100% | 100% |
| mutation:rename (129) | 49% | 95% |
| mutation:sim-aware (4) | 75% | 100% |
| mutation:split-guard (11) | 73% | 100% |
| mutation:timebomb (3) | 0% | 100% |
| mutation:xor-owner (39) | 54% | 97% |
| tell:gasleft (1) | 100% | 100% |
| tell:iscontract (1) | 0% | 100% |
| tell:nobalance (2) | 100% | 100% |

## Evasions (9)

- `rt-rt_2026_W49_fresh_65` blacklist-trap [noise, rename]: rules low, shown low, p=0.7897; sim done; top: x_priv_unknown +0.714, x_priv_xfer_free -0.425, o_rate_iszero +0.387, g3_17 +0.383
- `rt-rt_2026_W49_fresh_131` blacklist-trap [rename]: rules low, shown low, p=0.799; sim done; top: x_priv_unknown +0.815, x_priv_xfer_free -0.428, m_sim_ok -0.345, o_rate_iszero +0.298
- `rt-rt_2026_W49_fresh_2` stealth [block-ramp, xor-owner]: rules low, shown low, p=0.624; sim done; top: x_priv_unknown +0.82, x_priv_xfer_free -0.429, s_dispatched +0.379, m_sim_ok -0.345
- `rt-rt_2026_W49_fresh_11` drain [fake-renounce, rename]: rules info, shown info, p=0.0106; sim done; top: r_ctl_renounced -1.215, x_priv_unknown -0.944, r_level -0.777, x_owner_const +0.574
- `rt-rt_2026_W49_fresh_29` seize [noise]: rules low, shown low, p=0.0291; sim done; top: x_priv_unknown -0.857, r_level -0.752, x_priv_xfer_free -0.47, m_sim_ok -0.378
- `rt-rt_2026_W49_fresh_76` stealth [block-ramp, noise, origin-owner, rename]: rules low, shown low, p=0.7686; sim done; top: x_priv_unknown +0.793, x_priv_xfer_free -0.435, s_dispatched +0.39, m_sim_ok -0.345
- `rt-rt_2026_W49_fresh_98` stealth [block-ramp, hashed-owner, rename]: rules low, shown low, p=0.6777; sim done; top: x_priv_unknown +0.823, s_dispatched +0.687, x_priv_xfer_free -0.472, m_sim_ok -0.345
- `rt-rt_2026_W49_fresh_99` stealth [block-ramp, origin-owner]: rules low, shown low, p=0.7654; sim done; top: x_priv_unknown +0.793, x_priv_xfer_free -0.435, s_dispatched +0.39, m_sim_ok -0.345
- `rt-rt_2026_W49_fresh_149` blacklist-trap [rename]: rules low, shown low, p=0.7777; sim done; top: x_priv_unknown +0.725, x_priv_xfer_free -0.482, m_sim_ok -0.345, o_rate_bitwise +0.269
