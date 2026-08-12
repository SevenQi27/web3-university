import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";

const appId = process.env.AMPLIFY_APP_ID ?? "d2hyi7q7p2mj50";
const branchName = process.env.AMPLIFY_BRANCH ?? "main";
const dist = resolve(import.meta.dirname, "../frontend/dist");
const archive = resolve(tmpdir(), `web3-university-${Date.now()}.zip`);

execFileSync("zip", ["-qry", archive, "."], { cwd: dist });
const created = JSON.parse(
  execFileSync(
    "aws",
    [
      "amplify",
      "create-deployment",
      "--app-id",
      appId,
      "--branch-name",
      branchName,
      "--output",
      "json",
    ],
    { encoding: "utf8" },
  ),
);
const upload = await fetch(created.zipUploadUrl, {
  method: "PUT",
  body: readFileSync(archive),
});
if (!upload.ok) throw new Error(`Amplify upload failed: ${upload.status}`);

const started = JSON.parse(
  execFileSync(
    "aws",
    [
      "amplify",
      "start-deployment",
      "--app-id",
      appId,
      "--branch-name",
      branchName,
      "--job-id",
      created.jobId,
      "--output",
      "json",
    ],
    { encoding: "utf8" },
  ),
);
console.log(
  JSON.stringify(
    {
      appId,
      branchName,
      jobId: started.jobSummary.jobId,
      status: started.jobSummary.status,
      url: `https://${branchName}.${appId}.amplifyapp.com`,
    },
    null,
    2,
  ),
);
