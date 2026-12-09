import { createHmac, timingSafeEqual } from "node:crypto";

export type QuickBooksWebhookEntity = {
  name: string;
  id: string;
  operation: string;
  lastUpdated: string;
};

export type QuickBooksWebhookEvent = {
  realmId: string;
  eventId: string;
  time: string;
  entities: QuickBooksWebhookEntity[];
};

export function verifyIntuitWebhookSignature(rawBody: string, signature: string, verifierToken: string): boolean {
  if (!signature || !verifierToken) return false;
  const expected = createHmac("sha256", verifierToken).update(rawBody, "utf8").digest();
  let supplied: Buffer;
  try { supplied = Buffer.from(signature, "base64"); } catch { return false; }
  if (supplied.length !== expected.length) return false;
  const left = new Uint8Array(supplied.length);
  const right = new Uint8Array(expected.length);
  left.set(supplied);
  right.set(expected);
  return timingSafeEqual(left, right);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function parseQuickBooksWebhookEvents(value: unknown): QuickBooksWebhookEvent[] {
  const notifications: QuickBooksWebhookEvent[] = [];
  const legacy = record(value).eventNotifications;
  if (Array.isArray(legacy)) {
    for (const notificationValue of legacy) {
      const notification = record(notificationValue);
      const realmId = typeof notification.realmId === "string" ? notification.realmId : "";
      const change = record(notification.dataChangeEvent);
      const entities = Array.isArray(change.entities) ? change.entities : [];
      const parsedEntities = entities.map((itemValue) => {
        const item = record(itemValue);
        return {
          name: typeof item.name === "string" ? item.name : "",
          id: typeof item.id === "string" ? item.id : "",
          operation: typeof item.operation === "string" ? item.operation : "",
          lastUpdated: typeof item.lastUpdated === "string" ? item.lastUpdated : "",
        };
      }).filter((item) => item.name && item.id && item.operation);
      if (realmId && /^[0-9]{1,30}$/.test(realmId) && parsedEntities.length) {
        const eventId = typeof notification.id === "string" ? notification.id : "";
        const time = typeof notification.time === "string" ? notification.time : "";
        notifications.push({ realmId, eventId, time, entities: parsedEntities });
      }
    }
  }

  const cloudEvents = Array.isArray(value) ? value : [];
  for (const eventValue of cloudEvents) {
    const event = record(eventValue);
    const realmId = typeof event.intuitaccountid === "string" ? event.intuitaccountid : "";
    const entityId = typeof event.intuitentityid === "string" ? event.intuitentityid : "";
    const type = typeof event.type === "string" ? event.type : "";
    const match = /^qbo\.([a-z0-9_]+)\.([a-z0-9_]+)\.v[0-9]+$/i.exec(type);
    if (!realmId || !/^[0-9]{1,30}$/.test(realmId) || !entityId || !match) continue;
    notifications.push({
      realmId,
      eventId: typeof event.id === "string" ? event.id : "",
      time: typeof event.time === "string" ? event.time : "",
      entities: [{
        name: match[1].charAt(0).toUpperCase() + match[1].slice(1),
        id: entityId,
        operation: match[2],
        lastUpdated: typeof event.time === "string" ? event.time : "",
      }],
    });
  }
  return notifications;
}
