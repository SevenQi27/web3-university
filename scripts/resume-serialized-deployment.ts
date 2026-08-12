import { network } from "hardhat";

import web3University from "../ignition/modules/Web3University.js";

const { ignition } = await network.create("sepolia");

console.log("Deploying the current contracts one transaction per batch...");
await ignition.deploy(web3University, {
  deploymentId: "chain-11155111",
  displayUi: true,
});

console.log("Serialized Sepolia deployment completed.");
