import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { network } from "hardhat";
import {
  getAddress,
  parseAbi,
  parseEther,
  parseUnits,
  type Address,
} from "viem";

const POSITION_MANAGER = getAddress(
  "0x1238536071E1c677A632429e3655c799b22cDA52",
);
const FACTORY = getAddress("0x0227628f3F023bb0B980b67D528571c95c6DaC1c");
const WETH = getAddress("0xfff9976782d46cc05630d1f6ebab18b2324d6b14");
const FEE = 3_000;
const TICK_LOWER = -887_220;
const TICK_UPPER = 887_220;

const erc20Abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
]);
const wethAbi = parseAbi(["function deposit() payable"]);
const factoryAbi = parseAbi([
  "function getPool(address tokenA, address tokenB, uint24 fee) view returns (address pool)",
]);
const positionManagerAbi = parseAbi([
  "function createAndInitializePoolIfNecessary(address token0, address token1, uint24 fee, uint160 sqrtPriceX96) payable returns (address pool)",
  "function mint((address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Desired, uint256 amount1Desired, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline) params) payable returns (uint256 tokenId, uint128 liquidity, uint256 amount0, uint256 amount1)",
]);

type DeploymentAddresses = Record<string, Address>;

function integerSqrt(value: bigint): bigint {
  if (value < 0n) throw new Error("square root only supports unsigned values");
  if (value < 2n) return value;
  let x0 = value;
  let x1 = (x0 + value / x0) >> 1n;
  while (x1 < x0) {
    x0 = x1;
    x1 = (x0 + value / x0) >> 1n;
  }
  return x0;
}

function orderedPair(
  tokenA: Address,
  tokenB: Address,
  amountA: bigint,
  amountB: bigint,
) {
  const aFirst = tokenA.toLowerCase() < tokenB.toLowerCase();
  return aFirst
    ? { token0: tokenA, token1: tokenB, amount0: amountA, amount1: amountB }
    : { token0: tokenB, token1: tokenA, amount0: amountB, amount1: amountA };
}

function initialSqrtPriceX96(amount0: bigint, amount1: bigint): bigint {
  return integerSqrt((amount1 << 192n) / amount0);
}

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const addressFile = resolve(
  projectRoot,
  "ignition/deployments/chain-11155111/deployed_addresses.json",
);
const outputFile = resolve(projectRoot, "deployments/uniswap-sepolia.json");
if (!existsSync(addressFile)) {
  throw new Error("deploy the Web3University ignition module first");
}
if (existsSync(outputFile)) {
  throw new Error(`Uniswap deployment record already exists: ${outputFile}`);
}

const addresses = JSON.parse(readFileSync(addressFile, "utf8")) as DeploymentAddresses;
const yd = getAddress(addresses["Web3UniversityModule#YDToken"]);
const mockUsdc = getAddress(addresses["Web3UniversityModule#MockUSDC"]);

const { viem } = await network.create("sepolia");
const publicClient = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();
const owner = wallet.account.address;

async function send(request: any) {
  const hash = await wallet.writeContract(request);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`transaction reverted: ${hash}`);
  return hash;
}

const wethAmount = parseEther("0.01");
await send({
  account: wallet.account,
  address: WETH,
  abi: wethAbi,
  functionName: "deposit",
  value: wethAmount,
});

const pools = [
  {
    name: "YD/WETH",
    pair: orderedPair(yd, WETH, parseUnits("1000", 18), wethAmount),
  },
  {
    name: "YD/mUSDC",
    pair: orderedPair(
      yd,
      mockUsdc,
      parseUnits("1000", 18),
      parseUnits("1000", 6),
    ),
  },
];

const result: Record<string, unknown> = {
  chainId: 11155111,
  owner,
  positionManager: POSITION_MANAGER,
  factory: FACTORY,
  positions: [],
};

for (const item of pools) {
  const { token0, token1, amount0, amount1 } = item.pair;
  const sqrtPriceX96 = initialSqrtPriceX96(amount0, amount1);

  for (const [token, amount] of [
    [token0, amount0],
    [token1, amount1],
  ] as const) {
    await send({
      account: wallet.account,
      address: token,
      abi: erc20Abi,
      functionName: "approve",
      args: [POSITION_MANAGER, amount],
    });
  }

  await send({
    account: wallet.account,
    address: POSITION_MANAGER,
    abi: positionManagerAbi,
    functionName: "createAndInitializePoolIfNecessary",
    args: [token0, token1, FEE, sqrtPriceX96],
  });

  const pool = await publicClient.readContract({
    address: FACTORY,
    abi: factoryAbi,
    functionName: "getPool",
    args: [token0, token1, FEE],
  });
  const params = {
    token0,
    token1,
    fee: FEE,
    tickLower: TICK_LOWER,
    tickUpper: TICK_UPPER,
    amount0Desired: amount0,
    amount1Desired: amount1,
    amount0Min: 0n,
    amount1Min: 0n,
    recipient: owner,
    deadline: BigInt(Math.floor(Date.now() / 1000) + 1_800),
  };
  const simulation = await publicClient.simulateContract({
    account: wallet.account,
    address: POSITION_MANAGER,
    abi: positionManagerAbi,
    functionName: "mint",
    args: [params],
  });
  const mintHash = await send(simulation.request);
  const [tokenId, liquidity, amount0Used, amount1Used] = simulation.result;

  (result.positions as Array<Record<string, unknown>>).push({
    pair: item.name,
    pool,
    token0,
    token1,
    fee: FEE,
    tokenId: tokenId.toString(),
    liquidity: liquidity.toString(),
    amount0: amount0Used.toString(),
    amount1: amount1Used.toString(),
    mintTransaction: mintHash,
  });
}

writeFileSync(outputFile, `${JSON.stringify(result, null, 2)}\n`);
console.log(JSON.stringify(result, null, 2));
