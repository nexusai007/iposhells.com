import test from "node:test";
import assert from "node:assert/strict";
import { PLANS, getPlan } from "../lib/catalog.ts";
import { getPaymentChoice } from "../lib/stripe-payment-links.ts";
import { readFile } from "node:fs/promises";

const webhook = await readFile(new URL("../app/api/stripe/webhook/route.ts", import.meta.url), "utf8");

test("all three package entitlements match the six approved billing prices", () => {
  const expected = [
    ["core-ops-controls", 249, 2490, 5],
    ["finance-data-governance", 699, 6990, 10],
    ["enterprise-suite", 1199, 11990, 16],
  ];
  assert.equal(PLANS.length, 3);
  for (const [id, month, year, workflowCount] of expected) {
    const plan = getPlan(id);
    assert.ok(plan, `missing plan ${id}`);
    assert.equal(plan.monthlyUsd, month);
    assert.equal(plan.annualUsd, year);
    assert.equal(plan.workflowIds.length, workflowCount);
    assert.equal(new Set(plan.workflowIds).size, workflowCount);
    for (const interval of ["month", "year"]) {
      const live = getPaymentChoice(id, interval, "live");
      const test = getPaymentChoice(id, interval, "test");
      assert.ok(live && test);
      assert.equal(live.amount, interval === "month" ? month : year);
      assert.equal(test.amount, live.amount);
      assert.notEqual(live.paymentLinkId, test.paymentLinkId);
      assert.notEqual(live.priceId, test.priceId);
    }
  }
});

test("higher packages include the lower package workflow entitlements", () => {
  const core = getPlan("core-ops-controls");
  const finance = getPlan("finance-data-governance");
  const enterprise = getPlan("enterprise-suite");
  assert.ok(core && finance && enterprise);
  for (const workflow of core.workflowIds) assert.ok(finance.workflowIds.includes(workflow));
  for (const workflow of finance.workflowIds) assert.ok(enterprise.workflowIds.includes(workflow));
});

test("Stripe subscription webhook writes the catalog workflow entitlements", () => {
  assert.match(webhook, /const plan = getPlan\(choice\.planId\)/);
  assert.match(webhook, /workflow_ids: \[\.\.\.plan\.workflowIds\]/);
  assert.match(webhook, /package_id: plan\.id/);
});
