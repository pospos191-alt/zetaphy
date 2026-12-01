# อัปเกรด AI 35 ฟีเจอร์ของ ZETAPHY

English: [AI-UPGRADE.md](AI-UPGRADE.md)

สถานะบน mainnet ตามที่อยู่ใน `zetaphy-launch/state/3659.contracts.json`:

| สถานะ | จำนวน | ข้อ |
|---|---|---|
| ใช้ได้จริง | 28 | 1–3, 5–10, 14–30, 34, 35 |
| ระดับเชน เปิดด้วยการโหวตแล้ว (30 พ.ย. 2026) | 3 | 11 (ข้อเสนอ #7), 12 (#8), 31 (#9, #10) |
| ระดับเชน แต่ละบัญชีเปิดเอง | 2 | 13, 33 |
| โหมดฝึก | 1 | 4 |
| ยังไม่ deploy | 1 | 32 |

ทุกขั้นด้านล่างรันบน Oracle Cloud Shell หรือบน validator ไม่ใช่บนคอมของคุณ ข้อเสนอแต่ละอันต้องวางมัดจำ
(ได้คืนเมื่อผ่าน) และต้องรอโหวตกับ timelock 48 ชม.

## 1. ข้อ 18 และ 28: NeuroOracleSender (เสร็จแล้ว)

deploy เมื่อ 2026-11-29 ที่ `0xbf783121F375a27bB724f7D69CA2e58b14204f7A` (governance คือ timelock ยังไม่มีปลายทาง)
ขั้นตอนด้านล่างคือวิธีที่ใช้

Hyperlane Mailbox ของ ZETAPHY mainnet คือ `0x9FC59F469454FD27813Da94DF5803D603340E91c`
(`zetaphy-chain/hyperlane/mainnet/registry/chains/zetaphy/addresses.yaml`) ขั้น launch ใหม่ `aioracle` จะเพิ่ม
NeuroOracleSender ให้ mainnet ที่ launch ไปแล้ว: governance = timelock ใน constructor ไม่มีปลายทางจนกว่าจะโหวต `setReceiver`

1. [เปลี่ยนไฟล์] ใน `~/mainnet-deploy.json` ส่วน `ai` ใส่ `"mailbox": "0x9FC59F469454FD27813Da94DF5803D603340E91c"`
2. [อ่าน] dry run ต้องเห็น `deploy NeuroOracleSender(` แค่ตัวเดียว:
   ```bash
   node zetaphy-launch/launch.js --network mainnet --rpc "$RPC" --chain chain.json \
     --deploy-config ~/mainnet-deploy.json --keystore ~/zetaphy-deployer/<keystore file> --resume --dry-run
   ```
3. [เปลี่ยนเชน] ส่งจริง (ถาม passphrase ของ keystore):
   ```bash
   node zetaphy-launch/launch.js --network mainnet --rpc "$RPC" --chain chain.json \
     --deploy-config ~/mainnet-deploy.json --keystore ~/zetaphy-deployer/<keystore file> --resume --confirm-chain 3659
   ```
4. ส่ง `zetaphy-launch/state/3659.contracts.json` ที่เขียนใหม่มาให้ ผมจะ commit แล้วแผนที่ AI จะขึ้นข้อ 18 และ 28 เป็น "ใช้ได้"

ปลายทางบน Base/BSC (ตัว mirror NeuroOracle) ยังเป็นเครื่องมือของ testnet เท่านั้น ข้อ 28 จะนับ 0 เชนจนกว่าจะมี mirror บน mainnet

## 2. ข้อ 32 ประกันการถูกแฮก: ไม่ขึ้น mainnet

สัญญา HackInsurance ระบุเองว่าเป็นพูลที่ยังไม่ audit และ "ห้ามใส่เงินจริง" ขั้น launch จึงข้ามมันเสมอ
ไม่ว่า config จะเขียนอะไร ต้องผ่าน audit ภายนอกก่อน ซึ่งมีค่าใช้จ่าย

## 3. ข้อ 4 zkML: ยังเป็นโหมดฝึก

ไฟล์ `zetaphy-neuro/ml/onchain/zk/**`, `ml/onchain/model*.json` และ `contracts/NeuroScoreVerifier.sol` ถูกตรึงไว้
คะแนนของข้อ 3 (NeuroScore) ใช้งานได้แล้วโดยไม่ต้องใช้ proof หน้าพิธีสร้างกุญแจ (`ceremony.html`) ยังเปิดให้คนร่วมได้

## 4. ข้อ 11, 12, 31: เปิดด้วยการโหวต (เสร็จแล้ว)

ข้อเสนอ #7 (โมเดลของ AI precompile), #8 (ค่าระบบภูมิคุ้มกัน), #9 และ #10 (breaker เฝ้า vault ของ Saphan ทั้งสองตัว)
ผ่านเมื่อ 30 พ.ย. 2026 ด้วยคะแนน yes 100% แต่ breaker จะหยุด vault ได้ก็ต่อเมื่อเป็น guardian ของ vault นั้น ข้อเสนอ #11
(`zetaphy-chain/proposals/breaker-guardian.json`: timelock ตั้ง `setGuardian(BreakerAddress, true)` บนทั้งสอง vault)
อยู่ระหว่างโหวต เมื่อผ่านและครบ 48 ชม. ใครก็ execute ได้ (`node zetaphy-network/scripts/breaker-guardian-proposal.js`
แสดง calldata ของ execute, `zetaphy timelock execute <id> --timelock 0x9fC29E85005e37b3C2e1CA31B3D89521A5C4f9cA …`
เป็นคนส่ง) คำสั่งด้านล่างคือวิธีที่ใช้ยื่นข้อเสนอเหล่านั้น

รันบน validator (`sudo -iu zetaphy`) ดูค่าที่ใช้อยู่ก่อนด้วย [อ่าน] `bash gov.sh security`

```bash
# ข้อ 11 AI precompile 0x…0902: โมเดลของ Neuro ในแบบจำนวนเต็ม (158 feature, 160 tree)
node ~/zetaphy/zetaphy-chain/tools/gbdt-export.mjs > ~/model.hex     # [อ่าน] อ่านโมเดลอย่างเดียว ไม่แก้
bash gov.sh ai-model ~/model.hex

# ข้อ 12 ภูมิคุ้มกันของเชน (ค่าที่ docs/future/chain-protocol.md แนะนำ)
bash gov.sh immune '{"enabled":true,"enforce_bps":9000,"hold_bps":8000,"protect_bps":7000}'

# ข้อ 31 เบรกเกอร์ของสะพาน: เฝ้า ZetaphyTokenVault ของ Saphan (เส้น Base) ดู event Paid (เงินออกจาก vault)
bash gov.sh breaker '{"bridge":"0x022Ea911906e325caDe7cAA53DCFd5402738410d","topic":"0x606160394df2742a67735645b7e783304d61d2dbc5b550e8c6acfaf27b6291d7","recipient_topic":2,"amount_word":0,"min_volume":"1000000000000000000000","vol_mult_bps":50000,"new_ratio_bps":5000,"baseline_shift":7,"enabled":true}'
#   เส้น BSC: รันซ้ำด้วย "bridge":"0xFA8F7a89A1f870bDFC03740FbF687e931B0b384A" (เฝ้าได้สูงสุด 4 สัญญา)
bash gov.sh vote <id> yes                                              # หลังส่งแต่ละข้อเสนอ
```

ข้อ 13 (บัญชีที่ป้องกันไว้) และ 33 (พักการโอนผิดปกติ) ไม่ต้องโหวต แต่ละบัญชีเปิดเองที่ precompile `0x…0904`
(แท็บ "ความปลอดภัย" ใน hub)

## 5. ขั้นต่อไปของ 26 ตัวที่ใช้ได้แล้ว

- **ใช้งานจริง:** สัญญาที่ปิดไว้ตอน launch (FederatedRounds, UsefulWork, BugBounty) เปิดได้ด้วยโหวตผ่าน timelock:
  `node zetaphy-network/cli.js timelock schedule --to <สัญญา> --sig "setPaused(bool)" --args false --proposal-out p.json`
  แล้ว `bash gov.sh propose-file p.json` UsefulIssuance ได้เหรียญเฉพาะเมื่อโหวตให้ส่วนแบ่งของ RewardVault (`setBuckets`)
- **กันควอนตัม:** ทุกบทบาท AI อยู่กับ timelock อยู่แล้ว เวลาโหวตแต่งตั้ง feeder, poster หรือ committee ให้ใช้บัญชี PQ
  (`zetaphy pq native`) แทน EOA และ operator ที่ล็อกควอนตัมแล้วโหวตด้วย `zetaphy pq native vote <id> yes --as <operator>`
- **โมเดลใหม่:** ผ่าน ModelEpochs (ข้อ 35, `0x76D40c327d6F13387feF29bf5fF754Ba9110079C`) หลัง execute ข้อเสนอ #6
  และให้เชนอ่านมันด้วย `bash gov.sh model-epochs 0x76D40c327d6F13387feF29bf5fF754Ba9110079C`
