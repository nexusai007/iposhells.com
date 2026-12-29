import { getPaymentChoice, type StripeMode } from "./stripe-payment-links.ts";

export type StoredRunAuditSubscriptionMapping = {
  accountId: string;
  packageId: string;
  interval: "month" | "year";
};

type SubscriptionPriceLike = {
  id?: string;
  currency?: string;
  unit_amount?: number | null;
  recurring?: {
    interval?: string;
    interval_count?: number | null;
  } | null;
};

export type StripeSubscriptionMappingLike = {
  status?: string | null;
  trial_start?: number | null;
  trial_end?: number | null;
  metadata?: Record<string, string | undefined> | null;
  items?: {
    data?: Array<{ price?: SubscriptionPriceLike | null }> | null;
  } | null;
};

/**
 * Resolve a Stripe subscription only when its actual single recurring price
 * matches the approved package and billing interval. Metadata is a hint, never
 * proof of the purchased price. A previously verified database mapping can be
 * used for legacy subscriptions, but it is subjected to the same price checks.
 */
export function resolveRunAuditSubscriptionMapping(
  subscription: StripeSubscriptionMappingLike,
  mode: StripeMode,
  storedMapping?: StoredRunAuditSubscriptionMapping | null
): StoredRunAuditSubscriptionMapping | null {
  if (
    subscription.status === "trialing" ||
    subscription.trial_start != null ||
    subscription.trial_end != null
  ) {
    return null;
  }

  const metadata = subscription.metadata ?? {};
  const metadataAccount = metadata.supabase_user_id || null;
  const metadataPackage = metadata.plan_id || null;
  const metadataInterval: "month" | "year" | null = metadata.billing_interval === "year"
    ? "year"
    : metadata.billing_interval === "month"
      ? "month"
      : null;

  const candidate: StoredRunAuditSubscriptionMapping | null = metadataAccount && metadataPackage && metadataInterval
    ? { accountId: metadataAccount, packageId: metadataPackage, interval: metadataInterval }
    : storedMapping ?? null;

  if (!candidate) return null;

  const choice = getPaymentChoice(candidate.packageId, candidate.interval, mode);
  if (!choice) return null;

  const items = subscription.items?.data ?? [];
  if (items.length !== 1) return null;

  const price = items[0]?.price;
  if (
    !price ||
    price.id !== choice.priceId ||
    price.currency !== "usd" ||
    price.unit_amount !== choice.amount * 100 ||
    price.recurring?.interval !== candidate.interval ||
    (price.recurring?.interval_count ?? 1) !== 1
  ) {
    return null;
  }

  return candidate;
}
