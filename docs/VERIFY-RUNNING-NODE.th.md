# ตรวจว่า node ของ ZETAPHY รันโค้ดชุดไหน

*English: [VERIFY-RUNNING-NODE.md](VERIFY-RUNNING-NODE.md)*

คำถามจาก tracker สาธารณะ (2026-12-17): *"สคริปต์ติดตั้งยอมรับโปรแกรมที่ build มาแล้วด้วย จึงผูก node ที่รันอยู่กับโค้ดที่เผยแพร่ไม่ได้"*
หน้านี้อธิบายว่าตอนนี้ผูกกันอย่างไร และผูกได้ถึงแค่ไหน

## ห่วงโซ่การผูก

| # | สิ่งที่ผูก | ใครตรวจได้ | อย่างไร |
|---|---|---|---|
| 1 | ซอร์สเปิดเผย: `zetaphy-chain/setup-node.sh` ตรึง Cosmos EVM (tag และ commit) และใส่การแก้ทุกอย่างของ ZETAPHY | ทุกคน | อ่านไฟล์ที่ commit ของ release |
| 2 | binary ของ release คือสิ่งที่ซอร์สนั้น build ได้พอดี | ทุกคนที่มี Ubuntu 24.04 | `reproduce-release.sh` (ด้านล่าง); workflow ของ release build ทุก binary สองครั้ง จาก clone ใหม่ในโฟลเดอร์ต่างกัน และไม่เซ็นอะไรเลยถ้าสองครั้งไม่ตรงกันทุกไบต์ |
| 3 | release สร้างโดย workflow ของ repo นี้บน `main` ไม่ได้อัปโหลดด้วยมือ | ทุกคน | Sigstore build provenance: `verify-release.sh` หรือ `gh attestation verify` |
| 4 | node ติดตั้งได้เฉพาะ binary ของ release นั้น | ผู้ดูแล node; เขียนไว้ในโค้ด | `setup-node.sh` ปฏิเสธ `ZETAPHYD_BIN` ที่ไม่ได้อยู่คู่กับ `SHA256SUMS` (ที่มีชื่อมัน) และ `RELEASE.json` (ที่ระบุ `setup-node.sh` ตัวนี้) ของ release ของมัน `join-validator.sh` ไม่ติดตั้ง prebuilt ที่ไม่มีลายเซ็นอีกแล้ว: ถ้าไม่มี release ที่เซ็นแล้ว node จะ compile จากซอร์สเอง |
| 5 | node ที่รันอยู่บอกว่าตัวเองเป็น release ไหน | ทุกคน | version ใน `node_info` สาธารณะเป็น `<upstream>-zetaphy.<12 hex>` คือ release `zetaphyd-<12 hex>` และ `check-running-node.sh` ผูกกับ release และซอร์ส |
| 6 | ไบต์ที่รันอยู่จริงคือ binary ของ release นั้น | ผู้ดูแล node แล้วเผยแพร่ผล | `sudo bash zetaphy-chain/check-running-node.sh --local`: SHA-256 ของ `/proc/<pid>/exe` ต้องอยู่ใน `SHA256SUMS` ของ release |

## คำสั่ง

จากที่ไหนก็ได้:

```bash
git clone https://github.com/pospos191-alt/zetaphy && cd zetaphy
bash zetaphy-chain/check-running-node.sh                       # node สาธารณะของ mainnet (rpc.sawasdeecoin.com)
bash zetaphy-chain/check-running-node.sh --rest https://<node อื่น>/rest
```

build release ใหม่เอง (Ubuntu 24.04 สถาปัตยกรรมเดียวกัน ใช้เวลา 15 ถึง 60 นาที RAM 2 GB):

```bash
R=zetaphyd-<12 hex>                                            # release ที่ node บอก
curl -fsSLO https://github.com/pospos191-alt/zetaphy/releases/download/$R/zetaphyd-linux-amd64
git checkout "$(curl -fsSL https://github.com/pospos191-alt/zetaphy/releases/download/$R/RELEASE.json | jq -r .commit)"
bash zetaphy-chain/reproduce-release.sh --setup zetaphy-chain/setup-node.sh --expect zetaphyd-linux-amd64
```

สคริปต์ build โดยใช้ Go module cache ที่ `/tmp/zetaphyd-release-gomod` เหมือน release build: wasmvm เขียน path เต็มนี้ลงใน binary
(rpath) ถ้าใช้ path อื่น ไบต์จะไม่ตรงกัน

บน node โดยผู้ดูแล:

```bash
sudo bash zetaphy-chain/check-running-node.sh --local
```

## สิ่งที่พิสูจน์ได้ และพิสูจน์ไม่ได้

- ข้อ 1 ถึง 3 ทุกคนตรวจได้โดยไม่ต้องเชื่อโปรเจกต์: ซอร์สเปิดเผย build ซ้ำได้ผลเดิม และลายเซ็นมาจาก OIDC ของ GitHub
  ไม่ใช่กุญแจที่โปรเจกต์ถือ
- ข้อ 5 คือสิ่งที่ node **บอกเอง** ผู้ดูแลที่ไม่สุจริตอาจ build binary อื่นให้มี version เหมือนกันได้ ข้อ 6 คือผลวัดของผู้ดูแลเอง
  แล้วเผยแพร่ ทั้งสองข้อไม่ใช่หลักฐานจากภายนอก และน่าเชื่อได้เท่ากับความสุจริตของผู้ดูแล
- สิ่งที่ทำให้แน่นจริงคือมีคนรัน node มากขึ้น: ใครก็ตามที่รัน node จาก release แล้วยังตามฉันทามติกับ validator ได้
  แสดงว่าบล็อกของ validator เป็นไปตามกฎของโค้ดนั้น ตอนนี้ ZETAPHY ยังมี **validator รายเดียว**
- ส่วน cgo ของการ build (libwasmvm ของ CosmWasm ที่ลิงก์เข้าไป) ถ้าใช้ C compiler ตัวอื่นอาจได้ไบต์ต่างกัน ให้ build ซ้ำบน
  Ubuntu 24.04 เหมือนเครื่องที่ใช้ทำ release
- สถานะ (2026-12-17): ไฟล์ chain-registry บันทึกว่า mainnet ใช้ release `zetaphyd-d9844796c709` (หน้านี้ยังไม่ได้ตรวจซ้ำบน node) ซึ่ง build ก่อนที่ release จะใส่ชื่อตัวเองใน version
  ข้อ 5 จึงยังไม่แสดงอะไร จะแสดงเมื่อ validator ติดตั้ง release แรกที่ build ด้วยการแก้นี้ (อัปเดต binary ตามปกติ
  ไม่ใช่ chain upgrade และไม่เปลี่ยนฉันทามติ)
- นี่ไม่ใช่การ audit

## ไฟล์

`zetaphy-chain/reproduce-release.sh`, `zetaphy-chain/check-running-node.sh`, `zetaphy-chain/setup-node.sh` (ขั้นที่ 4:
การตรวจ prebuilt และ version), `zetaphy-chain/join-validator.sh` (ไม่มี prebuilt ที่ไม่มีลายเซ็น),
`.github/workflows/release-zetaphyd.yml` (job build, reproduce, sign, release) เทสต์:
`zetaphy-chain/test-prebuilt-gate.sh`, `zetaphy-chain/test-check-running-node.sh` (ใน `security.yml`)
