import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeBusinessDomain,
  isPublicEmailDomain,
  companyDomainFingerprint
} from "../lib/proof-of-value/identity.ts";

test("normalizes company domains and strips www and URL paths", () => {
  assert.equal(normalizeBusinessDomain("https://www.Example.com/about"), "example.com");
  assert.equal(normalizeBusinessDomain("example.com"), "example.com");
});

test("rejects malformed and single-label domains", () => {
  assert.throws(() => normalizeBusinessDomain("not-a-domain"));
  assert.throws(() => normalizeBusinessDomain("https://bad..example.com"));
});

test("identifies common public email domains", () => {
  assert.equal(isPublicEmailDomain("gmail.com"), true);
  assert.equal(isPublicEmailDomain("example.com"), false);
});

test("company fingerprints are stable, keyed, and domain-specific", () => {
  const first = companyDomainFingerprint("example.com", "x".repeat(40));
  assert.equal(first, companyDomainFingerprint("example.com", "x".repeat(40)));
  assert.notEqual(first, companyDomainFingerprint("other.com", "x".repeat(40)));
  assert.notEqual(first, companyDomainFingerprint("example.com", "y".repeat(40)));
  assert.throws(() => companyDomainFingerprint("example.com", "short"));
});
