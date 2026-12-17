import type {
  AgentReport,
  AuditPillar,
  ComplianceItemStatus,
  Finding,
  Iso25010Characteristic,
  Iso27001Control,
  Iso40500Criterion,
  IsoComplianceEntry,
  IsoComplianceSummary,
  NistSsdfPractice,
  OwaspTop10Category,
} from "./schemas.js";

const ISO_25010_LABELS: Record<Iso25010Characteristic, string> = {
  "functional-suitability": "Adequação Funcional",
  "performance-efficiency": "Eficiência de Desempenho",
  compatibility: "Compatibilidade",
  usability: "Usabilidade",
  reliability: "Confiabilidade",
  security: "Segurança",
  maintainability: "Manutenibilidade",
  portability: "Portabilidade",
};

const ISO_27001_LABELS: Record<Iso27001Control, string> = {
  "A.8.8": "Gestão de vulnerabilidades técnicas",
  "A.8.24": "Uso de criptografia (HTTPS, cookies, tokens)",
  "A.8.25": "Ciclo de vida de desenvolvimento seguro",
  "A.8.26": "Requisitos de segurança de aplicações",
  "A.8.27": "Arquitetura e engenharia de sistemas seguros",
  "A.8.28": "Codificação segura (segredos, SAST, .env)",
  "A.8.29": "Testes de segurança e qualidade em desenvolvimento",
};

const ISO_40500_LABELS: Record<Iso40500Criterion, string> = {
  "1.1.1": "Conteúdo Não Textual (alt em imagens)",
  "1.4.10": "Refluxo / Responsividade (sem overflow mobile)",
  "2.4.2": "Página com Título (<title>)",
  "3.1.1": "Idioma da Página (html lang)",
  "4.1.2": "Nome, Função e Valor (botões rotulados)",
};

const NIST_SSDF_LABELS: Record<NistSsdfPractice, string> = {
  "PS.1": "Proteger código-fonte e segredos",
  "PW.4": "Usar componentes seguros e gerir dependências",
  "PW.5": "Produzir código seguro aderente a boas práticas",
  "PW.7": "Revisar e analisar código-fonte",
  "PW.8": "Testar código para identificar falhas e vulnerabilidades",
  "RV.1": "Identificar e confirmar vulnerabilidades continuamente",
};

const OWASP_TOP10_LABELS: Record<OwaspTop10Category, string> = {
  A01: "Broken Access Control (RLS, Firestore, CORS)",
  A02: "Cryptographic Failures (Segredos, TLS, Cookies, Storage)",
  A03: "Injection (XSS, eval, SQL Injection)",
  A05: "Security Misconfiguration (.env, Headers HTTP)",
  A06: "Vulnerable and Outdated Components (Dependências)",
};

const DEFAULT_ISO25010_BY_PILLAR: Record<AuditPillar, Iso25010Characteristic[]> = {
  "code-quality": ["maintainability", "reliability"],
  security: ["security"],
  "perf-a11y": ["performance-efficiency", "usability", "reliability"],
  "usability-ux": ["usability", "compatibility"],
};

const DEFAULT_ISO27001_BY_PILLAR: Record<AuditPillar, Iso27001Control[]> = {
  "code-quality": ["A.8.25", "A.8.29"],
  security: ["A.8.8", "A.8.26", "A.8.28"],
  "perf-a11y": ["A.8.26"],
  "usability-ux": [],
};

const DEFAULT_ISO40500_BY_PILLAR: Record<AuditPillar, Iso40500Criterion[]> = {
  "code-quality": [],
  security: [],
  "perf-a11y": ["1.1.1", "2.4.2", "3.1.1", "4.1.2"],
  "usability-ux": ["1.4.10"],
};

const DEFAULT_NIST_BY_PILLAR: Record<AuditPillar, NistSsdfPractice[]> = {
  "code-quality": ["PW.7", "PW.8"],
  security: ["PS.1", "PW.4", "PW.5", "RV.1"],
  "perf-a11y": ["PW.8"],
  "usability-ux": [],
};

const DEFAULT_OWASP_BY_PILLAR: Record<AuditPillar, OwaspTop10Category[]> = {
  "code-quality": [],
  security: ["A01", "A02", "A03", "A05", "A06"],
  "perf-a11y": ["A02", "A05"],
  "usability-ux": [],
};

function computeStatus(
  evaluated: boolean,
  findingsCount: number,
  criticalOrHighCount: number,
): ComplianceItemStatus {
  if (!evaluated) return "not-evaluated";
  if (criticalOrHighCount > 0) return "fail";
  if (findingsCount > 0) return "warning";
  return "pass";
}

function buildMatrix<TCode extends string>(
  labels: Record<TCode, string>,
  executedPillars: Set<AuditPillar>,
  allFindings: Finding[],
  getFindingTags: (f: Finding) => TCode[],
  defaultsByPillar: Record<AuditPillar, TCode[]>,
): IsoComplianceEntry[] {
  return (Object.keys(labels) as TCode[]).map((code) => {
    const related = allFindings.filter((f) => {
      const explicit = getFindingTags(f);
      const tags = explicit.length > 0 ? explicit : defaultsByPillar[f.pillar];
      return tags.includes(code);
    });
    const criticalOrHigh = related.filter(
      (f) => f.severity === "critical" || f.severity === "high",
    ).length;
    const evaluated =
      related.length > 0 ||
      [...executedPillars].some((p) => defaultsByPillar[p].includes(code));

    return {
      code,
      label: labels[code],
      status: computeStatus(evaluated, related.length, criticalOrHigh),
      findingsCount: related.length,
      criticalOrHighCount: criticalOrHigh,
    };
  });
}

export function buildIsoComplianceSummary(
  agentReports: AgentReport[],
): IsoComplianceSummary {
  const executedPillars = new Set(agentReports.map((r) => r.pillar));
  const allFindings: Finding[] = agentReports.flatMap((r) => r.findings);

  return {
    iso25000: buildMatrix(
      ISO_25010_LABELS,
      executedPillars,
      allFindings,
      (f) => f.iso25010,
      DEFAULT_ISO25010_BY_PILLAR,
    ),
    iso27000: buildMatrix(
      ISO_27001_LABELS,
      executedPillars,
      allFindings,
      (f) => f.iso27001,
      DEFAULT_ISO27001_BY_PILLAR,
    ),
    iso40500: buildMatrix(
      ISO_40500_LABELS,
      executedPillars,
      allFindings,
      (f) => f.iso40500 ?? [],
      DEFAULT_ISO40500_BY_PILLAR,
    ),
    nistSsdf: buildMatrix(
      NIST_SSDF_LABELS,
      executedPillars,
      allFindings,
      (f) => f.nistSsdf ?? [],
      DEFAULT_NIST_BY_PILLAR,
    ),
    owaspTop10: buildMatrix(
      OWASP_TOP10_LABELS,
      executedPillars,
      allFindings,
      (f) => f.owaspTop10 ?? [],
      DEFAULT_OWASP_BY_PILLAR,
    ),
    disclaimer:
      "Avaliação técnica automatizada de alinhamento às normas ISO/IEC 25010 (25000), ISO/IEC 27001/27002 (27000), ISO/IEC 40500 (WCAG), NIST SSDF (SP 800-218) e OWASP Top 10. Não substitui auditoria ou certificação formal.",
  };
}
