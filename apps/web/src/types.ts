export interface Finding {
  id: string;
  pillar: "code-quality" | "security" | "perf-a11y" | "usability-ux";
  severity: "critical" | "high" | "medium" | "low" | "info";
  title: string;
  technicalDescription: string;
  technicalEvidence: string;
  location?: string;
  plainLanguage: string;
  realWorldRisk: string;
  fixPrompt: string;
  effort: "quick-win" | "medium" | "large";
  tool: string;
  iso25010: string[];
  iso27001: string[];
  iso40500?: string[];
  nistSsdf?: string[];
  owaspTop10?: string[];
}

export interface ScreenshotArtifact {
  id: string;
  label: string;
  viewport: "desktop" | "mobile";
  url: string;
  filePath: string;
}

export interface ToolExecutionCheck {
  tool: string;
  status: "executed" | "skipped" | "not-installed" | "error";
  reason?: string;
}

export interface AgentReport {
  agentId: string;
  pillar: "code-quality" | "security" | "perf-a11y" | "usability-ux";
  score: number;
  summary: string;
  findings: Finding[];
  metrics: Record<string, number | string | boolean>;
  screenshots: ScreenshotArtifact[];
  durationMs: number;
  toolsExecuted: string[];
  toolChecks?: ToolExecutionCheck[];
}

export interface TestEvaluationSummary {
  hasTests: boolean;
  frameworksDetected: string[];
  testFilesCount: number;
  sourceFilesCount: number;
  skippedTestsCount: number;
  coveragePercent?: number;
  hasE2eTests: boolean;
  testsExecuted: boolean;
  testsPassed?: boolean;
}

export interface IsoComplianceEntry {
  code: string;
  label: string;
  status: "pass" | "warning" | "fail" | "not-evaluated";
  findingsCount: number;
  criticalOrHighCount: number;
}

export interface AuditReport {
  id: string;
  createdAt: string;
  target: {
    projectName: string;
    repoPath?: string;
    appUrl?: string;
  };
  overallScore: number;
  readiness: "red" | "yellow" | "green";
  executiveSummary: string;
  plainLanguageSummary: string;
  agentReports: AgentReport[];
  topPriorities: Finding[];
  testEvaluation?: TestEvaluationSummary;
  enrichedByAI?: boolean;
  isoCompliance?: {
    iso25000: IsoComplianceEntry[];
    iso27000: IsoComplianceEntry[];
    iso40500?: IsoComplianceEntry[];
    nistSsdf?: IsoComplianceEntry[];
    owaspTop10?: IsoComplianceEntry[];
    disclaimer: string;
  };
}

export interface StoredReportPayload {
  id: string;
  report: AuditReport;
  screenshotsData: Record<string, string>;
  publishedAt: string;
}
