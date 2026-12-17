import type { StoredReportPayload } from "./types";

export const DEMO_REPORT: StoredReportPayload = {
  id: "demo",
  publishedAt: "2026-12-16T23:55:00.000Z",
  screenshotsData: {},
  report: {
    id: "demo",
    createdAt: "2026-12-16T23:55:00.000Z",
    target: {
      projectName: "loja-vibe-demo",
      repoPath: "./loja-vibe-demo",
      appUrl: "https://demo.quatis.local",
    },
    overallScore: 54,
    readiness: "red",
    executiveSummary:
      "Auditoria concluída em 4 pilares: nota 54/100, com 3 achados (1 crítico, 2 altos).",
    plainLanguageSummary:
      "Encontramos 1 problema grave que expõe sua chave secreta no navegador e 2 pontos importantes no celular e nos testes. Corrija o item vermelho antes de lançar.",
    testEvaluation: {
      hasTests: false,
      frameworksDetected: [],
      testFilesCount: 0,
      sourceFilesCount: 28,
      skippedTestsCount: 0,
      hasE2eTests: false,
      testsExecuted: false,
    },
    isoCompliance: {
      iso25000: [
        { code: "functional-suitability", label: "Adequação Funcional", status: "pass", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "performance-efficiency", label: "Eficiência de Desempenho", status: "pass", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "compatibility", label: "Compatibilidade", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "usability", label: "Usabilidade", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "reliability", label: "Confiabilidade", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "security", label: "Segurança", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "maintainability", label: "Manutenibilidade", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "portability", label: "Portabilidade", status: "not-evaluated", findingsCount: 0, criticalOrHighCount: 0 },
      ],
      iso27000: [
        { code: "A.8.8", label: "Gestão de vulnerabilidades técnicas", status: "pass", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "A.8.24", label: "Uso de criptografia (HTTPS, cookies, tokens)", status: "pass", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "A.8.25", label: "Ciclo de vida de desenvolvimento seguro", status: "pass", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "A.8.26", label: "Requisitos de segurança de aplicações", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "A.8.27", label: "Arquitetura e engenharia de sistemas seguros", status: "not-evaluated", findingsCount: 0, criticalOrHighCount: 0 },
        { code: "A.8.28", label: "Codificação segura (segredos, SAST, .env)", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
        { code: "A.8.29", label: "Testes de segurança e qualidade em desenvolvimento", status: "fail", findingsCount: 1, criticalOrHighCount: 1 },
      ],
      disclaimer:
        "Avaliação técnica automatizada de alinhamento às normas ISO/IEC 25010 (família 25000) e ISO/IEC 27001/27002 (família 27000). Não substitui certificação formal.",
    },
    topPriorities: [],
    agentReports: [
      {
        agentId: "security",
        pillar: "security",
        score: 35,
        summary: "1 risco crítico de exposição de chave pública detectado.",
        durationMs: 420,
        toolsExecuted: ["secret-scanner", "env-baas-auditor", "http-headers"],
        metrics: {},
        screenshots: [],
        findings: [
          {
            id: "demo-sec-1",
            pillar: "security",
            severity: "critical",
            title: "Variável pública com nome sensível (VITE_STRIPE_SECRET_KEY)",
            technicalDescription:
              "Variáveis com prefixo VITE_ são embutidas no bundle enviado ao navegador.",
            technicalEvidence: "src/lib/checkout.ts: VITE_STRIPE_SECRET_KEY",
            location: "src/lib/checkout.ts",
            plainLanguage:
              "Você colocou a chave secreta do Stripe com prefixo VITE_. Qualquer visitante pode abrir o DevTools e copiar sua chave.",
            realWorldRisk: "Fraude financeira ou bloqueio da sua conta de pagamentos.",
            fixPrompt:
              "Mova a chamada que usa VITE_STRIPE_SECRET_KEY em src/lib/checkout.ts para uma rota de API no backend usando STRIPE_SECRET_KEY sem prefixo VITE_. NÃO altere o layout da tela de checkout.",
            effort: "quick-win",
            tool: "env-baas-auditor",
            iso25010: ["security"],
            iso27001: ["A.8.28", "A.8.26"],
          },
        ],
      },
      {
        agentId: "code-quality",
        pillar: "code-quality",
        score: 65,
        summary: "Projeto sem suíte de testes automatizados.",
        durationMs: 310,
        toolsExecuted: ["test-suite-analyzer", "tsc"],
        metrics: {},
        screenshots: [],
        findings: [
          {
            id: "demo-code-1",
            pillar: "code-quality",
            severity: "high",
            title: "Projeto sem testes automatizados",
            technicalDescription: "Nenhum arquivo *.test.* encontrado para 28 arquivos fonte.",
            technicalEvidence: "testFiles=0, sourceFiles=28",
            plainLanguage:
              "Seu app não tem testes automáticos. A cada nova alteração com IA, algo antigo pode quebrar sem avisar.",
            realWorldRisk: "Regressões silenciosas em produção.",
            fixPrompt:
              "Configure Vitest e crie testes unitários cobrindo apenas o cálculo do carrinho e checkout. NÃO altere a lógica existente.",
            effort: "medium",
            tool: "test-suite-analyzer",
            iso25010: ["reliability", "maintainability"],
            iso27001: ["A.8.29"],
          },
        ],
      },
      {
        agentId: "usability-ux",
        pillar: "usability-ux",
        score: 62,
        summary: "Overflow horizontal detectado no mobile 390px.",
        durationMs: 950,
        toolsExecuted: ["playwright-screenshots", "dom-heuristics"],
        metrics: {},
        screenshots: [],
        findings: [
          {
            id: "demo-ux-1",
            pillar: "usability-ux",
            severity: "high",
            title: "Layout estourando na horizontal no celular (390px)",
            technicalDescription: "scrollWidth excedeu innerWidth na viewport mobile.",
            technicalEvidence: "mobileHorizontalOverflow=true (390x844)",
            plainLanguage:
              "No celular, o botão de comprar fica cortado fora da tela e exige arrastar para o lado.",
            realWorldRisk: "Clientes no celular desistem da compra.",
            fixPrompt:
              "Corrija o overflow horizontal em telas menores que 400px ajustando larguras fixas no componente de preço. NÃO altere o layout desktop.",
            effort: "quick-win",
            tool: "dom-heuristics",
            iso25010: ["usability", "compatibility"],
            iso27001: [],
          },
        ],
      },
    ],
  },
};
