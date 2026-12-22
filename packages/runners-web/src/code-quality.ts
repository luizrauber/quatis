import path from "node:path";
import type {
  AuditTarget,
  DependencyVersionInfo,
  Finding,
  TestEvaluationSummary,
  ToolExecutionCheck,
  ToolRunner,
  ToolRunnerResult,
} from "@quatis/core";
import { fileExists, readTextSafe, walkFiles } from "./utils.js";

export interface EnvironmentGuardrails {
  hasLinter: boolean;
  hasFormatter: boolean;
  hasGitHooks: boolean;
  hasStrictTs: boolean;
  hasCiPipeline: boolean;
  detected: string[];
  missing: string[];
}

export interface CodeQualityRawOutput {
  repoPath: string;
  dependencyVersions: DependencyVersionInfo[];
  testEvaluation: TestEvaluationSummary;
  environmentGuardrails: EnvironmentGuardrails;
  findings: Finding[];
  typecheckErrors: number;
  largeFiles: Array<{ file: string; lines: number }>;
  explicitAnyCount: number;
  smells: {
    emptyCatches: string[];
    compilerSuppressions: string[];
    unfinishedPlaceholders: string[];
    consoleLogCount: number;
    suspiciousOrphanFiles: string[];
    duplicatedBlocksCount: number;
  };
}

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);
const TEST_FILE_PATTERN = /\.(test|spec)\.(ts|tsx|js|jsx|mjs|cjs)$/i;
const E2E_PATH_PATTERN = /(e2e|playwright|cypress)/i;
const ORPHAN_NAME_PATTERN = /(?:New|Old|Backup|Copy|Temp|V2|V3|_old|_backup)\.(?:ts|tsx|js|jsx)$/i;

function detectDuplicateBlocks(
  filesContent: Array<{ rel: string; lines: string[] }>,
  windowSize = 8,
): Array<{ sample: string; files: [string, string] }> {
  const seen = new Map<string, string>();
  const duplicates: Array<{ sample: string; files: [string, string] }> = [];
  const reportedPairs = new Set<string>();

  for (const { rel, lines } of filesContent) {
    const normalized = lines
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("import ") && !l.startsWith("//"));

    for (let i = 0; i <= normalized.length - windowSize; i++) {
      const block = normalized.slice(i, i + windowSize).join("\n");
      if (block.length < 180) continue;
      const existingFile = seen.get(block);
      if (existingFile && existingFile !== rel) {
        const pairKey = [existingFile, rel].sort().join("::");
        if (!reportedPairs.has(pairKey)) {
          reportedPairs.add(pairKey);
          duplicates.push({
            sample: normalized[i].slice(0, 80),
            files: [existingFile, rel],
          });
        }
      } else if (!existingFile) {
        seen.set(block, rel);
      }
    }
  }
  return duplicates;
}

const CORE_STACK_PACKAGES = [
  "react",
  "next",
  "vue",
  "svelte",
  "vite",
  "typescript",
  "tailwindcss",
  "fastify",
  "express",
  "prisma",
  "vitest",
  "jest",
  "zod",
];

function cleanVersionSpec(spec: string): string {
  return spec.replace(/^[\^~>=<\s]+/, "").trim();
}

async function fetchLatestNpmVersion(pkgName: string): Promise<string | undefined> {
  if (process.env.QUATIS_OFFLINE === "1" || process.env.VITEST) return undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(pkgName)}/latest`, {
      signal: controller.signal,
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as { version?: string };
    return data.version;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

export class CodeQualityRunner implements ToolRunner<CodeQualityRawOutput> {
  readonly id = "web-code-quality";
  readonly pillar = "code-quality" as const;

  supports(target: AuditTarget): boolean {
    return Boolean(target.repoPath);
  }

  async run(target: AuditTarget): Promise<ToolRunnerResult<CodeQualityRawOutput>> {
    const start = Date.now();
    const repoPath = target.repoPath!;
    const toolsExecuted: string[] = [
      "version-checker",
      "test-suite-analyzer",
      "static-heuristics",
      "vibe-code-smells",
      "environment-guardrails",
    ];
    const toolChecks: ToolExecutionCheck[] = [
      { tool: "version-checker", status: "executed" },
      { tool: "test-suite-analyzer", status: "executed" },
      { tool: "static-heuristics", status: "executed" },
      { tool: "vibe-code-smells", status: "executed" },
      { tool: "environment-guardrails", status: "executed" },
      {
        tool: "tsc",
        status: "skipped",
        reason:
          "Desativado por segurança: Quatis não executa binários do node_modules do repositório auditado",
      },
      {
        tool: "knip",
        status: "skipped",
        reason:
          "Desativado por segurança: Quatis não executa binários do node_modules do repositório auditado",
      },
      {
        tool: "eslint",
        status: "not-installed",
        reason: "Execução isolada planejada para o Estágio 2 (container efêmero)",
      },
      {
        tool: "prettier",
        status: "not-installed",
        reason: "Execução isolada planejada para o Estágio 2 (container efêmero)",
      },
    ];
    const warnings: string[] = [];
    const findings: Finding[] = [];

    const allFiles = await walkFiles(repoPath);
    const codeFiles = allFiles.filter((f) => CODE_EXTENSIONS.has(path.extname(f).toLowerCase()));
    const testFiles = codeFiles.filter((f) => TEST_FILE_PATTERN.test(f));
    const sourceFiles = codeFiles.filter((f) => !TEST_FILE_PATTERN.test(f));

    // Detect test frameworks and environment guardrails from package.json
    const pkgRaw = await readTextSafe(path.join(repoPath, "package.json"));
    const frameworksDetected: string[] = [];
    let allDeps: Record<string, string> = {};
    if (pkgRaw) {
      try {
        const pkg = JSON.parse(pkgRaw) as {
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
        for (const fw of ["vitest", "jest", "mocha", "@playwright/test", "cypress"]) {
          if (allDeps[fw]) frameworksDetected.push(fw);
        }
      } catch {
        warnings.push("Não foi possível interpretar package.json na raiz.");
      }
    }

    // Version check for core stack packages (installed vs latest)
    const matchedPackages = CORE_STACK_PACKAGES.filter((pkg) => Boolean(allDeps[pkg])).slice(0, 8);
    const dependencyVersions: DependencyVersionInfo[] = await Promise.all(
      matchedPackages.map(async (name) => {
        const installed = cleanVersionSpec(allDeps[name]);
        const latest = await fetchLatestNpmVersion(name);
        return {
          name,
          installed,
          latest,
          outdated: Boolean(latest && latest !== installed),
        };
      }),
    );

    // Environment Guardrails (linter, formatter, git hooks, strict TS, CI)
    const linterFiles = [
      "eslint.config.js",
      "eslint.config.mjs",
      "eslint.config.cjs",
      "eslint.config.ts",
      ".eslintrc",
      ".eslintrc.js",
      ".eslintrc.json",
      ".eslintrc.cjs",
      "biome.json",
    ];
    const formatterFiles = [
      ".prettierrc",
      ".prettierrc.json",
      ".prettierrc.js",
      "prettier.config.js",
      "prettier.config.mjs",
      "biome.json",
    ];
    const hookPaths = [
      ".husky",
      "lefthook.yml",
      ".lefthook.yml",
      path.join(".git", "hooks", "pre-commit"),
    ];

    const hasLinter =
      Boolean(allDeps.eslint || allDeps["@biomejs/biome"]) ||
      (await Promise.all(linterFiles.map((f) => fileExists(path.join(repoPath, f))))).some(Boolean);

    const hasFormatter =
      Boolean(allDeps.prettier || allDeps["@biomejs/biome"]) ||
      (await Promise.all(formatterFiles.map((f) => fileExists(path.join(repoPath, f))))).some(
        Boolean,
      );

    const hasGitHooks =
      Boolean(allDeps.husky || allDeps.lefthook || allDeps["lint-staged"]) ||
      (await Promise.all(hookPaths.map((f) => fileExists(path.join(repoPath, f))))).some(Boolean);

    const tsConfigRaw =
      (await readTextSafe(path.join(repoPath, "tsconfig.json"))) ??
      (await readTextSafe(path.join(repoPath, "tsconfig.base.json")));
    const hasStrictTs = Boolean(tsConfigRaw && /"strict"\s*:\s*true/.test(tsConfigRaw));

    const ciFiles = [
      path.join(".github", "workflows"),
      ".gitlab-ci.yml",
      "bitbucket-pipelines.yml",
      "azure-pipelines.yml",
      "Jenkinsfile",
      path.join(".circleci", "config.yml"),
    ];
    const hasCiPipeline = (
      await Promise.all(ciFiles.map((f) => fileExists(path.join(repoPath, f))))
    ).some(Boolean);

    const detectedGuardrails: string[] = [];
    const missingGuardrails: string[] = [];
    (hasLinter ? detectedGuardrails : missingGuardrails).push("linter (ESLint/Biome)");
    (hasFormatter ? detectedGuardrails : missingGuardrails).push("formatador (Prettier/Biome)");
    (hasGitHooks ? detectedGuardrails : missingGuardrails).push(
      "git hooks (Husky/Lefthook/pre-commit)",
    );
    (hasStrictTs ? detectedGuardrails : missingGuardrails).push("TypeScript strict");
    (hasCiPipeline ? detectedGuardrails : missingGuardrails).push(
      "CI/CD (GitHub/GitLab/Bitbucket/Azure/Jenkins)",
    );

    const environmentGuardrails: EnvironmentGuardrails = {
      hasLinter,
      hasFormatter,
      hasGitHooks,
      hasStrictTs,
      hasCiPipeline,
      detected: detectedGuardrails,
      missing: missingGuardrails,
    };

    let skippedTestsCount = 0;
    let explicitAnyCount = 0;
    const largeFiles: Array<{ file: string; lines: number }> = [];

    // 6 AI/Vibe Coding Code Smells trackers
    const emptyCatches: string[] = [];
    const compilerSuppressions: string[] = [];
    const unfinishedPlaceholders: string[] = [];
    let consoleLogCount = 0;
    const suspiciousOrphanFiles: string[] = [];
    const sourceContents: Array<{ rel: string; lines: string[] }> = [];

    for (const file of testFiles) {
      const text = await readTextSafe(file);
      if (!text) continue;
      const skips = text.match(/\b(it|test|describe)\.skip\s*\(/g);
      if (skips) skippedTestsCount += skips.length;
    }

    for (const file of sourceFiles) {
      const rel = path.relative(repoPath, file);
      if (ORPHAN_NAME_PATTERN.test(rel)) {
        suspiciousOrphanFiles.push(rel);
      }

      const text = await readTextSafe(file);
      if (!text) continue;
      const lines = text.split("\n");
      sourceContents.push({ rel, lines });

      if (lines.length > 400) {
        largeFiles.push({ file: rel, lines: lines.length });
      }

      const anyMatches = text.match(/:\s*any\b|\bas\s+any\b/g);
      if (anyMatches) explicitAnyCount += anyMatches.length;

      // Skip only the smell-definition file itself (logged transparently)
      if (rel.endsWith("packages/runners-web/src/code-quality.ts")) {
        warnings.push(
          "Auto-exclusão: packages/runners-web/src/code-quality.ts ignorado na varredura de regex de code smells.",
        );
        continue;
      }

      // 1. Empty catch blocks: catch (e) {} or catch {}
      if (/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(text)) {
        emptyCatches.push(rel);
      }

      // 2. Compiler/linter suppressions
      if (/@ts-ignore\b|@ts-nocheck\b|eslint-disable(?:-next-line)?\b/.test(text)) {
        compilerSuppressions.push(rel);
      }

      // 3. Unfinished placeholders / TODO / FIXME / Not implemented
      if (/\b(?:TODO|FIXME)\b|throw\s+new\s+Error\s*\(\s*["']not\s+implemented/i.test(text)) {
        unfinishedPlaceholders.push(rel);
      }

      // 4. Excessive console.log in application source code
      const logMatches = text.match(/\bconsole\.log\s*\(/g);
      if (logMatches) consoleLogCount += logMatches.length;
    }

    // 6. Duplicated code blocks across files
    const duplicatedBlocks = detectDuplicateBlocks(sourceContents);

    // Read coverage summary if present
    let coveragePercent: number | undefined;
    const covPath = path.join(repoPath, "coverage", "coverage-summary.json");
    if (await fileExists(covPath)) {
      const covText = await readTextSafe(covPath);
      if (covText) {
        try {
          const cov = JSON.parse(covText) as { total?: { lines?: { pct?: number } } };
          if (typeof cov.total?.lines?.pct === "number") {
            coveragePercent = Math.round(cov.total.lines.pct);
          }
        } catch {
          // malformed coverage file ignored
        }
      }
    }

    const hasE2eTests =
      frameworksDetected.includes("@playwright/test") ||
      frameworksDetected.includes("cypress") ||
      testFiles.some((f) => E2E_PATH_PATTERN.test(f));

    const testEvaluation: TestEvaluationSummary = {
      hasTests: testFiles.length > 0,
      frameworksDetected,
      testFilesCount: testFiles.length,
      sourceFilesCount: sourceFiles.length,
      skippedTestsCount,
      coveragePercent,
      hasE2eTests,
      testsExecuted: false,
    };

    // --- Findings ---
    if (!testEvaluation.hasTests && sourceFiles.length > 0) {
      findings.push({
        id: "code-no-tests",
        pillar: "code-quality",
        severity: "high",
        title: "Projeto sem testes automatizados",
        technicalDescription: `Nenhum arquivo de teste (*.test.* ou *.spec.*) foi encontrado para ${sourceFiles.length} arquivos de código-fonte.`,
        technicalEvidence: `testFiles=0, sourceFiles=${sourceFiles.length}`,
        location: repoPath,
        plainLanguage:
          "Seu aplicativo não tem nenhum teste automático. Se você pedir para a IA alterar uma tela amanhã, ninguém vai avisar se outra parte quebrou.",
        realWorldRisk:
          "Regressões silenciosas em produção (login, pagamentos ou formulários param de funcionar sem você perceber).",
        fixPrompt:
          "Configure Vitest neste projeto e crie testes unitários cobrindo apenas as funções críticas de negócio. NÃO refatore a lógica existente dos componentes.",
        effort: "medium",
        tool: "test-suite-analyzer",
        iso25010: ["reliability", "maintainability"],
        iso27001: ["A.8.29"],
        iso40500: [],
        nistSsdf: ["PW.8"],
        owaspTop10: [],
      });
    } else if (skippedTestsCount > 0) {
      findings.push({
        id: "code-skipped-tests",
        pillar: "code-quality",
        severity: "medium",
        title: `${skippedTestsCount} teste(s) ignorado(s) com .skip`,
        technicalDescription: `Foram detectados ${skippedTestsCount} testes desativados com .skip().`,
        technicalEvidence: `skippedTestsCount=${skippedTestsCount}`,
        plainLanguage:
          "Existem testes desativados no projeto — geralmente a IA desativa testes quando eles começam a falhar em vez de consertar o bug.",
        realWorldRisk:
          "Falsa sensação de segurança enquanto funcionalidades reais estão quebradas.",
        fixPrompt:
          "Reative os testes marcados com .skip() um por um e corrija a causa raiz sem alterar o comportamento esperado das demais rotas.",
        effort: "quick-win",
        tool: "test-suite-analyzer",
        iso25010: ["reliability", "maintainability"],
        iso27001: ["A.8.29"],
        iso40500: [],
        nistSsdf: ["PW.8"],
        owaspTop10: [],
      });
    }

    // TypeScript errors remain 0 when tsc is skipped for safety
    const typecheckErrors = 0;

    if (largeFiles.length > 0) {
      findings.push({
        id: "code-large-files",
        pillar: "code-quality",
        severity: "low",
        title: `${largeFiles.length} arquivo(s) muito longo(s) (>400 linhas)`,
        technicalDescription:
          "Arquivos extensos dificultam manutenção e aumentam erros em edições futuras por IA.",
        technicalEvidence: largeFiles
          .slice(0, 5)
          .map((f) => `${f.file} (${f.lines} linhas)`)
          .join(", "),
        location: largeFiles[0].file,
        plainLanguage:
          "Alguns arquivos ficaram gigantes com tudo misturado. Quando você pedir novas alterações, a IA tende a se perder e quebrar partes antigas.",
        realWorldRisk: "Manutenção cada vez mais lenta e bugs recorrentes a cada ajuste.",
        fixPrompt: `Divida APENAS o arquivo ${largeFiles[0].file} em componentes/módulos menores mantendo exatamente as mesmas interfaces e comportamento atual.`,
        effort: "medium",
        tool: "static-heuristics",
        iso25010: ["maintainability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    if (explicitAnyCount >= 10) {
      findings.push({
        id: "code-any-abuse",
        pillar: "code-quality",
        severity: "medium",
        title: `Uso excessivo de 'any' (${explicitAnyCount} ocorrências)`,
        technicalDescription: `Foram encontradas ${explicitAnyCount} anotações explícitas de 'any' em arquivos fonte.`,
        technicalEvidence: `explicitAnyCount=${explicitAnyCount}`,
        plainLanguage:
          "O código está desativando as proteções de tipo em vários lugares, o que esconde erros até eles acontecerem para o usuário.",
        realWorldRisk: "Bugs silenciosos ao integrar APIs e formulários.",
        fixPrompt:
          "Substitua gradualmente os tipos 'any' nos arquivos de modelo/API por interfaces explícitas, sem alterar a lógica das funções.",
        effort: "medium",
        tool: "static-heuristics",
        iso25010: ["maintainability", "reliability"],
        iso27001: ["A.8.28"],
        iso40500: [],
        nistSsdf: ["PW.5", "PW.7"],
        owaspTop10: [],
      });
    }

    // --- 6 Vibe Coding Code Smells Findings ---
    if (emptyCatches.length > 0) {
      findings.push({
        id: "smell-empty-catch",
        pillar: "code-quality",
        severity: "medium",
        title: `Blocos catch vazios engolindo erros (${emptyCatches.length} arquivo(s))`,
        technicalDescription:
          "Blocos `catch {}` sem tratamento ou registro silenciam exceções em tempo de execução.",
        technicalEvidence: emptyCatches.slice(0, 5).join(", "),
        location: emptyCatches[0],
        plainLanguage:
          "O código está escondendo erros silenciosamente. Quando algo falhar (ex.: salvar no banco), o usuário não recebe aviso e você não descobre o motivo.",
        realWorldRisk: "Falhas silenciosas de dados e dificuldade extrema para diagnosticar bugs.",
        fixPrompt: `Adicione tratamento explícito ou log estruturado nos blocos catch vazios de ${emptyCatches.slice(0, 3).join(", ")} sem alterar o fluxo principal.`,
        effort: "quick-win",
        tool: "vibe-code-smells",
        iso25010: ["reliability", "maintainability"],
        iso27001: ["A.8.28"],
        iso40500: [],
        nistSsdf: ["PW.5", "PW.7"],
        owaspTop10: [],
      });
    }

    if (compilerSuppressions.length > 0) {
      findings.push({
        id: "smell-compiler-suppressions",
        pillar: "code-quality",
        severity: "medium",
        title: `Supressão de erros de compilador/linter (${compilerSuppressions.length} arquivo(s))`,
        technicalDescription: "Detectado uso de `@ts-ignore`, `@ts-nocheck` ou `eslint-disable`.",
        technicalEvidence: compilerSuppressions.slice(0, 5).join(", "),
        location: compilerSuppressions[0],
        plainLanguage:
          "A IA colocou 'mordaças' no verificador de código para esconder avisos em vez de corrigir o problema real.",
        realWorldRisk: "Bugs de tipo e segurança passam despercebidos para produção.",
        fixPrompt: `Remova os comentários @ts-ignore/@ts-nocheck/eslint-disable em ${compilerSuppressions.slice(0, 3).join(", ")} e corrija a causa raiz de cada erro.`,
        effort: "quick-win",
        tool: "vibe-code-smells",
        iso25010: ["maintainability", "reliability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    if (unfinishedPlaceholders.length > 0) {
      findings.push({
        id: "smell-unfinished-placeholders",
        pillar: "code-quality",
        severity: "medium",
        title: `Código inacabado ou placeholders detectados (${unfinishedPlaceholders.length} arquivo(s))`,
        technicalDescription:
          "Encontradas marcações `TODO`, `FIXME` ou `throw new Error('Not implemented')`.",
        technicalEvidence: unfinishedPlaceholders.slice(0, 5).join(", "),
        location: unfinishedPlaceholders[0],
        plainLanguage:
          "Existem partes do sistema que ficaram pela metade (TODO/FIXME ou 'Not implemented') mesmo parecendo prontas.",
        realWorldRisk: "Funcionalidades incompletas quebrando quando um usuário tenta usá-las.",
        fixPrompt: `Revise e finalize ou remova os placeholders pendentes em ${unfinishedPlaceholders.slice(0, 3).join(", ")} sem alterar funcionalidades já prontas.`,
        effort: "medium",
        tool: "vibe-code-smells",
        iso25010: ["functional-suitability", "maintainability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    if (consoleLogCount >= 10) {
      findings.push({
        id: "smell-console-logs",
        pillar: "code-quality",
        severity: "low",
        title: `Excesso de console.log em código de produção (${consoleLogCount} ocorrências)`,
        technicalDescription: `Foram detectadas ${consoleLogCount} chamadas a console.log em arquivos fonte.`,
        technicalEvidence: `consoleLogCount=${consoleLogCount}`,
        plainLanguage:
          "Há muitos registros de depuração (console.log) esquecidos no código, o que polui o navegador e pode expor dados internos.",
        realWorldRisk: "Vazamento acidental de objetos/tokens no console do usuário.",
        fixPrompt:
          "Remova chamadas de depuração `console.log` desnecessárias nos componentes de frontend sem alterar a lógica.",
        effort: "quick-win",
        tool: "vibe-code-smells",
        iso25010: ["maintainability", "security"],
        iso27001: ["A.8.28"],
        iso40500: [],
        nistSsdf: ["PW.5"],
        owaspTop10: ["A05"],
      });
    }

    if (suspiciousOrphanFiles.length > 0) {
      findings.push({
        id: "smell-orphan-files",
        pillar: "code-quality",
        severity: "low",
        title: `Arquivos duplicados ou órfãos suspeitos (${suspiciousOrphanFiles.length})`,
        technicalDescription:
          "Arquivos com sufixos típicos de lixo de iteração por IA (New, Old, V2, Copy, Backup).",
        technicalEvidence: suspiciousOrphanFiles.slice(0, 5).join(", "),
        location: suspiciousOrphanFiles[0],
        plainLanguage:
          "Há arquivos com nomes como 'V2', 'New' ou 'Old' sobrando no projeto — sinal clássico de código morto deixado pela IA.",
        realWorldRisk: "Confusão nas próximas edições (a IA acaba editando o arquivo errado).",
        fixPrompt: `Verifique se os arquivos ${suspiciousOrphanFiles.slice(0, 3).join(", ")} ainda são importados em algum lugar; se não forem usados, remova-os.`,
        effort: "quick-win",
        tool: "vibe-code-smells",
        iso25010: ["maintainability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    if (duplicatedBlocks.length > 0) {
      findings.push({
        id: "smell-duplicated-code",
        pillar: "code-quality",
        severity: "low",
        title: `Duplicação de blocos de código entre arquivos (${duplicatedBlocks.length} par(es))`,
        technicalDescription:
          "Foram detectados blocos idênticos de código repetidos em arquivos diferentes.",
        technicalEvidence: duplicatedBlocks
          .slice(0, 3)
          .map((d) => `${d.files[0]} <-> ${d.files[1]}`)
          .join(" | "),
        location: duplicatedBlocks[0].files[0],
        plainLanguage:
          "A mesma lógica foi copiada e colada em vários arquivos. Se você corrigir um bug em um lugar, o outro continua quebrado.",
        realWorldRisk: "Comportamento inconsistente entre telas e retrabalho constante.",
        fixPrompt: `Extraia o bloco duplicado entre ${duplicatedBlocks[0].files[0]} e ${duplicatedBlocks[0].files[1]} para uma função utilitária compartilhada mantendo exatamente o mesmo comportamento.`,
        effort: "medium",
        tool: "vibe-code-smells",
        iso25010: ["maintainability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    if (missingGuardrails.length >= 3) {
      findings.push({
        id: "code-missing-guardrails",
        pillar: "code-quality",
        severity: "low",
        title: `Guardrails de ambiente ausentes (${missingGuardrails.length}/5)`,
        technicalDescription: `Controles de qualidade de ambiente não detectados: ${missingGuardrails.join(", ")}.`,
        technicalEvidence: `detected=[${detectedGuardrails.join(", ")}], missing=[${missingGuardrails.join(", ")}]`,
        location: repoPath,
        plainLanguage:
          "O projeto não tem travas automáticas básicas (como linter, formatador, hooks de git ou CI) para evitar que código quebrado ou segredos entrem nos commits.",
        realWorldRisk:
          "A qualidade degrada rápido a cada novo prompt e erros simples acabam subindo direto para produção.",
        fixPrompt: `Configure os guardrails ausentes (${missingGuardrails.slice(0, 3).join(", ")}) ou rode \`quatis init --hooks\` para ativar proteção automática no pre-commit sem alterar a lógica do app.`,
        effort: "quick-win",
        tool: "environment-guardrails",
        iso25010: ["maintainability"],
        iso27001: ["A.8.25"],
        iso40500: [],
        nistSsdf: ["PW.7"],
        owaspTop10: [],
      });
    }

    return {
      runnerId: this.id,
      pillar: this.pillar,
      toolsExecuted,
      toolChecks,
      rawOutput: {
        repoPath,
        dependencyVersions,
        testEvaluation,
        environmentGuardrails,
        findings,
        typecheckErrors,
        largeFiles,
        explicitAnyCount,
        smells: {
          emptyCatches,
          compilerSuppressions,
          unfinishedPlaceholders,
          consoleLogCount,
          suspiciousOrphanFiles,
          duplicatedBlocksCount: duplicatedBlocks.length,
        },
      },
      metrics: {
        sourceFilesCount: sourceFiles.length,
        testFilesCount: testFiles.length,
        skippedTestsCount,
        typecheckErrors,
        largeFilesCount: largeFiles.length,
        explicitAnyCount,
        emptyCatchesCount: emptyCatches.length,
        compilerSuppressionsCount: compilerSuppressions.length,
        unfinishedPlaceholdersCount: unfinishedPlaceholders.length,
        consoleLogCount,
        suspiciousOrphanFilesCount: suspiciousOrphanFiles.length,
        duplicatedBlocksCount: duplicatedBlocks.length,
        guardrailsDetectedCount: detectedGuardrails.length,
      },
      durationMs: Date.now() - start,
      warnings,
    };
  }
}
