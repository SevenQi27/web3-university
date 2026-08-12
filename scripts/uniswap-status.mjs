import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  createPublicClient,
  formatEther,
  formatUnits,
  getAddress,
  http,
  parseAbi,
  parseAbiItem,
  zeroAddress,
} from "viem";
import { sepolia } from "viem/chains";

const projectRoot = resolve(import.meta.dirname, "..");
const addresses = JSON.parse(
  readFileSync(
    resolve(projectRoot, "ignition/deployments/chain-11155111/deployed_addresses.json"),
    "utf8",
  ),
);
const rpcUrl =
  process.env.SEPOLIA_PUBLIC_RPC_URL?.trim() ||
  "https://ethereum-sepolia-rpc.publicnode.com";
const client = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });

const owner = getAddress("0x2e3781f33a49542aa1f51c3fc46aa466c80cb962");
const positionManager = getAddress("0x1238536071E1c677A632429e3655c799b22cDA52");
const factory = getAddress("0x0227628f3F023bb0B980b67D528571c95c6DaC1c");
const weth = getAddress("0xfff9976782d46cc05630d1f6ebab18b2324d6b14");
const yd = getAddress(addresses["Web3UniversityModule#YDToken"]);
const mockUsdc = getAddress(addresses["Web3UniversityModule#MockUSDC"]);
const fee = 3_000;

const erc20Abi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);
const factoryAbi = parseAbi([
  "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address pool)",
]);
const positionManagerAbi = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function positions(uint256 tokenId) view returns (uint96 nonce, address operator, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint128 liquidity, uint256 feeGrowthInside0LastX128, uint256 feeGrowthInside1LastX128, uint128 tokensOwed0, uint128 tokensOwed1)",
]);
const transferEvent = parseAbiItem(
  "event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)",
);

const deploymentFile = resolve(projectRoot, "deployments/uniswap-sepolia.json");
const deployment = existsSync(deploymentFile)
  ? JSON.parse(readFileSync(deploymentFile, "utf8"))
  : undefined;

const readToken = async (address, decimals) => {
  const [balance, allowance] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
    client.readContract({
      address,
      abi: erc20Abi,
      functionName: "allowance",
      args: [owner, positionManager],
    }),
  ]);
  return {
    balance: formatUnits(balance, decimals),
    allowance: formatUnits(allowance, decimals),
  };
};

const [
  blockNumber,
  latestNonce,
  pendingNonce,
  ethBalance,
  wethState,
  ydState,
  usdcState,
  ydWethPool,
  ydUsdcPool,
  lpNftBalance,
] = await Promise.all([
  client.getBlockNumber(),
  client.getTransactionCount({ address: owner, blockTag: "latest" }),
  client.getTransactionCount({ address: owner, blockTag: "pending" }),
  client.getBalance({ address: owner }),
  readToken(weth, 18),
  readToken(yd, 18),
  readToken(mockUsdc, 6),
  client.readContract({
    address: factory,
    abi: factoryAbi,
    functionName: "getPool",
    args: [yd, weth, fee],
  }),
  client.readContract({
    address: factory,
    abi: factoryAbi,
    functionName: "getPool",
    args: [yd, mockUsdc, fee],
  }),
  client.readContract({
    address: positionManager,
    abi: positionManagerAbi,
    functionName: "balanceOf",
    args: [owner],
  }),
]);

const recordedPositions = deployment
  ? await Promise.all(
      deployment.positions.map(async (record) => {
        const tokenId = BigInt(record.tokenId);
        const [positionOwner, position, receipt] = await Promise.all([
          client.readContract({
            address: positionManager,
            abi: positionManagerAbi,
            functionName: "ownerOf",
            args: [tokenId],
          }),
          client.readContract({
            address: positionManager,
            abi: positionManagerAbi,
            functionName: "positions",
            args: [tokenId],
          }),
          client.getTransactionReceipt({ hash: record.mintTransaction }),
        ]);
        return {
          pair: record.pair,
          pool: record.pool,
          tokenId: record.tokenId,
          owner: positionOwner,
          liquidity: position[7].toString(),
          mintTransaction: record.mintTransaction,
          mintStatus: receipt.status,
          valid:
            positionOwner.toLowerCase() === owner.toLowerCase() &&
            position[7] > 0n &&
            receipt.status === "success",
        };
      }),
    )
  : [];

const mintLogs = await client.getLogs({
  address: positionManager,
  event: transferEvent,
  args: { from: zeroAddress, to: owner },
  fromBlock: 11_470_000n,
  toBlock: "latest",
});
const recentlyMintedPositions = await Promise.all(
  mintLogs.map(async (log) => {
    const tokenId = log.args.tokenId;
    const position = await client.readContract({
      address: positionManager,
      abi: positionManagerAbi,
      functionName: "positions",
      args: [tokenId],
    });
    return {
      tokenId: tokenId.toString(),
      blockNumber: log.blockNumber.toString(),
      transactionHash: log.transactionHash,
      token0: position[2],
      token1: position[3],
      fee: position[4],
      liquidity: position[7].toString(),
    };
  }),
);

console.log(
  JSON.stringify(
    {
      blockNumber: blockNumber.toString(),
      owner,
      latestNonce,
      pendingNonce,
      hasPendingTransaction: pendingNonce > latestNonce,
      ethBalance: formatEther(ethBalance),
      tokens: { weth: wethState, yd: ydState, mockUsdc: usdcState },
      pools: { ydWeth: ydWethPool, ydMockUsdc: ydUsdcPool },
      lpNftBalance: lpNftBalance.toString(),
      recordedPositions,
      recentlyMintedPositions,
    },
    null,
    2,
  ),
);
