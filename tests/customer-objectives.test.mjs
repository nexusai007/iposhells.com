import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sameCustomerObjective, validateCustomerObjectiveDraft } from "../lib/intelligence/customer-objectives.ts";

const valid = {
  objectiveKey: "ap_approval_cycle",
  title: "Reduce AP approval cycle time",
  description: "Reduce elapsed time while preserving approval controls.",
  metricKey: "approval_cycle_days",
  targetValue: 2,
  unit: "days",
  priority: 2,
  hardConstraints: { approvals_required: true, max_risk: "low" },
};

describe("customer-stated improvement objectives", () => {
  it("accepts a complete measurable objective", () => {
    assert.equal(validateCustomerObjectiveDraft(valid), null);
  });

  it("accepts a qualitative objective without a partial metric definition", () => {
    assert.equal(validateCustomerObjectiveDraft({
      objectiveKey: "improve_vendor_onboarding",
      title: "Improve vendor onboarding controls",
    }), null);
  });

  it("requires metric key, target and unit as one complete set", () => {
    assert.match(validateCustomerObjectiveDraft({ ...valid, unit: null }) || "", /provided together/);
    assert.match(validateCustomerObjectiveDraft({ ...valid, targetValue: null }) || "", /provided together/);
  });

  it("rejects invalid objective keys, metric keys, priorities and targets", () => {
    assert.match(validateCustomerObjectiveDraft({ ...valid, objectiveKey: "Bad Key" }) || "", /Objective key/);
    assert.match(validateCustomerObjectiveDraft({ ...valid, metricKey: "Approval Days" }) || "", /Metric key/);
    assert.match(validateCustomerObjectiveDraft({ ...valid, priority: 6 }) || "", /priority/);
    assert.match(validateCustomerObjectiveDraft({ ...valid, targetValue: Number.NaN }) || "", /finite number/);
  });

  it("bounds free text and hard-constraint payload size", () => {
    assert.match(validateCustomerObjectiveDraft({ ...valid, description: "x".repeat(2001) }) || "", /description/);
    assert.match(validateCustomerObjectiveDraft({ ...valid, hardConstraints: { payload: "x".repeat(5000) } }) || "", /4,096/);
  });

  it("compares idempotent objective versions independent of JSON key order", () => {
    const existing = {
      objective_key: valid.objectiveKey,
      title: valid.title,
      description: valid.description,
      metric_key: valid.metricKey,
      target_value: "2",
      unit: valid.unit,
      priority: valid.priority,
      hard_constraints: { max_risk: "low", approvals_required: true },
    };
    assert.equal(sameCustomerObjective(existing, valid), true);
    assert.equal(sameCustomerObjective(existing, { ...valid, targetValue: 3 }), false);
  });
});
