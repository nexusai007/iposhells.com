import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateFinancialEvidence } from "../lib/intelligence/evidence-ledger.ts";

const base = {
  userId: "11111111-1111-4111-8111-111111111111",
  interventionId: "22222222-2222-4222-8222-222222222222",
  evidenceKind: "duplicate_exposure",
  amountMinorUnits: 125000,
  currency: "CAD",
  periodStart: "2026-10-01",
  periodEnd: "2026-10-31",
  verificationStatus: "calculated",
  calculationVersion: "ap-ledger-v1",
  sourceVersionIds: [],
  idempotencyKey: "ledger-entry-0001",
};

describe("financial evidence ledger validation", () => {
  it("accepts a calculated exposure in integer minor units", () => {
    assert.equal(validateFinancialEvidence(base), null);
  });

  it("requires immutable source versions for verified evidence", () => {
    assert.match(validateFinancialEvidence({ ...base, verificationStatus: "verified" }) || "", /immutable source-version/);
  });

  it("does not allow realized savings to be recorded as unverified", () => {
    assert.match(validateFinancialEvidence({ ...base, evidenceKind: "realized_savings" }) || "", /Realized savings/);
  });

  it("rejects impossible calendar dates before they reach the database", () => {
    assert.match(validateFinancialEvidence({ ...base, periodStart: "2026-02-30" }) || "", /reporting period/);
    assert.match(validateFinancialEvidence({ ...base, periodEnd: "2026-13-01" }) || "", /reporting period/);
  });

  it("rejects floating-point minor units, invalid currencies and inverted periods", () => {
    assert.match(validateFinancialEvidence({ ...base, amountMinorUnits: 12.5 }) || "", /safe integer/);
    assert.match(validateFinancialEvidence({ ...base, currency: "cad" }) || "", /uppercase ISO/);
    assert.match(validateFinancialEvidence({ ...base, periodStart: "2026-11-01", periodEnd: "2026-10-01" }) || "", /reporting period/);
  });
});
