# รายงานตรวจสอบอัตโนมัติ ZETAPHY (สรุปภาษาไทย)

> ตรวจ commit `f9ed4583bc60a63f9b2c84d146e307e18a577614` ระดับ ละเอียด (deep, รายสัปดาห์) เมื่อ 2026-11-29T10:56:53Z
> รายงานนี้สร้างโดยเครื่องมือฟรีโอเพนซอร์สและสคริปต์ของเราเอง **ไม่ใช่การ audit อิสระ และใช้แทนการ audit โดยผู้เชี่ยวชาญภายนอกไม่ได้** รายละเอียดเต็มอยู่ใน [REPORT.md](REPORT.md)

## สรุปจำนวนสิ่งที่พบ

| ระดับ | ทั้งหมด | ยังเปิดอยู่ | เปิดอยู่และเป็นของใหม่ |
|---|---:|---:|---:|
| วิกฤต (Critical) | 0 | 0 | 0 |
| สูง (High) | 348 | 5 | 5 |
| กลาง (Medium) | 360 | 360 | - |
| ต่ำ (Low) | 2325 | 2325 | - |
| ข้อมูล (Info) | 796 | 796 | - |

- **ด่านตรวจ PR:** ไม่ผ่าน — มีสิ่งที่พบระดับสูง/วิกฤตใหม่ที่ยังไม่ได้ตัดสิน 5 รายการ
- **ชุดทดสอบ invariant / property:** ผ่าน null · ไม่ผ่าน null · ยังไม่ได้รัน null
- **คะแนน mutation testing:** 75.3%
- **สัญญาที่คอมไพล์:** 151 ตัว · artifacts ที่ commit ไว้ตรงกับซอร์ส 167 ตัว ไม่ตรง 0 ตัว

## รายการระดับสูง/วิกฤตที่ยังเปิดอยู่

(ตัดสินแล้ว 343 รายการ ในจำนวนนี้รอเจ้าของยืนยัน 0 รายการ — ดูเหตุผลใน REPORT.md / triage.yml)

- `zetaphy-chain:go.mod` — govulncheck/GO-2026-6278: GO-2026-6278 in github.com/gorilla/websocket@v1.5.3 (called: github.com/gorilla/websocket.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-6974: GO-2026-6974 in go.opentelemetry.io/otel/trace@v1.45.0 (called: go.opentelemetry.io/otel/trace.AddEvent) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-4479: GO-2026-4479 in github.com/pion/dtls/v2@v2.2.12 (called: github.com/pion/dtls/v2/internal/ciphersuite.NewTLSEcdheEcdsaWithAes128Ccm8) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-6975: GO-2026-6975 in go.opentelemetry.io/otel@v1.45.0 (called: go.opentelemetry.io/otel/baggage.Parse) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-5932: GO-2026-5932 in golang.org/x/crypto@v0.57.0 (called: golang.org/x/crypto/openpgp/armor.Encode) — สถานะ: **เปิดอยู่ (ใหม่)**

## วิธีอ่านและจัดการ

1. ดูรายการระดับสูง/วิกฤตก่อน อ่านโค้ดตรงบรรทัดที่ระบุ แล้วตัดสินว่าเป็นปัญหาจริงหรือไม่
2. ถ้าจริง: แก้โค้ดใน PR แยก แล้วเพิ่มใน `audit/triage.yml` เป็น `fixed` (เมื่อแก้แล้วเครื่องมือจะไม่พบอีก)
3. ถ้าไม่จริง: เพิ่มเป็น `false-positive` พร้อมเหตุผลที่ตรวจสอบได้ และชื่อผู้ตัดสิน (`decided_by`)
4. ถ้ายอมรับความเสี่ยง: `accepted-risk` พร้อมเหตุผล — ระบบไม่เคยใส่สถานะเหล่านี้เอง มีแต่คนเท่านั้นที่แก้ไฟล์นี้

## สิ่งที่รายงานนี้พิสูจน์ไม่ได้ (ณ 2026-11-29)

- ไม่พบปัญหา ≠ ปลอดภัย: เครื่องมือรู้จักแค่รูปแบบที่เคยเห็น พลาดบั๊กเชิงตรรกะธุรกิจได้ง่าย
- ไม่ได้จำลองการโจมตีเชิงเศรษฐศาสตร์ (flash loan, ปั่นราคา oracle, MEV, ยึด governance)
- SMTChecker พิสูจน์ได้เฉพาะที่รายงานว่าพิสูจน์แล้ว ภายในเวลาที่กำหนด
- fuzzing/invariant ทดสอบเฉพาะคุณสมบัติที่มีคนเขียนไว้ ชุดที่ยังไม่มีนับเป็น "ยังไม่ได้รัน" ไม่ใช่ "ผ่าน"
- ไม่ครอบคลุมการ deploy และการดูแลกุญแจ owner/admin, multisig, timelock ที่ใช้จริง
- **ก่อนใช้ mainnet กับเงินจริง ยังต้องมีการ audit อิสระโดยคน** (ดู SECURITY.md)

