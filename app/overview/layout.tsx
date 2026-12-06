import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Run Audit Overview | Governed Workflow Automation",
  description: "See how Run Audit connects operational visibility, workflow governance, and financial insight to support accountable automation.",
  alternates: { canonical: "/overview" },
  openGraph: {
    type: "website",
    url: "https://runaudit.io/overview",
    siteName: "Run Audit",
    title: "Run Audit Overview | Governed Workflow Automation",
    description: "Explore the Run Audit approach to operational visibility, workflow governance, and accountable automation."
  },
  twitter: {
    card: "summary",
    title: "Run Audit Overview",
    description: "Explore governed workflows, operational visibility, and accountability."
  }
};

export default function OverviewLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
