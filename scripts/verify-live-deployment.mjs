import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  createPublicClient,
  formatEther,
  formatUnits,
  http,
} from "viem";
import { sepolia } from "viem/chains";

const projectRoot = resolve(import.meta.dirname, "..");
const addresses = JSON.parse(
  readFileSync(
    resolve(projectRoot, "ignition/deployments/chain-11155111/deployed_addresses.json"),
    "utf8",
  ),
);
const artifact = (name) =>
  JSON.parse(
    readFileSync(
      resolve(projectRoot, `artifacts/contracts/${name}.sol/${name}.json`),
      "utf8",
    ),
  );

const address = (name) => addresses[`Web3UniversityModule#${name}`];
const rpcUrl =
  process.env.SEPOLIA_PUBLIC_RPC_URL?.trim() ||
  "https://ethereum-sepolia-rpc.publicnode.com";
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

const ydToken = address("YDToken");
const certificate = address("CourseCertificate");
const university = address("Web3University");
const faucet = address("YDFaucet");
const completionOracle = address("DemoCompletionOracle");
const deployer = "0x2e3781f33a49542aa1f51c3fc46aa466c80cb962";

const ydAbi = artifact("YDToken").abi;
const certificateAbi = artifact("CourseCertificate").abi;
const universityAbi = artifact("Web3University").abi;
const faucetAbi = artifact("YDFaucet").abi;
const oracleAbi = artifact("DemoCompletionOracle").abi;

const contractAddresses = Object.values(addresses);
const [
  chainId,
  blockNumber,
  deployerBalance,
  codes,
  totalSupply,
  faucetBalance,
  claimAmount,
  courseCount,
  courses,
  paymentToken,
  universityCertificate,
  faucetToken,
  oracleUniversity,
  minterRole,
  completionRole,
] = await Promise.all([
  client.getChainId(),
  client.getBlockNumber(),
  client.getBalance({ address: deployer }),
  Promise.all(contractAddresses.map((contract) => client.getCode({ address: contract }))),
  client.readContract({ address: ydToken, abi: ydAbi, functionName: "totalSupply" }),
  client.readContract({ address: ydToken, abi: ydAbi, functionName: "balanceOf", args: [faucet] }),
  client.readContract({ address: faucet, abi: faucetAbi, functionName: "claimAmount" }),
  client.readContract({ address: university, abi: universityAbi, functionName: "courseCount" }),
  client.readContract({ address: university, abi: universityAbi, functionName: "getCourses" }),
  client.readContract({ address: university, abi: universityAbi, functionName: "paymentToken" }),
  client.readContract({ address: university, abi: universityAbi, functionName: "certificate" }),
  client.readContract({ address: faucet, abi: faucetAbi, functionName: "token" }),
  client.readContract({ address: completionOracle, abi: oracleAbi, functionName: "university" }),
  client.readContract({ address: certificate, abi: certificateAbi, functionName: "MINTER_ROLE" }),
  client.readContract({ address: university, abi: universityAbi, functionName: "COMPLETION_ORACLE_ROLE" }),
]);

const [canMint, canComplete] = await Promise.all([
  client.readContract({
    address: certificate,
    abi: certificateAbi,
    functionName: "hasRole",
    args: [minterRole, university],
  }),
  client.readContract({
    address: university,
    abi: universityAbi,
    functionName: "hasRole",
    args: [completionRole, completionOracle],
  }),
]);

const sameAddress = (left, right) => left.toLowerCase() === right.toLowerCase();
const checks = {
  isSepolia: chainId === 11155111,
  allContractsHaveCode: codes.every((code) => code && code !== "0x"),
  fixedSupply: totalSupply === 10_000_000n * 10n ** 18n,
  faucetFunded: faucetBalance === 200_000n * 10n ** 18n,
  faucetClaimIs20YD: claimAmount === 20n * 10n ** 18n,
  threeActiveCourses:
    courseCount === 3n && courses.length === 3 && courses.every((course) => course.status === 1),
  universityUsesYD: sameAddress(paymentToken, ydToken),
  universityUsesCertificate: sameAddress(universityCertificate, certificate),
  faucetUsesYD: sameAddress(faucetToken, ydToken),
  oracleUsesUniversity: sameAddress(oracleUniversity, university),
  universityCanMintCertificates: canMint,
  demoOracleCanConfirmCompletion: canComplete,
};

const report = {
  chainId,
  blockNumber,
  deployer,
  deployerBalanceEth: formatEther(deployerBalance),
  addresses,
  yd: {
    totalSupply: formatUnits(totalSupply, 18),
    faucetBalance: formatUnits(faucetBalance, 18),
    claimAmount: formatUnits(claimAmount, 18),
  },
  courses: courses.map((course) => ({
    id: course.id,
    title: course.title,
    priceYD: formatUnits(course.price, 18),
    status: course.status,
  })),
  checks,
};

console.log(
  JSON.stringify(report, (_key, value) => (typeof value === "bigint" ? value.toString() : value), 2),
);

if (Object.values(checks).some((passed) => !passed)) {
  throw new Error("Live Sepolia deployment verification failed");
}
