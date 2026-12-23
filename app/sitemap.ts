import type { MetadataRoute } from "next";

const siteUrl = "https://runaudit.io";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: siteUrl, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${siteUrl}/ceo`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${siteUrl}/about-us`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${siteUrl}/roi-calculator`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${siteUrl}/overview`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/pricing`, lastModified: now, changeFrequency: "monthly", priority: 0.9 },
    { url: `${siteUrl}/reduce-labor-costs`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${siteUrl}/workforce-efficiency`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${siteUrl}/business-process-automation`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${siteUrl}/corporate-cost-reduction`, lastModified: now, changeFrequency: "monthly", priority: 0.85 },
    { url: `${siteUrl}/government-workflow-automation`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/school-district-automation`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/higher-education-workflow-automation`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${siteUrl}/healthcare-administrative-automation`, lastModified: now, changeFrequency: "monthly", priority: 0.75 },
    { url: `${siteUrl}/enterprise-integrations`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
  ];
}
