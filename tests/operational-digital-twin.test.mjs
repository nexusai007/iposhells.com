import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildOperationalDigitalTwin } from "../lib/intelligence/operational-digital-twin.ts";
describe("operational digital twin snapshot", () => {
  it("marks an empty tenant as awaiting evidence rather than healthy", () => {
    const twin=buildOperationalDigitalTwin({entities:[],relationships:[],sourceTransactions:[],generatedAt:"2026-12-28T12:00:00.000Z"});
    assert.equal(twin.state,"awaiting_verified_source_data"); assert.equal(twin.freshness,"unknown"); assert.equal(twin.immutable_source_version_coverage_percent,null);
  });
  it("computes immutable source-version coverage across graph objects and transactions", () => {
    const twin=buildOperationalDigitalTwin({
      entities:[{entity_type:"vendor",observed_at:"2026-12-28T10:00:00.000Z"}],
      relationships:[{observed_at:"2026-12-28T10:00:00.000Z",source_version_id:"edge-v1"},{observed_at:"2026-12-28T10:00:00.000Z"}],
      sourceTransactions:[{observed_at:"2026-12-28T10:00:00.000Z",source_version_id:"bill-v1"},{observed_at:"2026-12-28T10:00:00.000Z",source_version_id:null}],
      generatedAt:"2026-12-28T12:00:00.000Z"
    });
    assert.equal(twin.state,"partial_observed_state"); assert.equal(twin.freshness,"current");
    assert.equal(twin.immutable_source_version_coverage_percent,40); assert.equal(twin.relationship_source_coverage_percent,50);
    assert.deepEqual(twin.observed_entity_types,["vendor"]);
  });
  it("recognizes a source-backed operational graph even when no financial transactions exist", () => {
    const twin=buildOperationalDigitalTwin({
      entities:[{entity_type:"operational_record",observed_at:"2026-12-28T10:00:00.000Z",source_version_id:"record-v1"}],
      relationships:[{observed_at:"2026-12-28T10:00:00.000Z",source_version_id:"assignment-v1"}],
      sourceTransactions:[],
      generatedAt:"2026-12-28T12:00:00.000Z"
    });
    assert.equal(twin.state,"source_backed_observed_state");
    assert.equal(twin.immutable_source_version_coverage_percent,100);
    assert.equal(twin.relationship_source_coverage_percent,100);
    assert.equal(twin.source_transactions,0);
  });
  it("does not label stale source observations as current", () => {
    const twin=buildOperationalDigitalTwin({entities:[{entity_type:"bill",observed_at:"2026-12-01T00:00:00.000Z"}],relationships:[],sourceTransactions:[],generatedAt:"2026-12-28T00:00:00.000Z"});
    assert.equal(twin.freshness,"stale"); assert.equal(twin.state,"partial_observed_state");
  });
  it("requires a valid generation timestamp", () => {
    assert.throws(()=>buildOperationalDigitalTwin({entities:[],relationships:[],sourceTransactions:[],generatedAt:"invalid"}),/valid digital-twin generation time/);
  });
});
