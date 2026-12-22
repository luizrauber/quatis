import { mkdir } from "node:fs/promises";
import path from "node:path";
import { type Browser, chromium } from "playwright-core";
import type {
  AuditTarget,
  Finding,
  ScreenshotArtifact,
  ToolExecutionCheck,
  ToolRunner,
  ToolRunnerResult,
} from "@quatis/core";
import type { InMemoryStorageState } from "./auth-session.js";
import { findChromiumExecutable } from "./perf-devtools.js";

export interface UxRawOutput {
  appUrl: string;
  screenshots: ScreenshotArtifact[];
  mobileHorizontalOverflow: boolean;
  smallTapTargetsCount: number;
  h1Count: number;
  findings: Finding[];
}

export class UxRunner implements ToolRunner<UxRawOutput> {
  readonly id = "web-usability-ux";
  readonly pillar = "usability-ux" as const;

  supports(target: AuditTarget): boolean {
    return Boolean(target.appUrl);
  }

  async run(
    target: AuditTarget,
    storageState?: InMemoryStorageState,
  ): Promise<ToolRunnerResult<UxRawOutput>> {
    const start = Date.now();
    const appUrl = target.appUrl!;
    const toolsExecuted: string[] = [];
    const toolChecks: ToolExecutionCheck[] = [];
    const warnings: string[] = [];
    const findings: Finding[] = [];
    const screenshots: ScreenshotArtifact[] = [];

    let mobileHorizontalOverflow = false;
    let smallTapTargetsCount = 0;
    let h1Count = 0;

    const executablePath = await findChromiumExecutable();
    if (!executablePath) {
      warnings.push("Chromium não encontrado para captura de screenshots UX.");
      toolChecks.push(
        {
          tool: "playwright-screenshots",
          status: "not-installed",
          reason: "Chromium não encontrado",
        },
        { tool: "dom-heuristics", status: "not-installed", reason: "Chromium não encontrado" },
      );
      return {
        runnerId: this.id,
        pillar: this.pillar,
        toolsExecuted,
        toolChecks,
        rawOutput: {
          appUrl,
          screenshots,
          mobileHorizontalOverflow,
          smallTapTargetsCount,
          h1Count,
          findings,
        },
        metrics: {},
        durationMs: Date.now() - start,
        warnings,
      };
    }

    const outDir = path.resolve(target.repoPath ?? process.cwd(), ".quatis-tmp", "screenshots");
    await mkdir(outDir, { recursive: true });

    let browser: Browser | undefined;
    try {
      browser = await chromium.launch({
        headless: true,
        executablePath,
        args: ["--no-sandbox", "--disable-setuid-sandbox"],
      });
      toolsExecuted.push("playwright-screenshots", "dom-heuristics");
      toolChecks.push(
        { tool: "playwright-screenshots", status: "executed" },
        { tool: "dom-heuristics", status: "executed" },
      );

      const timestamp = Date.now();

      // Desktop 1440x900
      const desktopCtx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        ...(storageState ? { storageState } : {}),
      });
      const desktopPage = await desktopCtx.newPage();
      await desktopPage.goto(appUrl, { waitUntil: "networkidle", timeout: 25_000 });
      const desktopFile = path.join(outDir, `desktop-${timestamp}.png`);
      await desktopPage.screenshot({ path: desktopFile, fullPage: true });
      screenshots.push({
        id: `desktop-${timestamp}`,
        label: "Desktop (1440x900)",
        viewport: "desktop",
        url: appUrl,
        filePath: desktopFile,
      });

      h1Count = await desktopPage.evaluate(() => document.querySelectorAll("h1").length);
      await desktopCtx.close();

      // Mobile 390x844
      const mobileCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        ...(storageState ? { storageState } : {}),
      });
      const mobilePage = await mobileCtx.newPage();
      await mobilePage.goto(appUrl, { waitUntil: "networkidle", timeout: 25_000 });
      const mobileFile = path.join(outDir, `mobile-${timestamp}.png`);
      await mobilePage.screenshot({ path: mobileFile, fullPage: true });
      screenshots.push({
        id: `mobile-${timestamp}`,
        label: "Mobile (390x844)",
        viewport: "mobile",
        url: appUrl,
        filePath: mobileFile,
      });

      const mobileChecks = await mobilePage.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth + 2;
        const interactive = Array.from(document.querySelectorAll("a, button"));
        const smallTargets = interactive.filter((el) => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && (rect.width < 32 || rect.height < 32);
        }).length;
        return { overflow, smallTargets };
      });
      mobileHorizontalOverflow = mobileChecks.overflow;
      smallTapTargetsCount = mobileChecks.smallTargets;
      await mobileCtx.close();

      if (mobileHorizontalOverflow) {
        findings.push({
          id: "ux-mobile-overflow",
          pillar: "usability-ux",
          severity: "high",
          title: "Layout estourando na horizontal no celular (390px)",
          technicalDescription:
            "documentElement.scrollWidth excedeu window.innerWidth na viewport mobile 390x844.",
          technicalEvidence: "mobileHorizontalOverflow=true (viewport 390x844)",
          location: appUrl,
          plainLanguage:
            "No celular, a tela fica cortada e exige arrastar para o lado para conseguir ler ou clicar.",
          realWorldRisk:
            "Experiência ruim no celular (onde está a maioria dos acessos), causando abandono imediato.",
          fixPrompt:
            "Corrija o overflow horizontal em telas menores que 400px (verifique larguras fixas `w-[...]` ou elementos sem `overflow-x-hidden` / `max-w-full`). NÃO altere o layout desktop.",
          effort: "quick-win",
          tool: "dom-heuristics",
          iso25010: ["usability", "compatibility"],
          iso27001: [],
          iso40500: ["1.4.10"],
          nistSsdf: [],
          owaspTop10: [],
        });
      }

      if (h1Count === 0) {
        findings.push({
          id: "ux-missing-h1",
          pillar: "usability-ux",
          severity: "low",
          title: "Página sem título principal (<h1>)",
          technicalDescription: "Nenhum elemento <h1> encontrado na página inicial.",
          technicalEvidence: "h1Count=0",
          location: appUrl,
          plainLanguage:
            "A página não tem um título principal claro na estrutura, o que prejudica a leitura rápida e o Google.",
          realWorldRisk: "Menor clareza de hierarquia visual e pior acessibilidade.",
          fixPrompt:
            "Defina exatamente um `<h1>` para o título principal da página sem alterar o estilo existente.",
          effort: "quick-win",
          tool: "dom-heuristics",
          iso25010: ["usability"],
          iso27001: [],
          iso40500: ["2.4.2"],
          nistSsdf: [],
          owaspTop10: [],
        });
      }
    } catch (err) {
      warnings.push(`Falha ao executar UXRunner: ${(err as Error).message}`);
    } finally {
      if (browser) await browser.close();
    }

    return {
      runnerId: this.id,
      pillar: this.pillar,
      toolsExecuted,
      toolChecks,
      rawOutput: {
        appUrl,
        screenshots,
        mobileHorizontalOverflow,
        smallTapTargetsCount,
        h1Count,
        findings,
      },
      metrics: {
        screenshotsCount: screenshots.length,
        mobileHorizontalOverflow,
        smallTapTargetsCount,
        h1Count,
      },
      durationMs: Date.now() - start,
      warnings,
    };
  }
}
