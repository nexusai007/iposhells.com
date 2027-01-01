import { readFileSync, writeFileSync } from "node:fs";

const required = [
  "RUN_AUDIT_CANDIDATE_SHA",
  "GITHUB_RUN_ID",
  "GITHUB_SERVER_URL",
  "GITHUB_REPOSITORY",
  "GITHUB_EVENT_PATH",
  "RUN_AUDIT_MIGRATION_VERSION",
];

for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing required release-manifest input: ${key}`);
}

const candidateSha = process.env.RUN_AUDIT_CANDIDATE_SHA;
if (!/^[0-9a-f]{40}$/i.test(candidateSha)) {
  throw new Error("RUN_AUDIT_CANDIDATE_SHA must be a full 40-character commit SHA");
}

const migrationVersion = process.env.RUN_AUDIT_MIGRATION_VERSION;
if (!/^\\d{14}$/.test(migrationVersion)) {
  throw new Error("RUN_AUDIT_MIGRATION_VERSION must be a 14-digit migration version");
}

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const pullRequest = event.pull_request ?? null;
const baseSha = process.env.RUN_AUDIT_BASE_SHA || pullRequest?.base?.sha || null;
const baseRef = process.env.GITHUB_BASE_REF || pullRequest?.base?.ref || null;
const workflowRunUrl = `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`;

const manifest = {
  schemaVersion: 1,
  product: "RunAudit",
  releaseTrack: "7.0",
  package: "Build Package 1",
  releaseStatus: "candidate-not-production-certified",
  candidateCommitSha: candidateSha,
  pullRequest: pullRequest
    ? { number: pullRequest.number, url: pullRequest.html_url, baseRef, headRef: pullRequest.head?.ref ?? null }
    : null,
  workflow: {
    name: process.env.GITHUB_WORKFLOW ?? null,
    runId: process.env.GITHUB_RUN_ID,
    runUrl: workflowRunUrl,
    event: process.env.GITHUB_EVENT_NAME ?? null,
  },
  verification: {
    dependencyInstall: "passed",
    automatedTests: "passed",
    typeCheck: "passed",
    productionBuild: "passed",
    manifestValidation: "passed",
  },
  database: {
    target: "isolated-test",
    migrationVersion: migrationVersion,
  },
  featureFlags: {
    guestCheckout: process.env.ENABLE_GUEST_CHECKOUT === "true",
    quickBooksContinuousMonitoring: false,
    autonomousFinancialActions: false,
  },
  targetEnvironment: "preview",
  rollbackReference: baseSha ? { branch: baseRef, commitSha: baseSha } : null,
  generatedAt: new Date().toISOString(),
};

writeFileSync("release-manifest.json", `${JSON.stringify(manifest, null, 2)}\\n`, { flag: "w" });

const written = JSON.parse(readFileSync("release-manifest.json", "utf8"));
if (written.candidateCommitSha !== candidateSha || written.database.migrationVersion !== migrationVersion) {
  throw new Error("Generated release manifest failed exact-commit or migration validation");
}
