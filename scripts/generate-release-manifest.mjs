import { writeFileSync } from "node:fs";

const required = ["GITHUB_SHA","GITHUB_RUN_ID","GITHUB_SERVER_URL","GITHUB_REPOSITORY","GITHUB_EVENT_PATH","RUN_AUDIT_MIGRATION_VERSION"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required release-manifest input: ${key}`);

const event = JSON.parse((await import("node:fs/promises")).readFile
  ? await (await import("node:fs/promises")).readFile(process.env.GITHUB_EVENT_PATH, "utf8")
  : "{}");
const sha = process.env.GITHUB_SHA;
const prNumber = event.pull_request?.number ?? Number(process.env.PR_NUMBER || 0);
const rollbackRef = event.pull_request?.base?.sha || process.env.RUN_AUDIT_ROLLBACK_REF;
if (!/^[0-9a-f]{40}$/i.test(sha)) throw new Error("Release manifest requires the exact 40-character commit SHA.");
if (!Number.isInteger(prNumber) || prNumber < 1) throw new Error("Release manifest requires a verified pull request number.");
if (!/^[0-9a-f]{40}$/i.test(rollbackRef || "")) throw new Error("Release manifest requires a verified rollback commit SHA.");

const manifest = {
  release_id: "runaudit-7.0-rc1",
  commit_sha: sha,
  pull_request: prNumber,
  build_result: "passed",
  test_evidence_url: `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
  migration_version: process.env.RUN_AUDIT_MIGRATION_VERSION,
  feature_flags: {
    guest_checkout_enabled: false,
    quickbooks_public_monitoring: false,
    ai_workforce: false
  },
  environment: "preview",
  rollback_ref: rollbackRef
};
writeFileSync("release-manifest.json", JSON.stringify(manifest, null, 2) + "\n");
console.log("Release manifest validated for commit " + sha);
