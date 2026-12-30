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

import { passwordRecoveryRedirectUrl } from "../lib/auth/password-recovery.ts";

test("password recovery always returns to the canonical reset screen, not the homepage or preview", () => {
  const redirect = new URL(passwordRecoveryRedirectUrl());
  assert.equal(redirect.origin, "https://runaudit.io");
  assert.equal(redirect.pathname, "/auth/callback");
  assert.equal(redirect.searchParams.get("next"), "/auth/reset-password");
  assert.notEqual(redirect.pathname, "/");
});

import { passwordRecoveryCallbackDestination } from "../lib/auth/password-recovery.ts";

test("successful recovery callback opens the dedicated password form", () => {
  assert.equal(passwordRecoveryCallbackDestination("/auth/reset-password", true), "/auth/reset-password");
});

test("failed recovery callback stays on password recovery and never sends customers home", () => {
  assert.equal(
    passwordRecoveryCallbackDestination("/auth/reset-password", false),
    "/auth/forgot-password?error=reset_link_invalid",
  );
});

test("failed non-recovery callback returns to sign-in rather than the homepage", () => {
  assert.equal(passwordRecoveryCallbackDestination("/dashboard/command-center", false), "/auth/login?error=confirmation");
});
