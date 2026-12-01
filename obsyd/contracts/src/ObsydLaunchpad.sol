// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ObsydToken} from "./ObsydToken.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ObsydLaunchpad
/// @notice Launchpad Obsyd sur Elysium.
///   - Un token se crée en une transaction (avec achat initial optionnel).
///   - Toute la supply est déposée dans son pool, qui trade dès le premier bloc.
///   - Le pool est un AMM x*y=k avec une réserve HYPE virtuelle de départ.
///   - La liquidité est verrouillée pour toujours : aucune fonction ne permet de
///     retirer les réserves d'un pool, ni au créateur ni au propriétaire.
///   - Chaque trade paie un frais en HYPE, partagé entre le créateur et le protocole.
contract ObsydLaunchpad is ReentrancyGuard {
    // ------------------------------------------------------------------ config
    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether;
    uint256 public constant BPS = 10_000;
    uint256 public constant MAX_FEE_BPS = 300; // 3 % maximum, jamais plus

    uint256 public immutable virtualHype; // réserve HYPE virtuelle initiale

    address public owner;
    address public pendingOwner;
    address public treasury;
    uint256 public feeBps;        // frais total sur chaque trade (ex. 100 = 1 %)
    uint256 public creatorShareBps; // part du frais versée au créateur (ex. 5000 = 50 %)
    uint256 public creationFee;   // frais fixe de création en HYPE (peut être 0)

    // ------------------------------------------------------------------- state
    struct Pool {
        address creator;
        uint128 realHype;   // HYPE réellement détenus par le pool
        uint128 tokens;     // tokens détenus par le pool
        uint64 createdAt;
        uint64 trades;
    }

    mapping(address => Pool) public pools;
    address[] public allTokens;

    mapping(address => uint256) public creatorFees; // HYPE réclamables par créateur
    uint256 public protocolFees;                    // HYPE réclamables par le trésor

    uint256 public totalVolumeHype;
    uint256 public totalTrades;

    // ------------------------------------------------------------------ events
    event TokenCreated(
        address indexed token,
        address indexed creator,
        string name,
        string symbol,
        string metadata,
        uint256 timestamp
    );

    event Trade(
        address indexed token,
        address indexed trader,
        bool isBuy,
        uint256 hypeAmount,   // HYPE payés (achat) ou reçus (vente), frais inclus côté achat
        uint256 tokenAmount,
        uint256 fee,
        uint256 reserveHype,  // réserve effective (virtuelle + réelle) après le trade
        uint256 reserveToken,
        uint256 timestamp
    );

    event CreatorFeesClaimed(address indexed creator, uint256 amount);
    event ProtocolFeesClaimed(address indexed treasury, uint256 amount);
    event ConfigUpdated(uint256 feeBps, uint256 creatorShareBps, uint256 creationFee, address treasury);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // ------------------------------------------------------------------ errors
    error NotOwner();
    error UnknownToken();
    error Expired();
    error Slippage();
    error ZeroAmount();
    error BadConfig();
    error BadName();
    error InsufficientCreationFee();
    error TransferFailed();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier notExpired(uint256 deadline) {
        if (block.timestamp > deadline) revert Expired();
        _;
    }

    constructor(
        address treasury_,
        uint256 virtualHype_,
        uint256 feeBps_,
        uint256 creatorShareBps_,
        uint256 creationFee_
    ) {
        if (treasury_ == address(0) || virtualHype_ == 0) revert BadConfig();
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert BadConfig();
        owner = msg.sender;
        treasury = treasury_;
        virtualHype = virtualHype_;
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        creationFee = creationFee_;
        emit OwnershipTransferred(address(0), msg.sender);
        emit ConfigUpdated(feeBps_, creatorShareBps_, creationFee_, treasury_);
    }

    // ================================================================= create

    /// @notice Crée un token et son pool. msg.value - creationFee sert d'achat initial.
    function createToken(
        string calldata name,
        string calldata symbol,
        string calldata metadata,
        uint256 minTokensOut,
        uint256 deadline
    ) external payable nonReentrant notExpired(deadline) returns (address token) {
        uint256 nl = bytes(name).length;
        uint256 sl = bytes(symbol).length;
        if (nl == 0 || nl > 32 || sl == 0 || sl > 12 || bytes(metadata).length > 2048) revert BadName();
        if (msg.value < creationFee) revert InsufficientCreationFee();

        token = address(new ObsydToken(name, symbol, metadata, msg.sender, TOTAL_SUPPLY));

        pools[token] = Pool({
            creator: msg.sender,
            realHype: 0,
            tokens: uint128(TOTAL_SUPPLY),
            createdAt: uint64(block.timestamp),
            trades: 0
        });
        allTokens.push(token);
        protocolFees += creationFee;

        emit TokenCreated(token, msg.sender, name, symbol, metadata, block.timestamp);

        uint256 initialBuy = msg.value - creationFee;
        if (initialBuy > 0) {
            _buy(token, msg.sender, initialBuy, minTokensOut);
        }
    }

    // ================================================================== trade

    function buy(address token, uint256 minTokensOut, uint256 deadline)
        external
        payable
        nonReentrant
        notExpired(deadline)
        returns (uint256 tokensOut)
    {
        if (pools[token].creator == address(0)) revert UnknownToken();
        if (msg.value == 0) revert ZeroAmount();
        tokensOut = _buy(token, msg.sender, msg.value, minTokensOut);
    }

    function sell(address token, uint256 tokenAmount, uint256 minHypeOut, uint256 deadline)
        external
        nonReentrant
        notExpired(deadline)
        returns (uint256 hypeOut)
    {
        Pool storage p = pools[token];
        if (p.creator == address(0)) revert UnknownToken();
        if (tokenAmount == 0) revert ZeroAmount();

        // Le montant reçu est mesuré, pas supposé.
        uint256 before = ObsydToken(token).balanceOf(address(this));
        bool ok = ObsydToken(token).transferFrom(msg.sender, address(this), tokenAmount);
        if (!ok) revert TransferFailed();
        uint256 received = ObsydToken(token).balanceOf(address(this)) - before;

        uint256 effHype = virtualHype + p.realHype;
        uint256 grossOut = (effHype * received) / (uint256(p.tokens) + received);
        if (grossOut > p.realHype) grossOut = p.realHype; // garde-fou, ne doit jamais arriver

        uint256 fee = (grossOut * feeBps) / BPS;
        hypeOut = grossOut - fee;
        if (hypeOut < minHypeOut || hypeOut == 0) revert Slippage();

        p.realHype -= uint128(grossOut);
        p.tokens += uint128(received);
        p.trades += 1;
        _accrueFee(p.creator, fee);
        totalVolumeHype += grossOut;
        totalTrades += 1;

        emit Trade(token, msg.sender, false, hypeOut, received, fee, virtualHype + p.realHype, p.tokens, block.timestamp);

        _sendHype(msg.sender, hypeOut);
    }

    function _buy(address token, address trader, uint256 hypeIn, uint256 minTokensOut)
        internal
        returns (uint256 tokensOut)
    {
        Pool storage p = pools[token];
        uint256 fee = (hypeIn * feeBps) / BPS;
        uint256 netIn = hypeIn - fee;

        uint256 effHype = virtualHype + p.realHype;
        tokensOut = (uint256(p.tokens) * netIn) / (effHype + netIn);
        if (tokensOut < minTokensOut || tokensOut == 0) revert Slippage();

        p.realHype += uint128(netIn);
        p.tokens -= uint128(tokensOut);
        p.trades += 1;
        _accrueFee(p.creator, fee);
        totalVolumeHype += hypeIn;
        totalTrades += 1;

        bool ok = ObsydToken(token).transfer(trader, tokensOut);
        if (!ok) revert TransferFailed();

        emit Trade(token, trader, true, hypeIn, tokensOut, fee, virtualHype + p.realHype, p.tokens, block.timestamp);
    }

    function _accrueFee(address creator, uint256 fee) internal {
        if (fee == 0) return;
        uint256 toCreator = (fee * creatorShareBps) / BPS;
        creatorFees[creator] += toCreator;
        protocolFees += fee - toCreator;
    }

    // ================================================================== fees

    function claimCreatorFees() external nonReentrant {
        uint256 amount = creatorFees[msg.sender];
        if (amount == 0) revert ZeroAmount();
        creatorFees[msg.sender] = 0;
        emit CreatorFeesClaimed(msg.sender, amount);
        _sendHype(msg.sender, amount);
    }

    /// @notice Envoie les frais du protocole au trésor. Appelable par tous :
    ///         les fonds vont toujours au trésor, jamais à l'appelant.
    function claimProtocolFees() external nonReentrant {
        uint256 amount = protocolFees;
        if (amount == 0) revert ZeroAmount();
        protocolFees = 0;
        emit ProtocolFeesClaimed(treasury, amount);
        _sendHype(treasury, amount);
    }

    // ================================================================= views

    function tokenCount() external view returns (uint256) {
        return allTokens.length;
    }

    function getTokens(uint256 offset, uint256 limit) external view returns (address[] memory out) {
        uint256 n = allTokens.length;
        if (offset >= n) return new address[](0);
        uint256 end = offset + limit > n ? n : offset + limit;
        out = new address[](end - offset);
        for (uint256 i = offset; i < end; i++) out[i - offset] = allTokens[i];
    }

    /// @return price prix d'un token en HYPE (18 décimales)
    function priceOf(address token) public view returns (uint256 price) {
        Pool storage p = pools[token];
        if (p.creator == address(0)) revert UnknownToken();
        price = ((virtualHype + p.realHype) * 1e18) / p.tokens;
    }

    function quoteBuy(address token, uint256 hypeIn) external view returns (uint256 tokensOut, uint256 fee) {
        Pool storage p = pools[token];
        if (p.creator == address(0)) revert UnknownToken();
        fee = (hypeIn * feeBps) / BPS;
        uint256 netIn = hypeIn - fee;
        tokensOut = (uint256(p.tokens) * netIn) / (virtualHype + p.realHype + netIn);
    }

    function quoteSell(address token, uint256 tokenIn) external view returns (uint256 hypeOut, uint256 fee) {
        Pool storage p = pools[token];
        if (p.creator == address(0)) revert UnknownToken();
        uint256 grossOut = ((virtualHype + p.realHype) * tokenIn) / (uint256(p.tokens) + tokenIn);
        if (grossOut > p.realHype) grossOut = p.realHype;
        fee = (grossOut * feeBps) / BPS;
        hypeOut = grossOut - fee;
    }

    // ================================================================= admin
    // L'owner ne peut toucher à AUCUNE réserve de pool. Il règle seulement
    // les frais futurs (plafonnés à MAX_FEE_BPS) et l'adresse du trésor.

    function setConfig(uint256 feeBps_, uint256 creatorShareBps_, uint256 creationFee_, address treasury_)
        external
        onlyOwner
    {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS || treasury_ == address(0)) revert BadConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        creationFee = creationFee_;
        treasury = treasury_;
        emit ConfigUpdated(feeBps_, creatorShareBps_, creationFee_, treasury_);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        pendingOwner = newOwner;
        emit OwnershipTransferStarted(owner, newOwner);
    }

    function acceptOwnership() external {
        if (msg.sender != pendingOwner) revert NotOwner();
        emit OwnershipTransferred(owner, msg.sender);
        owner = msg.sender;
        pendingOwner = address(0);
    }

    // ================================================================ helpers

    function _sendHype(address to, uint256 amount) internal {
        (bool ok, ) = payable(to).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    receive() external payable {
        revert(); // aucun HYPE envoyé directement : utiliser buy()
    }
}
