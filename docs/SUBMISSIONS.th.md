# ส่ง ZETAPHY ไปลงที่ไหนได้บ้าง (และกรอกอะไร)

ที่ที่ลงชื่อได้ฟรี ทำให้คนเจอ ZETAPHY ได้โดยไม่ต้องโพสต์
- **G** = ทำผ่าน GitHub หรือ npm จาก repo นี้
- **F** = ฟอร์มบนเว็บ เจ้าของโปรเจกต์กรอกเองด้วยบัญชีของตัวเอง โดยใช้ข้อความด้านล่าง

English: [SUBMISSIONS.md](SUBMISSIONS.md)

## ข้อมูลกลาง (คัดลอกไปวางได้เลย)

ข้อความที่ใช้วางในฟอร์มทั้งหมดอยู่ในตาราง "Shared facts" ของ [SUBMISSIONS.md](SUBMISSIONS.md) ซึ่งเป็นภาษาอังกฤษ เพราะฟอร์มส่วนใหญ่รับเฉพาะภาษาอังกฤษ ได้แก่ ชื่อ คำอธิบาย 1 บรรทัด คำอธิบายสั้น ลิงก์เว็บ ลิงก์ Neuro อีเมล X โลโก้ chain id ที่อยู่ ZTPHY บน BNB Chain และ Base หมวดหมู่ และกฎว่าห้ามพูดถึงราคา

## นักพัฒนาและ AI agent

| ที่ไหน | วิธี | ทำอะไร |
| --- | --- | --- |
| **npm** `@zetaphy/sdk`, `@zetaphy/mcp` | **G** (ใช้ npm token ของเจ้าของ 1 ครั้ง) | เผยแพร่ `zetaphy-sdk` ก่อน แล้วจึงเผยแพร่ `zetaphy-mcp` ต้องสร้าง npm organization ชื่อ `zetaphy` ก่อน (ฟรี) |
| **MCP Registry ทางการ** | **G** หลังเผยแพร่บน npm แล้ว | เจ้าของรัน `mcp-publisher login github` 1 ครั้ง แล้วรัน `mcp-publisher publish` ในโฟลเดอร์ `zetaphy-mcp` (คำสั่งนี้อ่านไฟล์ `server.json`) |
| **awesome-mcp-servers** | **G** (pull request) | เพิ่ม 1 บรรทัดในหมวด security หรือ finance |
| **Smithery, Glama, mcp.so** | **F** | ล็อกอินด้วย GitHub แล้วเพิ่ม server: repo `pospos191-alt/zetaphy` โฟลเดอร์ `zetaphy-mcp` คำสั่ง `npx -y @zetaphy/mcp` |

## ส่วนขยายเบราว์เซอร์ (Neuro Guard)

สร้างไฟล์สำหรับอัปโหลดด้วยคำสั่ง `cd zetaphy-extension && npm run zip` จะได้ไฟล์ `dist/neuro-guard-0.1.0.zip`

| Store | ค่าใช้จ่าย | ที่ต้องกรอก |
| --- | --- | --- |
| **Firefox Add-ons** | ฟรี | อัปโหลดไฟล์ zip, หมวด Privacy & Security, ช่องนโยบายความเป็นส่วนตัวใส่ข้อความจาก `PRIVACY.md` |
| **Edge Add-ons** | ฟรี | ใช้ไฟล์ zip และข้อความชุดเดียวกับ Firefox |
| **Chrome Web Store** | $5 ครั้งเดียว | ช่อง single purpose ใส่ "Shows Neuro's token check on token pages." และช่องเหตุผลของสิทธิ์ใช้ข้อความในไฟล์ภาษาอังกฤษ |

## ไดเรกทอรี dApp และเครือข่าย

| ที่ไหน | กรอกอะไร |
| --- | --- |
| **DappRadar** | ชื่อ Neuro by ZETAPHY, เครือข่าย BNB Chain และ Base, ที่อยู่ ZTPHY |
| **Base Ecosystem** | ZETAPHY Swap (หมวด DeFi) หรือ Neuro (หมวด Infra) |
| **BNB Chain DappBay** | หมวด Bridge / Infrastructure |
| **GeckoTerminal** (Update token info) | ต้องมีลายเซ็นยืนยันความเป็นเจ้าของจาก BscScan หรือ BaseScan ก่อน (`scripts/token-listing.js 3`) |
| **CoinGecko, CoinMarketCap** | รอให้มีการเทรดจริงหลายสัปดาห์ก่อน ถ้ายื่นเร็วกว่านั้นมักโดนปฏิเสธ |

## เครื่องมือค้นหา

- **Google Search Console:** เพิ่มเว็บ `https://neuro.sawasdeecoin.com` (ยืนยันด้วย DNS TXT ใน Cloudflare) แล้วไปที่เมนู Sitemaps ส่ง `reports/sitemap.xml` และ `sitemap.xml` จากนั้นทำซ้ำกับ `https://app.sawasdeecoin.com`
- **Bing Webmaster Tools:** กด "Import from Google Search Console" ได้ในคลิกเดียว
