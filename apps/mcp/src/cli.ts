#!/usr/bin/env node
import { access, chmod, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  AuditTargetSchema,
  determineReadiness,
  exportTechnicalMarkdown,
  stripLocalPathsForWeb,
} from "@quatis/core";
import {
  SecurityRunner,
  readSafeScreenshotBase64,
  runFullDeterministicAudit,
  type AuditProgressStep,
} from "@quatis/runners-web";

const EMBEDDED_SKILLS: Array<{ name: string; content: string }> = [
  {
    name: "quatis",
    content: `---
name: quatis
description: Orquestrador do Quatis — coordena os 5 especialistas (/quatis-code, /quatis-security, /quatis-perf, /quatis-ux e /quatis-compliance) com checklist ao vivo.
---

# Quatis Orquestrador (/quatis)
Abra um checklist ao vivo com 6 etapas:
1. Código, Testes & Code Smells (/quatis-code)
2. Segurança, Segredos & BaaS (/quatis-security)
3. Performance, Acessibilidade & DevTools (/quatis-perf)
4. Usabilidade, UX & Screenshots (/quatis-ux)
5. Conformidade ISO 25000/27000/40500, NIST SSDF & OWASP (/quatis-compliance)
6. Consolidar relatório, sanitizar e entregar (quatis_export_markdown / quatis_publish_report)
`,
  },
  {
    name: "quatis-code",
    content: `---
name: quatis-code
description: Especialista do Quatis em Código, Testes Automatizados e Code Smells de Vibe Coding.
---

# Quatis Código & Testes (/quatis-code)
Execute quatis_run_code_audit e interprete testes, tsc, arquivos longos, any e os 6 code smells de IA.
`,
  },
  {
    name: "quatis-security",
    content: `---
name: quatis-security
description: Especialista do Quatis em Segurança & Vibe Coding (segredos, .env, VITE_*, RLS, Firestore, XSS, SQLi, TLS e headers).
---

# Quatis Segurança (/quatis-security)
Execute quatis_run_security_audit, nunca exponha segredos reais e gere fixPrompts defensivos.
`,
  },
  {
    name: "quatis-perf",
    content: `---
name: quatis-perf
description: Especialista do Quatis em Performance, Acessibilidade e Chrome DevTools (console, 4xx/5xx, cookies, 404, SEO e WCAG).
---

# Quatis Performance, Acessibilidade & DevTools (/quatis-perf)
Execute quatis_run_perf_devtools_audit e reporte evidências reais do CDP, SEO e acessibilidade.
`,
  },
  {
    name: "quatis-ux",
    content: `---
name: quatis-ux
description: Especialista do Quatis em Usabilidade & UX (screenshots desktop/mobile e 10 Heurísticas de Nielsen).
---

# Quatis Usabilidade & UX (/quatis-ux)
Execute quatis_run_ux_audit, inspecione screenshots desktop/mobile e deixe claro que é uma Inspeção Heurística Automatizada.
`,
  },
  {
    name: "quatis-compliance",
    content: `---
name: quatis-compliance
description: Especialista do Quatis em Conformidade ISO 25000/27000/40500, NIST SSDF (SP 800-218) e OWASP Top 10.
---

# Quatis Conformidade (/quatis-compliance)
Mapeie achados reais para ISO 25010, ISO 27001/27002, ISO 40500 (WCAG), NIST SSDF e OWASP Top 10 com disclaimer orientativo.
`,
  },
];

function parseArgs(argv: string[]) {
  const args: Record<string, string> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = "true";
      }
    } else {
      positional.push(token);
    }
  }
  return { command: positional[0] ?? "help", args };
}

const STEP_ICONS: Record<AuditProgressStep["status"], string> = {
  pending: "○",
  in_progress: "⟳",
  done: "✅",
  skipped: "⊘",
  failed: "❌",
};

async function runAuditCommand(args: Record<string, string>) {
  const repoPath = args.repo ? path.resolve(args.repo) : process.cwd();
  const appUrl = args.url;
  const projectName = args.name ?? path.basename(repoPath);
  const isFast = args.fast === "true";
  const gate = args.gate; // "red" | "yellow"
  const minScore = args["min-score"] ? Number(args["min-score"]) : undefined;

  const target = AuditTargetSchema.parse({
    projectName,
    repoPath,
    appUrl: isFast ? undefined : appUrl,
    stackHint: "web",
    authMode: args.auth === "manual" ? "manual-assisted" : "none",
  });

  if (isFast) {
    console.log(`⚡ Quatis (modo --fast / pre-commit) checando segurança em "${projectName}"...`);
    const secRunner = new SecurityRunner();
    const res = await secRunner.run(target);
    const findings = res.rawOutput.findings;
    const criticals = findings.filter((f) => f.severity === "critical");
    const readiness = determineReadiness(
      Math.max(0, 100 - criticals.length * 35),
      findings,
    );
    console.log(
      `✅ Checagem rápida concluída (${res.durationMs}ms): ${findings.length} achado(s), ${criticals.length} crítico(s) | Status: ${readiness.toUpperCase()}`,
    );
    for (const f of criticals) {
      console.error(`  ❌ [CRITICAL] ${f.title} (${f.location ?? "repo"})`);
    }
    if (
      (gate === "red" && readiness === "red") ||
      (gate === "yellow" && (readiness === "red" || readiness === "yellow"))
    ) {
      console.error(`🚫 Quality Gate bloqueou (${readiness.toUpperCase()}). Corrija os itens críticos antes de prosseguir.`);
      process.exitCode = 1;
    }
    return;
  }

  console.log(`🕵️  Quatis auditando "${projectName}"...\n`);
  const lastStatus = new Map<string, string>();

  const report = await runFullDeterministicAudit(target, {
    onProgress: (steps) => {
      for (const step of steps) {
        const key = `${step.status}:${step.detail ?? ""}`;
        if (lastStatus.get(step.id) === key) continue;
        lastStatus.set(step.id, key);
        if (step.status === "pending") continue;
        const icon = STEP_ICONS[step.status];
        const extra = step.detail ? ` — ${step.detail}` : "";
        const timing = step.durationMs !== undefined ? ` (${step.durationMs}ms)` : "";
        console.log(`  ${icon} ${step.title}${extra}${timing}`);
      }
    },
  });

  const markdown = exportTechnicalMarkdown(report);
  const outFile = path.resolve(args.out ?? "quatis-report.md");
  await writeFile(outFile, markdown, "utf8");
  console.log("");
  console.log(`✅ Nota geral: ${report.overallScore}/100 | Status: ${report.readiness.toUpperCase()}`);
  console.log(`📄 Relatório Markdown salvo em: ${outFile}`);

  if (args.publish) {
    const apiUrl = args.publish.replace(/\/$/, "");
    const screenshotsData: Record<string, string> = {};
    for (const agent of report.agentReports) {
      for (const s of agent.screenshots) {
        const dataUrl = await readSafeScreenshotBase64(s.filePath, repoPath);
        if (dataUrl) screenshotsData[s.id] = dataUrl;
      }
    }

    const webSafeReport = stripLocalPathsForWeb(report);

    const res = await fetch(`${apiUrl}/api/reports/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(args.token ? { Authorization: `Bearer ${args.token}` } : {}),
      },
      body: JSON.stringify({ report: webSafeReport, screenshotsData }),
    });
    if (!res.ok) {
      console.error(`❌ Erro ao publicar no portal (${res.status}): ${await res.text()}`);
      process.exitCode = 1;
      return;
    }
    const published = (await res.json()) as { id: string; url: string };
    console.log(`🌐 Relatório completo publicado em: ${published.url}`);
  }

  // Quality Gate evaluation
  const failedByGate =
    (gate === "red" && report.readiness === "red") ||
    (gate === "yellow" && (report.readiness === "red" || report.readiness === "yellow"));
  const failedByScore =
    minScore !== undefined && !Number.isNaN(minScore) && report.overallScore < minScore;

  if (failedByGate || failedByScore) {
    console.error(
      `🚫 Quality Gate falhou (nota=${report.overallScore}/100, status=${report.readiness.toUpperCase()}, gate=${gate ?? "-"}, minScore=${minScore ?? "-"}).`,
    );
    process.exitCode = 1;
  }
}

async function runInitCommand(args: Record<string, string>) {
  const isGlobal = args.global === "true";
  const targetDir = path.resolve(args.dir ?? process.cwd());

  const skillsRoots: string[] = isGlobal
    ? [path.join(os.homedir(), ".gemini", "config", "skills")]
    : [path.join(targetDir, ".agents", "skills")];

  if (isGlobal) {
    const claudeDir = path.join(os.homedir(), ".claude");
    try {
      await access(claudeDir);
      skillsRoots.push(path.join(claudeDir, "skills"));
    } catch {
      // Claude Code dir not present
    }
  }

  for (const root of skillsRoots) {
    for (const skill of EMBEDDED_SKILLS) {
      const skillDir = path.join(root, skill.name);
      await mkdir(skillDir, { recursive: true });
      await writeFile(path.join(skillDir, "SKILL.md"), skill.content, "utf8");
    }
  }

  const mcpConfig = {
    mcpServers: {
      quatis: {
        command: "npx",
        args: ["-y", "@quatis/mcp"],
      },
    },
  };
  const configPath = path.join(targetDir, "quatis.mcp.json");
  await writeFile(configPath, JSON.stringify(mcpConfig, null, 2), "utf8");

  console.log(`✅ ${EMBEDDED_SKILLS.length} skills instaladas em: ${skillsRoots.join(" e ")}`);
  console.log(
    `   Comandos: ${EMBEDDED_SKILLS.map((s) => `/${s.name}`).join(", ")}`,
  );
  console.log(`✅ Configuração MCP gerada em: ${configPath}`);

  if (args.hooks === "true") {
    const hooksDir = path.join(targetDir, ".git", "hooks");
    try {
      await access(path.join(targetDir, ".git"));
      await mkdir(hooksDir, { recursive: true });
      const hookPath = path.join(hooksDir, "pre-commit");
      const hookScript = `#!/usr/bin/env sh
# Quatis Quality Gate — pre-commit rápido (< 2s)
if [ -f "./apps/mcp/dist/cli.js" ]; then
  node ./apps/mcp/dist/cli.js audit --repo . --fast --gate red
else
  npx -y @quatis/mcp audit --repo . --fast --gate red
fi
`;
      await writeFile(hookPath, hookScript, "utf8");
      await chmod(hookPath, 0o755);
      console.log(`✅ Git hook pre-commit instalado em: ${hookPath}`);
    } catch {
      console.warn("⚠️  Repositório .git não encontrado — hook pre-commit não instalado.");
    }
  }
}

async function main() {
  const { command, args } = parseArgs(process.argv.slice(2));
  if (command === "audit") {
    await runAuditCommand(args);
    return;
  }
  if (command === "init") {
    await runInitCommand(args);
    return;
  }

  console.log(`
Quatis — O Dedo-Duro do Vibe Coding

Uso:
  quatis init [--dir .] [--global] [--hooks]
  quatis audit [--repo ./projeto] [--url http://localhost:3000] [--out quatis-report.md] [--fast] [--gate red|yellow] [--min-score 80] [--publish http://localhost:4321] [--token <apiToken>]
`);
}

main().catch((err) => {
  console.error("[quatis-cli] Erro:", err);
  process.exit(1);
});
