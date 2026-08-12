// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface ICourseCertificate {
    function mintCertificate(
        address student,
        uint256 courseId,
        string calldata courseTitle,
        string calldata imageURI
    ) external returns (uint256 tokenId);
}

contract Web3University is AccessControl, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant PUBLISHER_ROLE = keccak256("PUBLISHER_ROLE");
    bytes32 public constant COMPLETION_ORACLE_ROLE =
        keccak256("COMPLETION_ORACLE_ROLE");
    uint256 public constant MAX_COMMENT_BYTES = 280;

    enum CourseStatus {
        Pending,
        Active,
        Rejected,
        Inactive
    }

    struct Course {
        uint256 id;
        address publisher;
        uint256 price;
        uint64 createdAt;
        CourseStatus status;
        string title;
        string description;
        string videoURI;
        string certificateImageURI;
    }

    struct Purchase {
        uint256 paidAmount;
        uint64 purchasedAt;
        bool completed;
        uint256 certificateTokenId;
    }

    struct Comment {
        uint256 id;
        address author;
        uint64 createdAt;
        string content;
    }

    IERC20 public immutable paymentToken;
    ICourseCertificate public immutable certificate;
    address public treasury;

    uint256 private _nextCourseId = 1;
    uint256 private _nextCommentId = 1;
    uint256[] private _courseIds;

    mapping(uint256 courseId => Course course) private _courses;
    mapping(address student => mapping(uint256 courseId => Purchase purchase))
        private _purchases;
    mapping(uint256 courseId => Comment[] comments) private _comments;
    mapping(address account => bool pending) public publisherApplications;
    mapping(address account => string username) public usernames;

    error InvalidAddress();
    error InvalidCourse(uint256 courseId);
    error InvalidPrice();
    error InvalidStatus(uint256 courseId, CourseStatus actual);
    error AlreadyPurchased(address student, uint256 courseId);
    error NotPurchased(address student, uint256 courseId);
    error AlreadyCompleted(address student, uint256 courseId);
    error EmptyText();
    error CommentTooLong(uint256 actual, uint256 maximum);

    event PublisherRequested(address indexed applicant);
    event PublisherApproved(address indexed publisher, address indexed admin);
    event CourseRequested(
        uint256 indexed courseId,
        address indexed publisher,
        uint256 price,
        string title
    );
    event CourseStatusChanged(
        uint256 indexed courseId,
        CourseStatus status,
        address indexed admin
    );
    event CoursePurchased(
        uint256 indexed courseId,
        address indexed buyer,
        address indexed publisher,
        uint256 paidAmount,
        uint256 purchasedAt
    );
    event CommentAdded(
        uint256 indexed courseId,
        uint256 indexed commentId,
        address indexed author,
        string content,
        uint256 createdAt
    );
    event CourseCompleted(
        uint256 indexed courseId,
        address indexed student,
        uint256 indexed certificateTokenId,
        uint256 completedAt
    );
    event UsernameChanged(address indexed account, string username);
    event TreasuryChanged(address indexed previousTreasury, address indexed newTreasury);

    constructor(
        address initialAdmin,
        IERC20 paymentToken_,
        ICourseCertificate certificate_,
        address treasury_
    ) {
        if (
            initialAdmin == address(0) ||
            address(paymentToken_) == address(0) ||
            address(certificate_) == address(0) ||
            treasury_ == address(0)
        ) revert InvalidAddress();

        paymentToken = paymentToken_;
        certificate = certificate_;
        treasury = treasury_;
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
        _grantRole(PUBLISHER_ROLE, initialAdmin);
        _grantRole(COMPLETION_ORACLE_ROLE, initialAdmin);
    }

    function requestPublisher() external {
        publisherApplications[msg.sender] = true;
        emit PublisherRequested(msg.sender);
    }

    function approvePublisher(address publisher)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (publisher == address(0)) revert InvalidAddress();
        publisherApplications[publisher] = false;
        _grantRole(PUBLISHER_ROLE, publisher);
        emit PublisherApproved(publisher, msg.sender);
    }

    function requestCourse(
        string calldata title,
        string calldata description,
        string calldata videoURI,
        string calldata certificateImageURI,
        uint256 price
    ) external onlyRole(PUBLISHER_ROLE) returns (uint256 courseId) {
        if (bytes(title).length == 0 || bytes(videoURI).length == 0) {
            revert EmptyText();
        }
        if (price == 0) revert InvalidPrice();

        courseId = _nextCourseId++;
        _courses[courseId] = Course({
            id: courseId,
            publisher: msg.sender,
            price: price,
            createdAt: uint64(block.timestamp),
            status: CourseStatus.Pending,
            title: title,
            description: description,
            videoURI: videoURI,
            certificateImageURI: certificateImageURI
        });
        _courseIds.push(courseId);
        emit CourseRequested(courseId, msg.sender, price, title);
    }

    function setCourseStatus(uint256 courseId, CourseStatus status)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _requireCourse(courseId);
        _courses[courseId].status = status;
        emit CourseStatusChanged(courseId, status, msg.sender);
    }

    function buyCourse(uint256 courseId) external nonReentrant {
        _requireCourse(courseId);
        Course storage course = _courses[courseId];
        if (course.status != CourseStatus.Active) {
            revert InvalidStatus(courseId, course.status);
        }

        Purchase storage purchase = _purchases[msg.sender][courseId];
        if (purchase.purchasedAt != 0) {
            revert AlreadyPurchased(msg.sender, courseId);
        }

        uint256 paidAmount = course.price;
        purchase.paidAmount = paidAmount;
        purchase.purchasedAt = uint64(block.timestamp);
        paymentToken.safeTransferFrom(msg.sender, treasury, paidAmount);

        emit CoursePurchased(
            courseId,
            msg.sender,
            course.publisher,
            paidAmount,
            block.timestamp
        );
    }

    function addComment(uint256 courseId, string calldata content) external {
        _requirePurchased(msg.sender, courseId);
        uint256 length = bytes(content).length;
        if (length == 0) revert EmptyText();
        if (length > MAX_COMMENT_BYTES) {
            revert CommentTooLong(length, MAX_COMMENT_BYTES);
        }

        uint256 commentId = _nextCommentId++;
        _comments[courseId].push(
            Comment({
                id: commentId,
                author: msg.sender,
                createdAt: uint64(block.timestamp),
                content: content
            })
        );
        emit CommentAdded(
            courseId,
            commentId,
            msg.sender,
            content,
            block.timestamp
        );
    }

    function setUsername(string calldata username) external {
        uint256 length = bytes(username).length;
        if (length == 0 || length > 64) revert EmptyText();
        usernames[msg.sender] = username;
        emit UsernameChanged(msg.sender, username);
    }

    function confirmCompletion(address student, uint256 courseId)
        external
        onlyRole(COMPLETION_ORACLE_ROLE)
        returns (uint256 tokenId)
    {
        _requireCourse(courseId);
        _requirePurchased(student, courseId);
        Purchase storage purchase = _purchases[student][courseId];
        if (purchase.completed) {
            revert AlreadyCompleted(student, courseId);
        }

        Course storage course = _courses[courseId];
        tokenId = certificate.mintCertificate(
            student,
            courseId,
            course.title,
            course.certificateImageURI
        );
        purchase.completed = true;
        purchase.certificateTokenId = tokenId;
        emit CourseCompleted(courseId, student, tokenId, block.timestamp);
    }

    function setTreasury(address newTreasury)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (newTreasury == address(0)) revert InvalidAddress();
        address previous = treasury;
        treasury = newTreasury;
        emit TreasuryChanged(previous, newTreasury);
    }

    function getCourse(uint256 courseId)
        external
        view
        returns (Course memory)
    {
        _requireCourse(courseId);
        return _courses[courseId];
    }

    function getCourses() external view returns (Course[] memory result) {
        result = new Course[](_courseIds.length);
        for (uint256 i = 0; i < _courseIds.length; i++) {
            result[i] = _courses[_courseIds[i]];
        }
    }

    function getPurchase(address student, uint256 courseId)
        external
        view
        returns (Purchase memory)
    {
        return _purchases[student][courseId];
    }

    function getComments(uint256 courseId)
        external
        view
        returns (Comment[] memory)
    {
        _requireCourse(courseId);
        return _comments[courseId];
    }

    function courseCount() external view returns (uint256) {
        return _courseIds.length;
    }

    function _requireCourse(uint256 courseId) private view {
        if (_courses[courseId].id == 0) revert InvalidCourse(courseId);
    }

    function _requirePurchased(address student, uint256 courseId) private view {
        if (_purchases[student][courseId].purchasedAt == 0) {
            revert NotPurchased(student, courseId);
        }
    }
}
