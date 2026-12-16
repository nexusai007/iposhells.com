export type BillingInterval = "month" | "year";
export type StripeMode = "test" | "live";

type PaymentChoice = {
  url: string;
  paymentLinkId: string;
  priceId: string;
  amount: number;
};

// These IDs and amounts were read directly from the connected Stripe account.
// Keep TEST and LIVE resources separate: a test secret must never call a live Payment Link.
export const STRIPE_PAYMENT_LINKS = {
  "core-ops-controls": {
    month: { url: "https://buy.stripe.com/28EbJ38Os2sj2bs6X3asg04", paymentLinkId: "plink_1UjKy5Pe8sXlte1v4QGjKeLE", priceId: "price_1UixuGPe8sXlte1vGgFkFKAD", amount: 249 },
    year: { url: "https://buy.stripe.com/00w00lc0Eff54jA2GNasg05", paymentLinkId: "plink_1UjKyoPe8sXlte1vVC51usIh", priceId: "price_1UjIRwPe8sXlte1vyy2oL3lE", amount: 2490 }
  },
  "finance-data-governance": {
    month: { url: "https://buy.stripe.com/4gM28taWA2sj6rIchnasg02", paymentLinkId: "plink_1UjKvqPe8sXlte1v1PgNjtxn", priceId: "price_1UixvmPe8sXlte1vyEGtl46L", amount: 699 },
    year: { url: "https://buy.stripe.com/7sY4gBaWAc2T7vM1CJasg03", paymentLinkId: "plink_1UjKxFPe8sXlte1v5IchwasH", priceId: "price_1UjIT2Pe8sXlte1v3aaf0O2t", amount: 6990 }
  },
  "enterprise-suite": {
    month: { url: "https://buy.stripe.com/4gM5kF9Swd6X2bschnasg00", paymentLinkId: "plink_1UjJHDPe8sXlte1vMVnGmcGT", priceId: "price_1Uixx6Pe8sXlte1v7SsGkA6B", amount: 1199 },
    year: { url: "https://buy.stripe.com/14A14p4yc9ULcQ6epvasg01", paymentLinkId: "plink_1UjKlEPe8sXlte1vqsyFNxmN", priceId: "price_1UjITuPe8sXlte1vQ2uMSyMR", amount: 11990 }
  }
} as const satisfies Record<string, Record<BillingInterval, PaymentChoice>>;

export const STRIPE_TEST_PAYMENT_LINKS = {
  "core-ops-controls": {
    month: { url: "https://buy.stripe.com/test_4gM5kF9Swd6X2bschnasg00", paymentLinkId: "plink_1UkW07Pe8sXlte1vobTyttOb", priceId: "price_1UkVzNPe8sXlte1vTLPpd0wW", amount: 249 },
    year: { url: "https://buy.stripe.com/test_14A14p4yc9ULcQ6epvasg01", paymentLinkId: "plink_1UkW09Pe8sXlte1vwSUEdnfW", priceId: "price_1UkVzPPe8sXlte1vPfmuL6NG", amount: 2490 }
  },
  "finance-data-governance": {
    month: { url: "https://buy.stripe.com/test_4gM28taWA2sj6rIchnasg02", paymentLinkId: "plink_1UkW0APe8sXlte1vlVXESwWM", priceId: "price_1UkVzcPe8sXlte1vYaZkY4Ek", amount: 699 },
    year: { url: "https://buy.stripe.com/test_7sY4gBaWAc2T7vM1CJasg03", paymentLinkId: "plink_1UkW0CPe8sXlte1vAHbm6tzz", priceId: "price_1UkVzePe8sXlte1v6mYSbZ0N", amount: 6990 }
  },
  "enterprise-suite": {
    month: { url: "https://buy.stripe.com/test_28EbJ38Os2sj2bs6X3asg04", paymentLinkId: "plink_1UkW0DPe8sXlte1vg1nzrHhN", priceId: "price_1UkVzfPe8sXlte1vrF9D6XF6", amount: 1199 },
    year: { url: "https://buy.stripe.com/test_00w00lc0Eff54jA2GNasg05", paymentLinkId: "plink_1UkW0FPe8sXlte1vq9qUrLHD", priceId: "price_1UkVzhPe8sXlte1vuuTdoNqF", amount: 11990 }
  }
} as const satisfies Record<string, Record<BillingInterval, PaymentChoice>>;

export type PackageId = keyof typeof STRIPE_PAYMENT_LINKS;

export function isStripeEventModeValid(eventLivemode: boolean, mode: StripeMode): boolean {
  return eventLivemode === (mode === "live");
}

export function getStripeMode(secretKey: string, expectedMode: string): StripeMode {
  // Stripe standard (sk_) and restricted (rk_) secret keys both authenticate
  // server-side API requests. Mode is determined by the key prefix; permissions
  // for rk_ keys are enforced by Stripe and must be scoped in the Dashboard.
  const actualMode: StripeMode | null =
    secretKey.startsWith("sk_live_") || secretKey.startsWith("rk_live_") ? "live" :
    secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_") ? "test" : null;
  if (!actualMode) throw new Error("STRIPE_SECRET_KEY must be a Stripe live or test secret key (sk_ or rk_).");
  if (expectedMode !== "test" && expectedMode !== "live") {
    throw new Error("STRIPE_EXPECTED_MODE must be explicitly set to test or live.");
  }
  if (actualMode !== expectedMode) {
    throw new Error("Stripe secret key mode does not match STRIPE_EXPECTED_MODE.");
  }
  return actualMode;
}

export function getPaymentChoice(planId: string, interval: string, mode: StripeMode) {
  if (!Object.prototype.hasOwnProperty.call(STRIPE_PAYMENT_LINKS, planId) ||
      (interval !== "month" && interval !== "year")) return null;
  const links = mode === "live" ? STRIPE_PAYMENT_LINKS : STRIPE_TEST_PAYMENT_LINKS;
  const choice = links[planId as PackageId][interval as BillingInterval];
  return { ...choice, planId, interval: interval as BillingInterval, mode };
}

export function getChoiceByPaymentLink(paymentLinkId: string | null | undefined, mode: StripeMode) {
  if (!paymentLinkId) return null;
  const links = mode === "live" ? STRIPE_PAYMENT_LINKS : STRIPE_TEST_PAYMENT_LINKS;
  for (const planId of Object.keys(links) as PackageId[]) {
    const intervals = links[planId];
    for (const interval of ["month", "year"] as const) {
      const choice = intervals[interval];
      if (choice.paymentLinkId === paymentLinkId) {
        return { ...choice, planId, interval, mode };
      }
    }
  }
  return null;
}
