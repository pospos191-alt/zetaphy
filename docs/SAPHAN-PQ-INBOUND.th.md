[English](SAPHAN-PQ-INBOUND.md) | **ภาษาไทย**

# Saphan ขาเข้าแบบ PQ: ต้องผ่านทั้ง ECDSA และ ML-DSA ก่อน ZTPHY จะกลับเข้า ZETAPHY

## สถานะ (12 ธ.ค. 2026)

**เปิดใช้แล้วกับ vault ทั้งสองตัวบน mainnet** ข้อเสนอ #12 ผ่านและ execute แล้วเมื่อ 12 ธ.ค. 2026:

| เส้นทาง | ISM ของ vault ตอนนี้ | tx ที่ execute (ZETAPHY) |
|---|---|---|
| BNB Chain | `PQAndIsm` `0x942B4Ec193834fE387fB763956eD884b5702a8aD` | `0x17dbd85ec4217454174b8a85cea9cf910674f9cc52cd737414e82f0638a04f03` |
| Base | `PQAndIsm` `0xCE667720f198dBEE3d36C29609BE1EBF27A39f18` | `0xa34a748d669a1fd43217815fc673d876f97671449816064df68427a0150946cf` |

`node scripts/pq-inbound-ism.js status` อ่านกลับมาได้ `PQAndIsm: ECDSA AND ML-DSA` และ operation Done ทั้งคู่ ต่อจากนี้
การโอนเข้า ZETAPHY จะรอจนผู้อนุมัติ PQ (บัญชี ML-DSA หนึ่งบัญชี threshold 1) อนุมัติก่อน ยังไม่มี audit จากภายนอก และ
ZETAPHY มี validator ตัวเดียว

เวลา ZTPHY กลับมาจาก BSC หรือ Base, ZetaphyTokenVault บน ZETAPHY จะปล่อยเหรียญถ้า validator ของ Hyperlane เซ็น
ข้อความนั้นแล้ว ลายเซ็นพวกนี้เป็น **ECDSA (secp256k1)** ซึ่งคอมพิวเตอร์ควอนตัมปลอมได้ และ checkpoint ปลอมจะปล่อย ZTPHY
จริงออกจาก vault ได้

การเปลี่ยนนี้ให้ vault แต่ละตัวอยู่หลัง **`PQAndIsm`** ซึ่งตรวจแบบ 2 ใน 2 ข้อความจะถูกปล่อยก็ต่อเมื่อผ่าน**ทั้งสอง**อย่าง:

1. **แบบเดิม:** ISM ปัจจุบันของ vault ไม่เปลี่ยน คือ validator ECDSA ของ Hyperlane 3 ใน 5
2. **แบบทนควอนตัม:** `PQApprovalIsm` ซึ่งเก็บการอนุมัติจาก **บัญชี ML-DSA-44 แบบ native** (ผู้อนุมัติ PQ)
   ผู้อนุมัติส่ง `approve(messageId)` เป็น MsgEVMCall และเชนตรวจลายเซ็น ML-DSA ของธุรกรรมนั้นเอง กุญแจ ECDSA จึงอนุมัติอะไรไม่ได้เลย

checkpoint ECDSA ปลอมอย่างเดียวจึงปล่อยอะไรไม่ได้ และการอนุมัติปลอมอย่างเดียวก็ปล่อยไม่ได้เช่นกัน

| | |
|---|---|
| สัญญา | [`PQAndIsm.sol`](../zetaphy-network/contracts/PQAndIsm.sol), [`PQApprovalIsm.sol`](../zetaphy-network/contracts/PQApprovalIsm.sol) |
| ผู้อนุมัติ | [`scripts/pq-approver.js`](../zetaphy-network/scripts/pq-approver.js) ([`src/pqapprover.js`](../zetaphy-network/src/pqapprover.js)) รันด้วย [`neuro-validator-host.sh`](../zetaphy-network/scripts/neuro-validator-host.sh) บน VM ของ Neuro validator |
| deploy และ proposal | [`scripts/pq-inbound-ism.js`](../zetaphy-network/scripts/pq-inbound-ism.js) |
| เทสต์ | `cd zetaphy-network && node --test test/pqapproval-ism.test.js` |

## ผู้อนุมัติอนุมัติอะไรบ้าง

มันอ่าน `Dispatch` ของ Mailbox ทุกอันจาก synthetic ของเราบน BSC และ Base ที่ส่งมา ZETAPHY โดยอ่านถึงแค่ block ที่ finalized
แล้ว (BSC) หรือย้อนหลังหัวเชน 10 block (Base) มันอนุมัติ message id **เฉพาะเมื่อ**ทุกข้อต่อไปนี้เป็นจริง:

1. ข้อความเป็น Hyperlane เวอร์ชัน 3 และมาจาก domain ของเส้นทางนั้น จาก **synthetic ของเรา**
2. ส่งไป domain ของ ZETAPHY (3659) และไปที่ **vault ของเส้นทางนั้น**
3. body ระบุ synthetic, เชนของมัน, ZETAPHY, vault และ origin token ของ vault (ZTPHY) ตรงกัน
4. synthetic ปล่อย event `Sent(nonce, sender, to, amount, messageId)` ในธุรกรรมเดียวกัน และ event ตรงกับ body
5. จำนวนไม่เกินเพดานปล่อยรายวันของเส้นทาง และไม่เป็นศูนย์
6. **Neuro:** ThreatRegistry ไม่ได้กักทั้งผู้ส่งและผู้รับ ข้อความที่ถูกกักไม่ได้ถูกปฏิเสธถาวร มันจะรอ ถูกตรวจใหม่ทุกรอบ
   และได้รับอนุมัติเมื่อยกเลิกการกักแล้ว

relayer ของ Hyperlane ส่งข้อความเหมือนเดิมทุกอย่าง ข้อความที่ยังไม่ได้รับอนุมัติจะไม่ผ่าน `verify` และ relayer จะลองใหม่ภายหลัง

## ข้อจำกัด (อ่านก่อนพึ่งมัน)

- **มีผู้อนุมัติคนเดียว (threshold 1) ถ้าผู้อนุมัติล่ม การปล่อยจาก BSC/Base เข้า ZETAPHY จะหยุด** แต่ไม่มีอะไรหาย:
  ข้อความรอ และ relayer ลองใหม่ systemd จะรีสตาร์ทบริการให้ และ governance เพิ่มผู้อนุมัติได้ (`setApprovers` ผ่าน timelock)
- **มุมมอง ZETAPHY ของมันมาจาก RPC ของ sentry** ส่วนมุมมอง BSC และ Base มาจาก RPC สาธารณะ ข้อจำกัดเดียวกับ Neuro validator
- **PQAndIsm คง ISM ปัจจุบันของ vault ไว้ตามเดิม** ถ้าจะเปลี่ยนครึ่งไหนภายหลัง ต้อง deploy PQAndIsm ตัวใหม่ และยื่น proposal
  48 ชั่วโมงใหม่
- **ถ้าขาเข้าค้างด้วยเหตุที่ผู้อนุมัติแก้ไม่ได้** guardian หยุด vault ได้ และ governance ชี้ vault กลับไปที่ ISM เดิมได้
  ISM เดิมนั้น `status` พิมพ์ให้ และเก็บไว้ใน `~/pq-inbound.json` ในชื่อ `classical`

## วิธีตั้งค่า

ขั้น 1 ถึง 3 ทำบน VM ของ Neuro validator ขั้น 4 ถึง 6 ทำบน Oracle Cloud Shell ใน `~/zetaphy/zetaphy-network` และการโหวตทำบน
validator

### 1. กุญแจของผู้อนุมัติ บน VM [เปลี่ยนการตั้งค่า]

```bash
curl -fsSL https://raw.githubusercontent.com/pospos191-alt/zetaphy/main/zetaphy-network/scripts/neuro-validator-host.sh -o h.sh && sudo bash h.sh update && sudo bash h.sh approver-key
```

คำสั่งนี้สร้าง `/etc/pq-approver/pq.seed` ครั้งเดียว ด้วยสิทธิ์ 0600 และ seed ไม่ออกจาก VM เลย มันพิมพ์ที่อยู่ `0x…` และ
`zetaphy1…` ของผู้อนุมัติ

### 2. เติมเงินและเปิดใช้ [เปลี่ยนเชน]

1. ส่ง 1 ZTPHY บน ZETAPHY ให้ผู้อนุมัติ พอเป็นค่าแก๊สได้หลายพันครั้ง
2. บน VM รัน `sudo bash h.sh approver-activate` คำสั่งนี้ส่งธุรกรรมมูลค่า 0 ถึงตัวเองหนึ่งครั้ง เพื่อนำกุญแจ ML-DSA-44
   ขึ้นเชน

### 3. deploy สัญญา [เปลี่ยนเชน]

บน Cloud Shell โดย deployer จ่ายค่าแก๊ส

```bash
node scripts/pq-inbound-ism.js plan --approver 0xAPPROVER
read -rs M; export M; node scripts/pq-inbound-ism.js deploy --approver 0xAPPROVER --send yes; unset M
```

`deploy` ปฏิเสธถ้าผู้อนุมัติไม่ใช่บัญชี ML-DSA แบบ native มันอ่านสัญญาทุกตัวกลับมาตรวจ แล้วเขียนที่อยู่ลง `~/pq-inbound.json`

### 4. เริ่มผู้อนุมัติ [เปลี่ยนการตั้งค่า]

บน VM ใช้ที่อยู่ PQApprovalIsm ที่ `deploy` พิมพ์ออกมา:

```bash
sudo bash h.sh approver-install 0xPQAPPROVALISM
sudo bash h.sh approver-status
```

ปล่อยให้มันรันไปจนการโหวตจบ มันอนุมัติทุกข้อความทันทีที่เข้ามา แต่ vault จะไม่สนการอนุมัติเหล่านั้นจนกว่าจะสลับ ISM

### 5. proposal และการโหวต [เปลี่ยนเชน]

```bash
node scripts/pq-inbound-ism.js proposal --out ../zetaphy-chain/proposals/pq-inbound-ism.json
```

จากนั้นบน validator: `bash ~/gov.sh propose-file <ไฟล์ หรือ URL raw ของ GitHub>` แล้ว `bash ~/gov.sh vote <id> yes`
เมื่อโหวตผ่าน timelock จะตั้งเวลาเรียก `setInterchainSecurityModule` ทั้งสองครั้งด้วยดีเลย์ 48 ชั่วโมง Key watch จะรายงานการตั้งเวลานี้
เป็น CRITICAL ("the ISM … changed") ซึ่งเป็นเรื่องปกติ

### 6. execute หลังจากนั้น 48 ชั่วโมง [เปลี่ยนเชน]

**ก่อน execute** ตรวจว่า `approver-status` แสดงการอนุมัติของการโอนล่าสุด และ `node scripts/pq-inbound-ism.js status`
แสดงทั้งสอง operation เป็น Ready แล้วจึงรัน:

```bash
read -rs M; export M; node scripts/pq-inbound-ism.js execute --send yes; unset M
node scripts/pq-inbound-ism.js status
```

`status` ควรขึ้นว่า `PQAndIsm: ECDSA AND ML-DSA` ทั้งสอง vault จากนั้นลองโอนจำนวนเล็กน้อยจาก BSC กลับ ZETAPHY และดูว่ามาถึง
