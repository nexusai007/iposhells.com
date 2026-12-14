import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseQuickBooksWebhookEvents,
  verifyIntuitWebhookSignature,
} from "../lib/integrations/quickbooks/webhooks.ts";

describe("QuickBooks webhook verification and event parsing", () => {
  it("validates the Intuit HMAC-SHA256 signature over the raw request body", () => {
    const body = '[{"id":"event-1","type":"qbo.invoice.updated.v1"}]';
    const token = "test-verifier-token";
    const signature = createHmac("sha256", token).update(body).digest("base64");
    assert.equal(verifyIntuitWebhookSignature(body, signature, token), true);
    assert.equal(verifyIntuitWebhookSignature(body + " ", signature, token), false);
    assert.equal(verifyIntuitWebhookSignature(body, signature, "wrong-token"), false);
  });

  it("parses current CloudEvents notifications", () => {
    const events = parseQuickBooksWebhookEvents([{
      id: "event-123",
      type: "qbo.invoice.updated.v1",
      time: "2026-12-07T12:00:00Z",
      intuitaccountid: "123456",
      intuitentityid: "987",
    }]);
    assert.equal(events.length, 1);
    assert.equal(events[0].realmId, "123456");
    assert.equal(events[0].entities[0].name, "Invoice");
    assert.equal(events[0].entities[0].operation, "updated");
  });

  it("parses legacy eventNotifications payloads", () => {
    const events = parseQuickBooksWebhookEvents({
      eventNotifications: [{
        id: "legacy-1",
        realmId: "123456",
        dataChangeEvent: {
          entities: [{ name: "Bill", id: "22", operation: "Delete", lastUpdated: "2026-12-07T12:00:00Z" }],
        },
      }],
    });
    assert.equal(events.length, 1);
    assert.equal(events[0].entities[0].name, "Bill");
    assert.equal(events[0].entities[0].operation, "Delete");
  });

  it("ignores malformed events and untrusted realm identifiers", () => {
    assert.equal(parseQuickBooksWebhookEvents([{ type: "qbo.invoice.updated.v1", intuitaccountid: "bad", intuitentityid: "1" }]).length, 0);
  });
});
