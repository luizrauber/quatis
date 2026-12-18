import { z } from "zod";

export const AuditPillarSchema = z.enum([
  "code-quality",
  "security",
  "perf-a11y",
  "usability-ux",
]);
export type AuditPillar = z.infer<typeof AuditPillarSchema>;

export const SeveritySchema = z.enum([
  "critical",
  "high",
  "medium",
  "low",
  "info",
]);
export type Severity = z.infer<typeof SeveritySchema>;

export const EffortSchema = z.enum(["quick-win", "medium", "large"]);
export type Effort = z.infer<typeof EffortSchema>;

export const ReadinessStatusSchema = z.enum(["red", "yellow", "green"]);
export type ReadinessStatus = z.infer<typeof ReadinessStatusSchema>;

export const AuthModeSchema = z.enum(["none", "manual-assisted", "storage-state"]);
export type AuthMode = z.infer<typeof AuthModeSchema>;

/** Características de qualidade de produto — Família ISO/IEC 25000 (ISO/IEC 25010) */
export const Iso25010CharacteristicSchema = z.enum([
  "functional-suitability",
  "performance-efficiency",
  "compatibility",
  "usability",
  "reliability",
  "security",
  "maintainability",
  "portability",
]);
export type Iso25010Characteristic = z.infer<typeof Iso25010CharacteristicSchema>;

/** Controles técnicos aplicáveis — Família ISO/IEC 27000 (ISO/IEC 27001/27002:2022) */
export const Iso27001ControlSchema = z.enum([
  "A.8.8", // Gestão de vulnerabilidades técnicas
  "A.8.24", // Uso de criptografia (HTTPS, cookies Secure, tokens)
  "A.8.25", // Ciclo de vida de desenvolvimento seguro
  "A.8.26", // Requisitos de segurança de aplicações
  "A.8.27", // Arquitetura e engenharia de sistemas seguros
  "A.8.28", // Codificação segura (segredos, SAST, .env)
  "A.8.29", // Testes de segurança em desenvolvimento e aceitação
]);
export type Iso27001Control = z.infer<typeof Iso27001ControlSchema>;

/** Critérios técnicos — ISO/IEC 40500 (WCAG 2.1/2.2 — Acessibilidade Web) */
export const Iso40500CriterionSchema = z.enum([
  "1.1.1", // Conteúdo Não Textual (alt em imagens)
  "1.4.10", // Refluxo / Responsividade (sem overflow horizontal mobile)
  "2.4.2", // Página com Título (<title>)
  "3.1.1", // Idioma da Página (html lang)
  "4.1.2", // Nome, Função e Valor (botões/controles rotulados)
]);
export type Iso40500Criterion = z.infer<typeof Iso40500CriterionSchema>;

/** Práticas — NIST SSDF (SP 800-218 — Secure Software Development Framework) */
export const NistSsdfPracticeSchema = z.enum([
  "PS.1", // Proteger código-fonte e segredos
  "PW.4", // Reutilizar componentes seguros e gerir dependências
  "PW.5", // Produzir código seguro aderente a boas práticas
  "PW.7", // Revisar e analisar código executável/fonte
  "PW.8", // Testar código para identificar vulnerabilidades e falhas
  "RV.1", // Identificar e confirmar vulnerabilidades continuamente
]);
export type NistSsdfPractice = z.infer<typeof NistSsdfPracticeSchema>;

/** Categorias — OWASP Top 10 (Segurança de Aplicações Web) */
export const OwaspTop10CategorySchema = z.enum([
  "A01", // Broken Access Control (RLS, Firestore, CORS)
  "A02", // Cryptographic Failures (segredos, TLS, cookies, localStorage)
  "A03", // Injection (XSS, eval, SQL Injection)
  "A05", // Security Misconfiguration (.env, headers HTTP)
  "A06", // Vulnerable and Outdated Components (npm audit)
]);
export type OwaspTop10Category = z.infer<typeof OwaspTop10CategorySchema>;

export const ComplianceItemStatusSchema = z.enum([
  "pass",
  "warning",
  "fail",
  "not-evaluated",
]);
export type ComplianceItemStatus = z.infer<typeof ComplianceItemStatusSchema>;

export const TestEvaluationSummarySchema = z.object({
  hasTests: z.boolean(),
  frameworksDetected: z.array(z.string()).default([]),
  testFilesCount: z.number().int().nonnegative().default(0),
  sourceFilesCount: z.number().int().nonnegative().default(0),
  skippedTestsCount: z.number().int().nonnegative().default(0),
  coveragePercent: z.number().min(0).max(100).optional(),
  hasE2eTests: z.boolean().default(false),
  testsExecuted: z.boolean().default(false),
  testsPassed: z.boolean().optional(),
});
export type TestEvaluationSummary = z.infer<typeof TestEvaluationSummarySchema>;

export const IsoComplianceEntrySchema = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
  status: ComplianceItemStatusSchema,
  findingsCount: z.number().int().nonnegative(),
  criticalOrHighCount: z.number().int().nonnegative(),
});
export type IsoComplianceEntry = z.infer<typeof IsoComplianceEntrySchema>;

export const IsoComplianceSummarySchema = z.object({
  iso25000: z.array(IsoComplianceEntrySchema),
  iso27000: z.array(IsoComplianceEntrySchema),
  iso40500: z.array(IsoComplianceEntrySchema).default([]),
  nistSsdf: z.array(IsoComplianceEntrySchema).default([]),
  owaspTop10: z.array(IsoComplianceEntrySchema).default([]),
  disclaimer: z
    .string()
    .default(
      "Avaliação técnica automatizada de alinhamento às normas ISO/IEC 25010 (25000), ISO/IEC 27001/27002 (27000), ISO/IEC 40500 (WCAG), NIST SSDF (SP 800-218) e OWASP Top 10. Não substitui auditoria ou certificação formal.",
    ),
});
export type IsoComplianceSummary = z.infer<typeof IsoComplianceSummarySchema>;

export const AuditTargetSchema = z.object({
  projectName: z.string().min(1),
  repoPath: z.string().min(1).optional(),
  gitUrl: z.string().url().optional(),
  appUrl: z.string().url().optional(),
  stackHint: z.enum(["web", "java", "auto"]).default("web"),
  authMode: AuthModeSchema.default("none"),
});
export type AuditTarget = z.infer<typeof AuditTargetSchema>;

export const FindingSchema = z.object({
  id: z.string().min(1),
  pillar: AuditPillarSchema,
  severity: SeveritySchema,
  title: z.string().min(1),
  /** Explicação técnica objetiva para o relatório Markdown e aba técnica */
  technicalDescription: z.string().min(1),
  /** Evidência real coletada pela ferramenta determinística */
  technicalEvidence: z.string().min(1),
  /** Localização (arquivo:linha, rota ou seletor CSS) */
  location: z.string().optional(),
  /** Explicação sem jargão para o site (público de vibe coding) */
  plainLanguage: z.string().min(1),
  /** Risco prático caso o app seja lançado com este problema */
  realWorldRisk: z.string().min(1),
  /** Prompt defensivo e cirúrgico pronto para copiar e colar na IA */
  fixPrompt: z.string().min(1),
  effort: EffortSchema.default("medium"),
  tool: z.string().min(1),
  iso25010: z.array(Iso25010CharacteristicSchema).default([]),
  iso27001: z.array(Iso27001ControlSchema).default([]),
  iso40500: z.array(Iso40500CriterionSchema).default([]),
  nistSsdf: z.array(NistSsdfPracticeSchema).default([]),
  owaspTop10: z.array(OwaspTop10CategorySchema).default([]),
});
export type Finding = z.infer<typeof FindingSchema>;

export const ScreenshotArtifactSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  viewport: z.enum(["desktop", "mobile"]),
  url: z.string().url(),
  filePath: z.string().min(1),
});
export type ScreenshotArtifact = z.infer<typeof ScreenshotArtifactSchema>;

export const ToolCheckStatusSchema = z.enum([
  "executed",
  "skipped",
  "not-installed",
  "error",
]);
export type ToolCheckStatus = z.infer<typeof ToolCheckStatusSchema>;

export const ToolExecutionCheckSchema = z.object({
  tool: z.string().min(1),
  status: ToolCheckStatusSchema,
  reason: z.string().optional(),
});
export type ToolExecutionCheck = z.infer<typeof ToolExecutionCheckSchema>;

export const AgentReportSchema = z.object({
  agentId: z.string().min(1),
  pillar: AuditPillarSchema,
  score: z.number().min(0).max(100),
  summary: z.string().min(1),
  findings: z.array(FindingSchema),
  metrics: z.record(z.union([z.number(), z.string(), z.boolean()])).default({}),
  screenshots: z.array(ScreenshotArtifactSchema).default([]),
  durationMs: z.number().nonnegative(),
  toolsExecuted: z.array(z.string()).default([]),
  toolChecks: z.array(ToolExecutionCheckSchema).default([]),
});
export type AgentReport = z.infer<typeof AgentReportSchema>;

export const DependencyVersionInfoSchema = z.object({
  name: z.string().min(1),
  installed: z.string().min(1),
  latest: z.string().optional(),
  outdated: z.boolean().default(false),
});
export type DependencyVersionInfo = z.infer<typeof DependencyVersionInfoSchema>;

export const AuditReportSchema = z.object({
  id: z.string().min(1),
  createdAt: z.string().datetime(),
  target: AuditTargetSchema,
  overallScore: z.number().min(0).max(100),
  readiness: ReadinessStatusSchema,
  executiveSummary: z.string().min(1),
  plainLanguageSummary: z.string().min(1),
  agentReports: z.array(AgentReportSchema),
  topPriorities: z.array(FindingSchema).default([]),
  dependencyVersions: z.array(DependencyVersionInfoSchema).default([]),
  testEvaluation: TestEvaluationSummarySchema.optional(),
  isoCompliance: IsoComplianceSummarySchema.optional(),
  enrichedByAI: z.boolean().default(false),
  sanitized: z.boolean().default(true),
});
export type AuditReport = z.infer<typeof AuditReportSchema>;
