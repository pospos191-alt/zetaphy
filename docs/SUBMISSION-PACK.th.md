# ชุดยื่นรายชื่อ ZETAPHY: ทุกไดเรกทอรี รายการ รีจิสทรี และสโตร์

[English](SUBMISSION-PACK.md) | **ภาษาไทย**

จัดทำวันที่ 2026-12-08 ชุดนี้มีเฉพาะการยื่นรายชื่อ ได้แก่ awesome-list, รีจิสทรี, ไดเรกทอรี, แอปสโตร์ และหน้าระบบนิเวศ
ไม่มีการโพสต์โซเชียล ไม่มีโพสต์ในฟอรัม และไม่พูดถึงราคา ห้ามเขียนว่า ZTPHY เป็นการลงทุน
ข้อมูลพื้นฐานและโลโก้อยู่ใน [SUBMISSIONS.th.md](SUBMISSIONS.th.md) ไฟล์สำหรับรีจิสทรีกระเป๋าเงินอยู่ใน
[zetaphy-chain/listings/](../zetaphy-chain/listings/README.th.md)

**ตรวจอย่างไร** รายการบน GitHub ทุกรายการอ่านจาก README และ CONTRIBUTING ของรายการนั้นเองเมื่อ 2026-12-08
"คอมมิตล่าสุด" คือรายการใหม่สุดใน commit feed ของ repo ในวันนั้น
เว็บนอก GitHub (Glama, Smithery, mcp.so, PulseMCP, mcpservers.org, DappRadar และสโตร์ต่าง ๆ) เปิดจากเครื่องที่ใช้ทำไม่ได้
ข้อมูลของแถวเหล่านี้มาจากผลค้นหาหรือจาก repo GitHub ของบริการนั้น และแถวไหนที่ไม่ได้เห็นฟอร์มจริงจะเขียนว่า **ยังไม่ได้ยืนยัน**

**ข้อเท็จจริงสองข้อที่ชี้ผลหลายแถว**

- repo มี **0 ดาว** บน GitHub (2026-12-08) รายการที่กำหนดจำนวนดาวขั้นต่ำ (50, 100 หรือ 220) จึงเป็น "ยังไม่เข้าเกณฑ์"
- ไลเซนส์คือ **BUSL-1.1** ซึ่งเปิดซอร์สให้อ่านได้ และจะเปลี่ยนเป็น GPL-2.0-or-later ในวันที่ 2030-10-24
  วันนี้จึงยังไม่ใช่โอเพนซอร์สตามนิยามของ OSI รายการที่บังคับ "โอเพนซอร์ส" จึงเป็น "ไม่เข้าเกณฑ์" จนถึงวันนั้น

**ประโยคความเสี่ยง** คำอธิบายยาวและเนื้อหา PR ทุกอันต้องมีประโยคนี้ ใช้ภาษาอังกฤษตามต้นฉบับ:

> ZETAPHY mainnet currently runs on a single validator operated by the ZETAPHY project, and its code has not yet
> completed an independent external audit. Until more independent validators join and the audit is published, the
> project can halt or change the chain. Use it only with amounts you can afford to lose.

รายการแบบบรรทัดเดียวไม่มีที่ให้ใส่ย่อหน้านี้ จึงต้องซื่อตรงด้วยวิธีอื่น คือห้ามใช้คำว่า "secure", "audited" หรือ "decentralized"
และบรรทัดที่เอ่ยถึงเชนต้องเขียนว่า "single project-run validator, not audited"

**คำบอกสถานะ** **เสร็จแล้ว** · **เปิดอยู่** (ยื่นแล้ว รอผล) · **ต้องทำ** (เข้าเกณฑ์แล้ว) · **ยังไม่เข้าเกณฑ์** (มีเหตุผลกำกับ) ·
**ไม่เคลื่อนไหว** (คอมมิตล่าสุดเกินราว 12 เดือน) · **เก็บถาวรแล้ว** · **ไม่รับ** (ปลายทางไม่รับรายการแบบนี้) ·
**ยังไม่ได้ยืนยัน** (ยังไม่เห็นหน้ายื่นจริง)

อีเมลติดต่อสำหรับทุกฟอร์ม: `zetaphy.chain@sawasdeecoin.com` โลโก้: https://app.sawasdeecoin.com/zetaphy-256.png

---

## 1. ความสามารถ (สิ่งที่ยื่นได้ และสถานะตามจริง)

| # | ความสามารถ | ทำอะไร | สถานะตามจริง (2026-12-08) | ลิงก์ |
|---|---|---|---|---|
| K1 | ZETAPHY mainnet (L1) | เชน EVM บน Cosmos SDK + cosmos/evm + CometBFT, EVM id 3659, Cosmos id `zetaphy_3659-1`, เหรียญ ZTPHY | ทำงานตั้งแต่ 2026-11-13 **มี validator เดียว ดำเนินการโดยโปรเจกต์ และยังไม่ผ่านการตรวจสอบภายนอก** | https://explorer.sawasdeecoin.com/?network=mainnet |
| K2 | บัญชีหลังควอนตัม | บัญชีที่ควบคุมด้วยคีย์ ML-DSA-44 (FIPS 204) และบัญชีที่ล็อกควอนตัม | ใช้งานได้ คะแนนความพร้อมด้านควอนตัม **55/100** ตามบัญชีรายการของโปรเจกต์เอง | [QUANTUM-READINESS.th.md](QUANTUM-READINESS.th.md) |
| K3 | การโหวตของ validator แบบ PQ | ทุกการโหวตบล็อกมีลายเซ็น ML-DSA-44 คู่กับ ed25519 และ operator ของ validator ถูกล็อกควอนตัมแล้ว | ใช้งานได้ (แบบ hybrid) คีย์ consensus ของ CometBFT ยังเป็นแบบดั้งเดิม | [QUANTUM-READINESS.th.md](QUANTUM-READINESS.th.md) |
| K4 | ผู้อนุมัติสะพานแบบ PQ | vault ของสะพานต้องผ่าน ECDSA **และ** ผู้อนุมัติ ML-DSA (`PQAndIsm`) | **เปิดใช้แล้วกับ vault ทั้งสองตัวบน mainnet** ตั้งแต่ execute ข้อเสนอ #12 (12 ธ.ค. 2026) มีผู้อนุมัติคนเดียว (threshold 1) ยังไม่มี audit จากภายนอก | [SAPHAN-PQ-INBOUND.th.md](SAPHAN-PQ-INBOUND.th.md) |
| K5 | สะพาน Saphan (ZTPHY บน BNB Smart Chain และ Base) | ล็อก ZTPHY ใน vault แยกต่อเชนบน ZETAPHY แบบ 1:1 มีเพดานรายวัน เวลารอ timelock 48 ชม. และผู้พิทักษ์ 2 ใน 3 หยุดได้ | ข้อเสนอ #2 และ #3 เปิด vault แล้ว สัญญาอ่านค่า `paused=false` **ทำงานบนเชนแล้ว หน้าเว็บกำลังตามมา** สัญญาสะพานยังไม่ผ่านการตรวจสอบภายนอก | https://app.sawasdeecoin.com/about/ |
| K6 | ตัวตรวจโทเคน Neuro | บอกว่าสัญญาของโทเคนอนุญาตอะไร (mint, blacklist, ค่าธรรมเนียม, หยุดการซื้อขาย ฯลฯ) ก่อนซื้อ ครอบคลุม Ethereum, BNB Chain, Base และ Arbitrum | ใช้งานได้ ฟรี ความแม่นยำบนสัญญาจริง **กำลังวัดอยู่** มีชุดทดสอบสัญญาจริงแล้ว และตัวเลขจะขึ้นหลังรอบฝึกประจำสัปดาห์ กฎเตือนผิดกับสัญญาปลอดภัย 22.8% | https://neuro.sawasdeecoin.com/web/ · https://app.sawasdeecoin.com/neuro-accuracy.html |
| K7 | รายงานสาธารณะและฟีดของ Neuro | รายงาน JSON แบบ static อัปเดตทุก 6 ชม. และฟีด RSS | ใช้งานได้ | https://neuro.sawasdeecoin.com/reports/ · https://neuro.sawasdeecoin.com/reports/feed.xml |
| K8 | ThreatRegistry (บนเชน) | ธงเตือนพร้อมเหตุผลบน ZETAPHY mainnet ที่กระเป๋าเงินและสัญญาอ่านได้ กระเป๋า ZETAPHY ตรวจก่อนเซ็น | ใช้งานได้ `0xaACfc7Cf7148b7AE530c2Ab891D4220E648A2139` | [DIRECTORIES.th.md](../zetaphy-chain/listings/DIRECTORIES.th.md) |
| K9 | NeuroJobs (ตรวจบนเชน) | สั่งตรวจใหม่โดยจ่ายค่าธรรมเนียมเป็น ZTPHY ผู้รันอิสระเป็นผู้ตรวจ และปิดงานเมื่อ 2 ใน 3 เห็นตรงกัน | ใช้งานได้ `0x5044309622064d21c5D7Ac681f7a4489ca4Ce4fB` | https://app.sawasdeecoin.com/ai.html |
| K10 | MCP server `@zetaphy/mcp` | 6 เครื่องมืออ่านอย่างเดียวสำหรับ AI agent (รายงานโทเคน, ธงเตือน, สั่งตรวจ, สถานะงาน, ผลตรวจล่าสุด, ข้อมูล SWD) แบบ stdio ไม่ต้องใช้คีย์ | **เผยแพร่แล้ว** บน npm และ MCP Registry ทางการ (`io.github.pospos191-alt/zetaphy-neuro` v0.2.0) | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp |
| K11 | SDK `@zetaphy/sdk` | `isFlagged`, `badge`, `fee`, `requestCheck` สำหรับแอป ไม่มี dependency ใช้ได้ทั้งเบราว์เซอร์และ Node 18+ | **เผยแพร่แล้ว** บน npm | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-sdk |
| K12 | Neuro Guard (ส่วนขยายเบราว์เซอร์) | แสดงการ์ดผลของ Neuro บน DEX Screener, GeckoTerminal, PancakeSwap, Uniswap, Etherscan, BscScan, BaseScan และ Arbiscan ไม่ขอสิทธิ์ API และไม่เก็บข้อมูล | สร้างเสร็จแล้ว (MV3 ใช้ได้กับ Chrome และ Firefox) **ยังไม่อยู่ในสโตร์ใด** | https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-extension |
| K13 | Bug bounty | มีขอบเขต ระดับความรุนแรง และ safe harbor เขียนไว้ สัญญา ZetaphyBounty บนเชนถือ 1,000 ZTPHY คณะกรรมการ 2 ใน 3 เป็นผู้จ่ายหลังรอ 48 ชม. | ใช้งานได้ แต่ยอดเป้าหมายเป็น USD **ยังไม่มีเงินจริง** ข้อเสนอ #5 เปิด bug bounty บนเชนแล้ว ช่องรับรายงานคือ GitHub private vulnerability reporting | [BUG_BOUNTY.th.md](BUG_BOUNTY.th.md) · [SECURITY.md](../SECURITY.md) |
| K14 | งานที่มีประโยชน์ และการฝึกแบบ federated | รอบ useful work และ federated learning บนเชน (สัญญา `usefulWork`, `federatedRounds`) | ข้อเสนอ #5 เปิดแล้ว **ทำงานบนเชนแล้ว หน้าเว็บกำลังตามมา** | contracts.json |
| K15 | สร้างแอปบน ZETAPHY | deploy ด้วย Remix, Hardhat, Foundry หรือ ethers มี Multicall3 ติดตั้งไว้ที่ `0xcA11bde05977b3631167028862bE2a173976CA11` | ใช้งานได้ | https://app.sawasdeecoin.com/build.html |
| K16 | สร้างโทเคน | ERC-20 ในธุรกรรมเดียว supply คงที่ ไม่มีเจ้าของ ไม่มี mint ไม่มีภาษี ไม่มี blacklist และหยุดการซื้อขายไม่ได้ | ใช้งานได้ | https://app.sawasdeecoin.com/create-token.html |
| K17 | แลกเปลี่ยนแบบ P2P | สัญญา order book ตั้งข้อเสนอแลกโทเคนใดกับโทเคนใดก็ได้ในราคาที่ตั้งเอง ไม่มี pool ไม่มีค่าธรรมเนียมนอกจากค่า gas | ใช้งานได้ | https://app.sawasdeecoin.com/p2p.html |
| K18 | แลก ZTPHY กับเหรียญใดก็ได้ | ZTPHY บน BNB Chain และ Base แลกกับเหรียญใดก็ได้ผ่านเส้นทางของ LI.FI โดย ZETAPHY ไม่เก็บค่าธรรมเนียม | ใช้งานได้ สภาพคล่องของ pool ZTPHY น้อยมาก (ราว $103) | https://app.sawasdeecoin.com/swap-any.html |
| K19 | รัน validator | ติดตั้งโหนดด้วยคำสั่งเดียวจาก release ที่เซ็นแล้ว พร้อมตรวจ sha256 ของ genesis | ใช้งานได้ โปรเจกต์ต้องการ validator อิสระ | https://app.sawasdeecoin.com/validators.html |
| K20 | ตรวจใบรับรองการ audit | อ่านใบรับรอง (VALID / EXPIRED / REVOKED / CODE CHANGED) | มีหน้าเว็บแล้ว แต่ยังไม่ได้ยืนยันการต่อกับ mainnet **ยังไม่ควรยื่น** | https://app.sawasdeecoin.com/audit.html |
| K21 | Block explorer | อ่านจากโหนดโดยตรง ทั้งธุรกรรม EVM และ Cosmos และ validator พร้อมคีย์โหวต PQ | ใช้งานได้ | https://explorer.sawasdeecoin.com/?network=mainnet |

---

## 2. AI agent และไดเรกทอรี MCP

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | ความเคลื่อนไหว / กติกาที่ตรวจ | สถานะ |
|---|---|---|---|---|---|---|
| A1 | MCP Registry ทางการ | K10 | `mcp-publisher publish` | ฟรี | — | **เสร็จแล้ว** (v0.2.0) |
| A2 | npm `@zetaphy/mcp`, `@zetaphy/sdk` | K10, K11 | `npm publish` | ฟรี | — | **เสร็จแล้ว** |
| A3 | Glama (glama.ai/mcp/servers) | K10 | ฟอร์ม: เข้าด้วย GitHub กด "Add Server" ใส่ repo `pospos191-alt/zetaphy` โฟลเดอร์ `zetaphy-mcp` ไฟล์ `glama.json` (maintainer `pospos191-alt`) อยู่ที่ราก repo แล้วสำหรับยืนยันความเป็นเจ้าของ | ฟรี | ยังไม่ได้ยืนยัน (เปิดเว็บไม่ได้) ผลค้นหาบอกว่า Glama ดึงจาก GitHub เองด้วย | **ต้องทำ** (ทำก่อน เพราะ A4 ต้องใช้ลิงก์นี้) |
| A4 | punkpeye/awesome-mcp-servers | K10 | PR แก้ `README.md` หมวด **🔒 Security** เรียงตามตัวอักษร | ฟรี | เคลื่อนไหว (คอมมิตล่าสุด 2026-12-08) CONTRIBUTING กำหนดว่า **PR ต้องมีลิงก์กลับไปหน้า Glama** (badge ใน README หรือบนเว็บ) และต้องระบุไว้ในคำอธิบาย PR | **ต้องทำหลัง A3** และหลังใส่ badge ของ Glama ใน `zetaphy-mcp/README.md` |
| A5 | mcpservers.org (รายการของ wong2) | K10 | ฟอร์ม https://mcpservers.org/submit | ฟรี (อาจมีตัวเลือกแบบจ่ายเงิน ยังไม่ได้ยืนยัน) | README ของ wong2/awesome-mcp-servers เขียนว่า "We do not accept PRs. Please submit your MCP on the website" | **ต้องทำ** (ยังไม่ได้ยืนยันฟอร์ม) |
| A6 | wong2/awesome-mcp-servers (PR) | — | — | — | ไม่รับ PR | **ไม่รับ** (ใช้ A5 แทน) |
| A7 | appcypher/awesome-mcp-servers | — | — | — | "This repository was archived by the owner on Aug 1, 2026" | **เก็บถาวรแล้ว** |
| A8 | Smithery (smithery.ai) | K10 | เข้าด้วย GitHub แล้ว publish เอกสารปัจจุบันบอกว่าเซิร์ฟเวอร์ stdio แบบ local ต้อง publish เป็น **MCPB bundle** (`smithery mcp publish ./server.mcpb -n <org>/<name>`) ไฟล์ `zetaphy-mcp/smithery.yaml` มีอยู่แต่อาจเป็นรูปแบบเก่า | ฟรี | ยังไม่ได้ยืนยัน (เปิดเว็บไม่ได้) | **ต้องทำ** (อ่านเอกสารก่อน) |
| A9 | mcp.so | K10 | คอมเมนต์ใน issue ที่เปิดอยู่ https://github.com/chatmcp/mcpso/issues/1 ("Submit Your MCP Servers here") หรือกดปุ่ม Submit บนเว็บ | ฟรี | issue ยังเปิด มีคอมเมนต์ล่าสุด 2026-12-08 | **ต้องทำ** |
| A10 | PulseMCP | K10 | หน้า submit บอกว่า **หยุดรับชั่วคราว** และจะดึงเซิร์ฟเวอร์จาก MCP Registry ทางการเอง | ฟรี | มาจากผลค้นหา ยังไม่ได้ยืนยัน | **น่าจะขึ้นเอง** (ผ่าน A1) ตรวจที่ pulsemcp.com ภายหลัง |
| A11 | MobinX/awesome-mcp-list | K10 | PR แก้ `README.md` หมวด **💰 Finance & Fintech** เพิ่มหนึ่งบรรทัดตามแม่แบบของเขา | ฟรี | เคลื่อนไหว (2026-12-04) ต้องมี repo สาธารณะบน GitHub | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| A12 | toolsdk-ai/awesome-mcp-registry | K10 | PR เพิ่มไฟล์เดียว `packages/security/zetaphy-neuro.json` (ห้ามแก้ README) | ฟรี แต่ CONTRIBUTING ขอให้ผู้ยื่น **กดดาว repo ของเขา** ก่อน | เคลื่อนไหว (2026-12-07) | **ลงรายการแล้ว** (PR #1911 merge แล้ว 2026-12-09) |
| A13 | royyannick/awesome-blockchain-mcps | K10 | PR แก้ `README.md` หมวด **🔍 Blockchain Analytics & Security MCPs** | ฟรี | เคลื่อนไหว (2026-03-17) | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| A14 | ahmet/awesome-web3 หมวด AI & LLM & MCP | K10 | PR แก้ `README.md` หมวด **AI & LLM & MCP** เรียงตามตัวอักษร **ลิงก์เดียวต่อ PR** ชื่อ PR `Add ZETAPHY Neuro MCP` | ฟรี | เคลื่อนไหว (2026-11-30) | **เปิดอยู่** (เปิด PR #981 แล้ว 2026-12-08) |
| A15 | thejaypee/awesome-onchain-agents | K10 | PR แก้ `README.md` หมวด **MCP Servers** (บล็อก `###`) หนึ่ง PR ต่อหนึ่งรายการ รับเฉพาะเครื่องมือในระบบนิเวศ Ethereum | ฟรี | คอมมิตล่าสุด 2026-02-28 | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| A16 | Cline MCP Marketplace (cline/mcp-marketplace) | K10 | เปิด issue ด้วยแม่แบบ `mcp-server-submission.yml` ใส่ URL ของ repo, โลโก้ **PNG 400×400** และเหตุผลที่ควรรับ | ฟรี | README เขียนว่า "require additional verification for cryptocurrency-related tools" คอมมิตหยุดที่ 2025-06-24 และยังไม่ได้ยืนยันว่ายังพิจารณา issue อยู่ | **ต้องทำ** (โอกาสต่ำ) |
| A17 | docker/mcp-registry | K10 | PR เพิ่ม `servers/<name>/server.yaml` | ฟรี | เซิร์ฟเวอร์ local ต้องมี **Dockerfile** และ CONTRIBUTING บอกว่าไลเซนส์ต้องให้คนนำไปใช้ได้ ("MIT or Apache 2 are great, GPL is not") | **ยังไม่เข้าเกณฑ์** (ไม่มี Dockerfile และเป็น BUSL-1.1) |
| A18 | demcp/awesome-web3-mcp-servers | — | — | — | คอมมิตล่าสุด 2025-05-22 | **ไม่เคลื่อนไหว** |
| A19 | badkk/awesome-crypto-mcp-servers | — | — | — | คอมมิตล่าสุด 2025-03-27 | **ไม่เคลื่อนไหว** |
| A20 | Puliczek/awesome-mcp-security | — | — | — | เครื่องมือต้องมี **≥ 50 ดาว** อายุ ≥ 3 เดือน และต้องเกี่ยวกับความปลอดภัยของ MCP หรือ agent | **ยังไม่เข้าเกณฑ์** (0 ดาว และหัวข้อคือความปลอดภัยของโทเคน ไม่ใช่ของ MCP) |
| A21 | MCP Market (mcpmarket.com), LobeHub MCP, cursor.directory | K10 | หน้า submit ของแต่ละเว็บ | ยังไม่ได้ยืนยัน | เปิดเว็บไม่ได้ | **ยังไม่ได้ยืนยัน** (ตรวจเอง และข้ามถ้าขอเงิน) |

**A4: punkpeye/awesome-mcp-servers** (เปลี่ยน URL ของ Glama ทั้งสองจุดเป็น URL จริงที่ Glama ให้หลังทำ A3
เพราะ slug ด้านล่างเป็นการเดา):

```markdown
- [pospos191-alt/zetaphy](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp) [![pospos191-alt/zetaphy MCP server](https://glama.ai/mcp/servers/pospos191-alt/zetaphy/badges/score.svg)](https://glama.ai/mcp/servers/pospos191-alt/zetaphy) 📇 ☁️ - Is this token safe? Neuro's published token reports and ZETAPHY mainnet's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens. Read-only, no API key.
```

ชื่อ PR `Add ZETAPHY Neuro MCP server` เนื้อหา PR: "Glama listing: <URL>. The backlink is the Glama badge in
zetaphy-mcp/README.md." แล้วตามด้วยประโยคความเสี่ยง

**A9: mcp.so** (คอมเมนต์ใน issue):

```text
ZETAPHY Neuro: https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp
Is this token safe? Neuro's token reports and ZETAPHY's on-chain threat flags for AI agents (Ethereum, BNB Chain, Base, Arbitrum). Read-only, no key. Install: npx -y @zetaphy/mcp
```

**A11: MobinX/awesome-mcp-list** (เว้นวรรคสามช่องหลัง `-` ตามแม่แบบของเขา):

```markdown
-   **[pospos191-alt/zetaphy](https://github.com/pospos191-alt/zetaphy)** [![GitHub stars](https://img.shields.io/github/stars/pospos191-alt/zetaphy?style=social)](https://github.com/pospos191-alt/zetaphy): Read-only token risk checks for AI agents: Neuro's reports and ZETAPHY's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens (`npx -y @zetaphy/mcp`).
```

**A12: toolsdk-ai/awesome-mcp-registry** ไฟล์ `packages/security/zetaphy-neuro.json`:

```json
{
  "type": "mcp-server",
  "name": "ZETAPHY Neuro",
  "packageName": "@zetaphy/mcp",
  "description": "Is this token safe? Neuro's token reports and ZETAPHY's on-chain threat flags for AI agents (Ethereum, BNB Chain, Base, Arbitrum). Read-only, no key.",
  "url": "https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp",
  "readme": "https://github.com/pospos191-alt/zetaphy/blob/main/zetaphy-mcp/README.md",
  "runtime": "node",
  "license": "BUSL-1.1",
  "env": {
    "ZETAPHY_RPC": { "description": "ZETAPHY mainnet RPC (default https://rpc.sawasdeecoin.com)", "required": false },
    "NEURO_ORIGIN": { "description": "Neuro reports origin (default https://neuro.sawasdeecoin.com)", "required": false }
  }
}
```

**A13: royyannick/awesome-blockchain-mcps:**

```markdown
- **[ZETAPHY Neuro MCP](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp)** – **Token risk checks** for AI agents: what a token contract allows (Neuro's reports) and ZETAPHY mainnet's on-chain threat flags, for Ethereum, BNB Chain, Base and Arbitrum. Read-only, no key.
```

**A14: ahmet/awesome-web3** หมวด AI & LLM & MCP:

```markdown
- [ZETAPHY Neuro MCP](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp) - Read-only MCP server: Neuro's token contract reports and ZETAPHY's on-chain threat flags for Ethereum, BNB Chain, Base and Arbitrum tokens. No key.
```

**A15: thejaypee/awesome-onchain-agents** หมวด MCP Servers:

```markdown
### ZETAPHY Neuro MCP

Ask "is this token safe?": Neuro's reports on what a token contract allows, and on-chain threat flags, for Ethereum, BNB Chain, Base and Arbitrum. Read-only, no key.

**[GitHub](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-mcp)**
**[npm](https://www.npmjs.com/package/@zetaphy/mcp)**
```

**A16: issue ของ Cline** ช่อง "Reason for addition":

```text
Lets Cline answer "is this token safe?" before a user buys or approves a token: Neuro's published report (what the contract allows: mint, blacklist, fees, pause) and ZETAPHY mainnet's on-chain threat flag, for Ethereum, BNB Chain, Base and Arbitrum. Every tool is read-only; the server holds no key and never sends a transaction (neuro_request_check only returns an unsigned transaction for the user's own wallet). Install: npx -y @zetaphy/mcp. Licence: BUSL-1.1. Neuro's results are automated code analysis, not advice. Note on the chain behind the on-chain flags: ZETAPHY mainnet currently runs on a single validator operated by the ZETAPHY project, and its code has not yet completed an independent external audit. Until more independent validators join and the audit is published, the project can halt or change the chain. Use it only with amounts you can afford to lose.
```

---

## 3. รายการด้านความปลอดภัยของ AI, AI agent และ Web3 × AI

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | ความเคลื่อนไหว / กติกาที่ตรวจ | สถานะ |
|---|---|---|---|---|---|---|
| B1 | ottosulin/awesome-ai-security | K6 | PR แก้ `README.md` หมวด **Defense & Security Controls → AI-Assisted Defensive Security** | ฟรี | เคลื่อนไหว (2026-12-06) README บอกให้ "create a PR" | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| B2 | TalEliyahu/Awesome-AI-Security | — | — | — | เครื่องมือโอเพนซอร์สต้องมี **220+ ดาว** และผู้ร่วมพัฒนา ≥ 3 คน | **ยังไม่เข้าเกณฑ์** |
| B3 | corca-ai/awesome-llm-security | — | — | — | คอมมิตล่าสุด 2025-08-20 และเนื้อหาเป็นการโจมตี LLM ไม่ตรงกับงานนี้ | **ไม่เคลื่อนไหว** (ไม่ตรงหัวข้อ) |
| B4 | edwardtay/awesome-web3-ai | — | — | — | โอเพนซอร์สต้องมี **≥ 100 ดาว** และ "self-submitted listings for new or small commercial services are closed" | **ยังไม่เข้าเกณฑ์** |
| B5 | taiyangc/awesome-web3-ai-agents | — | — | — | คอมมิตล่าสุด 2025-01-09 | **ไม่เคลื่อนไหว** |
| B6 | kyrolabs/awesome-agents | — | — | — | ต้องเป็นโอเพนซอร์ส และปิด PR ของ "brand new repo without demonstrated traction" อัตโนมัติ | **ไม่เข้าเกณฑ์** (BUSL-1.1 และ 0 ดาว) |
| B7 | steven2358/awesome-blockchain-ai | K6, K9 | PR แก้ `README.md` หมวด **Blockchains for AI algorithms → Blockchain projects for AI algorithms** ใส่ท้ายหมวด | ฟรี | คอมมิตล่าสุด 2026-02-06 เกณฑ์คือ "Generally used and useful to the community" | **ต้องทำ** (โอกาสต่ำ) |
| B8 | e2b-dev/awesome-ai-agents | K10 | ฟอร์ม https://forms.gle/UXQFCogLYrPFvfoUA หรือ PR (เรียงตามตัวอักษร) | ฟรี | เคลื่อนไหว (2026-12-05) รายการนี้เก็บ agent แต่ Neuro เป็นเครื่องมือให้ agent ใช้ | **ทางเลือก** (ตรงหัวข้อน้อย) |
| B9 | slavakurilyak/awesome-ai-agents | K10 | ฟอร์ม issue `project-submission.yml` | ฟรี | เคลื่อนไหว (2026-12-04) | **ทางเลือก** (ตรงหัวข้อน้อย) |

**B1: ottosulin/awesome-ai-security:**

```markdown
* [Neuro](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-neuro) - _Rules plus an ML model that report what a token's smart contract allows (mint, blacklist, fees, pause) on Ethereum, BNB Chain, Base and Arbitrum. The accuracy page is public, including where the model is weaker._
```

**B7: steven2358/awesome-blockchain-ai:**

```markdown
- [ZETAPHY Neuro](https://neuro.sawasdeecoin.com/web/) - Token contract risk checks whose results are published on chain (ThreatRegistry) and settled by independent runners (2 of 3) on ZETAPHY, an EVM chain run by a single project validator and not yet audited.
```

**B8: ฟอร์มของ e2b-dev** คำอธิบาย:

```text
Neuro (ZETAPHY): a tool for agents, not an agent. It answers "is this token safe?" through an MCP server (npx -y @zetaphy/mcp) and an SDK: Neuro's report on what a token contract allows, plus on-chain threat flags. Ethereum, BNB Chain, Base, Arbitrum. Read-only, free, no key. Source-available (BUSL-1.1).
```

---

## 4. รายการด้านหลังควอนตัมและความปลอดภัยเชิงควอนตัม

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | ความเคลื่อนไหว / กติกาที่ตรวจ | สถานะ |
|---|---|---|---|---|---|---|
| C1 | veorq/awesome-post-quantum | K2, K3 | PR แก้ `README.md` หมวด **Blockchains** ("Official documentation, plan, proposals, and specifications") เชนเรียงตามตัวอักษร ให้เพิ่มกลุ่ม `ZETAPHY:` ต่อจาก `Zcash:` | ฟรี | เคลื่อนไหว (2026-11-01) README: "To contribute, please file a PR. Please list items alphabetically" | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| C2 | bro256/Post-Quantum-Cryptography-Resources | K2, K3 | PR หมวด **Implementations and Deployments → Platforms, Services and Applications** (ใหม่สุดอยู่บน) หรือเปิด issue | ฟรี | เคลื่อนไหว (2026-12-07) กติกา: "No commercial products or services" และ "prefer established resources ... track record, community recognition" | **ข้าม** (กติกาเขารับเฉพาะงานที่มีผลงานพิสูจน์มาแล้ว ZETAPHY เพิ่งขึ้น mainnet ได้ 3 สัปดาห์) |
| C3 | qosf/awesome-quantum-software | — | — | — | CONTRIBUTING: "Make sure the software project is developed open-source" | **ไม่เข้าเกณฑ์** (BUSL-1.1) |
| C4 | sobolevn/awesome-cryptography | — | — | — | เก็บไลบรารี ทฤษฎี และเครื่องมือ เชนอยู่นอกขอบเขต | **ไม่รับ** (ไม่ตรงหัวข้อ) |
| C5 | Open Quantum Safe (ผู้ใช้ liboqs) | — | — | — | ZETAPHY ใช้ Cloudflare CIRCL (Go) และ `@noble/post-quantum` (JS) ไม่ได้ใช้ liboqs | **ไม่เกี่ยว** |
| C6 | CryptoSlate "Post-Quantum Cryptos" | K2 | หน้าเหรียญของเขา | — | ติดตามเฉพาะเหรียญที่อยู่ในระบบแล้ว | **ยังไม่เข้าเกณฑ์** (ZTPHY ยังไม่อยู่บนเว็บติดตามราคา) |
| C7 | หมวด "Quantum-resistant" ของ CoinGecko | K2 | มาพร้อมการลงรายชื่อ CoinGecko | — | — | **ยังไม่เข้าเกณฑ์** (ดู F16) |
| C8 | ฐานข้อมูลโปรเจกต์ RootData (rootdata.com) | K2, K6 | หน้า "submit project" ของเขา | ยังไม่ได้ยืนยัน | เปิดเว็บไม่ได้ เว็บนี้มี L1 ที่ทนควอนตัมหลายราย | **ยังไม่ได้ยืนยัน** |
| C9 | Balance0014/post-quantum-blockchains (แผนที่เชนที่ใช้ลายเซ็นทนควอนตัม) | K2, K3 | ฟอร์ม issue `new-project.yml` ไม่ต้อง fork | ฟรี | ผู้ดูแลตอบภายใน 2 วัน ทุกข้ออ้างต้องมีแหล่งอ้างอิง สถานะที่แจ้ง: opt-in บน mainnet | **เปิดอยู่** (ส่งฟอร์มแล้ว 2026-12-08) |
| C10 | QuantumAllianceFoundation/quantumalliance.foundation (ทะเบียนเชน) | K2, K3 | PR หนึ่งรายการใน `registry/data/blockchains.toml` | ฟรี | แจ้ง transactions = `post-quantum-ready`, consensus = `quantum-aware` (เลือกระดับที่พร้อมน้อยกว่าตามกติกา) | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |

**C1: veorq/awesome-post-quantum** บล็อกที่ต้องเพิ่มต่อจากกลุ่ม `Zcash:`:

```markdown
ZETAPHY:

* [ZETAPHY quantum readiness: from 55 to 100](https://github.com/pospos191-alt/zetaphy/blob/main/docs/QUANTUM-READINESS.md) - Cosmos SDK + EVM chain where accounts can be controlled by **ML-DSA-44** keys and every block vote carries an ML-DSA-44 signature next to ed25519; a scored inventory of what is still classical
```

ชื่อ PR `Add ZETAPHY to Blockchains` เนื้อหา PR เขียนหนึ่งประโยคว่าหน้านี้คืออะไร แล้วตามด้วยประโยคความเสี่ยง

**C2: bro256** ใช้รูปแบบของเขา `- [Title](URL) - Short description. Organization/Author. Month Day, Year.`:

```markdown
- [ZETAPHY quantum readiness: from 55 to 100](https://github.com/pospos191-alt/zetaphy/blob/main/docs/QUANTUM-READINESS.md) - Scored inventory of a Cosmos SDK + EVM chain's quantum exposure: ML-DSA-44 accounts, hybrid ML-DSA-44 + ed25519 block votes, and what still depends on CometBFT, wallets and other chains. ZETAPHY. Dec 8, 2026.
```

---

## 5. รายการด้านความปลอดภัยบล็อกเชนและการตรวจจับการหลอกลวง

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | ความเคลื่อนไหว / กติกาที่ตรวจ | สถานะ |
|---|---|---|---|---|---|---|
| D1 | saeidshirazi/Awesome-Smart-Contract-Security | K6, K8 | PR แก้ `README.md` หมวด **Tools → Runtime Monitoring & Scam Detection** | ฟรี | เคลื่อนไหว (2026-11-29) หมวดนี้รับตัวตรวจโทเคนที่ใช้ฟรี | **ผู้ดูแลปิดโดยไม่มีความเห็น** (2026-12-08) ไม่ยื่นซ้ำ |
| D2 | ahmet/awesome-web3 หมวด Risk Management | K6 (หรือ K12 เมื่อขึ้นสโตร์แล้ว) | PR หมวด **Risk Management** ลิงก์เดียวต่อ PR | ฟรี | เคลื่อนไหว (2026-11-30) | **เปิดอยู่** (เปิด PR #982 แล้ว 2026-12-08) |
| D3 | Quillhash/Web3-Security-Tools หมวด Rug Checker Tools | K6 | PR แก้ `README.md` หมวด **Rug Checker Tools** | ฟรี | เคลื่อนไหว (2026-08-25) README: "you can create a pull request" | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| D4 | Quillhash/Web3-Security-Tools หมวด Browser Extensions | K12 | repo เดิม หมวด **Browser Extensions** (แยก PR) | ฟรี | เหมือนข้างบน | **ยังไม่เข้าเกณฑ์** (ต้องมีลิงก์สโตร์ก่อน: G1–G3) |
| D5 | fabionoth/awesome-web3-security | K6 | PR แก้ `README.md` หมวด **Tools → Other tools** | ฟรี | เคลื่อนไหว (2026-08-27) | **เปิดอยู่** (เปิด PR แล้ว 2026-12-08) |
| D6 | Cyfrin/awesome-web3-security | K6 | บรรทัดเดียวกัน หมวด **Other tools** | ฟรี | fork ของ D5 คอมมิตล่าสุด 2026-05-18 | **ต้องทำ** (ทางเลือก D5 เป็นต้นทาง) |
| D7 | disclose/diodb (ไดเรกทอรี disclose.io) | K13 | PR แก้ `program-list.json` แล้วรันคำสั่ง `jq` จัดรูปแบบของเขา CI จะตรวจ | ฟรี | เคลื่อนไหว (2026-11-09) ต้องมีนโยบายสาธารณะ และช่องรับรายงานสาธารณะที่ระบุในนโยบาย SECURITY.md มีครบทั้งสองอย่าง | **ต้องทำ** |
| D8 | LSRFinance/awesome-web3-rug-check | — | — | — | คอมมิตล่าสุด 2023-10-19 | **ไม่เคลื่อนไหว** |
| D9 | crytic/awesome-ethereum-security | — | — | — | คอมมิตล่าสุด 2020-05-17 | **ไม่เคลื่อนไหว** |
| D10 | Anugrahsr/Awesome-web3-Security | — | — | — | หมวดเครื่องมือแค่ชี้ไปที่ Quillhash (D3) | **ไม่รับ** (ไม่มีรายการเครื่องมือ ให้ใช้ D3) |
| D11 | แพลตฟอร์ม bug bounty Immunefi / HackenProof | K13 | สมัครกับแพลตฟอร์ม | ค่าแพลตฟอร์ม / ต้องมีเงินรางวัลจริง | รางวัลยังไม่มีเงินจริง | **ยังไม่เข้าเกณฑ์** |
| D12 | การรองรับเครือข่ายของ Revoke.cash | K1 | PR ไปที่ RevokeCash/revoke.cash (`packages/core/lib/chains/…`, โลโก้, กระเป๋าทดสอบใน Cypress ที่มี approval) | ฟรี | เคลื่อนไหว (2026-12-07) README กำหนดว่าเชนต้องอยู่ใน ethereum-lists (เสร็จแล้ว) **และ** ต้องมี RPC ที่ตอบ `eth_getLogs` ได้ตลอดประวัติ หรือมี API ของ explorer แบบเดียวกับ Etherscan | **ต้องทำหลังตรวจ** ว่า RPC สาธารณะตอบ `eth_getLogs` ได้ตลอดประวัติ |
| D13 | immunefi-team/Web3-Security-Library | K6 | PR แก้ `Tools/README.md` | ฟรี | ยังไม่ได้ตรวจความเคลื่อนไหว | **ยังไม่ได้ยืนยัน** |

**D1: saeidshirazi/Awesome-Smart-Contract-Security:**

```markdown
* [Neuro](https://neuro.sawasdeecoin.com/web/) - Free token contract checker for Ethereum, BNB Chain, Base and Arbitrum: reports what the owner can do (mint, blacklist, fees, pause), with public reports, an RSS feed, an MCP server and an on-chain ThreatRegistry; accuracy published, including weak spots.
```

**D2: ahmet/awesome-web3** หมวด Risk Management (ชื่อ PR `Add Neuro`):

```markdown
- [Neuro](https://neuro.sawasdeecoin.com/web/) - Free token contract checker for Ethereum, BNB Chain, Base and Arbitrum that reports mint, blacklist, fee and pause powers before you buy, with public reports and an MCP server.
```

**D3: Quillhash** หมวด Rug Checker Tools:

```markdown
- [Neuro token checker](https://neuro.sawasdeecoin.com/web/)
```

**D4: Quillhash** หมวด Browser Extensions (ยื่นเมื่อมีลิงก์สโตร์แล้วเท่านั้น):

```markdown
- [Neuro Guard](<store link>)
```

**D5/D6: fabionoth หรือ Cyfrin** หมวด Other tools:

```markdown
* [Neuro](https://neuro.sawasdeecoin.com/web/) - Free checker that reports what a token contract allows (mint, blacklist, fees, pause) on Ethereum, BNB Chain, Base and Arbitrum, with public reports and an MCP server.
```

**D7: disclose/diodb** เพิ่ม object นี้ใน `program-list.json` แล้วรัน
`jq --indent 3 -s '.[] | unique_by(.program_name)' < program-list.json > _ && mv _ program-list.json`:

```json
{
   "program_name": "ZETAPHY",
   "policy_url": "https://github.com/pospos191-alt/zetaphy/blob/main/SECURITY.md",
   "contact_url": "https://github.com/pospos191-alt/zetaphy/security/advisories/new",
   "launch_date": "",
   "offers_bounty": "partial",
   "offers_swag": false,
   "hall_of_fame": "https://github.com/pospos191-alt/zetaphy/blob/main/docs/BUG_BOUNTY.md",
   "safe_harbor": "partial",
   "public_disclosure": "",
   "pgp_key": "",
   "hiring": "",
   "securitytxt_url": "",
   "preferred_languages": "en, th",
   "policy_url_status": "alive"
}
```

`offers_bounty: partial` ตรงตามจริง เพราะสัญญาบนเชนถือ 1,000 ZTPHY และยอดเป้าหมายเป็น USD ยังไม่มีเงินจริง
`safe_harbor: partial` ก็ตรงตามจริงเช่นกัน เพราะ BUG_BOUNTY.md บอกว่าผูกพันเฉพาะผู้ดูแลโปรเจกต์
ก่อนส่ง ให้ตรวจว่าเปิด GitHub private vulnerability reporting แล้ว ไม่อย่างนั้น `contact_url` จะขึ้น 404
ให้เว้น `securitytxt_url` ว่างไว้ ตราบที่ยังไม่มีคนเฝ้ากล่องอีเมลใน security.txt (SECURITY.md ระบุเรื่องนี้ไว้)

---

## 6. ไดเรกทอรีเชน EVM / Cosmos และเครื่องมือนักพัฒนา

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | ความเคลื่อนไหว / กติกาที่ตรวจ | สถานะ |
|---|---|---|---|---|---|---|
| E1 | ethereum-lists/chains (chainlist.org, chainid.network และแอปที่อ่านรายการนี้) | K1 | PR | ฟรี | — | **เสร็จแล้ว** (mainnet 3659, RPC, ไอคอน) |
| E2 | cosmos/chain-registry (cosmos.directory, Leap และแอป Cosmos อื่นที่อ่านรายการนี้) | K1 | PR | ฟรี | — | **เสร็จแล้ว** แต่ละแอปดึงตามรอบของตัวเอง (ยังไม่ได้ยืนยันรายแอป) |
| E3 | chainapsis/keplr-chain-registry | K1 | PR | ฟรี | — | **เสร็จแล้ว** |
| E4 | cosmos/awesome-cosmos (block explorer) | K21 | PR #188 | ฟรี | คอมมิตล่าสุด 2024-11-19 จึงอาจไม่มีใครมารีวิว | **เปิดอยู่** |
| E5 | wevm/viem `viem/chains` (wagmi ใช้ด้วย) | K1, K15 | PR: ไฟล์ใหม่ `src/chains/definitions/zetaphy.ts`, บรรทัด export ใน `src/chains/index.ts` (เรียงตามตัวอักษร ต่อจาก `zetachain`) และ changeset | ฟรี | เคลื่อนไหว (2026-12-08) ข้อบังคับ: เชนต้อง merge ใน ethereum-lists แล้ว (**เสร็จแล้ว**), id ไม่ซ้ำ, ชื่อ, เหรียญหลัก และ RPC สาธารณะที่น่าเชื่อถือ Multicall3 เป็น "nice-to-have" และ "must be verified" บน explorer แต่ explorer ของ ZETAPHY ยัง verify สัญญาไม่ได้ ถ้าเขาถามให้ตัดออก | **ต้องทำ** |
| E6 | alloy-rs/chains (named chains ของ Foundry / Alloy) | K1, K15 | PR: เพิ่มใน `registry/manual.json` แล้วรัน `uv run python scripts/update-registry.py` และคอมมิตไฟล์ที่สร้างขึ้น | ฟรี | เคลื่อนไหว (2026-12-05) มีการเพิ่มเชนเมื่อ 2026-11-24 และ 2026-11-26 | **ต้องทำ** (ต้องรันสคริปต์ของเขาในเครื่องก่อน) |
| E7 | sourcifyeth/sourcify-chains (การ verify สัญญาของ Sourcify) | K15 | PR: เพิ่ม `"3659": { "sourcifyName": "ZETAPHY" }` ใน `additional-chains.json` ตั้งชื่อ branch ว่า `add-chain-3659` เพื่อให้ workflow "Test New Chain" รัน | ฟรี | เคลื่อนไหว (2026-12-08 มีเชนใหม่เพิ่มในสัปดาห์เดียวกัน) เอกสารของเขาพูดถึงสัญญาทดสอบด้วย ให้อ่าน https://docs.sourcify.dev/docs/chain-support/ ก่อน | **ต้องทำ** |
| E8 | Cosmostation (CosmosLabsKR/chainlist) | K1 | PR มีไฟล์พร้อมใน `zetaphy-chain/listings/cosmostation/` | ฟรี | README ของเขาบอกว่าสินทรัพย์ของเครือข่ายที่ยังไม่ verified อาจไม่ถูก merge | **ต้องทำ** (อาจต้องรอ) |
| E9 | ping.pub explorer | K1 | PR | ฟรี | ต้องมี "10+ independent validators" | **ยังไม่เข้าเกณฑ์** (มี validator เดียว) |
| E10 | Mintscan | K1 | ผ่าน Cosmostation (E8) | ยังไม่ได้ยืนยัน | — | **ยังไม่ได้ยืนยัน** |
| E11 | ahmet/awesome-web3 หมวด SDK | K11 | PR หมวด **SDK** ลิงก์เดียวต่อ PR | ฟรี | เคลื่อนไหว | **เปิดอยู่** (เปิด PR #983 แล้ว 2026-12-08) |
| E12 | ConsenSys/ethereum-developer-tools-list | — | — | — | คอมมิตล่าสุด 2025-03-09 | **ไม่เคลื่อนไหว** |
| E13 | GitHub topics ของ repo | ทั้งหมด | เจ้าของ: หน้า repo กดไอคอนเฟืองข้าง "About" แล้วเพิ่ม topic | ฟรี | หน้า topic ของ GitHub แสดง repo ตาม topic | **ต้องทำ** (เจ้าของ 1 นาที) |

**E5: viem** ไฟล์ `src/chains/definitions/zetaphy.ts`:

```ts
import { defineChain } from '../../utils/chain/defineChain.js'

export const zetaphy = /*#__PURE__*/ defineChain({
  id: 3659,
  name: 'ZETAPHY',
  nativeCurrency: { decimals: 18, name: 'ZETAPHY', symbol: 'ZTPHY' },
  rpcUrls: {
    default: { http: ['https://rpc.sawasdeecoin.com'] },
  },
  blockExplorers: {
    default: {
      name: 'ZETAPHY Explorer',
      url: 'https://explorer.sawasdeecoin.com/?network=mainnet',
    },
  },
})
```

ใน `src/chains/index.ts` เพิ่ม `export { zetaphy } from './definitions/zetaphy.js'` สร้าง changeset ด้วย
`pnpm changeset` แบบ patch ข้อความ `Added ZETAPHY chain.` ชื่อ PR `Add ZETAPHY chain` และใส่ประโยคความเสี่ยงในเนื้อหา PR

**E6: alloy-rs/chains** รายการสำหรับ `registry/manual.json` (ตัดช่อง block time และ Etherscan ออก เพราะ ZETAPHY
ไม่มี API แบบ Etherscan และชุดนี้ไม่ได้วัด block time):

```json
{
  "chainId": 3659,
  "internalId": "Zetaphy",
  "name": "zetaphy",
  "nativeCurrencySymbol": "ZTPHY"
}
```

**E7: Sourcify** ไฟล์ `additional-chains.json`:

```json
"3659": { "sourcifyName": "ZETAPHY" }
```

**E11: ahmet/awesome-web3** หมวด SDK (ชื่อ PR `Add ZETAPHY SDK`):

```markdown
- [ZETAPHY SDK](https://github.com/pospos191-alt/zetaphy/tree/main/zetaphy-sdk) - Zero-dependency JS SDK to read Neuro's on-chain threat flags and badges for a contract and request a fresh token check, for browsers and Node 18+.
```

**E13: GitHub topics:** `mcp-server`, `model-context-protocol`, `post-quantum`, `ml-dsa`, `cosmos-sdk`, `evm`,
`web3-security`, `scam-detection`, `browser-extension`, `blockchain`

---

## 7. กระเป๋าเงิน รีจิสทรีโทเคน และไดเรกทอรี dApp

| ID | ปลายทาง | แสดงความสามารถ | วิธีและ URL | ค่าใช้จ่าย | กติกา / หมายเหตุ | สถานะ |
|---|---|---|---|---|---|---|
| F1 | TokenPocket (TP-Lab/networklist-org) | K1 | PR มีไฟล์พร้อมใน `zetaphy-chain/listings/tokenpocket/` | **ต้องบริจาค** (จำนวนดูที่ help.tokenpocket.pro และไม่คืนเงิน) | ดู listings/README.th.md | **ต้องทำ** (เสียเงิน เจ้าของตัดสินใจ) |
| F2 | Trust Wallet assets | K1 | ขั้นตอนแบบจ่ายเงินของเขา | **เสียเงิน** | — | **ยังไม่ทำ** (มีค่าธรรมเนียม) |
| F3 | Rabby / DeBank | K1 | หาฟอร์มไม่พบ | — | FORMS.th.md | **ยังไม่ได้ยืนยัน** |
| F4 | OKX Wallet | K1 | หาฟอร์มไม่พบ | — | FORMS.th.md | **ยังไม่ได้ยืนยัน** |
| F5 | Bitget Wallet | K1 | หาฟอร์มไม่พบ หน้าลงรายชื่อของ Bitget เป็นของ exchange ซึ่งเป็นคนละเรื่อง | — | FORMS.th.md | **ยังไม่ได้ยืนยัน** |
| F6 | dApp browser ของ SafePal | hub | ฟอร์ม https://forms.gle/Tqxy6dHhhhR6CvS9A (จากเอกสารบน GitHub ของ SafePal) | ฟรี | ลงรายชื่อ hub ไม่ใช่เชน และอาจถูกปฏิเสธถ้า SafePal ไม่รองรับเชนนี้ | **ต้องทำ** |
| F7 | DappRadar | K6, K18 | ฟรี: แดชบอร์ดนักพัฒนา (dappradar.com/developers) แล้วกด "Submit project" ต้องมีชื่อ, โลโก้ 250×250, หมวด, เว็บไซต์, คำอธิบายสั้น ≤ 160 ตัวอักษร, คำอธิบายเต็ม และที่อยู่สัญญา | ฟรี (fast-track เสียเงิน: อย่าซื้อ) | DappRadar น่าจะยังไม่ติดตามเชน ZETAPHY ให้ใช้เฉพาะสัญญา ZTPHY จริงบน BNB Chain และ Base | **ต้องทำ** |
| F8 | Base Ecosystem (base.org/ecosystem) | K6, K18 | ฟอร์ม https://forms.gle/hJhc2PqfAsQp86YL8 (repo base/web ถูกเก็บถาวรแล้ว และบอกว่าไม่รับ PR แล้ว) | ฟรี | ข้อมูลของเขาใช้ `category: infra`, `subcategory: security` | **ต้องทำ** |
| F9 | BNB Chain DappBay | K6, K18 | dappbay.bnbchain.org เชื่อมกระเป๋า แล้วกด "Submit-Dapps" | ไม่ได้ระบุ | รองรับ BSC, opBNB และ Greenfield | **ต้องทำ** (ยังไม่ได้ยืนยันฟอร์ม) |
| F10 | Alchemy Dapp Store | K6 | https://www.alchemy.com/dapps/submit | ฟรี | แนวทางไม่รับโปรเจกต์ที่ "new and untested" | **ต้องทำ** (โอกาสต่ำ) |
| F11 | ลงรายชื่อ dApp ใน Binance Web3 Wallet | K18 | "self-listing" ที่ developers.binance.com | ยังไม่ได้ยืนยัน | — | **ยังไม่ได้ยืนยัน** |
| F12 | ข้อมูลโทเคนบน GeckoTerminal | ข้อมูล ZTPHY | "Update token info" ในหน้า pool ต้องใช้ลายเซ็นยืนยันความเป็นเจ้าของจาก BscScan/BaseScan | ยังไม่ได้ยืนยัน | SUBMISSIONS.th.md | **ต้องทำ** (ยังไม่ได้ยืนยันค่าใช้จ่าย) |
| F13 | ข้อมูลโทเคนบน BscScan / BaseScan | ข้อมูล ZTPHY | ฟอร์มอัปเดตโทเคนของ explorer | ฟรี | docs/TOKEN-LISTING.th.md ขั้นที่ 3–5 | **ต้องทำ** |
| F14 | "Enhanced Token Info" ของ DEX Screener | — | — | **เสียเงิน** | — | **ไม่แนะนำ** |
| F15 | DefiLlama | — | PR ไปที่ DefiLlama-Adapters | ฟรี | ต้องมี TVL จึงจะแสดง | **ยังไม่เข้าเกณฑ์** |
| F16 | CoinGecko | — | ฟอร์ม | ฟรี | ต้องมีการซื้อขายจริง สภาพคล่องของ pool ราว $103 | **ยังไม่เข้าเกณฑ์: อย่าเพิ่งยื่น** |
| F17 | CoinMarketCap | — | ฟอร์ม | ฟรี | เหมือน F16 | **ยังไม่เข้าเกณฑ์: อย่าเพิ่งยื่น** |

**F7: DappRadar** (ชื่อ `Neuro by ZETAPHY` หมวด Other / Security เชน BNB Chain และ Base สัญญา
`0x68aa0f0144605024eCe1aDccFCC1626352779569` บนทั้งสองเชน):

- สั้น (≤ 160): `Free checker that says what a token's contract allows (mint, blacklist, fees, pause) before you buy. Ethereum, BNB Chain, Base and Arbitrum.`
- เต็ม: `Neuro checks a token's smart contract and reports what its owner can do: mint more, block holders, change fees or pause trading. Reports are public, refreshed every 6 hours, and also reachable from AI assistants (MCP), an SDK and an RSS feed. Results are automated code analysis, not advice. Neuro is part of ZETAPHY, a post-quantum EVM chain.` แล้วตามด้วยประโยคความเสี่ยง

**F8: ฟอร์ม Base Ecosystem** ชื่อ `Neuro by ZETAPHY` URL https://neuro.sawasdeecoin.com/web/ หมวด Infra
หมวดย่อย Security คำอธิบาย:
`Free checker that says what a Base token's contract allows (mint, blacklist, fees, pause) before you buy, with public reports and an MCP server for AI agents.`
ถ้าฟอร์มมีช่องหมายเหตุ ให้ใส่ประโยคความเสี่ยงด้วย

**F6 / F9 / F10:** ใช้คำอธิบายยาวของ hub ใน
[DIRECTORIES.th.md](../zetaphy-chain/listings/DIRECTORIES.th.md) ซึ่งลงท้ายด้วยประโยคความเสี่ยงอยู่แล้ว
แล้วเพิ่มหนึ่งบรรทัดเป็นภาษาอังกฤษ: "ZTPHY can cross to BNB Smart Chain and Base through the Saphan bridge vaults
(live on chain; web page coming)."

---

## 8. สโตร์ส่วนขยายเบราว์เซอร์ (Neuro Guard, K12)

ไฟล์ที่ต้องอัปโหลด: `cd zetaphy-extension && npm run zip` จะได้ `dist/neuro-guard-0.1.0.zip` ข้อความที่ต้องกรอกอยู่ใน
[SUBMISSIONS.th.md](SUBMISSIONS.th.md)

| ID | สโตร์ | วิธี | ค่าใช้จ่าย | หมายเหตุ | สถานะ |
|---|---|---|---|---|---|
| G1 | Firefox Add-ons (addons.mozilla.org/developers) | อัปโหลด zip หมวด Privacy & Security | ฟรี | ซอร์ส: ไม่ได้ย่อโค้ด และเหมือนใน zip ทุกอย่าง | **ถูก Mozilla ปิด** (ส่งเมื่อ 2026-11-29 เวอร์ชัน 0.1.0 ถูกจำกัด เหตุผลอยู่ใน Review History ยังไม่ได้อ่าน) |
| G2 | Microsoft Edge Add-ons (Partner Center) | ลงทะเบียน (ฟรี ใช้บัญชี Microsoft ที่ผูกกับ GitHub ได้) แล้วอัปโหลด zip เดียวกัน | ฟรี | — | **ต้องทำ** |
| G3 | Chrome Web Store | ลงทะเบียนนักพัฒนา แล้วอัปโหลด | **$5 ครั้งเดียว** | ข้อความ single purpose และการขอสิทธิ์อยู่ใน SUBMISSIONS.th.md | **ต้องทำ** (เจ้าของจ่าย) |
| G4 | Opera add-ons (addons.opera.com) | ฟอร์มอัปโหลด ห้ามมีคำว่า "Opera" ในชื่อ | ยังไม่ได้ยืนยันค่าใช้จ่าย | การรีวิวอาจใช้หลายสัปดาห์ | **ต้องทำ** (ทางเลือก) |

คำสรุปสำหรับสโตร์ ≤ 132 ตัวอักษร (ขีดจำกัดของ Chrome): `See what a token's contract allows before you buy: Neuro's check on DEX Screener, PancakeSwap, Uniswap and explorers.`

เมื่อ G1–G3 ขึ้นแล้ว ให้ยื่น D4 (Quillhash หมวด Browser Extensions) และถ้าต้องการ เปลี่ยนลิงก์ใน D2 เป็นลิงก์สโตร์ของ Neuro Guard

---

## 9. เครื่องมือค้นหา (เจ้าของทำเอง)

| ID | ที่ไหน | ทำอะไร | ค่าใช้จ่าย | สถานะ |
|---|---|---|---|---|
| H1 | Google Search Console | เพิ่ม `https://neuro.sawasdeecoin.com` และ `https://app.sawasdeecoin.com` (ยืนยันด้วย DNS TXT ใน Cloudflare) แล้วส่ง `reports/sitemap.xml` และ `sitemap.xml` | ฟรี | **ต้องทำ** |
| H2 | Bing Webmaster Tools | กด "Import from Google Search Console" | ฟรี | **ต้องทำ** |
| H3 | IndexNow (Bing, Yandex, Seznam, Naver) | แจ้งอัตโนมัติหลัง deploy ทุกครั้งอยู่แล้ว | ฟรี | **เสร็จแล้ว** |

---

## 10. ลำดับการทำงาน

1. G1, G2 (สโตร์ฟรี) แล้วตามด้วย H1, H2 และ E13 (อย่างละไม่กี่นาที)
2. A3 Glama แล้วใส่ badge ของ Glama ใน `zetaphy-mcp/README.md` จากนั้นทำ A4 และทำ A9, A11, A12, A13, A14, A15 ด้วย
3. D1, D2, D3, D5, D7, B1, C1, E11 แต่ละอันเป็น PR เดียว และเป็นรายการบรรทัดเดียวทั้งหมด
4. E5 viem, E7 Sourcify, E6 alloy (ต้องตรวจหรือรันทดสอบในเครื่องก่อน)
5. ฟอร์ม F7, F8, F9, F6 และฟอร์ม A5, A8
6. ภายหลัง: D4 (หลังมีลิงก์สโตร์), E9 (เมื่อมี validator 10+ ราย), F15 (เมื่อมี TVL), F16 และ F17 (เมื่อมีการซื้อขายจริง), A17 (Dockerfile และไลเซนส์), A20/B2/B4 (จำนวนดาว)

เนื้อหา PR ทุกอันต้องลงท้ายด้วยประโยคความเสี่ยง ถ้าผู้รีวิวถามเรื่อง audit, validator อิสระ หรือจำนวนผู้ใช้ ให้ตอบตามจริงและไม่โต้แย้ง
