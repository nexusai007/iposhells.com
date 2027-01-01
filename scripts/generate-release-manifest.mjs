import { readFileSync, writeFileSync } from "node:fs";

const required = ["GITHUB_SHA","GITHUB_RUN_ID","GITHUB_SERVER_URL","GITHUB_REPOSITORY","GITHUB_EVENT_PATH","RUN_AUDIT_MIGRATION_VERSION"];
for (const key of required) if (!process.env[key]) throw new Error(`Missing required release-manifest input: ${key}`);

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
