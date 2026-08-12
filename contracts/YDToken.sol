// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @notice Testnet-only course payment token with a fixed initial supply.
contract YDToken is ERC20, Ownable {
    uint256 public constant INITIAL_SUPPLY = 10_000_000 ether;

    constructor(address initialOwner)
        ERC20("Web3 University YD", "YD")
        Ownable(initialOwner)
    {
        _mint(initialOwner, INITIAL_SUPPLY);
    }
}
