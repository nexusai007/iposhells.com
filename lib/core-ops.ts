export type CoreOpsSeverity = "critical" | "high" | "medium" | "low" | "info";
export type OperationalTicketStatus = "open" | "acknowledged" | "in_progress" | "resolved" | "dismissed";
export type OperationalQueue = "operations" | "data_quality" | "compliance" | "general";

export function queueForFinding(category: string): OperationalQueue {
  if (["data_quality", "duplicate_records"].includes(category)) return "data_quality";
  if (["status_exception", "operational_status", "operational_exceptions"].includes(category)) return "operations";
  if (["stale_records", "compliance", "process_freshness"].includes(category)) return "compliance";
  return "general";
}

export function slaHoursForSeverity(severity: CoreOpsSeverity): number {
  switch (severity) {
    case "critical": return 4;
    case "high": return 24;
    case "medium": return 72;
    case "low": return 168;
    case "info": return 336;
  }
}

const transitions: Record<OperationalTicketStatus, OperationalTicketStatus[]> = {
  open: ["acknowledged", "in_progress", "dismissed"],
  acknowledged: ["in_progress", "resolved", "dismissed"],
  in_progress: ["acknowledged", "resolved", "dismissed"],
  resolved: ["in_progress"],
  dismissed: ["open"]
};

export function canTransitionTicket(from: OperationalTicketStatus, to: OperationalTicketStatus): boolean {
  return transitions[from]?.includes(to) ?? false;
}
