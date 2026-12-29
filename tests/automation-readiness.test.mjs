import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { scoreAutomationReadiness } from "../lib/intelligence/automation-readiness.ts";

const base = {
  userId: "11111111-1111-4111-8111-111111111111",
  entityId: "22222222-2222-4222-8222-222222222222",
  repetitionScore: 95,
  standardizationScore: 95,
  dataQualityScore: 98,
  riskScore: 5,
  reversibilityScore: 98,
  authorizationScore: 100,
  expectedBenefitScore: 90,
  sourceVersionIds: ["33333333-3333-4333-8333-333333333333"],
  idempotencyKey: "readiness-0001",
};

describe("automation readiness scoring and authorization gate", () => {
  it("scores a highly repeatable, well-evidenced process for human review", () => {
    const result = scoreAutomationReadiness(base);
    assert.ok(result.overallScore >= 90);
    assert.equal(result.readinessDecision, "human_review");
    assert.equal(result.authorizationGatePassed, false);
    assert.ok(result.blockers.includes("human_authorization_required"));
  });

  it("never grants automation eligibility from a score alone", () => {
    const result = scoreAutomationReadiness(base);
    assert.ok(["not_ready", "human_review"].includes(result.readinessDecision));
    assert.equal(result.authorizationGatePassed, false);
  });

  it("blocks poor data quality, high risk, low reversibility, or missing evidence", () => {
    assert.equal(scoreAutomationReadiness({ ...base, dataQualityScore: 20 }).readinessDecision, "not_ready");
    assert.equal(scoreAutomationReadiness({ ...base, riskScore: 95 }).readinessDecision, "not_ready");
    assert.equal(scoreAutomationReadiness({ ...base, reversibilityScore: 10 }).readinessDecision, "not_ready");
    assert.equal(scoreAutomationReadiness({ ...base, sourceVersionIds: [] }).readinessDecision, "not_ready");
  });

  it("rejects out-of-range dimension scores", () => {
    assert.throws(() => scoreAutomationReadiness({ ...base, riskScore: 101 }), /integer scores from 0 to 100/);
  });
});
