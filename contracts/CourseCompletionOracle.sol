// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {FunctionsClient} from "@chainlink/contracts/src/v0.8/functions/v1_3_0/FunctionsClient.sol";
import {FunctionsRequest} from "@chainlink/contracts/src/v0.8/functions/v1_0_0/libraries/FunctionsRequest.sol";

interface IWeb3UniversityCompletion {
    function confirmCompletion(address student, uint256 courseId)
        external
        returns (uint256 tokenId);
}

/// @notice Chainlink Functions adapter for an off-chain course-completion API.
/// @dev The API is an oracle input, while purchase/completion/certificate state remains on-chain.
contract CourseCompletionOracle is FunctionsClient, AccessControl {
    using FunctionsRequest for FunctionsRequest.Request;
    using Strings for address;
    using Strings for uint256;

    struct PendingRequest {
        address student;
        uint256 courseId;
    }

    string public constant DEFAULT_SOURCE =
        "const wallet=args[0];const courseId=args[1];const base=args[2];"
        "const res=await Functions.makeHttpRequest({url:`${base}?wallet=${wallet}&courseId=${courseId}`});"
        "if(res.error){throw Error('completion API failed');}"
        "return Functions.encodeUint256(res.data.completed?1:0);";

    IWeb3UniversityCompletion public immutable university;
    uint64 public subscriptionId;
    uint32 public callbackGasLimit;
    bytes32 public donId;
    string public completionApi;
    string public source;

    mapping(bytes32 requestId => PendingRequest request) public pendingRequests;

    error InvalidAddress();
    error InvalidConfiguration();
    error UnknownRequest(bytes32 requestId);

    event OracleConfigurationChanged(
        uint64 subscriptionId,
        bytes32 donId,
        uint32 callbackGasLimit,
        string completionApi
    );
    event CompletionRequested(
        bytes32 indexed requestId,
        address indexed student,
        uint256 indexed courseId
    );
    event CompletionVerified(
        bytes32 indexed requestId,
        address indexed student,
        uint256 indexed courseId,
        uint256 certificateTokenId
    );
    event CompletionRejected(
        bytes32 indexed requestId,
        address indexed student,
        uint256 indexed courseId,
        bytes errorData
    );

    constructor(
        address router,
        address initialAdmin,
        IWeb3UniversityCompletion university_,
        uint64 subscriptionId_,
        bytes32 donId_,
        uint32 callbackGasLimit_,
        string memory completionApi_
    ) FunctionsClient(router) {
        if (
            router == address(0) ||
            initialAdmin == address(0) ||
            address(university_) == address(0)
        ) revert InvalidAddress();

        university = university_;
        source = DEFAULT_SOURCE;
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _setConfiguration(
            subscriptionId_,
            donId_,
            callbackGasLimit_,
            completionApi_
        );
    }

    function requestMyCompletion(uint256 courseId)
        external
        returns (bytes32 requestId)
    {
        return _requestCompletion(msg.sender, courseId);
    }

    function requestCompletionFor(address student, uint256 courseId)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
        returns (bytes32 requestId)
    {
        if (student == address(0)) revert InvalidAddress();
        return _requestCompletion(student, courseId);
    }

    function setConfiguration(
        uint64 subscriptionId_,
        bytes32 donId_,
        uint32 callbackGasLimit_,
        string calldata completionApi_
    ) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setConfiguration(
            subscriptionId_,
            donId_,
            callbackGasLimit_,
            completionApi_
        );
    }

    function setSource(string calldata source_)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (bytes(source_).length == 0) revert InvalidConfiguration();
        source = source_;
    }

    function _requestCompletion(address student, uint256 courseId)
        private
        returns (bytes32 requestId)
    {
        if (!_isConfigured()) revert InvalidConfiguration();

        FunctionsRequest.Request memory request;
        request.initializeRequestForInlineJavaScript(source);
        string[] memory args = new string[](3);
        args[0] = student.toHexString();
        args[1] = courseId.toString();
        args[2] = completionApi;
        request.setArgs(args);

        requestId = _sendRequest(
            request.encodeCBOR(),
            subscriptionId,
            callbackGasLimit,
            donId
        );
        pendingRequests[requestId] = PendingRequest({
            student: student,
            courseId: courseId
        });
        emit CompletionRequested(requestId, student, courseId);
    }

    function _fulfillRequest(
        bytes32 requestId,
        bytes memory response,
        bytes memory err
    ) internal override {
        PendingRequest memory pending = pendingRequests[requestId];
        if (pending.student == address(0)) revert UnknownRequest(requestId);
        delete pendingRequests[requestId];

        if (err.length != 0 || response.length != 32) {
            emit CompletionRejected(
                requestId,
                pending.student,
                pending.courseId,
                err
            );
            return;
        }

        uint256 completed = abi.decode(response, (uint256));
        if (completed != 1) {
            emit CompletionRejected(
                requestId,
                pending.student,
                pending.courseId,
                bytes("course not completed")
            );
            return;
        }

        uint256 tokenId = university.confirmCompletion(
            pending.student,
            pending.courseId
        );
        emit CompletionVerified(
            requestId,
            pending.student,
            pending.courseId,
            tokenId
        );
    }

    function _setConfiguration(
        uint64 subscriptionId_,
        bytes32 donId_,
        uint32 callbackGasLimit_,
        string memory completionApi_
    ) private {
        subscriptionId = subscriptionId_;
        donId = donId_;
        callbackGasLimit = callbackGasLimit_;
        completionApi = completionApi_;
        emit OracleConfigurationChanged(
            subscriptionId_,
            donId_,
            callbackGasLimit_,
            completionApi_
        );
    }

    function _isConfigured() private view returns (bool) {
        return
            subscriptionId != 0 &&
            donId != bytes32(0) &&
            callbackGasLimit != 0 &&
            bytes(completionApi).length != 0;
    }
}
