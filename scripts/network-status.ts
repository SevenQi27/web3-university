import { network } from "hardhat";
import { formatEther } from "viem";

const { viem } = await network.create("sepolia");
const publicClient = await viem.getPublicClient();
const [wallet] = await viem.getWalletClients();

const [chainId, blockNumber, balance] = await Promise.all([
  publicClient.getChainId(),
  publicClient.getBlockNumber(),
  publicClient.getBalance({ address: wallet.account.address }),
]);

console.log(
  JSON.stringify(
    {
      chainId,
      blockNumber: blockNumber.toString(),
      deployer: wallet.account.address,
      balanceEth: formatEther(balance),
    },
    null,
    2,
  ),
);
