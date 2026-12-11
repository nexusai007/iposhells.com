import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateExecutivePdf } from "@/lib/reports/pdf";

export async function createCsvExecutiveReport(args: {
  admin: SupabaseClient;
  userId: string;
  auditRunId: string;
  rowCount: number;
  findingsCount: number;
  summary: Record<string, unknown>;
}): Promise<string> {
  const { admin, userId, auditRunId, rowCount, findingsCount, summary } = args;
  const [{ data: findings, error: findingsError }, { data: recommendations, error: recommendationsError }] = await Promise.all([
    admin.from("audit_findings").select("severity,title,description").eq("audit_run_id", auditRunId).eq("user_id", userId).order("created_at", { ascending: true }),
    admin.from("audit_recommendations").select("priority,title,description,expected_outcome").eq("audit_run_id", auditRunId).eq("user_id", userId).order("created_at", { ascending: true })
  ]);
  if (findingsError || recommendationsError) throw new Error("Audit completed, but its report content could not be loaded.");

  const pdf = generateExecutivePdf({
    title: "Run Audit Executive Screening Report",
    subtitle: `CSV screening · ${rowCount.toLocaleString()} rows · ${new Date().toISOString().slice(0, 10)}`,
    sections: [
      { heading: "Screening summary", lines: [
        `Rows reviewed: ${rowCount}`,
        `Columns reviewed: ${String(summary.columns ?? "Not available")}`,
        `Missing cells: ${String(summary.missingCells ?? 0)}`,
        `Exact duplicate rows: ${String(summary.duplicateRows ?? 0)}`,
        `Findings generated: ${findingsCount}`
      ]},
      { heading: "Findings", lines: (findings || []).map((f) => `[${f.severity}] ${f.title}: ${f.description}`) },
      { heading: "Recommendations", lines: (recommendations || []).map((r) => `[${r.priority}] ${r.title}: ${r.description} Expected outcome: ${r.expected_outcome}`) },
      { heading: "Scope and limitations", lines: [
        "This is a deterministic screening of the uploaded CSV only.",
        "Findings are signals for customer review and do not constitute assurance, compliance certification, legal advice, or verified financial savings.",
        "No external accounting or enterprise system was connected or modified."
      ]}
    ]
  });

  const storagePath = `${userId}/${auditRunId}-${randomUUID()}.pdf`;
  const { error: uploadError } = await admin.storage.from("executive-reports")
    .upload(storagePath, pdf, { contentType: "application/pdf", upsert: false });
  if (uploadError) throw new Error("The private PDF report could not be stored.");

  const { data: report, error: insertError } = await admin.from("executive_reports").insert({
    user_id: userId, audit_run_id: auditRunId, storage_path: storagePath,
    status: "ready", report_format: "application/pdf",
    metadata: { source_type: "csv_upload", row_count: rowCount, findings_count: findingsCount }
  }).select("id").single();
  if (insertError || !report) {
    await admin.storage.from("executive-reports").remove([storagePath]);
    throw new Error("The private PDF report could not be registered.");
  }
  return report.id;
}
