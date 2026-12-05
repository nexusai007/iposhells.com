import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl = "https://runaudit.io";
const description =
  "Explore ways to reduce labor costs, lower administrative workload, improve workforce efficiency, and automate repetitive business processes. Run Audit helps executives assess workflow opportunities with secure governance and measurable operational oversight.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Run Audit | Reduce Labor Costs & Improve Workforce Efficiency",
    template: "%s | Run Audit"
  },
  description,
  keywords: [
    "reduce labor costs",
    "lower staffing costs",
    "reduce operating costs",
    "workforce productivity",
    "reduce manual work",
    "business process automation",
    "workflow automation",
    "operational efficiency",
    "automation ROI",
    "CFO cost management",
    "reduce administrative costs",
    "business cost reduction",
    "enterprise workflow governance",
  ],
  applicationName: "Run Audit",
  alternates: {
    canonical: "/"
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1
    }
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    siteName: "Run Audit",
    title: "Run Audit | Reduce Labor Costs & Improve Workforce Efficiency",
    description,
    images: [{ url: "/runaudit-logo.webp", width: 1200, height: 630, alt: "Run Audit — Secure Workflows. Verified Audit Trails." }]
  },
  twitter: {
    card: "summary_large_image",
    title: "Run Audit | Reduce Manual Work & Labor Costs",
    description,
    images: ["/runaudit-logo.webp"]
  },
  icons: {
    icon: "/runaudit-logo.webp",
    apple: "/runaudit-logo.webp"
  }
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#101a24"
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Run Audit",
  url: siteUrl,
  logo: `${siteUrl}/runaudit-logo.webp`,
  description
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
        {children}
      </body>
    </html>
  );
}