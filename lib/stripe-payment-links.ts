export type BillingInterval = "month" | "year";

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
    year: { url: "https://buy.stripe.com/14A14p4yc9ULcQ6epvasg01", paymentLinkId: "plink_1UjKlEPe8sXlte1vqsyFNxmN", priceId: "price_1UjIT2Pe8sXlte1v3aaf0O2t", amount: 11990 }
  }
} as const;

export type PackageId = keyof typeof STRIPE_PAYMENT_LINKS;

export function getPaymentChoice(planId: string, interval: string) {
  if (!(planId in STRIPE_PAYMENT_LINKS) || (interval !== "month" && interval !== "year")) return null;
  return STRIPE_PAYMENT_LINKS[planId as PackageId][interval];
}

export function getChoiceByPaymentLink(paymentLinkId: string | null | undefined) {
  if (!paymentLinkId) return null;
  for (const [planId, intervals] of Object.entries(STRIPE_PAYMENT_LINKS)) {
    for (const [interval, choice] of Object.entries(intervals)) {
      if (choice.paymentLinkId === paymentLinkId) return { planId, interval: interval as BillingInterval, ...choice };
    }
  }
  return null;
}
