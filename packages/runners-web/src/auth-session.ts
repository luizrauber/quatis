import { readFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { chromium, type BrowserContextOptions } from "playwright-core";
import { findChromiumExecutable } from "./perf-devtools.js";

export type InMemoryStorageState = NonNullable<BrowserContextOptions["storageState"]>;

/**
 * Modo Login Manual Assistido (Zero Credenciais):
 * Abre um navegador visível para o usuário fazer login diretamente (suporta OAuth/2FA),
 * captura o storageState apenas em memória e o descarta ao fim da auditoria.
 */
export async function captureManualAssistedSession(
  appUrl: string,
): Promise<InMemoryStorageState | undefined> {
  const executablePath = await findChromiumExecutable();
  if (!executablePath) return undefined;

  const browser = await chromium.launch({
    headless: false,
    executablePath,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 25_000 });

    if (process.stdin.isTTY) {
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        await rl.question(
          "\n🔐 [Login Manual Assistido] Faça login no navegador aberto e pressione ENTER aqui para iniciar a auditoria das telas internas... ",
        );
      } finally {
        rl.close();
      }
    }

    const storageState = await context.storageState();
    return storageState;
  } finally {
    await browser.close();
  }
}

/**
 * Lê um screenshot garantindo estritamente que o caminho esteja dentro de
 * <baseDir>/.quatis-tmp/screenshots/ e tenha extensão .png (previne path traversal / leitura arbitrária).
 */
export async function readSafeScreenshotBase64(
  filePath: string,
  allowedBaseDir: string,
): Promise<string | null> {
  const allowedRoot = path.resolve(allowedBaseDir, ".quatis-tmp", "screenshots");
  const resolved = path.resolve(filePath);
  const rel = path.relative(allowedRoot, resolved);

  if (rel.startsWith("..") || path.isAbsolute(rel) || !resolved.toLowerCase().endsWith(".png")) {
    return null;
  }

  try {
    const buf = await readFile(resolved);
    return `data:image/png;base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}
