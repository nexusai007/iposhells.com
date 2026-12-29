#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i, 1)).toISOString().slice(0, 7));
const VENDORS = ["V-ALPHA", "V-BRAVO", "V-CHARLIE", "V-DELTA", "V-ECHO"];
const DEPARTMENTS = ["Finance", "Operations", "IT", "Facilities"];
const money = (n) => Math.round(n * 100) / 100;

function invoice(monthIndex, slot, overrides = {}) {
  const month = MONTHS[monthIndex];
  const invoiceDay = 4 + slot;
  const due = new Date(Date.UTC(2026, monthIndex, invoiceDay + 30)).toISOString().slice(0, 10);
  const invoiceDate = new Date(Date.UTC(2026, monthIndex, invoiceDay)).toISOString().slice(0, 10);
  const amount = money(250 + ((monthIndex * 137 + slot * 83) % 4750));
  const vendorId = VENDORS[(monthIndex + slot) % VENDORS.length];
  const id = `AP-${month}-${String(slot + 1).padStart(2, "0")}`;
  return {
    source_id: id,
    period: month,
    invoice_date: invoiceDate,
    due_date: due,
    vendor_id: vendorId,
    vendor_status: "active",
    department: DEPARTMENTS[(monthIndex + slot) % DEPARTMENTS.length],
    invoice_number: `INV-${monthIndex + 1}-${slot + 1}`,
    currency: "CAD",
    amount: amount.toFixed(2),
    po_amount: amount.toFixed(2),
    po_id: `PO-${month}-${String(slot + 1).padStart(2, "0")}`,
    receipt_id: `GRN-${month}-${String(slot + 1).padStart(2, "0")}`,
    approval_required: true,
    approval_started_at: `${invoiceDate}T09:00:00Z`,
    approved_at: `${invoiceDate}T15:00:00Z`,
    paid_at: new Date(Date.UTC(2026, monthIndex, invoiceDay + 20)).toISOString().slice(0, 10),
    evidence: { po_available: true, receipt_available: true, approval_history_available: true, payment_status_available: true, vendor_master_available: true },
    expected_labels: ["clean"],
    ...overrides,
  };
}

export function buildReferenceDataset() {
  const rows = [];
  for (let m = 0; m < MONTHS.length; m++) {
    // Six clean invoices establish a realistic clean comparison population.
    for (let s = 0; s < 6; s++) rows.push(invoice(m, s));
    // A repeated vendor/invoice number: duplicate candidate, not automatic savings.
    const duplicate = invoice(m, 6, { invoice_number: `DUP-${m + 1}`, expected_labels: ["duplicate_invoice"] });
    rows.push(duplicate);
    rows.push(invoice(m, 7, { vendor_id: duplicate.vendor_id, invoice_number: `DUP-${m + 1}`, amount: duplicate.amount, po_amount: duplicate.amount, expected_labels: ["duplicate_invoice"], duplicate_of: duplicate.source_id }));
    // Purchase order amount mismatch with both amounts retained for reconciliation.
    rows.push(invoice(m, 8, { po_amount: money(Number(invoice(m, 8).amount) * 0.8).toFixed(2), expected_labels: ["po_amount_mismatch"] }));
    // Receipt missing is only asserted because the fixture explicitly says receipt evidence is available.
    rows.push(invoice(m, 9, { receipt_id: null, expected_labels: ["missing_receipt_evidence"] }));
    // Long approval duration is distinct from payment delay.
    rows.push(invoice(m, 10, {
      approved_at: new Date(Date.parse(invoice(m, 10).approval_started_at) + 8 * 86400000).toISOString(),
      expected_labels: ["approval_bottleneck"],
    }));
    // Vendor master exception with an explicit source-of-truth mismatch.
    rows.push(invoice(m, 11, { vendor_status: "inactive", expected_labels: ["vendor_master_exception"] }));
  }
  // Payment delay: preserve invoice and due date; payment evidence is explicit.
  for (let m = 0; m < MONTHS.length; m++) {
    const row = rows.find((r) => r.period === MONTHS[m] && r.expected_labels.includes("clean"));
    row.paid_at = new Date(Date.parse(`${row.due_date}T00:00:00Z`) + 12 * 86400000).toISOString().slice(0, 10);
    row.expected_labels = ["overdue_payment"];
  }
  return rows.map((row) => ({
    ...row,
    benchmark_version: "ap-reference-v1",
    synthetic: true,
    truth_scope: "fixture_ground_truth_not_customer_evidence",
  }));
}

const rows = buildReferenceDataset();
const output = rows.map((row) => JSON.stringify(row)).join("\n") + "\n";
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const path = process.argv[2] || "tests/fixtures/ap-reference-2026.jsonl";
  writeFileSync(path, output);
  process.stdout.write(`Wrote ${rows.length} synthetic AP records to ${path}\n`);
}
