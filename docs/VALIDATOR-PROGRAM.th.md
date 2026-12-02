# โปรแกรมมอบ stake ให้ validator ของ ZETAPHY

English: [VALIDATOR-PROGRAM.md](VALIDATOR-PROGRAM.md)

กองทุนชุมชนมอบ ZTPHY ให้ validator อิสระ เพื่อไม่ให้ voting power กองอยู่ที่โหนดแรกของโปรเจกต์
**ไม่มีใครเลือก validator ด้วยมือ** เกณฑ์ด้านล่างอ่านจากบนเชนโดย
[`zetaphy-network/scripts/validator-program.js`](../zetaphy-network/scripts/validator-program.js)
ตัวเลขทั้งหมดอยู่ใน [`validator-program.json`](../zetaphy-chain/mainnet/zetaphy_3659-1/validator-program.json)
ใครรันสคริปต์ก็ได้ผลเหมือนกัน

## ใครมีสิทธิ์

ต้องผ่านทุกข้อบนเชน ณ วันที่ทำรอบ:

| เกณฑ์ | ค่า | อ่านจาก |
|---|---|---|
| อยู่ใน active set และไม่ถูก jail | — | `/cosmos/staking/v1beta1/validators` |
| uptime ในหน้าต่าง slashing (10,000 บล็อก) | อย่างน้อย 95% | `missed_blocks_counter` ใน signing info |
| เซ็นบล็อกมาแล้ว | อย่างน้อย 14 วัน | เวลาของ `start_height` ใน signing info |
| ค่าคอมมิชชัน | ไม่เกิน 10% | `commission_rates.rate` |
| ปรับค่าคอมมิชชันได้สูงสุด | ไม่เกิน 2% ต่อวัน | `commission_rates.max_change_rate` (ขึ้นค่าธรรมเนียมผู้ delegate ข้ามคืนไม่ได้) |
| stake ของตัวเอง (self-delegation) | อย่างน้อย 1,000 ZTPHY | การ delegate ของบัญชี operator เอง |
| voting power | น้อยกว่า 10% ของ stake ทั้งหมด | `tokens` หารด้วย stake รวม |
| ไม่ใช่ validator ของโปรเจกต์เอง | `zetaphyvaloper1l9fxu7…` | รายชื่อยกเว้น |

## ได้เท่าไร

| ส่วน | ZTPHY |
|---|---|
| validator ที่ผ่านเกณฑ์ทุกตัว | 10,000 |
| + บัญชี operator ทำ quantum-lock กับ controller แบบ ML-DSA แล้ว (`gov.sh quantum-lock`, `zetaphy pq native`) | + 5,000 |
| + รัน Neuro runner และมีคะแนน WorkerReputation อย่างน้อย 500 (จาก 1,000): จะเป็นบัญชี operator เอง หรือ runner ที่ key ของมันเซ็นหลักฐานให้ validator นี้ก็ได้ (ดูด้านล่าง) | + 5,000 |

รอบละไม่เกิน 10 validator เรียงจากยอดมากไปน้อย power cap (3333 bps เมื่อมี validator ตั้งแต่ 4 ตัว) ยังใช้อยู่
กองทุนจะไม่ delegate จนเกินเพดานนี้

## ทำหนึ่งรอบ

บน Oracle Cloud Shell:

1. **[อ่าน]** `node zetaphy-network/scripts/validator-program.js` จะแสดง PASS หรือ "no" พร้อมเหตุผลของแต่ละ validator แล้วตามด้วยคำสั่ง
   `gov.sh` หนึ่งบรรทัดต่อหนึ่งการ delegate เติม `--json` ถ้าต้องการผลเต็ม
2. **[เปลี่ยนเชน]** บนเครื่องที่มีเครื่องมือของ multisig แต่ละบรรทัดจะสร้างธุรกรรม**ที่ยังไม่เซ็น**จาก multisig กองทุนชุมชน
   (2 ใน 3, `zetaphy120nk9d5qk29r0r8r86hudd3cfkwlfwvf034rd7`) สมาชิก 2 คนเซ็น (`zetaphyd tx sign …` แล้ว `tx multisign`)
   จากนั้น `gov.sh broadcast signed.json` ส่ง สคริปต์ไม่เซ็นอะไรเลย
3. commit ผลของรอบไว้ใน `docs/validator-program/` (วันที่ ผล และ tx hash) ให้ใครก็ตรวจกับบนเชนได้

validator ที่ภายหลังไม่ผ่านเกณฑ์ (ถูก jail, uptime ต่ำ หรือขึ้นค่าคอมมิชชันเกินเพดาน) จะถูกถอน stake ในรอบถัดไป

## validator เข้าร่วมอย่างไร

1. รัน validator ด้วยคำสั่งเดียว บน Oracle Always Free ไม่เสียเงิน:
   [app.sawasdeecoin.com/validators.html](https://app.sawasdeecoin.com/validators.html) → "ฟรีบน Oracle"
2. รันต่อเนื่อง 14 วันให้ผ่านเกณฑ์ด้านบน
3. ไม่บังคับ แต่ได้เพิ่ม: ทำ quantum-lock บัญชี operator และรัน Neuro runner บนเครื่องเดียวกัน
   (`curl -fsSL https://raw.githubusercontent.com/pospos191-alt/zetaphy/main/install.sh | sudo MONIKER=<ชื่อ> bash -s -- runner validator`
   ติดตั้งทั้งสองอย่าง) runner มี key ของตัวเอง จึงต้องผูกกับ validator ให้ได้: บนเครื่อง runner รัน
   `sudo -u zetaphy-runner env ZETAPHY_HOME=/var/lib/zetaphy-runner node /opt/zetaphy/zetaphy-network/scripts/validator-program.js prove <zetaphyvaloper1…>` จะได้หลักฐาน 1 บรรทัด (เป็นลายเซ็น
   ไม่มี key อยู่ในนั้น) วางในใบสมัคร แล้วจะถูกใส่ใน `runnerProofs` ของ config สคริปต์ตรวจลายเซ็นเอง จึงปลอมไม่ได้
4. สมัครผ่านฟอร์ม "Validator program" ใน GitHub ฟอร์มมีไว้บอกเราว่าให้ดูที่ไหน ผลตัดสินด้วยเกณฑ์ ถ้าผ่านเกณฑ์จะได้แม้ไม่ได้สมัคร

## สิ่งที่โปรแกรมนี้ไม่ใช่

- ไม่ได้รับประกันรายได้ stake ที่ได้รับจะได้รายได้ตามที่เชนจ่าย (ค่าธรรมเนียม และรางวัลที่ governance กำหนด) และกองทุนถอนได้ทุกรอบ
- ซื้อไม่ได้ ไม่มีใครจ่ายเงินเพื่อเข้าโปรแกรมได้ และไม่มีใครจากโปรเจกต์จะขอเงินหรือ key จาก validator
