// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title ObsydToken
/// @notice Token créé par le launchpad Obsyd. Supply fixe, entièrement mintée
///         dans le pool du launchpad au déploiement. Aucun mint, aucun owner,
///         aucune taxe : un ERC-20 standard.
/// @dev Le launchpad est pré-autorisé à déplacer les tokens d'un vendeur, ce qui
///      évite une transaction "approve" avant chaque vente. Le launchpad ne
///      prélève que sur msg.sender dans sell(), jamais sur un tiers.
contract ObsydToken is ERC20 {
    address public immutable launchpad;
    address public immutable creator;
    string public metadata; // JSON : image, description, liens

    constructor(
        string memory name_,
        string memory symbol_,
        string memory metadata_,
        address creator_,
        uint256 supply_
    ) ERC20(name_, symbol_) {
        launchpad = msg.sender;
        creator = creator_;
        metadata = metadata_;
        _mint(msg.sender, supply_);
    }

    function allowance(address owner, address spender) public view override returns (uint256) {
        if (spender == launchpad) return type(uint256).max;
        return super.allowance(owner, spender);
    }

    function _spendAllowance(address owner, address spender, uint256 value) internal override {
        if (spender == launchpad) return;
        super._spendAllowance(owner, spender, value);
    }
}
