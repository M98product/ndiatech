// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ObsydLocker — verrouillage à durée et burn de tokens ERC-20
/// @notice Contrat immuable, sans admin, sans frais. Les tokens verrouillés ne
///         peuvent être retirés QUE par le propriétaire du lock après la date
///         de déverrouillage. Les tokens brûlés sont envoyés à 0x…dEaD.
/// @dev    Compatible Elysium (chainId 99901) et HyperEVM (chainId 999).
interface IERC20 {
    function balanceOf(address) external view returns (uint256);
}

contract ObsydLocker {
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    struct Lock {
        address token;
        address owner;
        uint256 amount;
        uint64 lockedAt;
        uint64 unlockAt;
        bool withdrawn;
        string label;
    }

    Lock[] private _locks;
    mapping(address => uint256[]) private _byOwner;
    mapping(address => uint256[]) private _byToken;

    /// @notice Montant actuellement verrouillé par token
    mapping(address => uint256) public totalLocked;
    /// @notice Montant total brûlé via ce contrat, par token
    mapping(address => uint256) public totalBurned;

    uint256 private _status = 1;

    event Locked(uint256 indexed id, address indexed token, address indexed owner, uint256 amount, uint64 unlockAt, string label);
    event Withdrawn(uint256 indexed id, address indexed token, address indexed owner, uint256 amount);
    event Extended(uint256 indexed id, uint64 oldUnlockAt, uint64 newUnlockAt);
    event Increased(uint256 indexed id, uint256 added);
    event LockTransferred(uint256 indexed id, address indexed from, address indexed to);
    event Burned(address indexed token, address indexed from, uint256 amount);

    error ZeroAmount();
    error BadUnlock();
    error NotOwner();
    error StillLocked();
    error AlreadyWithdrawn();
    error TransferFailed();
    error Reentrancy();
    error BadId();
    error ZeroAddress();

    modifier nonReentrant() {
        if (_status != 1) revert Reentrancy();
        _status = 2;
        _;
        _status = 1;
    }

    // ───────────────────────────── LOCK ─────────────────────────────

    function lock(address token, uint256 amount, uint64 unlockAt, string calldata label)
        external
        nonReentrant
        returns (uint256 id)
    {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        if (unlockAt <= block.timestamp) revert BadUnlock();

        uint256 received = _pull(token, msg.sender, amount);

        id = _locks.length;
        _locks.push(Lock({
            token: token,
            owner: msg.sender,
            amount: received,
            lockedAt: uint64(block.timestamp),
            unlockAt: unlockAt,
            withdrawn: false,
            label: label
        }));
        _byOwner[msg.sender].push(id);
        _byToken[token].push(id);
        totalLocked[token] += received;

        emit Locked(id, token, msg.sender, received, unlockAt, label);
    }

    function withdraw(uint256 id) external nonReentrant {
        Lock storage l = _get(id);
        if (l.owner != msg.sender) revert NotOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (block.timestamp < l.unlockAt) revert StillLocked();

        l.withdrawn = true;
        totalLocked[l.token] -= l.amount;
        _push(l.token, msg.sender, l.amount);

        emit Withdrawn(id, l.token, msg.sender, l.amount);
    }

    function extend(uint256 id, uint64 newUnlockAt) external {
        Lock storage l = _get(id);
        if (l.owner != msg.sender) revert NotOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (newUnlockAt <= l.unlockAt) revert BadUnlock();
        emit Extended(id, l.unlockAt, newUnlockAt);
        l.unlockAt = newUnlockAt;
    }

    function increase(uint256 id, uint256 amount) external nonReentrant {
        Lock storage l = _get(id);
        if (l.owner != msg.sender) revert NotOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (amount == 0) revert ZeroAmount();
        uint256 received = _pull(l.token, msg.sender, amount);
        l.amount += received;
        totalLocked[l.token] += received;
        emit Increased(id, received);
    }

    function transferLock(uint256 id, address to) external {
        Lock storage l = _get(id);
        if (l.owner != msg.sender) revert NotOwner();
        if (l.withdrawn) revert AlreadyWithdrawn();
        if (to == address(0)) revert ZeroAddress();
        l.owner = to;
        _byOwner[to].push(id);
        emit LockTransferred(id, msg.sender, to);
    }

    // ───────────────────────────── BURN ─────────────────────────────

    /// @notice Brûle `amount` tokens de l'appelant en les envoyant à 0x…dEaD
    function burn(address token, uint256 amount) external nonReentrant {
        if (token == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        uint256 before = IERC20(token).balanceOf(DEAD);
        _callToken(token, abi.encodeWithSelector(0x23b872dd, msg.sender, DEAD, amount)); // transferFrom
        uint256 burned = IERC20(token).balanceOf(DEAD) - before;
        totalBurned[token] += burned;
        emit Burned(token, msg.sender, burned);
    }

    // ───────────────────────────── VIEWS ────────────────────────────

    function locksCount() external view returns (uint256) {
        return _locks.length;
    }

    function getLock(uint256 id) external view returns (Lock memory) {
        if (id >= _locks.length) revert BadId();
        return _locks[id];
    }

    /// @notice Locks dont `owner` est (ou a été) propriétaire — filtrer côté front sur `owner`
    function getLockIdsByOwner(address owner) external view returns (uint256[] memory) {
        return _byOwner[owner];
    }

    function getLockIdsByToken(address token) external view returns (uint256[] memory) {
        return _byToken[token];
    }

    function getLocks(uint256[] calldata ids) external view returns (Lock[] memory out) {
        out = new Lock[](ids.length);
        for (uint256 i; i < ids.length; ++i) {
            if (ids[i] >= _locks.length) revert BadId();
            out[i] = _locks[ids[i]];
        }
    }

    /// @notice Pagination de tous les locks (du plus récent au plus ancien)
    function getRecentLocks(uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids, Lock[] memory out)
    {
        uint256 n = _locks.length;
        if (offset >= n) return (new uint256[](0), new Lock[](0));
        uint256 count = n - offset < limit ? n - offset : limit;
        ids = new uint256[](count);
        out = new Lock[](count);
        for (uint256 i; i < count; ++i) {
            uint256 id = n - 1 - offset - i;
            ids[i] = id;
            out[i] = _locks[id];
        }
    }

    // ─────────────────────────── INTERNAL ───────────────────────────

    function _get(uint256 id) private view returns (Lock storage) {
        if (id >= _locks.length) revert BadId();
        return _locks[id];
    }

    /// @dev Supporte les tokens à frais de transfert : on compte ce qui est réellement reçu
    function _pull(address token, address from, uint256 amount) private returns (uint256) {
        uint256 before = IERC20(token).balanceOf(address(this));
        _callToken(token, abi.encodeWithSelector(0x23b872dd, from, address(this), amount));
        uint256 received = IERC20(token).balanceOf(address(this)) - before;
        if (received == 0) revert ZeroAmount();
        return received;
    }

    function _push(address token, address to, uint256 amount) private {
        _callToken(token, abi.encodeWithSelector(0xa9059cbb, to, amount)); // transfer
    }

    function _callToken(address token, bytes memory data) private {
        if (token.code.length == 0) revert TransferFailed();
        (bool ok, bytes memory ret) = token.call(data);
        if (!ok || (ret.length != 0 && !abi.decode(ret, (bool)))) revert TransferFailed();
    }
}
