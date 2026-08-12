// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";

contract CourseCertificate is ERC721, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    struct CertificateData {
        uint256 courseId;
        string courseTitle;
        string imageURI;
        uint64 completedAt;
    }

    uint256 private _nextTokenId = 1;
    mapping(uint256 tokenId => CertificateData data) private _certificates;
    mapping(bytes32 certificateKey => uint256 tokenId) public certificateOf;

    error CertificateAlreadyExists(address student, uint256 courseId);

    constructor(address initialAdmin)
        ERC721("Web3 University Certificate", "W3UC")
    {
        _grantRole(DEFAULT_ADMIN_ROLE, initialAdmin);
    }

    function mintCertificate(
        address student,
        uint256 courseId,
        string calldata courseTitle,
        string calldata imageURI
    ) external onlyRole(MINTER_ROLE) returns (uint256 tokenId) {
        bytes32 key = keccak256(abi.encode(student, courseId));
        if (certificateOf[key] != 0) {
            revert CertificateAlreadyExists(student, courseId);
        }

        tokenId = _nextTokenId++;
        _certificates[tokenId] = CertificateData({
            courseId: courseId,
            courseTitle: courseTitle,
            imageURI: imageURI,
            completedAt: uint64(block.timestamp)
        });
        certificateOf[key] = tokenId;
        _safeMint(student, tokenId);
    }

    function certificateData(uint256 tokenId)
        external
        view
        returns (CertificateData memory)
    {
        _requireOwned(tokenId);
        return _certificates[tokenId];
    }

    function tokenURI(uint256 tokenId)
        public
        view
        override
        returns (string memory)
    {
        _requireOwned(tokenId);
        CertificateData memory data = _certificates[tokenId];
        bytes memory json = abi.encodePacked(
            '{"name":"Web3 University - ',
            data.courseTitle,
            '","description":"On-chain course completion certificate","image":"',
            data.imageURI,
            '","attributes":[{"trait_type":"Course ID","value":"',
            Strings.toString(data.courseId),
            '"},{"trait_type":"Completed At","display_type":"date","value":',
            Strings.toString(data.completedAt),
            "}]}"
        );
        return string.concat(
            "data:application/json;base64,",
            Base64.encode(json)
        );
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControl)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
