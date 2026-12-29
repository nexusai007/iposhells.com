import assert from "node:assert/strict";
import test from "node:test";
import { safeNext } from "../lib/auth/safe-next.ts";

test("safeNext accepts same-origin relative destinations", () => {
  assert.equal(safeNext("/checkout?plan=enterprise-suite"), "/checkout?plan=enterprise-suite");
  assert.equal(safeNext("/account#billing"), "/account#billing");
});

test("safeNext rejects external, protocol-relative and backslash redirects", () => {
  assert.equal(safeNext("https://evil.example"), "/dashboard/command-center");
  assert.equal(safeNext("//evil.example/path"), "/dashboard/command-center");
  assert.equal(safeNext("/\\\\evil.example/path"), "/dashboard/command-center");
  assert.equal(safeNext("/\\evil.example/path"), "/dashboard/command-center");
  assert.equal(safeNext(null), "/dashboard/command-center");
});
