import test from "node:test";
import assert from "node:assert/strict";
import { normalizeCsvWhitespace } from "../lib/csv-normalize.ts";

test("normalizes whitespace while preserving missing values, duplicate rows and quoted commas", () => {
  const input = '\uFEFF id , name , note\n 1 , Alice , " hello, world " \n 1 , Alice , " hello, world " \n2,, "line ""quoted"""';
  const result = normalizeCsvWhitespace(input);
  assert.equal(result.rowCount, 3);
  assert.equal(result.columnCount, 3);
  assert.match(result.csv, /"hello, world"/);
  assert.match(result.csv, /"line ""quoted"""/);
  assert.equal((result.csv.match(/1,Alice/g) || []).length, 2);
  assert.match(result.csv, /2,,/);
});

test("rejects empty CSV input", () => {
  assert.throws(() => normalizeCsvWhitespace("id,name\n"), /no data rows/);
});
