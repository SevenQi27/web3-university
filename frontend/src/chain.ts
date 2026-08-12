import {
  createPublicClient,
  createWalletClient,
  custom,
  getAddress,
  http,
  type Address,
  type Hash,
} from "viem";
import { sepolia } from "viem/chains";

type PrivyEthereumWallet = {
  address: string;
  switchChain: (chainId: number) => Promise<void>;
  getEthereumProvider: () => Promise<Parameters<typeof custom>[0]>;
};

const rpcUrl =
  import.meta.env.VITE_SEPOLIA_RPC_URL ||
  "https://ethereum-sepolia-rpc.publicnode.com";

export const publicClient = createPublicClient({
  chain: sepolia,
  transport: http(rpcUrl),
});

export async function walletClientFor(wallet: PrivyEthereumWallet) {
  await wallet.switchChain(sepolia.id);
  const provider = await wallet.getEthereumProvider();
  return createWalletClient({
    account: getAddress(wallet.address),
    chain: sepolia,
    transport: custom(provider),
  });
}

export async function waitForSuccess(hash: Hash) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error("交易执行失败");
  }
  return receipt;
}

export function shortAddress(address: string) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function explorerTx(hash: Hash) {
  return `https://sepolia.etherscan.io/tx/${hash}`;
}

export function explorerAddress(address: Address) {
  return `https://sepolia.etherscan.io/address/${address}`;
}

export function assetUrl(value: string) {
  if (!value) return "";
  if (/^(https?:|ipfs:|data:)/.test(value)) {
    return value.startsWith("ipfs://")
      ? `https://ipfs.io/ipfs/${value.slice(7)}`
      : value;
  }
  return new URL(value, window.location.origin).toString();
}
