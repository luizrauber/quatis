import { describe, expect, it } from "vitest";
import {
  buildIsoComplianceSummary,
  calculateOverallScore,
  determineReadiness,
  exportTechnicalMarkdown,
  sanitizeText,
  stripLocalPathsForWeb,
  type AgentReport,
  type AuditReport,
  type Finding,
} from "./index.js";

describe("ReportSanitizer", () => {
  it("redacts API keys, JWTs, passwords and emails", () => {
    const raw =
      "Found sk-proj-1234567890abcdef1234 and AIzaSyD1234567890123456789012345678901 for user dev@example.com";
    const clean = sanitizeText(raw);

    expect(clean).not.toContain("sk-proj-1234567890abcdef1234");
    expect(clean).not.toContain("AIzaSyD");
    expect(clean).not.toContain("dev@example.com");
    expect(clean).toContain("[REDACTED_SECRET_KEY]");
    expect(clean).toContain("[REDACTED_GOOGLE_KEY]");
    expect(clean).toContain("[REDACTED_EMAIL]");
  });
});

describe("Scoring & Readiness", () => {
  const sampleFinding = (severity: Finding["severity"]): Finding => ({
    id: "f-1",
    pillar: "security",
    severity,
    title: "Chave exposta",
    technicalDescription: "Chave hardcoded no bundle",
    technicalEvidence: "src/config.ts:4",
    plainLanguage: "Sua chave secreta está visível",
    realWorldRisk: "Terceiros podem usar sua conta",
    fixPrompt: "Mova a chave para variável de ambiente no backend.",
    effort: "quick-win",
    tool: "gitleaks",
    iso25010: ["security"],
    iso27001: ["A.8.28"],
    iso40500: [],
    nistSsdf: ["PS.1", "PW.5"],
    owaspTop10: ["A02"],
  });

  it("returns red when there is any critical finding", () => {
    expect(determineReadiness(92, [sampleFinding("critical")])).toBe("red");
  });

  it("calculates weighted overall score", () => {
    const reports: AgentReport[] = [
      {
        agentId: "sec",
        pillar: "security",
        score: 100,
        summary: "ok",
        findings: [],
        metrics: {},
        screenshots: [],
        durationMs: 100,
        toolsExecuted: ["gitleaks"],
        toolChecks: [],
      },
      {
        agentId: "code",
        pillar: "code-quality",
        score: 60,
        summary: "warn",
        findings: [],
        metrics: {},
        screenshots: [],
        durationMs: 100,
        toolsExecuted: ["eslint"],
        toolChecks: [],
      },
    ];
    // (100*0.35 + 60*0.25) / 0.60 = 83.33 -> 83
    expect(calculateOverallScore(reports)).toBe(83);
  });

  it("exports sanitized technical markdown", () => {
    const report: AuditReport = {
      id: "rep-1",
      createdAt: "2026-12-16T23:00:00.000Z",
      target: {
        projectName: "meu-vibe-app",
        repoPath: "./meu-vibe-app",
        stackHint: "web",
        authMode: "none",
      },
      overallScore: 45,
      readiness: "red",
      executiveSummary: "Chave sk-live-1234567890abcdef1234 encontrada.",
      plainLanguageSummary: "Não lance ainda.",
      agentReports: [],
      topPriorities: [],
      dependencyVersions: [],
      enrichedByAI: false,
      sanitized: false,
    };

    const md = exportTechnicalMarkdown(report);
    expect(md).toContain("# Relatório Técnico Quatis — meu-vibe-app");
    expect(md).toContain("🔴 NÃO LANCE AINDA");
    expect(md).toContain("Alinhamento ISO/IEC 25000");
    expect(md).toContain("Alinhamento ISO/IEC 27000");
    expect(md).not.toContain("sk-live-1234567890abcdef1234");
    expect(md).toContain("[REDACTED_SECRET_KEY]");
  });

  it("maps findings to ISO 25000 and ISO 27000 controls and renders test evaluation", () => {
    const secReport: AgentReport = {
      agentId: "sec",
      pillar: "security",
      score: 40,
      summary: "Chave exposta",
      findings: [sampleFinding("critical")],
      metrics: {},
      screenshots: [],
      durationMs: 120,
      toolsExecuted: ["gitleaks"],
      toolChecks: [],
    };

    const iso = buildIsoComplianceSummary([secReport]);
    const secChar = iso.iso25000.find((c) => c.code === "security");
    const ctrl28 = iso.iso27000.find((c) => c.code === "A.8.28");
    const nistPs1 = iso.nistSsdf.find((c) => c.code === "PS.1");
    const owaspA02 = iso.owaspTop10.find((c) => c.code === "A02");

    expect(secChar?.status).toBe("fail");
    expect(ctrl28?.status).toBe("fail");
    expect(ctrl28?.criticalOrHighCount).toBe(1);
    expect(nistPs1?.status).toBe("fail");
    expect(owaspA02?.status).toBe("fail");

    const md = exportTechnicalMarkdown({
      id: "rep-2",
      createdAt: "2026-12-16T23:40:00.000Z",
      target: {
        projectName: "app-iso",
        repoPath: "./app-iso",
        stackHint: "web",
        authMode: "none",
      },
      overallScore: 40,
      readiness: "red",
      executiveSummary: "Resumo",
      plainLanguageSummary: "Resumo simples",
      agentReports: [secReport],
      topPriorities: [],
      dependencyVersions: [
        { name: "react", installed: "18.3.1", latest: "19.0.0", outdated: true },
      ],
      testEvaluation: {
        hasTests: true,
        frameworksDetected: ["vitest"],
        testFilesCount: 3,
        sourceFilesCount: 15,
        skippedTestsCount: 1,
        coveragePercent: 42,
        hasE2eTests: false,
        testsExecuted: true,
        testsPassed: true,
      },
      enrichedByAI: false,
      sanitized: true,
    });

    expect(md).toContain("## Avaliação de Testes Automatizados");
    expect(md).toContain("Cobertura reportada:** 42%");
    expect(md).toContain("ISO 27001:A.8.28");
    expect(md).toContain("NIST SSDF:PS.1");
    expect(md).toContain("OWASP:A02");
    expect(md).toContain("Alinhamento NIST SSDF (SP 800-218");
    expect(md).toContain("Alinhamento ISO/IEC 40500 (WCAG");
    expect(md).toContain("Alinhamento OWASP Top 10");
  });

  it("strips local filesystem paths before publishing to Web Portal", () => {
    const raw: AuditReport = {
      id: "rep-web",
      createdAt: "2026-12-17T16:00:00.000Z",
      target: {
        projectName: "vibe-app",
        repoPath: "/home/luiz/projetos/secreto",
        appUrl: "http://localhost:3000",
        stackHint: "web",
        authMode: "none",
      },
      overallScore: 70,
      readiness: "yellow",
      executiveSummary: "Erro em /home/luiz/projetos/secreto/src/app.ts",
      plainLanguageSummary: "Resumo",
      agentReports: [
        {
          agentId: "ux",
          pillar: "usability-ux",
          score: 100,
          summary: "ok",
          findings: [],
          metrics: {},
          screenshots: [
            {
              id: "shot-1",
              label: "Desktop",
              viewport: "desktop",
              url: "http://localhost:3000",
              filePath: "/home/luiz/projetos/secreto/.quatis-tmp/screenshots/desktop.png",
            },
          ],
          durationMs: 50,
          toolsExecuted: [],
          toolChecks: [],
        },
      ],
      topPriorities: [],
      dependencyVersions: [],
      enrichedByAI: false,
      sanitized: false,
    };

    const webSafe = stripLocalPathsForWeb(raw);
    expect(webSafe.target.repoPath).toBeUndefined();
    expect(webSafe.executiveSummary).not.toContain("/home/luiz");
    expect(webSafe.agentReports[0].screenshots[0].filePath).toBe("shot-1");
  });
});
