# ความพร้อมรับควอนตัม: จาก 55 ไป 100

ZETAPHY วัดความพร้อมรับคอมพิวเตอร์ควอนตัมด้วยตัวเลขเดียว คือคะแนนความพร้อมของตารางจุดเสี่ยง
(`zetaphy-network/src/qsafe/inventory.js`, `zetaphy qsafe inventory`) ตอนนี้ได้ **55 / 100**

คะแนนนี้ตั้งใจให้ตรงความจริง ทั้ง 27 แถวมีสถานะที่เทสต์ตรวจกับโค้ดจริง
(`pq` 1, `hybrid` 0.8, `partial` 0.4, `classical` 0) ถ่วงน้ำหนักตามสิ่งที่ผู้โจมตีจะได้ในวัน Q-day
(critical 5, high 3, medium 2, low 1) แถวจะขยับก็ต่อเมื่อสิ่งที่มันอธิบายเปลี่ยนจริงเท่านั้น
วันนี้ยังไม่มีใครทำได้ 100 เพราะหลายแถวขึ้นกับเชนอื่น เบราว์เซอร์ MetaMask หรือ CometBFT

## ส่วนที่ปลอดภัยจากควอนตัมแล้ว

- บัญชี ML-DSA-44 แบบ native (`zetaphy pq native`), กระเป๋าเว็บ, Snap, PQ settlement, กุญแจที่เก็บไว้, attestation
- ทุกโหวตบล็อกมีลายเซ็น ML-DSA-44 และทุกบล็อกมีใบรับรอง (`hybrid`)
- ความถูกต้องของรีลีส: สคริปต์ติดตั้งถูกตรึงด้วย SHA-256 (`hybrid`)
- บัญชี operator ของ validator บน mainnet ถูกล็อกควอนตัมกับบัญชี ML-DSA-44 แล้ว (2026-12-03, `hybrid`: validator ที่เข้ามาภายหลังต้องล็อกของตัวเอง)
- การซื้อขายออฟไลน์: ZetaphyPQCheques และ ZetaphyPQOfflineOrders อยู่บน mainnet และแท็บ Offline ของ hub ใช้สัญญาทั้งสองแล้ว ตรวจ ML-DSA-44 ด้วย precompile ไม่ใช้ ecrecover (2026-12-03, `hybrid`: EIP-2612 permit ยังใช้ ecrecover)

## อะไรทำให้คะแนนขึ้น และใครทำ

แต้มคือสิ่งที่แถวนั้นทำให้เสียอยู่ตอนนี้ (จาก 100)

### ผู้ดูแลและทีม (ไม่ต้องเขียนโค้ดใหม่)

| แถว | แต้ม | ต้องทำ |
|---|---|---|
| governance-signers | 3.8 | เปลี่ยนเจ้าของที่เป็น EOA ของ timelock และ multisig ทุกตัวเป็นบัญชี PQ หรือ QuantumWallet |
| oracles | 2.3 | ให้ relayer ของ ZetaphyPythRelay ทุกตัวเป็นบัญชี PQ (`setRelayer`) แล้วถอด EOA ออก (`zetaphy oracle … --pq`) |
| hyperlane-ism | 3.8 | ให้ vault ฝั่ง ZETAPHY ใช้ `PQAndIsm` (ECDSA **และ** ผู้อนุมัติ ML-DSA แบบ native): [SAPHAN-PQ-INBOUND.th.md](SAPHAN-PQ-INBOUND.th.md) |
| p2p-transport | 1.5 | รัน `zetaphy-chain/wireguard/pq-link.sh` ทุกคู่ validator–sentry |
| double-sign-evidence | 2.3 | โหวต `gov.sh pq-evidence on` พร้อมข้อเสนอ Q-day |
| frost-cosign | 1.5 | คณะกรรมการลงทะเบียนกุญแจ ML-DSA และกระเป๋าตั้ง `pqOnly` |

ทำครบชุดนี้ คะแนนจะขึ้นไปราว **70**

### โค้ดที่ยังต้องเขียน

| แถว | แต้ม | งาน |
|---|---|---|
| ibc-relayer | 2.5 | สร้าง MsgUpdateClient / MsgRecvPacket ให้บัญชี PQ native (`pqsubmit.js` เซ็น เรียง sequence และลองซ้ำได้แล้ว) แล้วทดสอบบนเชน |
| hyperlane-relayer | 0.8 | ส่งข้อความของ agent เข้า `zetaphy bridge deliver` (ส่งด้วย ML-DSA) แล้วเลิกใช้ EOA ฝั่ง ZETAPHY |
| mempool-privacy | 1.3 | mempool เข้ารหัสด้วย ML-KEM |
| zk-groth16 | 2.5 | ใช้ proof แบบ STARK (อิง hash) แทน Groth16 |

### นอก ZETAPHY (ทำได้แค่รอหรือขอ)

| แถว | แต้ม | รอ |
|---|---|---|
| ibc-light-clients | 3.8 | เชนอื่นใช้ light client ที่ตรวจใบรับรอง ML-DSA ของ ZETAPHY |
| remote-chain-custody | 3.8 | Ethereum / BNB / Base เอง |
| evm-accounts | 3.8 | ผู้ถือทุกคนล็อกหรือ pre-commit บัญชี แล้วโหวต Q-day |
| injected-wallets | 2.3 | MetaMask อนุญาต ZETAPHY Snap |
| passkeys-p256 | 2.5 | WebAuthn แบบ post-quantum (FIDO) |
| tls | 1.5 | กระเป๋าและเบราว์เซอร์รองรับ ML-KEM และใบรับรอง PQ ใน Web PKI |
| consensus-votes, validator-remote-signer | 2.8 | กุญแจ consensus แบบ ML-DSA ใน CometBFT |
| release-integrity | 0.8 | เครื่องมือเซ็นรีลีสแบบ SLH-DSA |

## ล็อกควอนตัมบัญชี operator ของ validator

รันบนเครื่องที่จะเก็บผู้ควบคุม (Oracle Cloud Shell ไม่ใช่คอมของคุณ) พิมพ์ passphrase ใน `read -rs` เท่านั้น
ไม่ต้องวางที่ไหน

1. สร้างผู้ควบคุม (บัญชี ML-DSA-44) ปิดผนึกด้วย passphrase:
   ```
   read -rs ZETAPHY_PASSPHRASE; export ZETAPHY_PASSPHRASE
   export ZETAPHY_RPC=https://rpc.sawasdeecoin.com ZETAPHY_CHAIN_ID=zetaphy_3659-1
   node cli.js pq native
   ```
2. สำรอง `~/.zetaphy/pq.seed.json` และ passphrase ลงกระดาษ เก็บสองที่ ถ้าหายบัญชี operator ก็หายด้วย
3. ส่ง ZTPHY ให้ผู้ควบคุมเล็กน้อย แล้วให้มันส่งธุรกรรมหนึ่งครั้ง (เชนรับเฉพาะผู้ควบคุมที่เคยส่งธุรกรรมแล้ว)
4. บน validator: `gov.sh quantum-lock <controller zetaphy1…>` ขั้นนี้ถาวร

หลังล็อก ให้โหวตจากเครื่องของผู้ควบคุม:

```
zetaphy pq native vote <proposal id> yes --as <operator 0x… หรือ zetaphy1…>
```

โหวตจะผ่าน gov precompile `0x…0805` โดย `as_owner` = operator จึงนับเป็นโหวตของ operator (และ stake ของมัน)
ตั้งแต่นั้น `gov.sh vote` ด้วยกุญแจเดิมจะถูกปฏิเสธ การยื่นข้อเสนอและ unjail ก็ทำแบบเดียวกัน:

```
zetaphy pq native propose <proposal.json | https URL> --as <operator>   # ผ่าน submitProposal ของ gov precompile; มัดจำจากไฟล์ หรือ --deposit
zetaphy pq native unjail --as <operator>                                # ผ่าน slashing precompile 0x…0806
```
