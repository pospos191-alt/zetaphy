# ความลับ: สิ่งที่ห้ามอยู่ใน repository นี้

*English: [SECRETS.md](SECRETS.md)*

repo นี้เป็น public โค้ดเปิดไว้ให้ทุกคนอ่านและตรวจสอบได้ **แต่กุญแจ seed รหัสผ่าน และ token ห้ามเข้ามาเด็ดขาด**

## มีอะไรป้องกันอยู่

| ชั้น | ทำอะไร |
|---|---|
| `.gitignore` | ไม่รับไฟล์ `.env*`, `*.key`, `*.seed`, `keystore*.json`, `*.pem` ที่เป็นกุญแจส่วนตัว, `id_rsa*` / `id_ed25519*`, `*.p12` / `*.pfx` |
| **ตัวสแกนความลับใน CI** | งาน `secret scan (keys, seeds, tokens)` ใน `.github/workflows/security.yml` รันทุก push และทุก PR เจอสิ่งที่ดูเหมือนความลับจะล้มทันที โค้ดอยู่ที่ `.github/scripts/secret-scan.mjs` ฟรี และไม่ต้องใช้เน็ต |
| เช็กเองก่อน commit | `node .github/scripts/secret-scan.mjs --staged` |

ตัวสแกนหาสิ่งเหล่านี้:
- กุญแจ PEM และ keystore ที่เข้ารหัสไว้
- seed phrase แบบ BIP-39 ยาว 12 หรือ 24 คำ
- กุญแจ hex 32 ไบต์ที่ตั้งชื่อตัวแปรว่า `PRIVATE_KEY`, `secret` หรือ `seed`
- รหัสผ่านและ API key ในโค้ด
- รหัสผ่านที่อยู่ใน URL
- token ของ GitHub, AWS, Google, Slack, Discord, Telegram, OpenAI, Anthropic และ Stripe
- ชื่อไฟล์ที่ดูเป็นไฟล์กุญแจ

กุญแจสาธารณะสำหรับทดสอบ (Hardhat / Anvil) และ mnemonic `test … junk` ได้รับยกเว้น ส่วนชุดทดสอบสาธารณะที่ตรวจแล้วจะอยู่ใน `.github/secret-scan-allow.txt` โดยเก็บเป็น hash เท่านั้น

## ถ้าตัวสแกนเจอความลับจริง

1. **เปลี่ยนกุญแจก่อน**: สร้างกุญแจใหม่ ย้ายเงิน หรือยกเลิก token เพราะความลับนั้นอยู่ในประวัติ git แล้ว และอาจมีคนคัดลอกไปแล้ว การลบบรรทัดนั้นทิ้งแก้ไม่ได้
2. จากนั้นค่อยลบออกจากไฟล์
3. ห้ามใส่ความลับจริงลงในรายการยกเว้นเด็ดขาด

## ความลับเก็บไว้ที่ไหน

| ความลับ | เก็บที่ |
|---|---|
| keystore ของ deployer | `~/ztphy-deployer/keystore.json` ใน Cloud Shell รหัสผ่านพิมพ์ด้วย `read -rs M` |
| กุญแจ validator | อยู่บนเครื่อง validator เท่านั้น เก็บด้วย file keyring |
| seed ของ vault โอนออฟไลน์ (ML-DSA) | `~/.zetaphy/offline-vault.seed` และถูกเข้ารหัสถ้าตั้ง `ZETAPHY_PASSPHRASE` ไว้ |
| token ที่ CI ใช้ | GitHub repository secrets ไม่ใส่ในไฟล์ workflow |

ตรวจแล้วเมื่อ 2026-12-10:
- ไฟล์ทั้งหมด 6,221 ไฟล์สะอาด
- ประวัติ git ทั้งหมดไม่มีกุญแจ PEM และไม่มี token ของ GitHub, AWS, Google, Slack, Anthropic หรือ Telegram ที่เจอมีแต่ข้อความทดสอบที่เห็นชัดว่าเป็นของปลอม
