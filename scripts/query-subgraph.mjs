import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const projectRoot = resolve(import.meta.dirname, "..");
const deployment = JSON.parse(
  readFileSync(resolve(projectRoot, "deployments/the-graph.json"), "utf8"),
);
const endpoint = process.env.SUBGRAPH_QUERY_URL?.trim() || deployment.queryUrl;
const query = `{
  _meta { block { number hash } hasIndexingErrors }
  courses(orderBy: onchainId, orderDirection: asc) {
    id
    onchainId
    title
    price
    status
    publisher
    transactionHash
  }
}`;

const response = await fetch(endpoint, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ query }),
});
if (!response.ok) throw new Error(`The Graph HTTP ${response.status}`);
const payload = await response.json();
if (payload.errors?.length) throw new Error(payload.errors[0].message);
if (payload.data?._meta?.hasIndexingErrors) {
  throw new Error("The Graph reports indexing errors");
}

console.log(JSON.stringify({ endpoint, ...payload.data }, null, 2));
