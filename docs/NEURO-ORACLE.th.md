# Neuro Oracle: ผลตัดสินเหรียญหลอกลวงของ ZETAPHY ใช้ได้ในสัญญาบน BNB Chain และ Base

*[English](NEURO-ORACLE.md) · ไทย*

**คืออะไร** สัญญาบน BNB Chain และบน Base ที่ DEX, launchpad, vault, router หรือกระเป๋าเรียกถามได้ว่า "เครือข่าย Neuro
ของ ZETAPHY ตัดสินว่าเหรียญนี้อันตรายไหม" คำตอบมาจาก ThreatRegistry บน ZETAPHY ส่งผ่าน Hyperlane และตรวจโดย validator
ของ ZETAPHY ผู้ใช้ไม่ต้องย้ายมา ZETAPHY เชนที่เขาใช้อยู่เป็นฝ่ายมาถาม ZETAPHY เอง

**ต่างจาก API ตรวจเหรียญอย่างไร** GoPlus, Token Sniffer และบริการแบบเดียวกันตอบจากเซิร์ฟเวอร์ของบริษัทเดียว
ตรวจคำตอบซ้ำไม่ได้ และสัญญาอ่านคำตอบนั้นไม่ได้ ส่วนของเรา:
- การตัดสินจะเกิดขึ้นเมื่อ runner ของ Neuro เห็นตรงกันในข้อเท็จจริงของโค้ดที่ทำซ้ำได้ ใครรันตรวจเองก็ได้ผลเดียวกัน
- ผลตัดสินและเหตุผลอยู่บนเชน สัญญาจึงปฏิเสธเหรียญได้ในธุรกรรมเดียวกัน
- ถ้าตัดสินผิด มีช่วงพักก่อนบังคับใช้ และยื่นอุทธรณ์ให้ล้างได้

## สถานะ (11 ธ.ค. 2026)

| ส่วน | อยู่ที่ | สถานะ |
|---|---|---|
| NeuroOracleSender | ZETAPHY `0xbf783121F375a27bB724f7D69CA2e58b14204f7A` | deploy แล้ว 29 พ.ย. 2026 governance คือ timelock ของ ZETAPHY ตั้งตัวรับผ่านข้อเสนอ #13 (**กำลังโหวต** แล้วรอ 48 ชม.) |
| NeuroOracle (ตัวรับ) | BNB Chain, Base | **deploy แล้ว 11 ธ.ค. 2026** ที่ `0x8BFDe682B89e8BD085A896Eeb8E1bdA7341a74ea` ทั้งสองเชน (BNB tx `0x863e6af8…62b4`, Base tx `0xa282ac90…efcef`) `verify` ผ่านทั้งคู่ ยังไม่รับข้อมูลจนกว่า #13 จะ execute |
| เครื่องมือ deploy mainnet | `zetaphy-network/scripts/neuro-oracle-mainnet.js` | ใช้ deploy เมื่อ 11 ธ.ค. 2026 บันทึกอยู่ใน `zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json` |
| ชุดสำหรับนักพัฒนา | `zetaphy-sdk/contracts/INeuroOracle.sol`, `NeuroGuarded.sol` | ใหม่ ผ่านเทสต์ |

ข้อจำกัดที่ต้องบอกตรงๆ:
- ตอนนี้ ZETAPHY มี **validator ตัวเดียว** และ **ยังไม่มี audit จากภายนอก** ผู้ใช้ที่จริงจังจะรอให้มี validator มากขึ้นและผ่าน audit ก่อน
- ความแม่นยำของ Neuro กับข้อมูลจริงจะวัดครั้งแรกวันที่ 14 ธ.ค. 2026 (`docs/NEURO-NEXT.th.md`) ก่อนหน้านั้นตัวเลขทั้งหมดมาจากข้อมูลจำลอง
- ตัวรับมีเฉพาะข้อมูลที่มีคนส่งมาแล้ว ใครก็เรียก `push(domain, keys)` บนตัวส่งได้ โดยจ่ายค่าธรรมเนียม Hyperlane เอง

## ตัวรับแต่ละตัวป้องกันอย่างไร

`handle()` รับข้อความเฉพาะเมื่อ:
- มาจาก Hyperlane Mailbox ทางการของเชนนั้น
- มาจาก ZETAPHY (domain 3659) และจากตัวส่งข้างบนเท่านั้น
- ผ่านการตรวจของ ISM ของ validator ZETAPHY แล้ว ซึ่งเป็นชุดเดียวกับที่คุมเส้นทาง Saphan ZTPHY บนเชนนั้นอยู่แล้ว

การป้องกันอื่น:
- **ตัวส่งเติมข้อมูลเองไม่ได้** ส่งได้เฉพาะสิ่งที่ ThreatRegistry มีอยู่ ณ ตอนที่ถูกเรียก
- **ข้อความเก่าย้อนผลตัดสินกลับไม่ได้** แต่ละรายการเก็บรอบล่าสุดไว้ ข้อความเก่าหรือที่ส่งซ้ำจึงไม่เปลี่ยนอะไร
- **governance:** timelock ของเส้นทางนั้น
- **guardian:** multisig ของเส้นทาง ทำได้แค่หยุดตัวรับชั่วคราว ระหว่างหยุด ทุกการถามจะได้คำตอบว่า "ไม่ถูกตัดสิน"
  ผู้ใช้สัญญาเลือกเองว่าจะปล่อยผ่านหรือปฏิเสธในช่วงนั้น

## สำหรับนักพัฒนา (Solidity)

```solidity
import "zetaphy-sdk/contracts/NeuroGuarded.sol";

contract MyLaunchpad is NeuroGuarded {
    constructor(INeuroOracle oracle) NeuroGuarded(oracle, false) {} // false: ปล่อยผ่านระหว่างที่ตัวรับถูกหยุด
    function list(address token) external neuroSafe(token) { /* ... */ }
}
```

- `neuroSafe(token)` จะ revert ด้วย `NeuroFlagged(token, reason)` เฉพาะผลตัดสินที่ **บังคับใช้แล้ว**
- ผลตัดสินใหม่ที่ยังอยู่ในช่วงพักจะไม่ทำให้ revert ให้แสดงเตือนในหน้าเว็บด้วย `neuroStatus(token)`
- รหัสเหตุผล:
  1. ขายไม่ได้ในการจำลอง
  2. mint ได้ไม่จำกัด
  3. เจ้าของบล็อกการโอนได้
  4. เจ้าของย้ายเงินของผู้ถือได้
  5. ชื่อซ้ำกับเหรียญที่รู้จัก
  6. ดึงเหรียญที่อนุมัติไว้
  7. อื่นๆ
- ตัวรับยังตอบ `isAddressFlagged(chainId, who)`, `isCodeFlagged(codeHash)` และ `isCertified(chainId, target)` (ใบรับรอง audit ของ ZETAPHY) ได้ด้วย

## ขั้นตอนเปิดใช้จริง (เจ้าของทำตามลำดับ)

รันจาก `zetaphy-network/` ด้วยไฟล์คีย์ของ deployer แบบเดียวกับตอนทำเส้นทาง Saphan ทุกขั้นที่แตะเชนจะเป็นการทดลองแบบไม่ส่งจริง
ถ้าไม่ใส่ `--send yes`

1. [อ่าน] ดูแผน: `node scripts/neuro-oracle-mainnet.js plan`
2. [อ่าน] ทดลองแบบไม่ส่งจริง: `node scripts/neuro-oracle-mainnet.js deploy --route bsc` แล้วทำซ้ำด้วย `--route base`
3. [เปลี่ยนเชน] deploy ตัวรับ (ประมาณ 2 ล้าน gas ต่อเชน ที่ 0.1 gwei บน BSC คือ 0.0002 BNB):
   `KEYFILE=… node scripts/neuro-oracle-mainnet.js deploy --route bsc --send yes` แล้วทำซ้ำด้วย `--route base`
   จากนั้น commit ไฟล์ `zetaphy-chain/hyperlane/mainnet/saphan-mainnet-state.json`
4. [อ่าน] อ่านค่ากลับมาตรวจ: `node scripts/neuro-oracle-mainnet.js verify --route bsc` (และ `base`) ต้องได้ `ok: true` ทั้งคู่
5. [เปลี่ยนไฟล์] เขียนข้อเสนอ:
   `node scripts/neuro-oracle-mainnet.js proposal > ../zetaphy-chain/proposals/neuro-oracle.json`
   ข้อเสนอนี้ไม่เพิ่มผู้ลงนามใหม่และไม่ย้ายเงิน timelock ของ ZETAPHY แค่ตั้งเวลาเรียก `setReceiver` เชนละครั้ง
6. [เปลี่ยนเชน] validator ยื่นข้อเสนอและโหวต บัญชีถูก quantum-lock แล้ว จึงใช้ ML-DSA controller:
   `node cli.js pq native propose <file> --as <operator>` และ `pq native vote <id> yes --as <operator>` เมื่อผ่านและพ้นช่วงรอ 48 ชม.
   ใครก็ส่ง calldata ที่พิมพ์ออกมาเพื่อ execute ได้
7. [เปลี่ยนการตั้งค่า] relayer: `node scripts/saphan-mainnet.js relayer-env` จะมีรายการ sender → เชน ใน whitelist แล้ว
   ให้รีสตาร์ท relayer ด้วยค่า `HYP_WHITELIST` ใหม่
8. ส่งข้อมูลครั้งแรก: เรียก `push(56, keys)` และ `push(8453, keys)` บนตัวส่ง โดยใช้รายการที่ถูกตัดสินอยู่ตอนนี้
   (`snapshot(0, n)` แสดงรายการให้)

---
แผนนี้ไม่แตะ `ml/onchain/zk/**`, `ml/onchain/model*.json` และ `contracts/NeuroScoreVerifier.sol`
