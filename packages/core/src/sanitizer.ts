import type { AuditReport } from "./schemas.js";

const SECRET_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  // OpenAI / Stripe / generic sk- keys
  {
    pattern: /\b(sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,})\b/g,
    replacement: "[REDACTED_SECRET_KEY]",
  },
  // Google / Gemini API keys
  { pattern: /\b(AIza[0-9A-Za-z_-]{30,})\b/g, replacement: "[REDACTED_GOOGLE_KEY]" },
  // GitHub tokens
  { pattern: /\b(gh[pousr]_[A-Za-z0-9]{20,})\b/g, replacement: "[REDACTED_GITHUB_TOKEN]" },
  // AWS Access Keys
  { pattern: /\b(AKIA[0-9A-Z]{16})\b/g, replacement: "[REDACTED_AWS_KEY]" },
  // JWT tokens
  {
    pattern: /\b(eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b/g,
    replacement: "[REDACTED_JWT]",
  },
  // Bearer headers
  { pattern: /(Bearer\s+)[A-Za-z0-9._-]{16,}/gi, replacement: "$1[REDACTED_TOKEN]" },
  // Generic key/password/token assignments
  {
    pattern:
      /((?:password|passwd|secret|api_key|apikey|service_role_key|token)\s*[:=]\s*["']?)([^\s"';,]{8,})(["']?)/gi,
    replacement: "$1[REDACTED]$3",
  },
  // Email addresses
  {
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    replacement: "[REDACTED_EMAIL]",
  },
];

export function sanitizeText(input: string): string {
  let result = input;
  for (const { pattern, replacement } of SECRET_PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

export function sanitizeReport(report: AuditReport): AuditReport {
  const sanitizeFinding = (finding: AuditReport["topPriorities"][number]) => ({
    ...finding,
    title: sanitizeText(finding.title),
    technicalDescription: sanitizeText(finding.technicalDescription),
    technicalEvidence: sanitizeText(finding.technicalEvidence),
    location: finding.location ? sanitizeText(finding.location) : undefined,
    plainLanguage: sanitizeText(finding.plainLanguage),
    realWorldRisk: sanitizeText(finding.realWorldRisk),
    fixPrompt: sanitizeText(finding.fixPrompt),
  });

  return {
    ...report,
    executiveSummary: sanitizeText(report.executiveSummary),
    plainLanguageSummary: sanitizeText(report.plainLanguageSummary),
    topPriorities: report.topPriorities.map(sanitizeFinding),
    agentReports: report.agentReports.map((agentReport) => ({
      ...agentReport,
      summary: sanitizeText(agentReport.summary),
      findings: agentReport.findings.map(sanitizeFinding),
    })),
    sanitized: true,
  };
}

const ABS_PATH_REGEX =
  /(?:\/(?:home|Users|run|var|tmp|etc|opt|srv|mnt)\/[^\s"'`,;)]+|[A-Za-z]:\\[^\s"'`,;)]+)/g;

function stripPathsFromText(input: string): string {
  return input.replace(ABS_PATH_REGEX, "[LOCAL_PATH_OMITTED]");
}

/**
 * Remove caminhos locais do sistema de arquivos antes de publicar um relatório no Portal Web.
 * Caminhos locais permanecem apenas no relatório técnico Markdown offline.
 */
export function stripLocalPathsForWeb(report: AuditReport): AuditReport {
  const safe = report.sanitized ? report : sanitizeReport(report);

  const cleanFinding = (f: AuditReport["topPriorities"][number]) => ({
    ...f,
    technicalDescription: stripPathsFromText(f.technicalDescription),
    technicalEvidence: stripPathsFromText(f.technicalEvidence),
    location: f.location && !f.location.startsWith("http") ? undefined : f.location,
    fixPrompt: stripPathsFromText(f.fixPrompt),
  });

  return {
    ...safe,
    target: {
      ...safe.target,
      repoPath: undefined,
    },
    executiveSummary: stripPathsFromText(safe.executiveSummary),
    plainLanguageSummary: stripPathsFromText(safe.plainLanguageSummary),
    topPriorities: safe.topPriorities.map(cleanFinding),
    agentReports: safe.agentReports.map((agent) => ({
      ...agent,
      summary: stripPathsFromText(agent.summary),
      findings: agent.findings.map(cleanFinding),
      screenshots: agent.screenshots.map((s) => ({
        ...s,
        filePath: s.id,
      })),
    })),
  };
}
