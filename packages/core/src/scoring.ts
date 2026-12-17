import type {
  AgentReport,
  AuditPillar,
  Finding,
  ReadinessStatus,
  Severity,
} from "./schemas.js";

const PILLAR_WEIGHTS: Record<AuditPillar, number> = {
  security: 0.35,
  "code-quality": 0.25,
  "perf-a11y": 0.2,
  "usability-ux": 0.2,
};

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function calculateOverallScore(agentReports: AgentReport[]): number {
  if (agentReports.length === 0) return 0;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const report of agentReports) {
    const weight = PILLAR_WEIGHTS[report.pillar] ?? 0.25;
    weightedSum += report.score * weight;
    totalWeight += weight;
  }

  return Math.round(weightedSum / totalWeight);
}

export function determineReadiness(
  overallScore: number,
  findings: Finding[],
): ReadinessStatus {
  const hasCritical = findings.some((f) => f.severity === "critical");
  const hasHigh = findings.some((f) => f.severity === "high");

  if (hasCritical || overallScore < 50) return "red";
  if (hasHigh || overallScore < 80) return "yellow";
  return "green";
}

export function rankTopPriorities(findings: Finding[], limit = 10): Finding[] {
  return [...findings]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, limit);
}
