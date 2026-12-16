export type AnalyticsRun = {
  id: string;
  source_type: string;
  row_count: number;
  findings_count: number;
  completed_at: string | null;
  summary: Record<string, unknown>;
};

export type AnalyticsFinding = {
  id: string;
  audit_run_id: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  evidence: Record<string, unknown>;
};

export type AnalyticsRecommendation = {
  id: string;
  audit_run_id: string;
  priority: string;
  title: string;
  description: string;
  expected_outcome: string;
  status: string;
};

export function buildAnalyticsFeed(args: {
  generatedAt: string;
  runs: AnalyticsRun[];
  findings: AnalyticsFinding[];
  recommendations: AnalyticsRecommendation[];
}) {
  const findingsByRun = new Map<string, AnalyticsFinding[]>();
  const recommendationsByRun = new Map<string, AnalyticsRecommendation[]>();
  for (const finding of args.findings) {
    const items = findingsByRun.get(finding.audit_run_id) || [];
    items.push(finding);
    findingsByRun.set(finding.audit_run_id, items);
  }
  for (const recommendation of args.recommendations) {
    const items = recommendationsByRun.get(recommendation.audit_run_id) || [];
    items.push(recommendation);
    recommendationsByRun.set(recommendation.audit_run_id, items);
  }
  return {
    schema_version: "1.0",
    generated_at: args.generatedAt,
    scope: "completed CSV screening runs for the authenticated account",
    limitations: "This feed contains deterministic screening outputs, not source transactions, an audit opinion, assurance, compliance certification or verified savings.",
    records: args.runs.map((run) => ({
      audit_run_id: run.id,
      completed_at: run.completed_at,
      source_type: run.source_type,
      rows_reviewed: run.row_count,
      findings_count: run.findings_count,
      metrics: run.summary,
      findings: findingsByRun.get(run.id) || [],
      recommendations: recommendationsByRun.get(run.id) || []
    }))
  };
}
