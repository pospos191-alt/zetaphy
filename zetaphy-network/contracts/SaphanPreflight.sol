// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title SaphanPreflight: a cross-chain call runs only after independent simulators agree what it will do
/// @notice TESTNET ONLY, not audited (docs/SAPHAN-GUARD.md, item 9).
///         Bridges check that a message is authentic; none check what the message will DO when it lands. Here the
///         Saphan Gateway delivers the call (onSaphanCall, with its ETH) and it waits. Simulators (Neuro runners,
///         independent keys) each dry-run it against the destination's current state with simulate() (an eth_call:
///         it runs the calls and always reverts with the outcome, so nothing changes), judge the outcome with their
///         policy (src/saphanpreflight.js) and sign a verdict on the exact calls:
///           - quorum "safe" verdicts  -> execute: the same calls run, and the contract itself enforces the cap the
///                                        simulators saw (ETH out of this contract), all or nothing;
///           - quorum "unsafe" verdicts -> reject: nothing runs, the ETH goes to the refund address;
///           - no quorum before the timeout -> refund (anyone): nothing runs, the ETH goes back.
///         Refunds are owed to the refund address, which withdraws them (one that refuses ETH cannot block an item).
///         data = abi.encode(address refundTo, (address target, uint256 value, bytes data)[] calls).
///         Limits: the state can change between the dry run and the run (the on-chain cap still holds); the
///         simulators are a k-of-n trust assumption (independent operators, not a proof); calls run from this
///         contract, which must hold nothing between calls (anything sent here by mistake could be spent by a call).
contract SaphanPreflight {
    struct Call { address target; uint256 value; bytes data; }
    struct Item { address sender; uint64 timeoutAt; uint8 state; uint256 value; bytes32 dataHash; }

    uint8 public constant PENDING = 1;
    uint8 public constant DONE = 2;
    uint8 public constant REFUNDED = 3;
    uint8 public constant SAFE = 1;
    uint8 public constant UNSAFE = 2;

    address public immutable gateway;        // this chain's SaphanSourceGateway
    uint256 public immutable homeChainId;    // ZETAPHY (77390)
    address public governance;
    uint8 public quorum;
    uint64 public timeout;
    mapping(address => bool) public isSimulator;
    mapping(uint256 => Item) public items;
    mapping(address => uint256) public owed;     // refunds: the refund address withdraws them (a refund address
    uint256 public owedTotal;                    // that refuses ETH cannot block an item)
    uint256 public count;
    uint256 private _lock = 1;

    event Queued(uint256 indexed id, address indexed sender, uint256 value, bytes data);
    event Executed(uint256 indexed id, uint256 ethOut);
    event Rejected(uint256 indexed id);
    event Refunded(uint256 indexed id, address to, uint256 amount);
    event Owed(address indexed to, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount);
    event SimulatorSet(address who, bool on);
    event Config(uint8 quorum, uint64 timeout);

    error NotGateway();
    error NotGovernance();
    error NotPending();
    error BadData();
    error BadVerdict();
    error TooEarly();
    error OverCap(uint256 ethOut, uint256 cap);
    error CallFailed(uint256 index, bytes reason);
    error Simulated(bool ok, uint256 failedIndex, uint256 ethOut, bytes reason);
    error SendFailed();
    error Reentered();

    modifier nonReentrant() { if (_lock != 1) revert Reentered(); _lock = 2; _; _lock = 1; }
    modifier onlyGov() { if (msg.sender != governance) revert NotGovernance(); _; }

    constructor(address gateway_, uint256 homeChainId_, address governance_, uint8 quorum_, uint64 timeout_) {
        require(gateway_ != address(0) && governance_ != address(0) && quorum_ > 0 && timeout_ > 0, "config");
        gateway = gateway_;
        homeChainId = homeChainId_;
        governance = governance_;
        quorum = quorum_;
        timeout = timeout_;
    }

    function setSimulator(address who, bool on) external onlyGov { isSimulator[who] = on; emit SimulatorSet(who, on); }
    function setConfig(uint8 quorum_, uint64 timeout_) external onlyGov {
        require(quorum_ > 0 && timeout_ > 0, "config");
        quorum = quorum_;
        timeout = timeout_;
        emit Config(quorum_, timeout_);
    }
    function setGovernance(address g) external onlyGov { require(g != address(0), "zero"); governance = g; }

    /// The Gateway delivers a call from ZETAPHY: it waits for the simulators.
    function onSaphanCall(uint256 srcChainId, address sender, bytes calldata data) external payable {
        if (msg.sender != gateway || srcChainId != homeChainId) revert NotGateway();
        _decode(data); // malformed data is refused now (the Gateway then keeps the ETH for its revert path)
        uint256 id = count++;
        items[id] = Item(sender, uint64(block.timestamp) + timeout, PENDING, msg.value, keccak256(data));
        emit Queued(id, sender, msg.value, data);
    }

    function onSaphanRevert(address, uint256, bytes calldata) external payable {}

    /// What every simulator signs (raw digest, ECDSA): the item, the exact calls, the verdict and the ETH cap.
    function verdictDigest(uint256 id, bytes calldata data, uint8 verdict, uint256 cap) public view returns (bytes32) {
        return keccak256(abi.encode("ZETAPHY SaphanPreflight v1", block.chainid, address(this), id, keccak256(data), verdict, cap));
    }

    /// eth_call only: runs the item's calls and ALWAYS reverts with Simulated(ok, failedIndex, ethOut, reason).
    function simulate(uint256 id, bytes calldata data) external {
        Item storage it = items[id];
        if (it.state != PENDING || keccak256(data) != it.dataHash) revert NotPending();
        (, Call[] memory calls) = _decode(data);
        uint256 before = address(this).balance;
        for (uint256 i = 0; i < calls.length; i++) {
            (bool ok, bytes memory ret) = calls[i].target.call{value: calls[i].value}(calls[i].data);
            if (!ok) revert Simulated(false, i, before - address(this).balance, ret);
        }
        revert Simulated(true, 0, before - address(this).balance, "");
    }

    /// A quorum of simulators said SAFE with this cap: the calls run (all or nothing); the rest goes to refundTo.
    function execute(uint256 id, bytes calldata data, uint256 cap, bytes[] calldata sigs) external nonReentrant {
        Item storage it = items[id];
        if (it.state != PENDING || keccak256(data) != it.dataHash) revert NotPending();
        _quorum(verdictDigest(id, data, SAFE, cap), sigs);
        it.state = DONE;
        uint256 value = it.value;
        (address refundTo, Call[] memory calls) = _decode(data);
        uint256 before = address(this).balance;
        for (uint256 i = 0; i < calls.length; i++) {
            (bool ok, bytes memory ret) = calls[i].target.call{value: calls[i].value}(calls[i].data);
            if (!ok) revert CallFailed(i, ret);
        }
        uint256 out = before - address(this).balance; // reverts on underflow: nothing may be pulled IN and counted
        if (out > cap || out > value) revert OverCap(out, cap < value ? cap : value);
        emit Executed(id, out);
        _pay(refundTo, value - out);
    }

    /// A quorum of simulators said UNSAFE: nothing runs, the ETH goes back.
    function reject(uint256 id, bytes calldata data, bytes[] calldata sigs) external nonReentrant {
        Item storage it = items[id];
        if (it.state != PENDING || keccak256(data) != it.dataHash) revert NotPending();
        _quorum(verdictDigest(id, data, UNSAFE, 0), sigs);
        emit Rejected(id);
        _refund(it, data, id);
    }

    /// No quorum in time: anyone sends the ETH back.
    function refund(uint256 id, bytes calldata data) external nonReentrant {
        Item storage it = items[id];
        if (it.state != PENDING || keccak256(data) != it.dataHash) revert NotPending();
        if (block.timestamp < it.timeoutAt) revert TooEarly();
        _refund(it, data, id);
    }

    function _refund(Item storage it, bytes calldata data, uint256 id) private {
        it.state = REFUNDED;
        (address refundTo, ) = _decode(data);
        emit Refunded(id, refundTo, it.value);
        _pay(refundTo, it.value);
    }

    function _pay(address to, uint256 amount) private {
        if (amount < 1) return;
        owed[to] += amount;
        owedTotal += amount;
        emit Owed(to, amount);
    }

    /// The caller takes the refunds owed to it.
    function withdraw() external nonReentrant {
        uint256 amount = owed[msg.sender];
        if (amount < 1) revert NotPending();
        owed[msg.sender] = 0;
        owedTotal -= amount;
        emit Withdrawn(msg.sender, amount);
        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert SendFailed();
    }

    function _decode(bytes calldata data) private pure returns (address refundTo, Call[] memory calls) {
        (refundTo, calls) = abi.decode(data, (address, Call[]));
        if (refundTo == address(0)) revert BadData();
    }

    /// Distinct simulators, signatures in strictly increasing signer order.
    function _quorum(bytes32 d, bytes[] calldata sigs) private view {
        address last = address(0);
        uint256 n = 0;
        for (uint256 i = 0; i < sigs.length; i++) {
            address s = _recover(d, sigs[i]);
            if (s <= last || !isSimulator[s]) revert BadVerdict();
            last = s;
            n++;
        }
        if (n < quorum) revert BadVerdict();
    }

    function _recover(bytes32 d, bytes calldata sig) private pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r = bytes32(sig[0:32]);
        bytes32 s = bytes32(sig[32:64]);
        uint8 v = uint8(sig[64]);
        if (uint256(s) > 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0) return address(0);
        return ecrecover(d, v, r, s);
    }
}
