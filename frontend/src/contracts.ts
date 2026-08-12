import { getAddress, isAddress, parseAbi, zeroAddress, type Address } from "viem";

function envAddress(value: string | undefined): Address {
  if (!value || !isAddress(value)) return zeroAddress;
  return getAddress(value);
}

export const universityAddress = envAddress(
  import.meta.env.VITE_UNIVERSITY_ADDRESS,
);
export const ydTokenAddress = envAddress(import.meta.env.VITE_YD_TOKEN_ADDRESS);
export const certificateAddress = envAddress(
  import.meta.env.VITE_CERTIFICATE_ADDRESS,
);
export const faucetAddress = envAddress(import.meta.env.VITE_YD_FAUCET_ADDRESS);
export const completionOracleAddress = envAddress(
  import.meta.env.VITE_COMPLETION_ORACLE_ADDRESS,
);
export const completionOracleMode =
  import.meta.env.VITE_COMPLETION_ORACLE_MODE === "chainlink"
    ? "chainlink"
    : "demo";

export const contractsConfigured =
  universityAddress !== zeroAddress &&
  ydTokenAddress !== zeroAddress &&
  certificateAddress !== zeroAddress &&
  faucetAddress !== zeroAddress;

export const universityAbi = parseAbi([
  "struct Course { uint256 id; address publisher; uint256 price; uint64 createdAt; uint8 status; string title; string description; string videoURI; string certificateImageURI; }",
  "struct Purchase { uint256 paidAmount; uint64 purchasedAt; bool completed; uint256 certificateTokenId; }",
  "struct Comment { uint256 id; address author; uint64 createdAt; string content; }",
  "function DEFAULT_ADMIN_ROLE() view returns (bytes32)",
  "function PUBLISHER_ROLE() view returns (bytes32)",
  "function COMPLETION_ORACLE_ROLE() view returns (bytes32)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function publisherApplications(address account) view returns (bool)",
  "function usernames(address account) view returns (string)",
  "function getCourses() view returns (Course[])",
  "function getPurchase(address student, uint256 courseId) view returns (Purchase)",
  "function getComments(uint256 courseId) view returns (Comment[])",
  "function requestPublisher()",
  "function approvePublisher(address publisher)",
  "function requestCourse(string title, string description, string videoURI, string certificateImageURI, uint256 price) returns (uint256 courseId)",
  "function setCourseStatus(uint256 courseId, uint8 status)",
  "function buyCourse(uint256 courseId)",
  "function addComment(uint256 courseId, string content)",
  "function setUsername(string username)",
  "function confirmCompletion(address student, uint256 courseId) returns (uint256 tokenId)",
  "event CourseRequested(uint256 indexed courseId, address indexed publisher, uint256 price, string title)",
  "event CourseStatusChanged(uint256 indexed courseId, uint8 status, address indexed admin)",
  "event CoursePurchased(uint256 indexed courseId, address indexed buyer, address indexed publisher, uint256 paidAmount, uint256 purchasedAt)",
  "event CommentAdded(uint256 indexed courseId, uint256 indexed commentId, address indexed author, string content, uint256 createdAt)",
  "event CourseCompleted(uint256 indexed courseId, address indexed student, uint256 indexed certificateTokenId, uint256 completedAt)",
  "event UsernameChanged(address indexed account, string username)",
]);

export const ydTokenAbi = parseAbi([
  "function symbol() view returns (string)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

export const faucetAbi = parseAbi([
  "function hasClaimed(address account) view returns (bool)",
  "function claim()",
]);

export const certificateAbi = parseAbi([
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function tokenURI(uint256 tokenId) view returns (string)",
]);

export const completionOracleAbi = parseAbi([
  "function requestMyCompletion(uint256 courseId) returns (bytes32 requestId)",
]);

export type ChainCourse = {
  id: bigint;
  publisher: Address;
  price: bigint;
  createdAt: bigint;
  status: number;
  title: string;
  description: string;
  videoURI: string;
  certificateImageURI: string;
};

export type ChainPurchase = {
  paidAmount: bigint;
  purchasedAt: bigint;
  completed: boolean;
  certificateTokenId: bigint;
};

export type ChainComment = {
  id: bigint;
  author: Address;
  createdAt: bigint;
  content: string;
};
