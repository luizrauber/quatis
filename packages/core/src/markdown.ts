import { buildIsoComplianceSummary } from "./iso.js";
import { sanitizeReport } from "./sanitizer.js";
import type { AuditReport, ComplianceItemStatus, ReadinessStatus } from "./schemas.js";

const PILLAR_LABELS: Record<string, string> = {
  "code-quality": "Código, Testes & Manutenibilidade",
  security: "Segurança & Vibe Coding",
  "perf-a11y": "Performance, Acessibilidade & DevTools",
  "usability-ux": "Usabilidade & UX",
};

const READINESS_LABELS: Record<ReadinessStatus, string> = {
  red: "🔴 NÃO LANCE AINDA (Problemas críticos encontrados)",
  yellow: "🟡 LANCE COM CAUTELA (Pontos importantes para corrigir)",
  green: "🟢 PRONTO PARA LANÇAR",
};

const COMPLIANCE_ICONS: Record<ComplianceItemStatus, string> = {
  pass: "✅ Conforme",
  warning: "⚠️ Atenção",
  fail: "❌ Não conforme",
  "not-evaluated": "➖ Não avaliado",
};

export function exportTechnicalMarkdown(report: AuditReport): string {
  const safeReport = report.sanitized ? report : sanitizeReport(report);
  const iso = safeReport.isoCompliance ?? buildIsoComplianceSummary(safeReport.agentReports);
  const lines: string[] = [];

  lines.push(`# Relatório Técnico Quatis — ${safeReport.target.projectName}`);
  lines.push("");
  lines.push(`- **Data:** ${safeReport.createdAt}`);
  if (safeReport.target.appUrl) lines.push(`- **URL:** ${safeReport.target.appUrl}`);
  if (safeReport.target.repoPath)
    lines.push(`- **Repositório:** \`${safeReport.target.repoPath}\``);
  lines.push(`- **Nota Geral:** **${safeReport.overallScore}/100**`);
  lines.push(`- **Status:** ${READINESS_LABELS[safeReport.readiness]}`);
  lines.push("");

  lines.push("## Resumo Executivo");
  lines.push("");
  lines.push(safeReport.executiveSummary);
  lines.push("");

  lines.push("## Pontuação por Pilar");
  lines.push("");
  lines.push("| Pilar | Nota | Achados | Ferramentas |");
  lines.push("| :--- | :---: | :---: | :--- |");

  for (const agent of safeReport.agentReports) {
    const tools = agent.toolsExecuted.join(", ") || "-";
    const label = PILLAR_LABELS[agent.pillar] ?? agent.pillar;
    lines.push(
      `| **${label}** (\`${agent.pillar}\`) | **${agent.score}/100** | ${agent.findings.length} | ${tools} |`,
    );
  }

  const allChecks = safeReport.agentReports.flatMap((a) =>
    (a.toolChecks ?? []).map((c) => ({ pillar: a.pillar, ...c })),
  );
  if (allChecks.length > 0) {
    const checkIcon: Record<string, string> = {
      executed: "✅ Executada",
      skipped: "⊘ Pulada",
      "not-installed": "➖ Não instalada",
      error: "❌ Erro",
    };
    lines.push("");
    lines.push("## Ferramentas & Verificações (Transparência de Execução)");
    lines.push("");
    lines.push("| Pilar | Ferramenta | Status | Detalhe |");
    lines.push("| :--- | :--- | :---: | :--- |");
    for (const check of allChecks) {
      lines.push(
        `| \`${check.pillar}\` | \`${check.tool}\` | ${checkIcon[check.status] ?? check.status} | ${check.reason ?? "-"} |`,
      );
    }
  }

  if (safeReport.dependencyVersions && safeReport.dependencyVersions.length > 0) {
    lines.push("");
    lines.push("## Versões da Stack (Instalada × Mais Recente)");
    lines.push("");
    lines.push(
      "> _Regra de documentação:_ toda avaliação e `fixPrompt` abaixo segue estritamente a **versão instalada** no projeto.",
    );
    lines.push("");
    lines.push("| Pacote | Versão Instalada | Mais Recente | Status |");
    lines.push("| :--- | :---: | :---: | :---: |");
    for (const dep of safeReport.dependencyVersions) {
      const status = !dep.latest
        ? "➖ Offline"
        : dep.outdated
          ? "⚠️ Desatualizada"
          : "✅ Atualizada";
      lines.push(
        `| \`${dep.name}\` | \`${dep.installed}\` | \`${dep.latest ?? "-"}\` | ${status} |`,
      );
    }
  }

  if (safeReport.testEvaluation) {
    const t = safeReport.testEvaluation;
    lines.push("");
    lines.push("## Avaliação de Testes Automatizados");
    lines.push("");
    lines.push(`- **Possui testes:** ${t.hasTests ? "Sim" : "Não"}`);
    lines.push(`- **Frameworks detectados:** ${t.frameworksDetected.join(", ") || "Nenhum"}`);
    lines.push(`- **Arquivos de teste / fonte:** ${t.testFilesCount} / ${t.sourceFilesCount}`);
    lines.push(`- **Testes E2E:** ${t.hasE2eTests ? "Sim" : "Não"}`);
    lines.push(`- **Testes ignorados (\`.skip\`):** ${t.skippedTestsCount}`);
    if (t.coveragePercent !== undefined) {
      lines.push(`- **Cobertura reportada:** ${t.coveragePercent}%`);
    }
    if (t.testsExecuted) {
      lines.push(`- **Execução da suíte:** ${t.testsPassed ? "✅ Passou" : "❌ Falhou"}`);
    }
  }

  lines.push("");
  lines.push("## Alinhamento ISO/IEC 25000 (ISO/IEC 25010 — Qualidade de Software)");
  lines.push("");
  lines.push("| Característica | Status | Achados | Críticos/Altos |");
  lines.push("| :--- | :---: | :---: | :---: |");
  for (const entry of iso.iso25000) {
    lines.push(
      `| **${entry.label}** (\`${entry.code}\`) | ${COMPLIANCE_ICONS[entry.status]} | ${entry.findingsCount} | ${entry.criticalOrHighCount} |`,
    );
  }

  lines.push("");
  lines.push("## Alinhamento ISO/IEC 27000 (ISO/IEC 27001/27002 — Segurança da Informação)");
  lines.push("");
  lines.push("| Controle | Descrição | Status | Achados | Críticos/Altos |");
  lines.push("| :---: | :--- | :---: | :---: | :---: |");
  for (const entry of iso.iso27000) {
    lines.push(
      `| \`${entry.code}\` | ${entry.label} | ${COMPLIANCE_ICONS[entry.status]} | ${entry.findingsCount} | ${entry.criticalOrHighCount} |`,
    );
  }

  if (iso.iso40500.length > 0) {
    lines.push("");
    lines.push("## Alinhamento ISO/IEC 40500 (WCAG 2.1/2.2 — Acessibilidade Web)");
    lines.push("");
    lines.push("| Critério | Descrição | Status | Achados | Críticos/Altos |");
    lines.push("| :---: | :--- | :---: | :---: | :---: |");
    for (const entry of iso.iso40500) {
      lines.push(
        `| \`${entry.code}\` | ${entry.label} | ${COMPLIANCE_ICONS[entry.status]} | ${entry.findingsCount} | ${entry.criticalOrHighCount} |`,
      );
    }
  }

  if (iso.nistSsdf.length > 0) {
    lines.push("");
    lines.push("## Alinhamento NIST SSDF (SP 800-218 — Desenvolvimento Seguro)");
    lines.push("");
    lines.push("| Prática | Descrição | Status | Achados | Críticos/Altos |");
    lines.push("| :---: | :--- | :---: | :---: | :---: |");
    for (const entry of iso.nistSsdf) {
      lines.push(
        `| \`${entry.code}\` | ${entry.label} | ${COMPLIANCE_ICONS[entry.status]} | ${entry.findingsCount} | ${entry.criticalOrHighCount} |`,
      );
    }
  }

  if (iso.owaspTop10.length > 0) {
    lines.push("");
    lines.push("## Alinhamento OWASP Top 10 (Segurança Web)");
    lines.push("");
    lines.push("| Categoria | Descrição | Status | Achados | Críticos/Altos |");
    lines.push("| :---: | :--- | :---: | :---: | :---: |");
    for (const entry of iso.owaspTop10) {
      lines.push(
        `| \`${entry.code}\` | ${entry.label} | ${COMPLIANCE_ICONS[entry.status]} | ${entry.findingsCount} | ${entry.criticalOrHighCount} |`,
      );
    }
  }

  lines.push("");
  lines.push(`> _Nota de conformidade:_ ${iso.disclaimer}`);

  lines.push("");
  lines.push("## Achados Técnicos");
  lines.push("");

  for (const agent of safeReport.agentReports) {
    const label = PILLAR_LABELS[agent.pillar] ?? agent.pillar;
    lines.push(`### Pilar: ${label} (\`${agent.pillar}\`) — ${agent.score}/100`);
    lines.push("");
    lines.push(agent.summary);
    lines.push("");

    if (agent.findings.length === 0) {
      lines.push("_Nenhum achado registrado neste pilar._");
      lines.push("");
      continue;
    }

    for (const finding of agent.findings) {
      lines.push(`#### [${finding.severity.toUpperCase()}] ${finding.title}`);
      if (finding.location) lines.push(`- **Local:** \`${finding.location}\``);
      lines.push(`- **Ferramenta:** \`${finding.tool}\` | **Esforço:** \`${finding.effort}\``);
      const isoTags = [
        ...finding.iso25010.map((c) => `ISO 25010:${c}`),
        ...finding.iso27001.map((c) => `ISO 27001:${c}`),
        ...(finding.iso40500 ?? []).map((c) => `ISO 40500:${c}`),
        ...(finding.nistSsdf ?? []).map((c) => `NIST SSDF:${c}`),
        ...(finding.owaspTop10 ?? []).map((c) => `OWASP:${c}`),
      ];
      if (isoTags.length > 0) {
        lines.push(`- **Normas:** \`${isoTags.join(", ")}\``);
      }
      lines.push(`- **Descrição Técnica:** ${finding.technicalDescription}`);
      lines.push(`- **Evidência:** \`${finding.technicalEvidence}\``);
      lines.push("");
    }
  }

  return lines.join("\n");
}
