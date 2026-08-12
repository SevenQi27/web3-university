import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const addressFile = resolve(
  projectRoot,
  "ignition/deployments/chain-11155111/deployed_addresses.json",
);
const journalFile = resolve(
  projectRoot,
  "ignition/deployments/chain-11155111/journal.jsonl",
);
const graphDeploymentFile = resolve(projectRoot, "deployments/the-graph.json");
const addresses = JSON.parse(readFileSync(addressFile, "utf8"));
const receipts = readFileSync(journalFile, "utf8")
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line))
  .filter((entry) => entry.receipt?.blockNumber);
const startBlock = Math.min(
  ...receipts.map((entry) => Number(entry.receipt.blockNumber)),
);

const privyAppId = process.env.PRIVY_APP_ID?.trim();
const sepoliaRpcUrl = process.env.SEPOLIA_RPC_URL?.trim();
if (!privyAppId || !sepoliaRpcUrl) {
  throw new Error("PRIVY_APP_ID and SEPOLIA_RPC_URL are required public build settings");
}
const graphDeployment = JSON.parse(readFileSync(graphDeploymentFile, "utf8"));
const subgraphQueryUrl =
  process.env.SUBGRAPH_QUERY_URL?.trim() || graphDeployment.queryUrl || "";

const deployment = {
  chainId: 11155111,
  startBlock,
  ydToken: addresses["Web3UniversityModule#YDToken"],
  certificate: addresses["Web3UniversityModule#CourseCertificate"],
  university: addresses["Web3UniversityModule#Web3University"],
  faucet: addresses["Web3UniversityModule#YDFaucet"],
  mockUsdc: addresses["Web3UniversityModule#MockUSDC"],
  completionOracle:
    addresses["Web3UniversityModule#DemoCompletionOracle"],
};

writeFileSync(
  resolve(projectRoot, "deployments/sepolia.json"),
  `${JSON.stringify(deployment, null, 2)}\n`,
);

const frontendEnv = [
  `VITE_PRIVY_APP_ID=${privyAppId}`,
  `VITE_SEPOLIA_RPC_URL=${sepoliaRpcUrl}`,
  `VITE_UNIVERSITY_ADDRESS=${deployment.university}`,
  `VITE_YD_TOKEN_ADDRESS=${deployment.ydToken}`,
  `VITE_CERTIFICATE_ADDRESS=${deployment.certificate}`,
  `VITE_YD_FAUCET_ADDRESS=${deployment.faucet}`,
  `VITE_COMPLETION_ORACLE_ADDRESS=${deployment.completionOracle}`,
  "VITE_COMPLETION_ORACLE_MODE=demo",
  `VITE_SUBGRAPH_QUERY_URL=${subgraphQueryUrl}`,
  "",
].join("\n");
writeFileSync(resolve(projectRoot, "frontend/.env.production"), frontendEnv);

const subgraphPath = resolve(projectRoot, "subgraph/subgraph.yaml");
const subgraph = readFileSync(subgraphPath, "utf8")
  .replace(
    /address: "0x[a-fA-F0-9]{40}"/,
    `address: "${deployment.university}"`,
  )
  .replace(/startBlock: \d+/, `startBlock: ${startBlock}`);
writeFileSync(subgraphPath, subgraph);

console.log(JSON.stringify(deployment, null, 2));
