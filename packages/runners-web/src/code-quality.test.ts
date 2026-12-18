import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CodeQualityRunner } from "./code-quality.js";

describe("CodeQualityRunner — 6 Vibe Coding Code Smells", () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("detects empty catch, @ts-ignore, TODO/Not implemented, console.log spam, orphan V2 file, and duplicated blocks", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quatis-smells-test-"));
    tmpDirs.push(dir);

    const sharedBlock = `
export function formatInvoiceLine(customerName: string, amountCents: number) {
  const normalizedName = customerName.trim().toUpperCase();
  const formattedAmount = (amountCents / 100).toFixed(2);
  const taxCents = Math.round(amountCents * 0.12);
  const formattedTax = (taxCents / 100).toFixed(2);
  const totalFormatted = ((amountCents + taxCents) / 100).toFixed(2);
  return normalizedName + " | " + formattedAmount + " + " + formattedTax + " = " + totalFormatted;
}
`;

    await writeFile(
      path.join(dir, "billing.ts"),
      `
// TODO: finalizar integração
// @ts-ignore
const broken: number = "abc";
export function run() {
  try {
    ${Array.from({ length: 11 }, (_, i) => `console.log("debug", ${i});`).join("\n    ")}
  } catch (e) {}
}
${sharedBlock}
`,
      "utf8",
    );

    await writeFile(path.join(dir, "DashboardV2.ts"), sharedBlock, "utf8");

    const runner = new CodeQualityRunner();
    const res = await runner.run({
      projectName: "smelly-vibe-app",
      repoPath: dir,
      stackHint: "web",
      authMode: "none",
    });

    const ids = res.rawOutput.findings.map((f) => f.id);
    expect(ids).toContain("smell-empty-catch");
    expect(ids).toContain("smell-compiler-suppressions");
    expect(ids).toContain("smell-unfinished-placeholders");
    expect(ids).toContain("smell-console-logs");
    expect(ids).toContain("smell-orphan-files");
    expect(ids).toContain("smell-duplicated-code");
    expect(ids).toContain("code-missing-guardrails");
    expect(res.rawOutput.environmentGuardrails.missing.length).toBe(5);
  });
});
