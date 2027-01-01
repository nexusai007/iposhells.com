import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildAccountConcentration, buildAccountConcentrationReviewCandidates } from "../lib/intelligence/account-concentration.ts";

describe("QuickBooks expense account concentration", () => {
  it("aggregates account-based bill lines by currency and preserves source references", () => {
    const records = [
      { entity_type: "Account", source_record_id: "A1", connection_id: "c1", normalized_data: { name: "Software", account_type: "Expense" } },
      { entity_type: "Bill", source_record_id: "B1", connection_id: "c1", connection_label: "Company One", sync_run_id: "sync-1", source_fingerprint: "fp-1",
        normalized_data: { currency: "USD", lines: [
          { line_id: "1", detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", account_name: "Software", amount: 100 },
          { line_id: "2", detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", account_name: "Software", amount: 25 },
        ] } },
    ];
    const [summary] = buildAccountConcentration(records);
    assert.equal(summary.currency, "USD");
    assert.equal(summary.total_categorized_amount_minor_units, 12500);
    assert.equal(summary.categorized_line_count, 2);
    assert.equal(summary.categorized_bill_count, 1);
    assert.equal(summary.top_accounts[0].account_name, "Software");
    assert.deepEqual(summary.top_accounts[0].source_refs[0].line_ids, ["1", "2"]);
  });

  it("separates currencies and isolates reused account IDs across companies", () => {
    const records = [
      { entity_type: "Account", source_record_id: "A1", connection_id: "c1", normalized_data: { name: "Software One", account_type: "Expense" } },
      { entity_type: "Account", source_record_id: "A1", connection_id: "c2", normalized_data: { name: "Software Two", account_type: "Expense" } },
      { entity_type: "Bill", source_record_id: "B1", connection_id: "c1", connection_label: "Company One", normalized_data: { currency: "USD", lines: [{ detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", amount: 100 }] } },
      { entity_type: "Bill", source_record_id: "B2", connection_id: "c2", connection_label: "Company Two", normalized_data: { currency: "USD", lines: [{ detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", amount: 200 }] } },
      { entity_type: "Bill", source_record_id: "B3", connection_id: "c2", normalized_data: { currency: "CAD", lines: [{ detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", amount: 50 }] } },
    ];
    const result = buildAccountConcentration(records);
    assert.deepEqual(result.map((item) => item.currency), ["CAD", "USD"]);
    const usd = result.find((item) => item.currency === "USD");
    assert.equal(usd?.account_count, 2);
    assert.equal(usd?.total_categorized_amount_minor_units, 30000);
    assert.deepEqual(usd?.top_accounts.map((item) => item.account_name).sort(), ["Software One", "Software Two"]);
  });

  it("creates quantified review candidates only above the documented share and bill thresholds", () => {
    const bills = ["B1", "B2", "B3"].map((id) => ({
      entity_type: "Bill", source_record_id: id, connection_id: "c1", sync_run_id: "sync-1",
      source_fingerprint: "fp-" + id, source_version_id: "version-" + id,
      normalized_data: { currency: "USD", lines: [
        { line_id: "a-" + id, detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", account_name: "Software", amount: 100 },
        { line_id: "b-" + id, detail_type: "AccountBasedExpenseLineDetail", account_ref: "A2", account_name: "Facilities", amount: 100 },
      ] },
    }));
    const summaries = buildAccountConcentration(bills);
    const candidates = buildAccountConcentrationReviewCandidates(summaries);
    assert.equal(candidates.length, 2);
    assert.equal(candidates[0].share_percent, 50);
    assert.equal(candidates[0].bill_count, 3);
    assert.equal(candidates[0].source_refs[0].source_version_id, "version-B1");
    assert.deepEqual(buildAccountConcentrationReviewCandidates(summaries, 60, 3), []);
    assert.throws(() => buildAccountConcentrationReviewCandidates(summaries, 35, 0), /positive whole-number/);
  });

  it("does not misclassify item-based lines as account-based expense categories", () => {
    const records = [{
      entity_type: "Bill", source_record_id: "B1", connection_id: "c1",
      normalized_data: { currency: "USD", lines: [
        { detail_type: "ItemBasedExpenseLineDetail", item_ref: "ITEM-1", amount: 75 },
      ] },
    }];
    assert.deepEqual(buildAccountConcentration(records), []);
  });

  it("requires explicit account reference and valid amount before aggregating a line", () => {
    const records = [{
      entity_type: "Bill", source_record_id: "B1", connection_id: "c1",
      normalized_data: { currency: "USD", lines: [
        { detail_type: "AccountBasedExpenseLineDetail", account_ref: "", amount: 75 },
        { detail_type: "AccountBasedExpenseLineDetail", account_ref: "A1", amount: "not-money" },
      ] },
    }];
    assert.deepEqual(buildAccountConcentration(records), []);
  });
});
