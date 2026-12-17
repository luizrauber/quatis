#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  AuditReportSchema,
  AuditTargetSchema,
  exportTechnicalMarkdown,
  stripLocalPathsForWeb,
} from "@quatis/core";
import {
  CodeQualityRunner,
  PerfDevToolsRunner,
  SecurityRunner,
  UxRunner,
  readSafeScreenshotBase64,
  runFullDeterministicAudit,
} from "@quatis/runners-web";

const server = new McpServer({
  name: "quatis",
  version: "0.1.0",
});

const codeRunner = new CodeQualityRunner();
const securityRunner = new SecurityRunner();
const perfRunner = new PerfDevToolsRunner();
const uxRunner = new UxRunner();

const TargetInputShape = {
  projectName: z.string().min(1),
  repoPath: z.string().min(1).optional(),
  appUrl: z.string().url().optional(),
  authMode: z.enum(["none", "manual-assisted", "storage-state"]).optional(),
};

server.tool(
  "quatis_run_code_audit",
  "Executa análise determinística de código e avaliação de testes (tsc, heurísticas, frameworks de teste, cobertura, .skip)",
  TargetInputShape,
  async (input) => {
    const target = AuditTargetSchema.parse(input);
    const result = await codeRunner.run(target);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  "quatis_run_security_audit",
  "Executa análise determinística de segurança e erros de vibe coding (segredos, .env, BaaS/RLS, npm audit, headers HTTP)",
  TargetInputShape,
  async (input) => {
    const target = AuditTargetSchema.parse(input);
    const result = await securityRunner.run(target);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  "quatis_run_perf_devtools_audit",
  "Executa auditoria de performance, acessibilidade e Chrome DevTools (console, network, cookies, 404, SEO)",
  TargetInputShape,
  async (input) => {
    const target = AuditTargetSchema.parse(input);
    const result = await perfRunner.run(target);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  "quatis_run_ux_audit",
  "Captura screenshots desktop/mobile e estrutura DOM para inspeção heurística de UX",
  TargetInputShape,
  async (input) => {
    const target = AuditTargetSchema.parse(input);
    const result = await uxRunner.run(target);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
);

server.tool(
  "quatis_run_full_audit",
  "Executa os 4 especialistas em paralelo e retorna um AuditReport sanitizado com notas, ISO 25000/27000 e avaliação de testes",
  TargetInputShape,
  async (input) => {
    const target = AuditTargetSchema.parse(input);
    const report = await runFullDeterministicAudit(target);
    return { content: [{ type: "text", text: JSON.stringify(report, null, 2) }] };
  },
);

server.tool(
  "quatis_export_markdown",
  "Sanitiza e exporta um AuditReport consolidado em relatório técnico Markdown (com matrizes ISO 25000 e ISO 27000)",
  { reportJson: z.string().min(2) },
  async ({ reportJson }) => {
    const report = AuditReportSchema.parse(JSON.parse(reportJson));
    const markdown = exportTechnicalMarkdown(report);
    return { content: [{ type: "text", text: markdown }] };
  },
);

server.tool(
  "quatis_publish_report",
  "Envia apenas o JSON sanitizado do relatório e screenshots (nunca código-fonte) para o Portal Web do Quatis",
  {
    reportJson: z.string().min(2),
    apiUrl: z.string().url().default("http://localhost:4321"),
    apiToken: z.string().optional(),
  },
  async ({ reportJson, apiUrl, apiToken }) => {
    const parsedReport = AuditReportSchema.parse(JSON.parse(reportJson));
    const allowedBase = parsedReport.target.repoPath ?? process.cwd();
    const screenshotsData: Record<string, string> = {};

    for (const agent of parsedReport.agentReports) {
      for (const s of agent.screenshots) {
        const dataUrl = await readSafeScreenshotBase64(s.filePath, allowedBase);
        if (dataUrl) screenshotsData[s.id] = dataUrl;
      }
    }

    // Remove todos os caminhos locais antes de enviar para o Portal Web
    const report = stripLocalPathsForWeb(parsedReport);

    const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/reports/publish`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiToken ? { Authorization: `Bearer ${apiToken}` } : {}),
      },
      body: JSON.stringify({ report, screenshotsData }),
    });

    if (!res.ok) {
      throw new Error(`Falha ao publicar relatório (${res.status}): ${await res.text()}`);
    }

    const data = (await res.json()) as { id: string; url: string };
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              published: true,
              reportId: data.id,
              portalUrl: data.url,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("[quatis-mcp] Fatal error:", err);
  process.exit(1);
});
