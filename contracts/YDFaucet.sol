// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice One-time testnet YD distribution for the public course demo.
contract YDFaucet is Ownable {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    uint256 public claimAmount;
    mapping(address account => bool claimed) public hasClaimed;

    error AlreadyClaimed(address account);
    error InvalidAmount();

    event TokensClaimed(address indexed account, uint256 amount);
    event ClaimAmountChanged(uint256 previousAmount, uint256 newAmount);

    constructor(address initialOwner, IERC20 token_, uint256 claimAmount_)
        Ownable(initialOwner)
    {
        if (address(token_) == address(0) || claimAmount_ == 0) {
            revert InvalidAmount();
        }
        token = token_;
        claimAmount = claimAmount_;
    }

    function claim() external {
        if (hasClaimed[msg.sender]) revert AlreadyClaimed(msg.sender);
        hasClaimed[msg.sender] = true;
        token.safeTransfer(msg.sender, claimAmount);
        emit TokensClaimed(msg.sender, claimAmount);
    }

    function setClaimAmount(uint256 newAmount) external onlyOwner {
        if (newAmount == 0) revert InvalidAmount();
        uint256 previous = claimAmount;
        claimAmount = newAmount;
        emit ClaimAmountChanged(previous, newAmount);
    }
}
