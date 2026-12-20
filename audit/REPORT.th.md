# รายงานตรวจสอบอัตโนมัติ ZETAPHY (สรุปภาษาไทย)

> ตรวจ commit `4f72a6290b72b24419378739e5956751343d8cca` ระดับ ละเอียด (deep, รายสัปดาห์) เมื่อ 2026-12-20T08:43:27Z
> รายงานนี้สร้างโดยเครื่องมือฟรีโอเพนซอร์สและสคริปต์ของเราเอง **ไม่ใช่การ audit อิสระ และใช้แทนการ audit โดยผู้เชี่ยวชาญภายนอกไม่ได้** รายละเอียดเต็มอยู่ใน [REPORT.md](REPORT.md)

## สรุปจำนวนสิ่งที่พบ

| ระดับ | ทั้งหมด | ยังเปิดอยู่ | เปิดอยู่และเป็นของใหม่ |
|---|---:|---:|---:|
| วิกฤต (Critical) | 0 | 0 | 0 |
| สูง (High) | 366 | 15 | 15 |
| กลาง (Medium) | 386 | 386 | - |
| ต่ำ (Low) | 2418 | 2418 | - |
| ข้อมูล (Info) | 846 | 846 | - |

- **ด่านตรวจ PR:** ไม่ผ่าน — มีสิ่งที่พบระดับสูง/วิกฤตใหม่ที่ยังไม่ได้ตัดสิน 15 รายการ
- **ชุดทดสอบ invariant / property:** ผ่าน null · ไม่ผ่าน null · ยังไม่ได้รัน null
- **คะแนน mutation testing:** 75.3%
- **สัญญาที่คอมไพล์:** 159 ตัว · artifacts ที่ commit ไว้ตรงกับซอร์ส 176 ตัว ไม่ตรง 0 ตัว

## รายการระดับสูง/วิกฤตที่ยังเปิดอยู่

(ตัดสินแล้ว 351 รายการ ในจำนวนนี้รอเจ้าของยืนยัน 0 รายการ — ดูเหตุผลใน REPORT.md / triage.yml)

- `zetaphy-chain:go.mod` — govulncheck/GO-2026-6974: GO-2026-6974 in go.opentelemetry.io/otel/trace@v1.45.0 (called: go.opentelemetry.io/otel/trace.AddEvent) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7040: GO-2026-7040 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7056: GO-2026-7056 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Close) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7057: GO-2026-7057 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7066: GO-2026-7066 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7068: GO-2026-7068 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7069: GO-2026-7069 in github.com/pion/dtls/v3@v3.1.4 (called: github.com/pion/dtls/v3.Write) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7037: GO-2026-7037 in stdlib@v1.26.11 (called: net/http/httputil.ServeHTTP) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7039: GO-2026-7039 in stdlib@v1.26.11 (called: mime/multipart.ReadForm) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7049: GO-2026-7049 in stdlib@v1.26.11 (called: net/http.CloseIdleConnections) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7051: GO-2026-7051 in stdlib@v1.26.11 (called: net/http/internal/httpcommon.EncodeHeaders) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-7052: GO-2026-7052 in stdlib@v1.26.11 (called: net/http/httputil.ServeHTTP) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-6975: GO-2026-6975 in go.opentelemetry.io/otel@v1.45.0 (called: go.opentelemetry.io/otel/propagation.Extract) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-5932: GO-2026-5932 in golang.org/x/crypto@v0.57.0 (called: golang.org/x/crypto/openpgp/armor.Encode) — สถานะ: **เปิดอยู่ (ใหม่)**
- `zetaphy-chain:go.mod` — govulncheck/GO-2026-4479: GO-2026-4479 in github.com/pion/dtls/v2@v2.2.12 (called: github.com/pion/dtls/v2/pkg/crypto/ccm.init) — สถานะ: **เปิดอยู่ (ใหม่)**

## วิธีอ่านและจัดการ

1. ดูรายการระดับสูง/วิกฤตก่อน อ่านโค้ดตรงบรรทัดที่ระบุ แล้วตัดสินว่าเป็นปัญหาจริงหรือไม่
2. ถ้าจริง: แก้โค้ดใน PR แยก แล้วเพิ่มใน `audit/triage.yml` เป็น `fixed` (เมื่อแก้แล้วเครื่องมือจะไม่พบอีก)
3. ถ้าไม่จริง: เพิ่มเป็น `false-positive` พร้อมเหตุผลที่ตรวจสอบได้ และชื่อผู้ตัดสิน (`decided_by`)
4. ถ้ายอมรับความเสี่ยง: `accepted-risk` พร้อมเหตุผล — ระบบไม่เคยใส่สถานะเหล่านี้เอง มีแต่คนเท่านั้นที่แก้ไฟล์นี้

## สิ่งที่รายงานนี้พิสูจน์ไม่ได้ (ณ 2026-12-20)

- ไม่พบปัญหา ≠ ปลอดภัย: เครื่องมือรู้จักแค่รูปแบบที่เคยเห็น พลาดบั๊กเชิงตรรกะธุรกิจได้ง่าย
- ไม่ได้จำลองการโจมตีเชิงเศรษฐศาสตร์ (flash loan, ปั่นราคา oracle, MEV, ยึด governance)
- SMTChecker พิสูจน์ได้เฉพาะที่รายงานว่าพิสูจน์แล้ว ภายในเวลาที่กำหนด
- fuzzing/invariant ทดสอบเฉพาะคุณสมบัติที่มีคนเขียนไว้ ชุดที่ยังไม่มีนับเป็น "ยังไม่ได้รัน" ไม่ใช่ "ผ่าน"
- ไม่ครอบคลุมการ deploy และการดูแลกุญแจ owner/admin, multisig, timelock ที่ใช้จริง
- **ก่อนใช้ mainnet กับเงินจริง ยังต้องมีการ audit อิสระโดยคน** (ดู SECURITY.md)

