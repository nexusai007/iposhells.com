type ExpandableId = string | { id: string } | null | undefined;

function objectId(value: ExpandableId): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export type StripeRiskEventObject = {
  id?: string;
  charge?: ExpandableId;
  customer?: ExpandableId;
};

/** Refund events contain the Charge itself, including its customer reference. */
export function getRiskEventChargeId(
  eventType: string,
  riskObject: StripeRiskEventObject,
): string | null {
  return eventType === "charge.refunded"
    ? (typeof riskObject.id === "string" ? riskObject.id : null)
    : objectId(riskObject.charge);
}

/** Read the customer directly from charge.refunded; other risk events need lookup. */
export function getRiskEventCustomerIdFromPayload(
  eventType: string,
  riskObject: StripeRiskEventObject,
): string | null {
  return eventType === "charge.refunded" ? objectId(riskObject.customer) : null;
}
