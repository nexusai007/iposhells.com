import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  legacyRecommendationStatus,
  interventionStatus,
  validateRecommendationDispositionInput,
} from "../lib/intelligence/recommendation-accountability.ts";

const base = {
  userId: "11111111-1111-4111-8111-111111111111",
  recommendationId: "22222222-2222-4222-8222-222222222222",
  disposition: "accepted",
  idempotencyKey: "decision-key-0001",
};

describe("recommendation accountability lifecycle", () => {
  it("preserves legacy recommendation states without losing the detailed disposition", () => {
    assert.equal(legacyRecommendationStatus("accepted"), "in_progress");
    assert.equal(legacyRecommendationStatus("rejected"), "dismissed");
    assert.equal(legacyRecommendationStatus("deferred"), "open");
    assert.equal(legacyRecommendationStatus("not_attempted"), "open");
    assert.equal(legacyRecommendationStatus("implemented"), "in_progress");
    assert.equal(legacyRecommendationStatus("verified"), "completed");
  });

  it("keeps disposition separate from intervention execution state", () => {
    assert.equal(interventionStatus("accepted"), "planned");
    assert.equal(interventionStatus("deferred"), "cancelled");
    assert.equal(interventionStatus("rejected"), "cancelled");
    assert.equal(interventionStatus("partial"), "completed");
    assert.equal(interventionStatus("verified"), "completed");
  });

  it("requires explicit approval and immutable evidence before a recommendation can be marked verified", () => {
    assert.match(validateRecommendationDispositionInput({
      ...base, disposition: "verified", approvalConfirmed: true, actualAction: "Completed the controlled change",
    }) || "", /immutable source-evidence/);
    assert.equal(validateRecommendationDispositionInput({
      ...base,
      disposition: "verified",
      approvalConfirmed: true,
      actualAction: "Completed the controlled change",
      sourceVersionIds: ["33333333-3333-4333-8333-333333333333"],
    }), null);
  });

  it("requires explicit human approval and an actual action before implementation", () => {
    assert.match(validateRecommendationDispositionInput({
      ...base, disposition: "implemented", actualAction: "Enabled controlled routing",
    }) || "", /Explicit human approval/);
    assert.match(validateRecommendationDispositionInput({
      ...base, disposition: "implemented", approvalConfirmed: true,
    }) || "", /actual action description/);
    assert.equal(validateRecommendationDispositionInput({
      ...base, disposition: "implemented", approvalConfirmed: true, actualAction: "Enabled controlled routing",
    }), null);
  });

  it("requires approval and immutable evidence before verification", () => {
    assert.match(validateRecommendationDispositionInput({
      ...base, disposition: "verified", sourceVersionIds: ["33333333-3333-4333-8333-333333333333"],
      actualAction: "Completed the controlled change",
    }) || "", /Explicit human approval/);
    assert.match(validateRecommendationDispositionInput({
      ...base, disposition: "verified", approvalConfirmed: true, actualAction: "Completed the controlled change",
    }) || "", /immutable source-evidence/);
    assert.equal(validateRecommendationDispositionInput({
      ...base, disposition: "verified", approvalConfirmed: true, actualAction: "Completed the controlled change",
      sourceVersionIds: ["33333333-3333-4333-8333-333333333333"],
    }), null);
  });

  it("rejects invalid resolution times, foreign IDs, and oversized idempotency keys", () => {
    assert.match(validateRecommendationDispositionInput({ ...base, actualResolutionMinutes: -1 }) || "", /non-negative integer/);
    assert.match(validateRecommendationDispositionInput({ ...base, ticketId: "not-a-uuid" }) || "", /ticket reference/);
    assert.match(validateRecommendationDispositionInput({ ...base, idempotencyKey: "x".repeat(141) }) || "", /idempotency key/);
  });
});
