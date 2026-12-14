export function boundedCadenceDays(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(90, Math.trunc(value))) : 7;
}

export function nextOptimizationAt(nowMs: number, cadenceDays: number): string {
  return new Date(nowMs + boundedCadenceDays(cadenceDays) * 24 * 60 * 60 * 1000).toISOString();
}

export function retryOptimizationAt(nowMs: number, retrySeconds = 900): string {
  const seconds = Number.isFinite(retrySeconds) ? Math.max(30, Math.min(3600, Math.trunc(retrySeconds))) : 900;
  return new Date(nowMs + seconds * 1000).toISOString();
}
