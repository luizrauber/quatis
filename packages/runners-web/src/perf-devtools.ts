import { type Browser, chromium } from "playwright-core";
import type {
  AuditTarget,
  Finding,
  ToolExecutionCheck,
  ToolRunner,
  ToolRunnerResult,
} from "@quatis/core";
import type { InMemoryStorageState } from "./auth-session.js";
import { fileExists } from "./utils.js";

export interface PerfDevToolsRawOutput {
  appUrl: string;
  consoleErrors: string[];
  failedRequests: Array<{ url: string; status: number }>;
  insecureCookies: string[];
  brokenLinks: Array<{ href: string; status: number }>;
  seo: { title: string; hasDescription: boolean; hasViewport: boolean; hasLang: boolean };
  a11yIssues: { imagesWithoutAlt: number; emptyButtons: number };
  loadTimeMs: number;
  findings: Finding[];
}

export async function findChromiumExecutable(): Promise<string | undefined> {
  const candidates = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    "/snap/bin/chromium",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/usr/bin/google-chrome",
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (await fileExists(candidate)) return candidate;
  }
  return undefined;
}

export class PerfDevToolsRunner implements ToolRunner<PerfDevToolsRawOutput> {
  readonly id = "web-perf-devtools";
  readonly pillar = "perf-a11y" as const;

  supports(target: AuditTarget): boolean {
    return Boolean(target.appUrl);
  }

  async run(
    target: AuditTarget,
    storageState?: InMemoryStorageState,
  ): Promise<ToolRunnerResult<PerfDevToolsRawOutput>> {
    const start = Date.now();
    const appUrl = target.appUrl!;
    const toolsExecuted: string[] = [];
    const toolChecks: ToolExecutionCheck[] = [
      {
        tool: "lighthouse",
        status: "not-installed",
        reason: "Planejado para Estágio 2 (container efêmero)",
      },
      {
        tool: "axe-core",
        status: "not-installed",
        reason: "Substituído por a11y-dom-checks leves no Estágio 1",
      },
    ];
    const warnings: string[] = [];
    const findings: Finding[] = [];

    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number }> = [];
    const insecureCookies: string[] = [];
    const brokenLinks: Array<{ href: string; status: number }> = [];
    let seo = { title: "", hasDescription: false, hasViewport: false, hasLang: false };
    let a11yIssues = { imagesWithoutAlt: 0, emptyButtons: 0 };
    let loadTimeMs = 0;

    const executablePath = await findChromiumExecutable();

    if (executablePath) {
      let browser: Browser | undefined;
      try {
        browser = await chromium.launch({
          headless: true,
          executablePath,
          args: ["--no-sandbox", "--disable-setuid-sandbox"],
        });
        toolsExecuted.push("playwright-cdp", "a11y-dom-checks", "seo-meta", "broken-links");
        toolChecks.push(
          { tool: "playwright-cdp", status: "executed" },
          { tool: "a11y-dom-checks", status: "executed" },
          { tool: "seo-meta", status: "executed" },
          { tool: "broken-links", status: "executed" },
        );

        const context = await browser.newContext({
          viewport: { width: 1440, height: 900 },
          ...(storageState ? { storageState } : {}),
        });
        const page = await context.newPage();

        page.on("console", (msg) => {
          if (msg.type() === "error") consoleErrors.push(msg.text());
        });
        page.on("pageerror", (err) => {
          consoleErrors.push(err.message);
        });
        page.on("response", (res) => {
          if (res.status() >= 400) {
            failedRequests.push({ url: res.url(), status: res.status() });
          }
        });

        const navStart = Date.now();
        await page.goto(appUrl, { waitUntil: "networkidle", timeout: 25_000 });
        loadTimeMs = Date.now() - navStart;

        // Inspect cookies via browser context (CDP)
        const cookies = await context.cookies();
        for (const c of cookies) {
          if (!c.httpOnly || (appUrl.startsWith("https://") && !c.secure)) {
            insecureCookies.push(c.name);
          }
        }

        // SEO + basic A11y DOM checks
        const domCheck = await page.evaluate(() => {
          const title = document.title.trim();
          const hasDescription = Boolean(
            document.querySelector('meta[name="description"]')?.getAttribute("content")?.trim(),
          );
          const hasViewport = Boolean(document.querySelector('meta[name="viewport"]'));
          const hasLang = Boolean(document.documentElement.getAttribute("lang")?.trim());
          const imagesWithoutAlt = Array.from(document.querySelectorAll("img")).filter(
            (img) => !img.hasAttribute("alt"),
          ).length;
          const emptyButtons = Array.from(document.querySelectorAll("button")).filter((btn) => {
            const text = (btn.textContent ?? "").trim();
            const aria = btn.getAttribute("aria-label")?.trim();
            return !text && !aria;
          }).length;
          const links = Array.from(document.querySelectorAll("a[href]"))
            .map((a) => a.getAttribute("href") ?? "")
            .filter((href) => href.startsWith("/") || href.startsWith("http"))
            .slice(0, 15);
          return {
            title,
            hasDescription,
            hasViewport,
            hasLang,
            imagesWithoutAlt,
            emptyButtons,
            links,
          };
        });

        seo = {
          title: domCheck.title,
          hasDescription: domCheck.hasDescription,
          hasViewport: domCheck.hasViewport,
          hasLang: domCheck.hasLang,
        };
        a11yIssues = {
          imagesWithoutAlt: domCheck.imagesWithoutAlt,
          emptyButtons: domCheck.emptyButtons,
        };

        // Check up to 10 internal links for 404
        const origin = new URL(appUrl).origin;
        const uniqueLinks = [...new Set(domCheck.links)].slice(0, 10);
        for (const href of uniqueLinks) {
          const fullUrl = href.startsWith("http") ? href : `${origin}${href}`;
          if (!fullUrl.startsWith(origin)) continue;
          try {
            const r = await fetch(fullUrl, { method: "GET" });
            if (r.status >= 400) {
              brokenLinks.push({ href: fullUrl, status: r.status });
            }
          } catch {
            brokenLinks.push({ href: fullUrl, status: 0 });
          }
        }
      } catch (err) {
        warnings.push(`Falha ao executar Playwright/CDP: ${(err as Error).message}`);
      } finally {
        if (browser) await browser.close();
      }
    } else {
      warnings.push("Chromium não encontrado no sistema; executando checagem HTTP básica.");
      toolsExecuted.push("http-seo-fallback");
      toolChecks.push(
        { tool: "playwright-cdp", status: "not-installed", reason: "Chromium não encontrado" },
        { tool: "http-seo-fallback", status: "executed" },
      );
      try {
        const navStart = Date.now();
        const res = await fetch(appUrl);
        const html = await res.text();
        loadTimeMs = Date.now() - navStart;
        const titleMatch = html.match(/<title[^>]*>(.*?)<\/title>/i);
        seo = {
          title: titleMatch?.[1]?.trim() ?? "",
          hasDescription: /<meta[^>]+name=["']description["']/i.test(html),
          hasViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
          hasLang: /<html[^>]+lang=["'][^"']+["']/i.test(html),
        };
      } catch (err) {
        warnings.push(`Falha ao acessar ${appUrl}: ${(err as Error).message}`);
      }
    }

    // Build deterministic findings
    if (consoleErrors.length > 0) {
      findings.push({
        id: "perf-console-errors",
        pillar: "perf-a11y",
        severity: "high",
        title: `${consoleErrors.length} erro(s) silencioso(s) no Console do navegador`,
        technicalDescription:
          "Erros de JavaScript foram capturados via DevTools durante o carregamento da página.",
        technicalEvidence: consoleErrors.slice(0, 3).join(" | "),
        location: appUrl,
        plainLanguage:
          "Seu site está gerando erros invisíveis no navegador. Mesmo que a tela pareça abrir, botões ou recursos podem falhar para o usuário.",
        realWorldRisk: "Ações quebradas, telas em branco ou dados não salvos.",
        fixPrompt: `Corrija APENAS os seguintes erros de console em ${appUrl} sem alterar o layout:\n${consoleErrors.slice(0, 3).join("\n")}`,
        effort: "medium",
        tool: "playwright-cdp",
        iso25010: ["reliability", "functional-suitability"],
        iso27001: ["A.8.26"],
        iso40500: [],
        nistSsdf: ["PW.8"],
        owaspTop10: [],
      });
    }

    if (failedRequests.length > 0) {
      findings.push({
        id: "perf-failed-requests",
        pillar: "perf-a11y",
        severity: "high",
        title: `${failedRequests.length} requisição(ões) de rede falhando (4xx/5xx)`,
        technicalDescription:
          "Recursos ou chamadas de API retornaram erro HTTP durante o carregamento.",
        technicalEvidence: failedRequests
          .slice(0, 5)
          .map((r) => `${r.status} ${r.url}`)
          .join(" | "),
        location: appUrl,
        plainLanguage:
          "O site está tentando buscar arquivos ou dados do servidor que estão dando erro (404 ou 500).",
        realWorldRisk: "Imagens quebradas, dados ausentes ou funcionalidades que não respondem.",
        fixPrompt: `Corrija as rotas/recursos que estão retornando erro HTTP:\n${failedRequests
          .slice(0, 5)
          .map((r) => `- ${r.status} ${r.url}`)
          .join("\n")}`,
        effort: "quick-win",
        tool: "playwright-cdp",
        iso25010: ["reliability", "functional-suitability"],
        iso27001: ["A.8.26"],
        iso40500: [],
        nistSsdf: ["PW.8"],
        owaspTop10: [],
      });
    }

    if (brokenLinks.length > 0) {
      findings.push({
        id: "perf-broken-links",
        pillar: "perf-a11y",
        severity: "medium",
        title: `${brokenLinks.length} link(s) interno(s) quebrado(s)`,
        technicalDescription: "Links internos presentes na página retornam status >= 400.",
        technicalEvidence: brokenLinks.map((l) => `${l.status} ${l.href}`).join(", "),
        location: appUrl,
        plainLanguage: "Existem links no site que levam para páginas que não existem (erro 404).",
        realWorldRisk:
          "Usuário clica num menu ou botão e cai numa tela de erro, perdendo confiança.",
        fixPrompt: `Corrija ou remova os links quebrados encontrados: ${brokenLinks.map((l) => l.href).join(", ")}.`,
        effort: "quick-win",
        tool: "broken-links",
        iso25010: ["functional-suitability", "usability"],
        iso27001: [],
        iso40500: [],
        nistSsdf: ["PW.8"],
        owaspTop10: [],
      });
    }

    if (a11yIssues.imagesWithoutAlt > 0 || a11yIssues.emptyButtons > 0 || !seo.hasLang) {
      findings.push({
        id: "perf-a11y-basics",
        pillar: "perf-a11y",
        severity: "medium",
        title: "Problemas básicos de acessibilidade (WCAG)",
        technicalDescription: `Detectados: ${a11yIssues.imagesWithoutAlt} imagens sem alt, ${a11yIssues.emptyButtons} botões sem rótulo acessível, lang=${seo.hasLang}.`,
        technicalEvidence: JSON.stringify({ ...a11yIssues, hasLang: seo.hasLang }),
        location: appUrl,
        plainLanguage:
          "Faltam descrições básicas em imagens/botões ou idioma na página, dificultando o uso por leitores de tela e prejudicando acessibilidade.",
        realWorldRisk:
          "Exclusão de usuários com deficiência visual e pior indexação em buscadores.",
        fixPrompt:
          'Adicione atributo `lang="pt-BR"` na tag `<html>`, atributo `alt` descritivo em todas as imagens e `aria-label` nos botões que contêm apenas ícone. NÃO altere o estilo visual.',
        effort: "quick-win",
        tool: "a11y-dom-checks",
        iso25010: ["usability"],
        iso27001: [],
        iso40500: ["1.1.1", "3.1.1", "4.1.2"],
        nistSsdf: [],
        owaspTop10: [],
      });
    }

    if (!seo.title || !seo.hasDescription || !seo.hasViewport) {
      findings.push({
        id: "perf-seo-meta",
        pillar: "perf-a11y",
        severity: "low",
        title: "Meta tags essenciais de SEO / Mobile ausentes",
        technicalDescription: `title="${seo.title}", hasDescription=${seo.hasDescription}, hasViewport=${seo.hasViewport}.`,
        technicalEvidence: JSON.stringify(seo),
        location: appUrl,
        plainLanguage:
          "Faltam informações básicas no cabeçalho da página (título, descrição ou viewport mobile) que o Google e o WhatsApp usam ao compartilhar seu link.",
        realWorldRisk: "Link compartilhado sem prévia bonita e pior ranqueamento no Google.",
        fixPrompt:
          'Adicione `<title>`, `<meta name="description">` e `<meta name="viewport" content="width=device-width, initial-scale=1.0">` no `index.html`.',
        effort: "quick-win",
        tool: "seo-meta",
        iso25010: ["usability", "compatibility"],
        iso27001: [],
        iso40500: ["2.4.2"],
        nistSsdf: [],
        owaspTop10: [],
      });
    }

    if (insecureCookies.length > 0) {
      findings.push({
        id: "perf-insecure-cookies",
        pillar: "perf-a11y",
        severity: "medium",
        title: `${insecureCookies.length} cookie(s) sem proteção HttpOnly/Secure`,
        technicalDescription: `Cookies sem flags adequadas detectados via CDP: ${insecureCookies.join(", ")}.`,
        technicalEvidence: `insecureCookies=[${insecureCookies.join(", ")}]`,
        location: appUrl,
        plainLanguage:
          "O site cria cookies de sessão sem trava de proteção, facilitando o roubo da conta caso ocorra algum erro de script.",
        realWorldRisk: "Sequestro de sessão (Session Hijacking).",
        fixPrompt: `Configure as flags \`HttpOnly\`, \`Secure\` (em produção HTTPS) e \`SameSite=Lax\` para os cookies: ${insecureCookies.join(", ")}.`,
        effort: "quick-win",
        tool: "playwright-cdp",
        iso25010: ["security"],
        iso27001: ["A.8.24", "A.8.26"],
        iso40500: [],
        nistSsdf: ["PW.5"],
        owaspTop10: ["A02", "A05"],
      });
    }

    if (loadTimeMs > 3000) {
      findings.push({
        id: "perf-slow-load",
        pillar: "perf-a11y",
        severity: "medium",
        title: `Carregamento lento (${loadTimeMs}ms)`,
        technicalDescription: `A página levou ${loadTimeMs}ms para atingir networkidle (limite recomendado: 3000ms).`,
        technicalEvidence: `loadTimeMs=${loadTimeMs}`,
        location: appUrl,
        plainLanguage: "Seu site demorou mais de 3 segundos para carregar completamente.",
        realWorldRisk: "Usuários no celular desistem antes da página abrir.",
        fixPrompt:
          "Otimize imagens pesadas (WebP + lazy loading) e faça code-splitting das rotas secundárias sem alterar o visual.",
        effort: "medium",
        tool: "playwright-cdp",
        iso25010: ["performance-efficiency"],
        iso27001: [],
        iso40500: [],
        nistSsdf: [],
        owaspTop10: [],
      });
    }

    return {
      runnerId: this.id,
      pillar: this.pillar,
      toolsExecuted,
      toolChecks,
      rawOutput: {
        appUrl,
        consoleErrors,
        failedRequests,
        insecureCookies,
        brokenLinks,
        seo,
        a11yIssues,
        loadTimeMs,
        findings,
      },
      metrics: {
        loadTimeMs,
        consoleErrorsCount: consoleErrors.length,
        failedRequestsCount: failedRequests.length,
        brokenLinksCount: brokenLinks.length,
        insecureCookiesCount: insecureCookies.length,
      },
      durationMs: Date.now() - start,
      warnings,
    };
  }
}
