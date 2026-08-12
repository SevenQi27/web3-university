// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IFunctionsFulfillment {
    function handleOracleFulfillment(
        bytes32 requestId,
        bytes memory response,
        bytes memory err
    ) external;
}

contract MockFunctionsRouter {
    uint256 private _nonce;
    bytes32 public lastRequestId;

    function sendRequest(
        uint64,
        bytes calldata,
        uint16,
        uint32,
        bytes32
    ) external returns (bytes32 requestId) {
        requestId = keccak256(
            abi.encode(block.chainid, msg.sender, ++_nonce)
        );
        lastRequestId = requestId;
    }

    function fulfill(
        address client,
        bytes32 requestId,
        bytes calldata response,
        bytes calldata err
    ) external {
        IFunctionsFulfillment(client).handleOracleFulfillment(
            requestId,
            response,
            err
        );
    }
}
