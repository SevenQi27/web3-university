// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IDemoUniversityCompletion {
    function confirmCompletion(address student, uint256 courseId)
        external
        returns (uint256 tokenId);
}

/// @notice Live-testnet fallback used while Chainlink Functions is unavailable.
/// @dev It keeps the same frontend entrypoint as CourseCompletionOracle, but does
///      not claim to provide decentralized verification.
contract DemoCompletionOracle {
    IDemoUniversityCompletion public immutable university;
    uint256 private _nonce;

    error InvalidAddress();

    event DemoCompletionConfirmed(
        bytes32 indexed requestId,
        address indexed student,
        uint256 indexed courseId,
        uint256 certificateTokenId
    );

    constructor(IDemoUniversityCompletion university_) {
        if (address(university_) == address(0)) revert InvalidAddress();
        university = university_;
    }

    function requestMyCompletion(uint256 courseId)
        external
        returns (bytes32 requestId)
    {
        requestId = keccak256(
            abi.encodePacked(block.chainid, address(this), msg.sender, courseId, ++_nonce)
        );
        uint256 tokenId = university.confirmCompletion(msg.sender, courseId);
        emit DemoCompletionConfirmed(requestId, msg.sender, courseId, tokenId);
    }
}
