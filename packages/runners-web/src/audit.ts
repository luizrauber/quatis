import crypto from "node:crypto";
import {
  buildIsoComplianceSummary,
  calculateOverallScore,
  determineReadiness,
  rankTopPriorities,
  sanitizeReport,
  type AgentReport,
  type AuditReport,
  type AuditTarget,
  type Finding,
  type ScreenshotArtifact,
  type Severity,
  type TestEvaluationSummary,
} from "@quatis/core";
import { captureManualAssistedSession, type InMemoryStorageState } from "./auth-session.js";
import { CodeQualityRunner } from "./code-quality.js";
import { PerfDevToolsRunner } from "./perf-devtools.js";
import { SecurityRunner } from "./security.js";
import { UxRunner } from "./ux.js";

export type AuditStepStatus = "pending" | "in_progress" | "done" | "skipped" | "failed";

export interface AuditProgressStep {
  id: string;
  title: string;
  status: AuditStepStatus;
  detail?: string;
  durationMs?: number;
}

export interface FullAuditOptions {
  onProgress?: (steps: AuditProgressStep[]) => void;
}

const SEVERITY_PENALTIES: Record<Severity, number> = {
  critical: 35,
  high: 18,
  medium: 8,
  low: 3,
  info: 0,
};

function scoreFromFindings(findings: Finding[]): number {
  const penalty = findings.reduce((sum, f) => sum + (SEVERITY_PENALTIES[f.severity] ?? 0), 0);
  return Math.max(0, Math.min(100, 100 - penalty));
}

export async function runFullDeterministicAudit(
  target: AuditTarget,
  options: FullAuditOptions = {},
): Promise<AuditReport> {
  const codeRunner = new CodeQualityRunner();
  const securityRunner = new SecurityRunner();
  const perfRunner = new PerfDevToolsRunner();
  const uxRunner = new UxRunner();

  const steps: AuditProgressStep[] = [
    { id: "code-quality", title: "Avaliando Código, Testes & Code Smells", status: "pending" },
    { id: "security", title: "Avaliando Segurança, Segredos & BaaS", status: "pending" },
    {
      id: "perf-a11y",
      title: "Avaliando Performance, Acessibilidade & DevTools",
      status: "pending",
    },
    { id: "usability-ux", title: "Avaliando Usabilidade, UX & Screenshots", status: "pending" },
    {
      id: "consolidate",
      title: "Consolidando notas e normas (ISO 25000 / 27000 / 40500 / NIST / OWASP)",
      status: "pending",
    },
  ];

  const emit = () => {
    options.onProgress?.(steps.map((s) => ({ ...s })));
  };

  const updateStep = (id: string, patch: Partial<AuditProgressStep>) => {
    const step = steps.find((s) => s.id === id);
    if (step) {
      Object.assign(step, patch);
      emit();
    }
  };

  emit();

  async function runTracked<T>(
    id: string,
    supported: boolean,
    fn: () => Promise<T>,
    getDetail: (res: T) => { detail: string; durationMs: number },
  ): Promise<T | null> {
    if (!supported) {
      updateStep(id, { status: "skipped", detail: "Alvo não informado" });
      return null;
    }
    updateStep(id, { status: "in_progress" });
    try {
      const res = await fn();
      const { detail, durationMs } = getDetail(res);
      updateStep(id, { status: "done", detail, durationMs });
      return res;
    } catch (err) {
      updateStep(id, { status: "failed", detail: (err as Error).message });
      throw err;
    }
  }

  let storageState: InMemoryStorageState | undefined;
  if (target.authMode === "manual-assisted" && target.appUrl) {
    storageState = await captureManualAssistedSession(target.appUrl);
  }

  const [codeRes, secRes, perfRes, uxRes] = await Promise.all([
    runTracked(
      "code-quality",
      codeRunner.supports(target),
      () => codeRunner.run(target),
      (r) => ({
        detail: `Nota ${scoreFromFindings(r.rawOutput.findings)}/100 • ${r.rawOutput.findings.length} achado(s)`,
        durationMs: r.durationMs,
      }),
    ),
    runTracked(
      "security",
      securityRunner.supports(target),
      () => securityRunner.run(target),
      (r) => ({
        detail: `Nota ${scoreFromFindings(r.rawOutput.findings)}/100 • ${r.rawOutput.findings.length} achado(s)`,
        durationMs: r.durationMs,
      }),
    ),
    runTracked(
      "perf-a11y",
      perfRunner.supports(target),
      () => perfRunner.run(target, storageState),
      (r) => ({
        detail: `Nota ${scoreFromFindings(r.rawOutput.findings)}/100 • ${r.rawOutput.findings.length} achado(s)`,
        durationMs: r.durationMs,
      }),
    ),
    runTracked(
      "usability-ux",
      uxRunner.supports(target),
      () => uxRunner.run(target, storageState),
      (r) => ({
        detail: `Nota ${scoreFromFindings(r.rawOutput.findings)}/100 • ${r.rawOutput.screenshots.length} screenshot(s)`,
        durationMs: r.durationMs,
      }),
    ),
  ]);

  const consolidateStart = Date.now();
  updateStep("consolidate", { status: "in_progress" });

  const agentReports: AgentReport[] = [];
  let testEvaluation: TestEvaluationSummary | undefined;
  let dependencyVersions = [] as NonNullable<AuditReport["dependencyVersions"]>;

  if (codeRes) {
    testEvaluation = codeRes.rawOutput.testEvaluation;
    dependencyVersions = codeRes.rawOutput.dependencyVersions;
    const findings = codeRes.rawOutput.findings;
    agentReports.push({
      agentId: "code-quality",
      pillar: "code-quality",
      score: scoreFromFindings(findings),
      summary:
        findings.length === 0
          ? "Código e suíte de testes sem problemas críticos detectados."
          : `${findings.length} ponto(s) de atenção encontrados em código e testes.`,
      findings,
      metrics: codeRes.metrics,
      screenshots: [],
      durationMs: codeRes.durationMs,
      toolsExecuted: codeRes.toolsExecuted,
      toolChecks: codeRes.toolChecks,
    });
  }

  if (secRes) {
    const findings = secRes.rawOutput.findings;
    agentReports.push({
      agentId: "security",
      pillar: "security",
      score: scoreFromFindings(findings),
      summary:
        findings.length === 0
          ? "Nenhum vazamento de segredo ou misconfiguração crítica detectada."
          : `${findings.length} risco(s) de segurança / vibe coding detectado(s).`,
      findings,
      metrics: secRes.metrics,
      screenshots: [],
      durationMs: secRes.durationMs,
      toolsExecuted: secRes.toolsExecuted,
      toolChecks: secRes.toolChecks,
    });
  }

  if (perfRes) {
    const findings = perfRes.rawOutput.findings;
    agentReports.push({
      agentId: "perf-a11y",
      pillar: "perf-a11y",
      score: scoreFromFindings(findings),
      summary:
        findings.length === 0
          ? "Página carregou sem erros de console, links quebrados ou falhas básicas de acessibilidade."
          : `${findings.length} achado(s) em DevTools, performance, links 404 ou acessibilidade.`,
      findings,
      metrics: perfRes.metrics,
      screenshots: [],
      durationMs: perfRes.durationMs,
      toolsExecuted: perfRes.toolsExecuted,
      toolChecks: perfRes.toolChecks,
    });
  }

  if (uxRes) {
    const findings = uxRes.rawOutput.findings;
    const screenshots: ScreenshotArtifact[] = uxRes.rawOutput.screenshots;
    agentReports.push({
      agentId: "usability-ux",
      pillar: "usability-ux",
      score: scoreFromFindings(findings),
      summary:
        findings.length === 0
          ? "Inspeção heurística automatizada sem quebra de layout mobile ou falhas estruturais graves (não substitui testes com usuários reais)."
          : `${findings.length} problema(s) de usabilidade/responsividade encontrados na inspeção heurística automatizada.`,
      findings,
      metrics: uxRes.metrics,
      screenshots,
      durationMs: uxRes.durationMs,
      toolsExecuted: uxRes.toolsExecuted,
      toolChecks: uxRes.toolChecks,
    });
  }

  const allFindings = agentReports.flatMap((r) => r.findings);
  const overallScore = calculateOverallScore(agentReports);
  const readiness = determineReadiness(overallScore, allFindings);
  const isoCompliance = buildIsoComplianceSummary(agentReports);
  const topPriorities = rankTopPriorities(allFindings, 10);

  const criticalCount = allFindings.filter((f) => f.severity === "critical").length;
  const highCount = allFindings.filter((f) => f.severity === "high").length;

  const executiveSummary =
    allFindings.length === 0
      ? `Auditoria concluída em ${agentReports.length} pilar(es) com nota ${overallScore}/100 e nenhum achado técnico relevante.`
      : `Auditoria concluída em ${agentReports.length} pilar(es): nota ${overallScore}/100, com ${allFindings.length} achado(s) (${criticalCount} crítico(s), ${highCount} alto(s)).`;

  const plainLanguageSummary =
    readiness === "red"
      ? "Encontramos problemas graves que podem expor dados ou quebrar o app para seus usuários. Corrija os itens críticos antes de lançar."
      : readiness === "yellow"
        ? "O aplicativo funciona, mas tem pontos importantes que valem ajuste antes de divulgar para mais pessoas."
        : "Mandou bem! Nenhum problema grave foi dedurado nesta auditoria automatizada.";

  const report = sanitizeReport({
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    target,
    overallScore,
    readiness,
    executiveSummary,
    plainLanguageSummary,
    agentReports,
    topPriorities,
    dependencyVersions,
    testEvaluation,
    isoCompliance,
    enrichedByAI: false,
    sanitized: false,
  });

  updateStep("consolidate", {
    status: "done",
    detail: `Nota geral ${overallScore}/100 (${readiness.toUpperCase()})`,
    durationMs: Date.now() - consolidateStart,
  });

  return report;
}
