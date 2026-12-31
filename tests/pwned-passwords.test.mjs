import test from "node:test";
import assert from "node:assert/strict";
import { isPasswordCompromised } from "../lib/auth/pwned-passwords.ts";

const PASSWORD_HASH_SUFFIX = "1E4C9B93F3F0682250B6CF8331B7EE68FD8";

test("uses only the first five SHA-1 characters for the HIBP k-anonymity request", async () => {
  let requestedUrl = "";
  let requestedHeaders: HeadersInit | undefined;
  const compromised = await isPasswordCompromised("password", async (input, init) => {
    requestedUrl = String(input);
    requestedHeaders = init?.headers;
    return new Response(`${PASSWORD_HASH_SUFFIX}:42\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:0\n`, { status: 200 });
  });
  assert.equal(compromised, true);
  assert.equal(requestedUrl, "https://api.pwnedpasswords.com/range/5BAA6");
  assert.equal(new Headers(requestedHeaders).get("Add-Padding"), "true");
  assert.doesNotMatch(requestedUrl, /password/i);
});

test("ignores padded zero-count hashes and accepts an unlisted password", async () => {
  const compromised = await isPasswordCompromised("password", async () =>
    new Response(`${PASSWORD_HASH_SUFFIX}:0\n`, { status: 200 }),
  );
  assert.equal(compromised, false);
});

test("fails closed when the breach-screening service is unavailable", async () => {
  await assert.rejects(
    isPasswordCompromised("password", async () => new Response("unavailable", { status: 503 })),
    /temporarily unavailable/,
  );
});
