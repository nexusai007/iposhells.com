import test from "node:test";
import assert from "node:assert/strict";
import { analyzeCsv } from "../lib/audit-engine.ts";
import { DEFAULT_CUSTOMER_SCREENING_POLICIES, validateCustomerScreeningPolicies } from "../lib/intelligence/customer-screening-policies.ts";

test("customer policy validator rejects out-of-range and unknown thresholds",()=>{
  assert.equal(validateCustomerScreeningPolicies({missingValuePercent:101}),null);
  assert.equal(validateCustomerScreeningPolicies({staleDays:0}),null);
  assert.equal(validateCustomerScreeningPolicies({unexpected:1}),null);\n  assert.equal(validateCustomerScreeningPolicies({laborCostPerHour:0}),null);\n  assert.equal(validateCustomerScreeningPolicies({laborCostCurrency:"cad"}),null);
  assert.deepEqual(validateCustomerScreeningPolicies({missingValuePercent:12,laborCostPerHour:45,minutesPerException:15,laborCostCurrency:"CAD"}),{...DEFAULT_CUSTOMER_SCREENING_POLICIES,missingValuePercent:12,laborCostPerHour:45,minutesPerException:15,laborCostCurrency:"CAD"});
});

test("CSV screening applies customer-specific thresholds to findings and report policy evidence",()=>{
  const csv=["id,status,updated_at,owner","1,complete,2020-01-01,team-a","2,error,2020-01-02,team-a","3,complete,2020-01-03,team-a","4,complete,2020-01-04,team-a","5,complete,2020-01-05,"].join("\n");
  const result=analyzeCsv(csv,{...DEFAULT_CUSTOMER_SCREENING_POLICIES,missingValuePercent:25,duplicatePercent:30,statusExceptionPercent:25,staleRecordPercent:60,staleDays:3650});
  assert.equal(result.findings.some(f=>f.title.startsWith("Missing values in owner")),false);
  assert.equal(result.findings.some(f=>f.category==="operational_exceptions"),false);
  assert.equal(result.findings.some(f=>f.category==="process_freshness"),false);
  const checks=result.summary.policyChecks as Array<{policy_id:string;rule:string}>;
  assert.match(checks.find(x=>x.policy_id==="data_completeness")!.rule,/25%/);
  assert.match(checks.find(x=>x.policy_id==="record_freshness")!.rule,/60%.*3650 days/);
  assert.equal(result.summary.policyScreeningType,"customer_configurable_csv_policy_screening");
});


test("zero-percent policy thresholds still require an actual exception",()=>{
  const csv=["id,status,updated_at,owner","1,complete,2026-12-15,team-a","2,complete,2026-12-14,team-a","3,complete,2026-12-13,team-a","4,complete,2026-12-12,team-a","5,complete,2026-12-11,team-a"].join("\n");
  const result=analyzeCsv(csv,{...DEFAULT_CUSTOMER_SCREENING_POLICIES,missingValuePercent:0,duplicatePercent:0,statusExceptionPercent:0,staleRecordPercent:0,staleDays:3650});
  assert.equal(result.findings.some(f=>f.title.startsWith("Missing values in ")),false);
  assert.equal(result.findings.some(f=>f.category==="operational_exceptions"),false);
  assert.equal(result.findings.some(f=>f.category==="process_freshness"),false);
});
