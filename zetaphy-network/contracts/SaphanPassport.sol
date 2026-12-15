// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title SaphanPassportToken: a bridged token whose holder's safety rules travel with it to every chain
/// @notice TESTNET ONLY, not audited (docs/SAPHAN-GUARD.md, item 11).
///         A holder sets a policy: a daily limit, a delay and a recaller. Sends within the day's limit go at once;
///         a send over it waits `delay` seconds (pending) and the recaller can pull it back meanwhile; after that
///         anyone completes it. Tightening a policy is immediate, loosening waits `delay` (and the recaller can stop
///         it), so a thief with the holder's key cannot just switch it off.
///         The part no bridge has: the policy is in the bridge message. bridgeBurn (the bridge, with the holder's
///         allowance; the amount counts against the day's limit, so bridging is not a way around it) returns the
///         holder's policy when the holder bridges to their own address; bridgeMint on the other chain applies it
///         there (and only ever tightens one already set). The recaller can be the holder's SaphanAccount: the same
///         address on every chain (SaphanAccounts.sol), controlled from ZETAPHY, e.g. by SaphanPanic (item 8).
///         Limits: a thief can still move up to the daily limit per day; a token without this contract on the other
///         side (a plain ERC-20) carries no policy; integrators (DEXes, vaults) see a pending send as a transfer to
///         this contract and must not assume the receiver got it at once.
contract SaphanPassportToken {
    struct Policy { uint128 dailyLimit; uint32 delay; address recaller; } // dailyLimit 0: no policy
    struct Pending { address from; address to; uint128 amount; uint64 readyAt; uint8 state; address recaller; }
    struct Spent { uint64 day; uint128 amount; }
    struct Scheduled { Policy policy; uint64 at; }

    uint32 public constant MAX_DELAY = 30 days;
    uint8 public constant WAITING = 1;
    uint8 public constant DONE = 2;
    uint8 public constant RECALLED = 3;

    string public name;
    string public symbol;
    uint8 public immutable decimals;
    uint256 public totalSupply;
    address public governance;
    address public bridge;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => Policy) private _policy;
    mapping(address => Spent) public spent;
    mapping(address => Scheduled) private _scheduled;
    mapping(uint256 => Pending) public pending;
    uint256 public pendingCount;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event PolicySet(address indexed holder, Policy policy);
    event PolicyScheduled(address indexed holder, Policy policy, uint64 at);
    event PolicyCancelled(address indexed holder);
    event Queued(uint256 indexed id, address indexed from, address indexed to, uint256 amount, uint64 readyAt);
    event Completed(uint256 indexed id);
    event Recalled(uint256 indexed id);
    event BridgedOut(address indexed from, address indexed to, uint256 amount, Policy policy);
    event BridgedIn(address indexed to, uint256 amount, Policy policy);
    event BridgeSet(address bridge);

    error NotGovernance();
    error NotBridge();
    error NotRecaller();
    error BadPolicy();
    error OverLimit();
    error NotWaiting();
    error TooEarly();
    error NoSchedule();
    error Balance();
    error Allowance();

    modifier onlyGov() { if (msg.sender != governance) revert NotGovernance(); _; }

    constructor(string memory name_, string memory symbol_, uint8 decimals_, address governance_) {
        require(governance_ != address(0), "gov");
        name = name_;
        symbol = symbol_;
        decimals = decimals_;
        governance = governance_;
    }

    function setBridge(address b) external onlyGov { bridge = b; emit BridgeSet(b); }
    function setGovernance(address g) external onlyGov { require(g != address(0), "zero"); governance = g; }

    function policyOf(address holder) external view returns (Policy memory) { return _policy[holder]; }
    function scheduledOf(address holder) external view returns (Policy memory policy, uint64 at) { Scheduled storage s = _scheduled[holder]; return (s.policy, s.at); }

    /// What is left of today's limit (type(uint256).max with no policy).
    function remainingToday(address holder) public view returns (uint256) {
        Policy storage p = _policy[holder];
        if (p.dailyLimit == 0) return type(uint256).max;
        Spent storage s = spent[holder];
        uint256 used = s.day == block.timestamp / 1 days ? s.amount : 0;
        return used >= p.dailyLimit ? 0 : p.dailyLimit - used;
    }

    // ------------------------------------------------------------------ ERC-20
    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }
    function transfer(address to, uint256 value) external returns (bool) { _send(msg.sender, to, value); return true; }
    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        _spendAllowance(from, value);
        _send(from, to, value);
        return true;
    }

    // ------------------------------------------------------------------ policy
    function _tighter(Policy memory o, Policy memory n) private pure returns (bool) {
        if (n.dailyLimit == 0) return o.dailyLimit == 0 && n.delay == 0 && n.recaller == address(0);
        return (o.dailyLimit == 0 || n.dailyLimit <= o.dailyLimit) && n.delay >= o.delay && (o.recaller == address(0) || n.recaller == o.recaller);
    }

    /// Tightening applies now; anything else waits the current delay (the recaller can cancel it meanwhile).
    function setPolicy(Policy calldata p) external {
        if (p.delay > MAX_DELAY || (p.dailyLimit != 0 && (p.delay == 0 || p.recaller == address(0)))) revert BadPolicy();
        Policy memory o = _policy[msg.sender];
        if (_tighter(o, p)) {
            _policy[msg.sender] = p;
            delete _scheduled[msg.sender];
            emit PolicySet(msg.sender, p);
        } else {
            uint64 at = uint64(block.timestamp) + o.delay;
            _scheduled[msg.sender] = Scheduled(p, at);
            emit PolicyScheduled(msg.sender, p, at);
        }
    }

    /// Anyone, once its time came: the scheduled (looser) policy applies.
    function applyPolicy(address holder) external {
        Scheduled storage s = _scheduled[holder];
        if (s.at == 0) revert NoSchedule();
        if (block.timestamp < s.at) revert TooEarly();
        Policy memory p = s.policy;
        _policy[holder] = p;
        delete _scheduled[holder];
        emit PolicySet(holder, p);
    }

    function cancelPolicy(address holder) external {
        if (msg.sender != _policy[holder].recaller && msg.sender != holder) revert NotRecaller();
        if (_scheduled[holder].at == 0) revert NoSchedule();
        delete _scheduled[holder];
        emit PolicyCancelled(holder);
    }

    // ------------------------------------------------------------------ pending sends
    function complete(uint256 id) external {
        Pending storage q = pending[id];
        if (q.state != WAITING) revert NotWaiting();
        if (block.timestamp < q.readyAt) revert TooEarly();
        q.state = DONE;
        _move(address(this), q.to, q.amount);
        emit Completed(id);
    }

    function recall(uint256 id) external {
        Pending storage q = pending[id];
        if (q.state != WAITING) revert NotWaiting();
        if (msg.sender != q.recaller) revert NotRecaller();
        if (block.timestamp >= q.readyAt) revert TooEarly();
        q.state = RECALLED;
        _move(address(this), q.from, q.amount);
        emit Recalled(id);
    }

    // ------------------------------------------------------------------ bridge
    /// The bridge takes `amount` from `from` (with its allowance) to send to `to` on another chain. It counts against
    /// today's limit (over it: refused, wait or send less). The policy goes in the message when `to` is `from`.
    function bridgeBurn(address from, address to, uint256 amount) external returns (Policy memory carried) {
        if (msg.sender != bridge || bridge == address(0)) revert NotBridge();
        _spendAllowance(from, amount);
        if (!_withinLimit(from, amount)) revert OverLimit();
        if (balanceOf[from] < amount) revert Balance();
        balanceOf[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
        if (to == from) carried = _policy[from];
        emit BridgedOut(from, to, amount, carried);
    }

    /// The bridge mints what arrived; the carried policy applies to `to` (it only ever tightens one already set).
    function bridgeMint(address to, uint256 amount, Policy calldata carried) external {
        if (msg.sender != bridge || bridge == address(0)) revert NotBridge();
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
        if (carried.dailyLimit != 0 && carried.delay <= MAX_DELAY && carried.delay != 0 && carried.recaller != address(0)) {
            Policy memory o = _policy[to];
            Policy memory n = carried;
            if (o.dailyLimit != 0) {
                n.dailyLimit = o.dailyLimit < carried.dailyLimit ? o.dailyLimit : carried.dailyLimit;
                n.delay = o.delay > carried.delay ? o.delay : carried.delay;
                n.recaller = o.recaller;
            }
            _policy[to] = n;
            delete _scheduled[to]; // a looser policy waiting there does not survive a stricter one arriving
            emit PolicySet(to, n);
        }
        emit BridgedIn(to, amount, carried);
    }

    // ------------------------------------------------------------------ internals
    function _spendAllowance(address from, uint256 value) private {
        uint256 a = allowance[from][msg.sender];
        if (a != type(uint256).max) {
            if (a < value) revert Allowance();
            allowance[from][msg.sender] = a - value;
        }
    }

    function _withinLimit(address from, uint256 amount) private returns (bool) {
        Policy storage p = _policy[from];
        if (p.dailyLimit == 0) return true;
        if (amount > remainingToday(from)) return false;
        Spent storage s = spent[from];
        uint64 today = uint64(block.timestamp / 1 days);
        if (s.day != today) { s.day = today; s.amount = 0; }
        s.amount += uint128(amount);
        return true;
    }

    function _send(address from, address to, uint256 value) private {
        if (to == address(this) || value > type(uint128).max) revert Balance();
        if (_withinLimit(from, value)) { _move(from, to, value); return; }
        Policy storage p = _policy[from];
        _move(from, address(this), value);
        uint256 id = pendingCount++;
        uint64 readyAt = uint64(block.timestamp) + p.delay;
        pending[id] = Pending(from, to, uint128(value), readyAt, WAITING, p.recaller);
        emit Queued(id, from, to, value, readyAt);
    }

    function _move(address from, address to, uint256 value) private {
        if (balanceOf[from] < value) revert Balance();
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}
