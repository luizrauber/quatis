import path from "node:path";
import {
  sanitizeText,
  type AuditTarget,
  type Finding,
  type ToolExecutionCheck,
  type ToolRunner,
  type ToolRunnerResult,
} from "@quatis/core";
import { fileExists, readTextSafe, runSafeCommand, walkFiles } from "./utils.js";

export interface SecurityRawOutput {
  findings: Finding[];
  checkedFiles: number;
  httpHeadersChecked: boolean;
}

const SECRET_RULES: Array<{ id: string; name: string; regex: RegExp }> = [
  {
    id: "openai-key",
    name: "Chave OpenAI/Stripe (sk-*)",
    regex: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/,
  },
  { id: "google-key", name: "Chave Google/Gemini (AIza*)", regex: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: "github-token", name: "Token GitHub (gh*)", regex: /\bgh[pousr]_[A-Za-z0-9]{25,}\b/ },
  { id: "aws-key", name: "AWS Access Key (AKIA*)", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  {
    id: "supabase-service-role",
    name: "Supabase Service Role Key",
    regex: /SUPABASE_SERVICE_ROLE_KEY\s*[:=]\s*["']?eyJ[A-Za-z0-9._-]{20,}/,
  },
];

const PUBLIC_SECRET_VAR_REGEX =
  /(?:\b(?:import\.meta\.env|process\.env)\.|^\s*)(?:VITE|NEXT_PUBLIC|REACT_APP)_[A-Z0-9_]*(?:SECRET|SERVICE_ROLE|PRIVATE|PASSWORD|API_KEY)[A-Z0-9_]*\b/gm;

export class SecurityRunner implements ToolRunner<SecurityRawOutput> {
  readonly id = "web-security";
  readonly pillar = "security" as const;

  supports(target: AuditTarget): boolean {
    return Boolean(target.repoPath || target.appUrl);
  }

  async run(target: AuditTarget): Promise<ToolRunnerResult<SecurityRawOutput>> {
    const start = Date.now();
    const toolsExecuted: string[] = [];
    const toolChecks: ToolExecutionCheck[] = [];
    const warnings: string[] = [];
    const findings: Finding[] = [];
    let checkedFiles = 0;

    if (target.repoPath) {
      const repoPath = target.repoPath;
      toolsExecuted.push("secret-scanner", "env-baas-auditor", "vibe-security-patterns");
      toolChecks.push(
        { tool: "secret-scanner", status: "executed" },
        { tool: "env-baas-auditor", status: "executed" },
        { tool: "vibe-security-patterns", status: "executed" },
      );

      // 1. Check .env* files vs .gitignore
      const envCandidates = [".env", ".env.local", ".env.production", ".env.development"];
      const existingEnvFiles: string[] = [];
      for (const envName of envCandidates) {
        if (await fileExists(path.join(repoPath, envName))) {
          existingEnvFiles.push(envName);
        }
      }
      const gitignore = await readTextSafe(path.join(repoPath, ".gitignore"));
      const unprotectedEnvs = existingEnvFiles.filter((envName) => {
        if (!gitignore) return true;
        if (envName === ".env") return !gitignore.includes(".env");
        return (
          !gitignore.includes(envName) &&
          !gitignore.includes(".env.*") &&
          !gitignore.includes(".env*")
        );
      });

      if (unprotectedEnvs.length > 0) {
        findings.push({
          id: "sec-env-not-ignored",
          pillar: "security",
          severity: "critical",
          title: `Arquivo(s) de ambiente não protegido(s) no .gitignore (${unprotectedEnvs.join(", ")})`,
          technicalDescription: `Arquivo(s) ${unprotectedEnvs.join(", ")} encontrado(s) na raiz sem proteção correspondente no .gitignore.`,
          technicalEvidence: `unprotected=[${unprotectedEnvs.join(", ")}]`,
          location: ".gitignore",
          plainLanguage:
            "Seu arquivo de senhas (.env / .env.local / .env.production) pode acabar sendo enviado para o GitHub publicamente por acidente.",
          realWorldRisk:
            "Vazamento imediato de chaves de API, banco de dados e credenciais de pagamento.",
          fixPrompt:
            "Adicione `.env` e `.env.*` (mantendo `!.env.example`) ao arquivo `.gitignore`. NÃO altere nenhum outro arquivo.",
          effort: "quick-win",
          tool: "env-baas-auditor",
          iso25010: ["security"],
          iso27001: ["A.8.28"],
          iso40500: [],
          nistSsdf: ["PS.1"],
          owaspTop10: ["A05"],
        });
      }

      // 2. Scan repository files for hardcoded secrets, public env exposure, and BaaS misconfigs
      const files = await walkFiles(repoPath);
      for (const file of files) {
        const rel = path.relative(repoPath, file);
        const base = path.basename(file);
        const ext = path.extname(file).toLowerCase();
        const isEnvFile = base === ".env" || (base.startsWith(".env.") && base !== ".env.example");
        if (
          ![".ts", ".tsx", ".js", ".jsx", ".json", ".sql", ".rules", ".html", ".mjs"].includes(
            ext,
          ) &&
          !isEnvFile
        ) {
          continue;
        }
        // Skip test files and sanitizer definitions
        if (/\.(test|spec)\./i.test(rel) || rel.includes("sanitizer.ts")) continue;

        const content = await readTextSafe(file);
        if (!content) continue;
        checkedFiles++;

        // Hardcoded secrets in non-env source files (check ALL rules, no early break)
        if (!isEnvFile) {
          for (const rule of SECRET_RULES) {
            if (rule.regex.test(content)) {
              findings.push({
                id: `sec-secret-${rule.id}-${checkedFiles}`,
                pillar: "security",
                severity: "critical",
                title: `Possível segredo hardcoded: ${rule.name}`,
                technicalDescription: `Padrão compatível com ${rule.name} encontrado diretamente no código-fonte.`,
                technicalEvidence: sanitizeText(`${rel} corresponde à regra ${rule.id}`),
                location: rel,
                plainLanguage:
                  "Há uma chave secreta escrita diretamente no código. Qualquer pessoa com acesso ao código ou ao site pode copiar essa chave.",
                realWorldRisk:
                  "Uso indevido da sua conta/cartão de crédito ou invasão do banco de dados.",
                fixPrompt: `Remova a chave hardcoded em ${rel} e leia o valor via variável de ambiente no backend. Revogue e gere uma nova chave imediatamente. NÃO altere outras lógicas.`,
                effort: "quick-win",
                tool: "secret-scanner",
                iso25010: ["security"],
                iso27001: ["A.8.28", "A.8.24"],
                iso40500: [],
                nistSsdf: ["PS.1", "PW.5"],
                owaspTop10: ["A02"],
              });
            }
          }
        }

        // Public env vars containing secret names (scanned in BOTH code AND .env* files!)
        const pubMatches = content.match(PUBLIC_SECRET_VAR_REGEX);
        if (pubMatches && pubMatches.length > 0) {
          const uniqueVars = [...new Set(pubMatches.map((m) => m.trim()))];
          findings.push({
            id: `sec-public-env-${checkedFiles}`,
            pillar: "security",
            severity: "critical",
            title: `Variável pública com nome sensível (${uniqueVars[0]})`,
            technicalDescription: `Variáveis com prefixo VITE_/NEXT_PUBLIC_/REACT_APP_ são embutidas no bundle do navegador: ${uniqueVars.join(", ")}.`,
            technicalEvidence: `${rel}: ${uniqueVars.join(", ")}`,
            location: rel,
            plainLanguage:
              "Você colocou uma variável secreta com prefixo público (VITE_ ou NEXT_PUBLIC_). Tudo com esse prefixo fica visível para qualquer visitante do site.",
            realWorldRisk: "Visitantes conseguem extrair a chave pelo DevTools do navegador.",
            fixPrompt: `Mova o uso de ${uniqueVars.join(", ")} em ${rel} para uma rota de API no servidor e remova o prefixo público da variável. NÃO altere o restante do componente.`,
            effort: "medium",
            tool: "env-baas-auditor",
            iso25010: ["security"],
            iso27001: ["A.8.28", "A.8.26"],
            iso40500: [],
            nistSsdf: ["PS.1", "PW.5"],
            owaspTop10: ["A02", "A05"],
          });
        }

        // BaaS rules: Firestore open rules
        if (
          rel.endsWith("firestore.rules") &&
          /allow\s+read\s*,\s*write\s*:\s*if\s+true/i.test(content)
        ) {
          findings.push({
            id: "sec-firestore-open",
            pillar: "security",
            severity: "critical",
            title: "Regras do Firestore totalmente abertas (if true)",
            technicalDescription:
              "Detectada regra `allow read, write: if true` em firestore.rules.",
            technicalEvidence: `${rel}: allow read, write: if true`,
            location: rel,
            plainLanguage:
              "Seu banco Firebase está completamente aberto — qualquer pessoa na internet pode ler, alterar ou apagar todos os dados.",
            realWorldRisk: "Vazamento total de dados de usuários e destruição do banco.",
            fixPrompt: `Restrinja as regras em ${rel} exigindo \`request.auth != null\` e validação de propriedade do documento (\`request.auth.uid == resource.data.userId\`).`,
            effort: "quick-win",
            tool: "env-baas-auditor",
            iso25010: ["security"],
            iso27001: ["A.8.27", "A.8.26"],
            iso40500: [],
            nistSsdf: ["PW.5"],
            owaspTop10: ["A01"],
          });
        }

        // BaaS rules: Supabase SQL table without RLS
        if (
          ext === ".sql" &&
          /create\s+table\s+/i.test(content) &&
          !/enable\s+row\s+level\s+security/i.test(content)
        ) {
          findings.push({
            id: `sec-supabase-no-rls-${checkedFiles}`,
            pillar: "security",
            severity: "high",
            title: "Migration SQL cria tabela sem Row Level Security (RLS)",
            technicalDescription:
              "Arquivo SQL cria tabela(s) sem instrução `ENABLE ROW LEVEL SECURITY`.",
            technicalEvidence: `${rel} contém CREATE TABLE sem ENABLE ROW LEVEL SECURITY`,
            location: rel,
            plainLanguage:
              "Uma tabela do banco foi criada sem trava de segurança por usuário (RLS). Em apps Supabase, isso pode deixar dados de outros usuários expostos.",
            realWorldRisk:
              "Usuários autenticados ou anônimos podem consultar registros de terceiros.",
            fixPrompt: `Adicione \`ALTER TABLE <nome_tabela> ENABLE ROW LEVEL SECURITY;\` e policies restritivas em ${rel} (ou numa nova migration). NÃO altere colunas existentes.`,
            effort: "quick-win",
            tool: "env-baas-auditor",
            iso25010: ["security"],
            iso27001: ["A.8.27"],
            iso40500: [],
            nistSsdf: ["PW.5"],
            owaspTop10: ["A01"],
          });
        }

        // Ignore security runner itself when scanning for dangerous code patterns
        if (!rel.endsWith("packages/runners-web/src/security.ts")) {
          // XSS / Dangerous eval patterns
          if (
            /\b(dangerouslySetInnerHTML|eval\s*\(|new\s+Function\s*\()|\.innerHTML\s*=/.test(
              content,
            )
          ) {
            findings.push({
              id: `sec-xss-eval-${checkedFiles}`,
              pillar: "security",
              severity: "high",
              title: "Uso de padrão perigoso de XSS / execução dinâmica",
              technicalDescription:
                "Detectado uso de `dangerouslySetInnerHTML`, `.innerHTML =`, `eval()` ou `new Function()`.",
              technicalEvidence: `${rel} contém padrão de injeção HTML/JS`,
              location: rel,
              plainLanguage:
                "O código injeta HTML ou executa texto diretamente no navegador, uma porta aberta clássica para invasores rodarem scripts maliciosos.",
              realWorldRisk: "Roubo de sessão de usuários (XSS) e execução de código arbitrário.",
              fixPrompt: `Substitua o uso de dangerouslySetInnerHTML/innerHTML/eval em ${rel} por renderização segura em JSX ou sanitização com DOMPurify. NÃO altere o restante do componente.`,
              effort: "medium",
              tool: "vibe-security-patterns",
              iso25010: ["security"],
              iso27001: ["A.8.28", "A.8.26"],
              iso40500: [],
              nistSsdf: ["PW.5", "PW.7"],
              owaspTop10: ["A03"],
            });
          }

          // Basic SQL Injection via template literal interpolation (supports multiline queries)
          if (
            /\.(?:query|execute)\s*\(\s*`[\s\S]*?\b(?:SELECT|INSERT|UPDATE|DELETE)\b[\s\S]*?\$\{[^}]+\}/i.test(
              content,
            )
          ) {
            findings.push({
              id: `sec-sqli-template-${checkedFiles}`,
              pillar: "security",
              severity: "critical",
              title: "Possível SQL Injection por interpolação em query",
              technicalDescription:
                "Query SQL construída com template string (`${...}`) diretamente dentro de `.query()` ou `.execute()`.",
              technicalEvidence: `${rel} interpola variáveis dentro de comando SQL`,
              location: rel,
              plainLanguage:
                "Uma consulta ao banco de dados está misturando texto digitado direto no comando SQL, permitindo que invasores leiam ou apaguem todo o banco.",
              realWorldRisk: "Vazamento total ou destruição do banco de dados (SQL Injection).",
              fixPrompt: `Converta a query SQL em ${rel} para prepared statement com parâmetros ($1, $2 ou ?). NÃO altere a assinatura da função.`,
              effort: "quick-win",
              tool: "vibe-security-patterns",
              iso25010: ["security"],
              iso27001: ["A.8.28", "A.8.26"],
              iso40500: [],
              nistSsdf: ["PW.5", "PW.7"],
              owaspTop10: ["A03"],
            });
          }

          // Disabled TLS/SSL certificate verification
          if (
            /rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0["']?/.test(
              content,
            )
          ) {
            findings.push({
              id: `sec-tls-disabled-${checkedFiles}`,
              pillar: "security",
              severity: "high",
              title: "Validação de certificado TLS/SSL desativada",
              technicalDescription:
                "Detectado `rejectUnauthorized: false` ou `NODE_TLS_REJECT_UNAUTHORIZED=0`.",
              technicalEvidence: `${rel} desativa verificação de certificado TLS`,
              location: rel,
              plainLanguage:
                "A verificação de segurança HTTPS foi desligada no código, deixando a comunicação vulnerável a interceptação.",
              realWorldRisk:
                "Ataques Man-in-the-Middle capturando credenciais e dados em trânsito.",
              fixPrompt: `Remova \`rejectUnauthorized: false\` / \`NODE_TLS_REJECT_UNAUTHORIZED=0\` em ${rel} e configure o certificado CA confiável corretamente.`,
              effort: "quick-win",
              tool: "vibe-security-patterns",
              iso25010: ["security"],
              iso27001: ["A.8.24"],
              iso40500: [],
              nistSsdf: ["PW.5"],
              owaspTop10: ["A02"],
            });
          }

          // Sensitive secrets stored in localStorage
          if (
            /localStorage\.setItem\s*\(\s*["'][^"']*(?:password|secret|private_key|service_role|api_key)[^"']*["']/i.test(
              content,
            )
          ) {
            findings.push({
              id: `sec-localstorage-secret-${checkedFiles}`,
              pillar: "security",
              severity: "high",
              title: "Dado sensível salvo no localStorage do navegador",
              technicalDescription:
                "Detectado `localStorage.setItem` armazenando chave com nome sensível (password/secret/api_key).",
              technicalEvidence: `${rel} grava item sensível no localStorage`,
              location: rel,
              plainLanguage:
                "O app está guardando senhas ou chaves sensíveis no navegador (localStorage), onde qualquer script malicioso consegue ler.",
              realWorldRisk: "Exposição de credenciais em caso de XSS ou extensão maliciosa.",
              fixPrompt: `Remova o armazenamento de credenciais/chaves no localStorage em ${rel} e use cookies HttpOnly/Secure controlados pelo backend.`,
              effort: "medium",
              tool: "vibe-security-patterns",
              iso25010: ["security"],
              iso27001: ["A.8.24", "A.8.26"],
              iso40500: [],
              nistSsdf: ["PW.5"],
              owaspTop10: ["A02"],
            });
          }
        }
      }

      // 3. Optional Gitleaks CLI (parsed for real when installed)
      const glRes = await runSafeCommand(
        "gitleaks",
        [
          "detect",
          "--source",
          repoPath,
          "--no-git",
          "--report-format",
          "json",
          "--report-path",
          "/dev/stdout",
        ],
        repoPath,
        20_000,
      );
      if (glRes.notFound) {
        toolChecks.push({
          tool: "gitleaks",
          status: "not-installed",
          reason: "Binário gitleaks não encontrado no PATH",
        });
      } else {
        toolsExecuted.push("gitleaks");
        toolChecks.push({ tool: "gitleaks", status: "executed" });
        if (glRes.stdout.trim().startsWith("[")) {
          try {
            const leaks = JSON.parse(glRes.stdout) as Array<{
              RuleID?: string;
              File?: string;
              StartLine?: number;
            }>;
            for (let i = 0; i < Math.min(leaks.length, 10); i++) {
              const leak = leaks[i];
              findings.push({
                id: `sec-gitleaks-${i}`,
                pillar: "security",
                severity: "critical",
                title: `Gitleaks detectou possível segredo (${leak.RuleID ?? "secret"})`,
                technicalDescription: `Gitleaks reportou vazamento de credencial em ${leak.File ?? "arquivo"}:${leak.StartLine ?? 1}.`,
                technicalEvidence: `${leak.File ?? "unknown"}:${leak.StartLine ?? 1} (${leak.RuleID ?? "gitleaks"})`,
                location: leak.File,
                plainLanguage:
                  "O detector Gitleaks encontrou uma chave ou segredo exposto no código.",
                realWorldRisk: "Uso não autorizado de credenciais vazadas.",
                fixPrompt: `Remova a credencial em ${leak.File ?? "arquivo afetado"} (linha ${leak.StartLine ?? 1}), mova para variável de ambiente e revogue a chave.`,
                effort: "quick-win",
                tool: "gitleaks",
                iso25010: ["security"],
                iso27001: ["A.8.28", "A.8.24"],
                iso40500: [],
                nistSsdf: ["PS.1", "PW.5"],
                owaspTop10: ["A02"],
              });
            }
          } catch {
            warnings.push("Saída do gitleaks não pôde ser interpretada como JSON.");
          }
        }
      }

      // 4. npm audit if package-lock.json exists
      if (await fileExists(path.join(repoPath, "package-lock.json"))) {
        const auditRes = await runSafeCommand("npm", ["audit", "--json"], repoPath, 25_000);
        if (auditRes.notFound) {
          toolChecks.push({ tool: "npm-audit", status: "not-installed" });
        } else if (auditRes.stdout) {
          toolsExecuted.push("npm-audit");
          toolChecks.push({ tool: "npm-audit", status: "executed" });
          try {
            const parsed = JSON.parse(auditRes.stdout) as {
              metadata?: {
                vulnerabilities?: { critical?: number; high?: number; moderate?: number };
              };
            };
            const vulns = parsed.metadata?.vulnerabilities;
            const critical = vulns?.critical ?? 0;
            const high = vulns?.high ?? 0;
            if (critical > 0 || high > 0) {
              findings.push({
                id: "sec-npm-audit-vulns",
                pillar: "security",
                severity: critical > 0 ? "high" : "medium",
                title: `Dependências vulneráveis (${critical} críticas, ${high} altas)`,
                technicalDescription: `npm audit reportou ${critical} vulnerabilidade(s) crítica(s) e ${high} alta(s) em dependências.`,
                technicalEvidence: `critical=${critical}, high=${high}, moderate=${vulns?.moderate ?? 0}`,
                location: "package-lock.json",
                plainLanguage:
                  "Algumas bibliotecas usadas pelo seu projeto possuem falhas de segurança conhecidas.",
                realWorldRisk: "Exploração de vulnerabilidades conhecidas em pacotes de terceiros.",
                fixPrompt:
                  "Execute `npm audit` para listar os pacotes afetados e atualize APENAS as dependências com vulnerabilidades críticas/altas sem introduzir breaking changes desnecessárias.",
                effort: "quick-win",
                tool: "npm-audit",
                iso25010: ["security"],
                iso27001: ["A.8.8"],
                iso40500: [],
                nistSsdf: ["PW.4", "RV.1"],
                owaspTop10: ["A06"],
              });
            }
          } catch {
            warnings.push("Não foi possível interpretar a saída JSON do npm audit.");
          }
        }
      } else {
        toolChecks.push({
          tool: "npm-audit",
          status: "skipped",
          reason: "package-lock.json ausente",
        });
      }
    }

    // 5. HTTP security headers on appUrl
    let httpHeadersChecked = false;
    if (target.appUrl) {
      try {
        const res = await fetch(target.appUrl, { method: "GET", redirect: "follow" });
        httpHeadersChecked = true;
        toolsExecuted.push("http-headers");
        toolChecks.push({ tool: "http-headers", status: "executed" });

        const missingHeaders: string[] = [];
        for (const h of [
          "content-security-policy",
          "x-content-type-options",
          "x-frame-options",
          "referrer-policy",
        ]) {
          if (!res.headers.get(h)) missingHeaders.push(h);
        }

        if (missingHeaders.length > 0) {
          findings.push({
            id: "sec-missing-headers",
            pillar: "security",
            severity: "medium",
            title: `Headers de segurança HTTP ausentes (${missingHeaders.length})`,
            technicalDescription: `A resposta de ${target.appUrl} não inclui: ${missingHeaders.join(", ")}.`,
            technicalEvidence: `missing=[${missingHeaders.join(", ")}]`,
            location: target.appUrl,
            plainLanguage:
              "O servidor do seu site não está enviando cabeçalhos básicos de proteção contra ataques de navegador (como clickjacking e injeção de scripts).",
            realWorldRisk:
              "Maior exposição a ataques XSS e incorporação maliciosa do site em iframes.",
            fixPrompt: `Configure os headers de segurança (${missingHeaders.join(", ")}) no servidor HTTP / proxy do projeto sem alterar as rotas da aplicação.`,
            effort: "quick-win",
            tool: "http-headers",
            iso25010: ["security"],
            iso27001: ["A.8.26", "A.8.24"],
            iso40500: [],
            nistSsdf: ["PW.5"],
            owaspTop10: ["A05"],
          });
        }

        if (res.headers.get("access-control-allow-origin") === "*") {
          findings.push({
            id: "sec-cors-wildcard",
            pillar: "security",
            severity: "medium",
            title: "CORS aberto para qualquer origem (*)",
            technicalDescription: "Header `Access-Control-Allow-Origin: *` detectado na resposta.",
            technicalEvidence: "access-control-allow-origin: *",
            location: target.appUrl,
            plainLanguage:
              "Qualquer outro site da internet está autorizado a fazer chamadas para o seu servidor.",
            realWorldRisk: "Exposição indevida de dados se a API possuir endpoints sensíveis.",
            fixPrompt:
              "Restrinja `Access-Control-Allow-Origin` apenas aos domínios oficiais do seu frontend (ex.: variável de ambiente `CORS_ORIGIN`).",
            effort: "quick-win",
            tool: "http-headers",
            iso25010: ["security"],
            iso27001: ["A.8.26"],
            iso40500: [],
            nistSsdf: ["PW.5"],
            owaspTop10: ["A01", "A05"],
          });
        }
      } catch (err) {
        toolChecks.push({ tool: "http-headers", status: "error", reason: (err as Error).message });
        warnings.push(
          `Não foi possível checar headers HTTP em ${target.appUrl}: ${(err as Error).message}`,
        );
      }
    } else {
      toolChecks.push({ tool: "http-headers", status: "skipped", reason: "appUrl não informada" });
    }

    return {
      runnerId: this.id,
      pillar: this.pillar,
      toolsExecuted,
      toolChecks,
      rawOutput: { findings, checkedFiles, httpHeadersChecked },
      metrics: {
        checkedFiles,
        findingsCount: findings.length,
        httpHeadersChecked,
      },
      durationMs: Date.now() - start,
      warnings,
    };
  }
}
