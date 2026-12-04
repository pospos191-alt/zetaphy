// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @title PQApprovalIsm: a Hyperlane security module that passes a message once `threshold` approvers approved its id
/// @notice The approvers are native ML-DSA-44 accounts of ZETAPHY: their approve() transactions are MsgEVMCall
///         signed with ML-DSA and checked by the chain itself, so no ECDSA key can approve a message. Each approver
///         (scripts/pq-approver.js) watches the origin chain, checks the message against the route's own token
///         contract (the Sent event in the same transaction, the body, the limits, Neuro's holds) and only then
///         approves. Governance names approvers that are native ML-DSA accounts (zetaphy_pqAccount: mldsa44).
///
///         It needs no metadata (Hyperlane module type NULL), so Hyperlane's relayer delivers through it unchanged;
///         a message the approvers have not approved yet fails verify() and the relayer retries it later.
///         Use it AND the classical multisig ISM (PQAndIsm): both must pass.
contract PQApprovalIsm {
    uint8 public constant NULL_MODULE = 6;
    uint256 public constant MAX_APPROVERS = 16;

    address public governance; // the ZETAPHY timelock
    address[] private approverList;
    mapping(address => bool) public isApprover;
    uint8 public threshold;
    /// message id (keccak256 of the Hyperlane message) => approver => approved
    mapping(bytes32 => mapping(address => bool)) public approvedBy;

    event Approved(bytes32 indexed id, address indexed by);
    event ApproversSet(address[] approvers, uint8 threshold);
    event GovernanceSet(address governance);

    error NotGovernance();
    error NotApprover();
    error BadSet();

    constructor(address governance_, address[] memory approvers_, uint8 threshold_) {
        if (governance_ == address(0)) revert BadSet();
        governance = governance_;
        _set(approvers_, threshold_);
        emit GovernanceSet(governance_);
    }

    function moduleType() external pure returns (uint8) { return NULL_MODULE; }

    /// An approver: this message id may pass (once `threshold` current approvers said so).
    function approve(bytes32 id) external {
        if (!isApprover[msg.sender]) revert NotApprover();
        if (!approvedBy[id][msg.sender]) {
            approvedBy[id][msg.sender] = true;
            emit Approved(id, msg.sender);
        }
    }

    /// How many of the CURRENT approvers approved `id` (a removed approver no longer counts).
    function approvals(bytes32 id) public view returns (uint256 n) {
        for (uint256 i = 0; i < approverList.length; ++i) if (approvedBy[id][approverList[i]]) ++n;
    }

    function verify(bytes calldata, bytes calldata message) external view returns (bool) {
        return approvals(keccak256(message)) >= threshold;
    }

    function approversAndThreshold() external view returns (address[] memory, uint8) { return (approverList, threshold); }

    function setApprovers(address[] calldata approvers_, uint8 threshold_) external {
        if (msg.sender != governance) revert NotGovernance();
        for (uint256 i = 0; i < approverList.length; ++i) isApprover[approverList[i]] = false;
        delete approverList;
        _set(approvers_, threshold_);
    }

    function setGovernance(address g) external {
        if (msg.sender != governance) revert NotGovernance();
        if (g == address(0)) revert BadSet();
        governance = g;
        emit GovernanceSet(g);
    }

    function _set(address[] memory a, uint8 t) private {
        if (t == 0 || t > a.length || a.length > MAX_APPROVERS) revert BadSet();
        for (uint256 i = 0; i < a.length; ++i) {
            if (a[i] == address(0) || isApprover[a[i]]) revert BadSet();
            isApprover[a[i]] = true;
            approverList.push(a[i]);
        }
        threshold = t;
        emit ApproversSet(a, t);
    }
}
