// How to fix what the audit reports: one entry per tool/rule, in plain words, English and Thai.
//
// Used by report.js in REPORT.md (each open Critical/High finding and a "How to fix" section for every
// rule with an open Medium-or-higher finding), the Thai summary, and the SARIF rule help that GitHub code
// scanning shows next to each alert. It is guidance for a person, never applied automatically: a tool
// finding can be a false positive, and the right fix depends on what the code is meant to do.
//
// Keys are `tool:rule` exactly as lib/findings.js writes them. Dependency scanners (npm-audit,
// osv-scanner, govulncheck) share one entry: the fix is to move to the fixed version.

const R = {
  // ---- reentrancy and external calls
  'slither:reentrancy-eth': {
    en: 'Follow checks-effects-interactions: update all state (balances, flags, counters) before the external call, or put a reentrancy guard (OpenZeppelin `ReentrancyGuard`, `nonReentrant`) on every function that shares that state.',
    th: 'ทำตามลำดับ checks-effects-interactions: อัปเดต state ทั้งหมด (ยอดคงเหลือ, flag, ตัวนับ) ก่อนเรียกสัญญาภายนอก หรือใส่ตัวกัน reentrancy (OpenZeppelin `ReentrancyGuard`, `nonReentrant`) ให้ทุกฟังก์ชันที่ใช้ state ชุดเดียวกัน',
    example: '// before: (bool ok,) = to.call{value: amt}(""); balance[to] = 0;\nbalance[to] = 0;            // effect first\n(bool ok,) = to.call{value: amt}("");\nrequire(ok, "send failed");',
  },
  'slither:reentrancy-no-eth': { same: 'slither:reentrancy-eth' },
  'slither:reentrancy-balance': {
    en: 'A balance read before an external call may be stale after it. Read the balance after the call, or compare the balance before and after the call to measure what really arrived (fee-on-transfer and callback tokens).',
    th: 'ยอดที่อ่านก่อนเรียกสัญญาภายนอกอาจไม่ตรงแล้วหลังเรียก ให้อ่านยอดหลังการเรียก หรือเทียบยอดก่อนและหลังเพื่อวัดจำนวนที่เข้ามาจริง (เหรียญที่หักค่าธรรมเนียมตอนโอน หรือมี callback)',
    example: 'uint256 before = token.balanceOf(address(this));\ntoken.safeTransferFrom(msg.sender, address(this), amount);\nuint256 received = token.balanceOf(address(this)) - before;',
  },
  'aderyn:reentrancy-state-change': { same: 'slither:reentrancy-eth' },
  // ---- sending value
  'slither:arbitrary-send-eth': {
    en: 'Make sure the receiver of ETH cannot be chosen by an arbitrary caller: restrict the function (owner/role), or send only to a stored address or to msg.sender for an amount the contract recorded for them. If the receiver is meant to be caller-chosen (refunds, withdrawals of their own funds), record that decision in triage with the reason.',
    th: 'ตรวจว่าผู้เรียกทั่วไปเลือกผู้รับ ETH เองไม่ได้: จำกัดสิทธิ์ฟังก์ชัน (owner/role) หรือส่งเฉพาะที่อยู่ที่บันทึกไว้ หรือส่งให้ msg.sender ตามยอดที่สัญญาบันทึกไว้ให้เขา ถ้าตั้งใจให้ผู้เรียกเลือกผู้รับ (คืนเงิน, ถอนเงินของตัวเอง) ให้บันทึกการตัดสินใน triage พร้อมเหตุผล',
  },
  'slither:arbitrary-send-erc20': {
    en: 'Never pass a caller-supplied `from` to `transferFrom`: anyone who approved this contract can be drained. Use `msg.sender` as `from`, or check a signature/permit from `from`.',
    th: 'อย่าส่ง `from` ที่ผู้เรียกกำหนดเองเข้า `transferFrom`: ทุกคนที่เคย approve สัญญานี้จะถูกดูดเหรียญได้ ใช้ `msg.sender` เป็น `from` หรือตรวจลายเซ็น/permit ของ `from`',
    example: 'token.safeTransferFrom(msg.sender, address(this), amount); // not (from, ...)',
  },
  'slither:arbitrary-send-erc20-permit': { same: 'slither:arbitrary-send-erc20' },
  'aderyn:eth-send-unchecked-address': {
    en: 'The ETH receiver comes from an argument nobody checks. Restrict who can call, reject address(0), and send only to an address the contract recorded or to msg.sender.',
    th: 'ที่อยู่ผู้รับ ETH มาจากอาร์กิวเมนต์ที่ไม่มีใครตรวจ จำกัดผู้เรียก ปฏิเสธ address(0) และส่งเฉพาะไปยังที่อยู่ที่สัญญาบันทึกไว้หรือ msg.sender',
  },
  'slither:unchecked-transfer': {
    en: 'Check the return value of ERC-20 `transfer`/`transferFrom`; some tokens return false instead of reverting. Use OpenZeppelin `SafeERC20` (`safeTransfer`, `safeTransferFrom`).',
    th: 'ตรวจค่าที่คืนจาก `transfer`/`transferFrom` ของ ERC-20 เพราะบางเหรียญคืน false แทนการ revert ให้ใช้ OpenZeppelin `SafeERC20` (`safeTransfer`, `safeTransferFrom`)',
    example: 'using SafeERC20 for IERC20;\ntoken.safeTransfer(to, amount);',
  },
  'slither:unchecked-lowlevel': {
    en: 'Check the success flag of every low-level call and revert (or handle) when it is false.',
    th: 'ตรวจค่า success ของ low-level call ทุกครั้ง และ revert (หรือจัดการ) เมื่อเป็น false',
    example: '(bool ok, ) = target.call(data);\nrequire(ok, "call failed");',
  },
  'slither:unchecked-send': { same: 'slither:unchecked-lowlevel' },
  'slither:low-level-calls': { same: 'slither:unchecked-lowlevel' },
  'slither:msg-value-in-nonpayable': {
    en: 'msg.value is always 0 in a non-payable function. Make the function payable if it should take ETH, or remove the msg.value logic.',
    th: 'ในฟังก์ชันที่ไม่ใช่ payable ค่า msg.value เป็น 0 เสมอ ถ้าต้องรับ ETH ให้ทำเป็น payable ถ้าไม่ต้อง ให้ลบส่วนที่ใช้ msg.value ออก',
  },
  'slither:msg-value-loop': {
    en: 'msg.value inside a loop is counted once per iteration: the same ETH pays many times. Sum what each iteration needs and compare the total with msg.value once.',
    th: 'ใช้ msg.value ในลูปทำให้ ETH ก้อนเดียวถูกนับซ้ำทุกรอบ ให้รวมยอดที่แต่ละรอบต้องใช้ แล้วเทียบผลรวมกับ msg.value ครั้งเดียว',
  },
  'aderyn:contract-locks-ether': {
    en: 'The contract can receive ETH but has no way to send it out. Add a restricted withdraw function, or remove `payable`/`receive` if it should never hold ETH.',
    th: 'สัญญารับ ETH ได้แต่ไม่มีทางส่งออก ให้เพิ่มฟังก์ชันถอนที่จำกัดสิทธิ์ หรือเอา `payable`/`receive` ออกถ้าไม่ควรถือ ETH',
  },
  'slither:locked-ether': { same: 'aderyn:contract-locks-ether' },
  // ---- access control and dangerous opcodes
  'slither:suicidal': {
    en: 'Anyone can call selfdestruct. Remove selfdestruct (it is deprecated since EIP-6780), or restrict it to a role behind a timelock.',
    th: 'ใครก็เรียก selfdestruct ได้ ให้ลบ selfdestruct ออก (เลิกใช้ตั้งแต่ EIP-6780) หรือจำกัดให้ role ที่อยู่หลัง timelock',
  },
  'slither:controlled-delegatecall': {
    en: 'delegatecall to a caller-chosen target runs their code with this contract\'s storage and funds. Only delegatecall to fixed, trusted implementations, and restrict who can set them.',
    th: 'delegatecall ไปยังที่อยู่ที่ผู้เรียกเลือกเอง ทำให้โค้ดของเขาทำงานด้วย storage และเงินของสัญญานี้ ให้ delegatecall ไปยัง implementation ที่กำหนดตายตัวและเชื่อถือได้เท่านั้น และจำกัดผู้ที่ตั้งค่าได้',
  },
  'slither:delegatecall-loop': { same: 'slither:msg-value-loop' },
  'slither:tx-origin': {
    en: 'Do not use tx.origin for authorization: a contract the user calls can act as them. Use msg.sender.',
    th: 'อย่าใช้ tx.origin ตรวจสิทธิ์ เพราะสัญญาที่ผู้ใช้เรียกสามารถทำแทนเขาได้ ให้ใช้ msg.sender',
  },
  'slither:protected-vars': {
    en: 'A variable marked as protected is written by a function without the required modifier. Add the access check to that function.',
    th: 'ตัวแปรที่ระบุว่าต้องป้องกันถูกเขียนโดยฟังก์ชันที่ไม่มี modifier ตรวจสิทธิ์ ให้เพิ่มการตรวจสิทธิ์ในฟังก์ชันนั้น',
  },
  'slither:unused-return': {
    en: 'The return value of an external call is ignored. Use it, or check it: for ERC-20 `approve`, use a safe-approve helper that accepts tokens returning nothing (USDT) and reverts on `false`.',
    th: 'ค่าที่ external call คืนมาถูกทิ้ง ให้นำไปใช้หรือตรวจ สำหรับ `approve` ของ ERC-20 ให้ใช้ helper แบบ safe-approve ที่รับเหรียญที่ไม่คืนค่า (USDT) และ revert เมื่อได้ `false`',
  },
  'slither:incorrect-equality': {
    en: 'A strict `==` on a balance can be made unreachable: anyone can send tokens directly, or force ETH in with selfdestruct. Compare with `>=` / `<=`, or track the amount in your own variable.',
    th: '`==` แบบตรงตัวกับยอดคงเหลือ อาจไม่มีวันเป็นจริง เพราะใครก็ส่งเหรียญเข้าตรงๆ หรือบังคับส่ง ETH ด้วย selfdestruct ได้ ให้เทียบด้วย `>=` / `<=` หรือเก็บยอดในตัวแปรของสัญญาเอง',
  },
  'semgrep:exact-balance-check': { same: 'slither:incorrect-equality' },
  'semgrep:missing-assignment': {
    en: 'A statement `x == y;` compares and drops the result, where an assignment `x = y;` was meant.',
    th: 'คำสั่ง `x == y;` เป็นการเปรียบเทียบแล้วทิ้งผล ทั้งที่ตั้งใจจะกำหนดค่า `x = y;`',
  },
  'slither:missing-zero-check': {
    en: 'An address parameter is stored without checking it against address(0): a mistake can burn funds or lock an admin role for good. Add `require(x != address(0))` before storing it.',
    th: 'พารามิเตอร์ address ถูกเก็บโดยไม่ตรวจว่าเป็น address(0) หรือไม่ ใส่ผิดครั้งเดียวอาจทำให้เงินหายหรือล็อกสิทธิ์ admin ถาวร ให้เพิ่ม `require(x != address(0))` ก่อนเก็บ',
  },
  'aderyn:unprotected-initializer': {
    en: 'An init function can be called by anyone, again, after deployment (the Parity multisig hack of 2017). Let it run only once (OpenZeppelin `initializer`, or a flag set on the first call) and call it from the constructor or the deploy transaction.',
    th: 'ฟังก์ชัน init ถูกเรียกซ้ำได้โดยใครก็ได้หลัง deploy (แบบเหตุแฮก Parity multisig ปี 2017) ให้รันได้ครั้งเดียว (`initializer` ของ OpenZeppelin หรือ flag ที่ตั้งในการเรียกครั้งแรก) และเรียกจาก constructor หรือในธุรกรรม deploy',
  },
  'slither:unprotected-upgrade': {
    en: 'The implementation can be initialized or upgraded by anyone. Call `_disableInitializers()` in the implementation constructor and restrict `upgradeTo` to a role.',
    th: 'ใครก็ initialize หรืออัปเกรด implementation ได้ ให้เรียก `_disableInitializers()` ใน constructor ของ implementation และจำกัด `upgradeTo` ให้เฉพาะ role',
  },
  // ---- storage and initialization
  'slither:uninitialized-state': {
    en: 'A state variable is read but never set, so it is always zero. Set it in the constructor/initializer, or make it a constant if the zero value is intended.',
    th: 'ตัวแปร state ถูกอ่านแต่ไม่เคยถูกตั้งค่า จึงเป็นศูนย์เสมอ ให้ตั้งค่าใน constructor/initializer หรือทำเป็น constant ถ้าตั้งใจให้เป็นศูนย์',
  },
  'slither:uninitialized-storage': {
    en: 'An uninitialized storage pointer writes over slot 0. Declare it `memory`, or point it at a real storage variable.',
    th: 'storage pointer ที่ไม่ได้กำหนดค่าจะเขียนทับ slot 0 ให้ประกาศเป็น `memory` หรือชี้ไปที่ตัวแปร storage จริง',
  },
  'slither:uninitialized-local': {
    en: 'Initialize the local variable explicitly so the intent is clear.',
    th: 'กำหนดค่าตัวแปรภายในให้ชัดเจน เพื่อให้เห็นเจตนา',
  },
  // ---- encoding, arithmetic, assembly
  'slither:encode-packed-collision': {
    en: 'abi.encodePacked of two or more dynamic values (string, bytes, arrays) can collide ("a","bc" = "ab","c"). Use abi.encode for hashes and signatures.',
    th: 'abi.encodePacked ของค่าแบบ dynamic ตั้งแต่ 2 ค่า (string, bytes, array) ชนกันได้ ("a","bc" = "ab","c") ให้ใช้ abi.encode สำหรับ hash และลายเซ็น',
    example: 'keccak256(abi.encode(name, symbol)); // not abi.encodePacked',
  },
  'aderyn:abi-encode-packed-hash-collision': { same: 'slither:encode-packed-collision' },
  'aderyn:unsafe-casting': {
    en: 'Casting to a smaller integer type silently cuts the high bits. Use OpenZeppelin `SafeCast` (e.g. `toUint128`), which reverts on overflow, or check the range first.',
    th: 'การแปลงเป็นชนิดจำนวนเต็มที่เล็กลงจะตัดบิตบนทิ้งเงียบๆ ให้ใช้ OpenZeppelin `SafeCast` (เช่น `toUint128`) ซึ่ง revert เมื่อเกิน หรือตรวจช่วงก่อนแปลง',
    example: 'using SafeCast for uint256;\nuint128 x = value.toUint128();',
  },
  'slither:incorrect-exp': {
    en: '`^` is bitwise XOR in Solidity, not a power. Use `**` for exponentiation (e.g. `10 ** 18`).',
    th: '`^` ใน Solidity คือ XOR ไม่ใช่การยกกำลัง ให้ใช้ `**` (เช่น `10 ** 18`)',
  },
  'aderyn:incorrect-caret-operator': { same: 'slither:incorrect-exp' },
  'slither:divide-before-multiply': {
    en: 'Dividing before multiplying loses precision. Multiply first, or use `Math.mulDiv`.',
    th: 'หารก่อนคูณทำให้เสียความละเอียด ให้คูณก่อน หรือใช้ `Math.mulDiv`',
    example: 'uint256 out = Math.mulDiv(amount, rate, 1e18);',
  },
  'slither:incorrect-return': {
    en: '`return` inside inline assembly ends the whole call, skipping the rest of the caller\'s code. Use `leave` in a Yul function, or move the return out of assembly.',
    th: '`return` ใน inline assembly จะจบการเรียกทั้งหมด ข้ามโค้ดที่เหลือของผู้เรียก ให้ใช้ `leave` ในฟังก์ชัน Yul หรือย้าย return ออกมานอก assembly',
  },
  'aderyn:yul-return': { same: 'slither:incorrect-return' },
  'slither:shadowing-state': {
    en: 'A state variable in a child contract hides one in the parent; the parent\'s code uses the other copy. Rename it, or remove the duplicate.',
    th: 'ตัวแปร state ในสัญญาลูกซ้อนทับตัวในสัญญาแม่ ทำให้โค้ดของแม่ใช้อีกตัวหนึ่ง ให้เปลี่ยนชื่อหรือลบตัวที่ซ้ำ',
  },
  'aderyn:reused-contract-name': {
    en: 'Two contracts share a name, so tools and artifacts can pick the wrong one. Give each a unique name.',
    th: 'มีสัญญาสองตัวชื่อซ้ำกัน เครื่องมือและ artifact อาจเลือกผิดตัว ให้ตั้งชื่อไม่ซ้ำกัน',
  },
  // ---- randomness and time
  'slither:weak-prng': {
    en: 'block.timestamp, blockhash and prevrandao can be predicted or influenced by block producers. Use a verifiable random source (a VRF, or commit-reveal) for anything of value.',
    th: 'block.timestamp, blockhash และ prevrandao ถูกคาดเดาหรือถูกผู้ผลิตบล็อกปรับได้ สำหรับสิ่งที่มีมูลค่าให้ใช้แหล่งสุ่มที่ตรวจสอบได้ (VRF หรือ commit-reveal)',
  },
  'aderyn:weak-randomness': { same: 'slither:weak-prng' },
  'slither:timestamp': {
    en: 'Block producers can shift block.timestamp by a few seconds. Avoid exact-time comparisons for value; allow a margin, or use block numbers where that fits.',
    th: 'ผู้ผลิตบล็อกเลื่อน block.timestamp ได้ไม่กี่วินาที อย่าเทียบเวลาแบบตรงเป๊ะในเรื่องที่มีมูลค่า ให้เผื่อช่วงเวลา หรือใช้หมายเลขบล็อกเมื่อเหมาะสม',
  },
  // ---- SMTChecker
  'smtchecker:overflow': {
    en: 'The prover found inputs that overflow. Bound the inputs with require(), or restructure the arithmetic; do not wrap it in unchecked.',
    th: 'ตัวพิสูจน์พบค่าที่ทำให้ overflow ให้จำกัดค่าด้วย require() หรือจัดการคำนวณใหม่ อย่าครอบด้วย unchecked',
  },
  'smtchecker:underflow': { same: 'smtchecker:overflow' },
  'smtchecker:division-by-zero': {
    en: 'The prover found a path that divides by zero. Check the divisor first (require(d != 0)).',
    th: 'ตัวพิสูจน์พบทางที่หารด้วยศูนย์ ให้ตรวจตัวหารก่อน (require(d != 0))',
  },
  'smtchecker:assertion-violation': {
    en: 'The prover found inputs that break an assert(). The counterexample in the report shows them: fix the logic, or turn the assert into a require() if those inputs are invalid calls.',
    th: 'ตัวพิสูจน์พบค่าที่ทำให้ assert() ไม่จริง ดูตัวอย่างค่าที่ทำให้ผิดในรายงาน แล้วแก้ตรรกะ หรือเปลี่ยน assert เป็น require() ถ้าค่าเหล่านั้นเป็นการเรียกที่ไม่ถูกต้อง',
  },
  'smtchecker:out-of-bounds-access': {
    en: 'The prover found an index past the end of an array. Check the index against the length first.',
    th: 'ตัวพิสูจน์พบ index ที่เกินความยาว array ให้ตรวจ index กับความยาวก่อนใช้',
  },
};

const DEPENDENCY = {
  en: 'A dependency has a published vulnerability. Upgrade it to the fixed version named in the finding (npm: update the direct dependency or add an `overrides` entry, then regenerate the lockfile; Go: `go get module@fixed && go mod tidy`). If no fixed version exists, check whether your code reaches the vulnerable function and record the decision in triage.',
  th: 'dependency มีช่องโหว่ที่ประกาศแล้ว ให้อัปเกรดเป็นเวอร์ชันที่แก้แล้วตามที่ระบุในรายการ (npm: อัปเดต dependency โดยตรงหรือเพิ่ม `overrides` แล้วสร้าง lockfile ใหม่; Go: `go get module@fixed && go mod tidy`) ถ้ายังไม่มีเวอร์ชันที่แก้ ให้ตรวจว่าโค้ดเรียกถึงฟังก์ชันที่มีช่องโหว่หรือไม่ แล้วบันทึกการตัดสินใน triage',
};
const DEPENDENCY_TOOLS = new Set(['npm-audit', 'osv-scanner', 'govulncheck']);

/** Fix guidance for a finding (or a { tool, rule }), or null when there is no entry for its rule. */
export function remediation(f) {
  if (DEPENDENCY_TOOLS.has(f?.tool)) return DEPENDENCY;
  let e = R[`${f?.tool}:${f?.rule}`];
  for (let hop = 0; e?.same && hop < 3; hop++) e = R[e.same];
  return e && !e.same ? e : null;
}

/** Every catalog key, for tests. */
export const REMEDIATION_KEYS = Object.keys(R);
