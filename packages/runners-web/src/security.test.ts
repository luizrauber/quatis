import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readSafeScreenshotBase64 } from "./auth-session.js";
import { SecurityRunner } from "./security.js";

describe("SecurityRunner — Vibe Coding checks", () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("detects .env.local VITE secret, XSS, multiline SQLi, disabled TLS, localStorage secret and blocks path traversal", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quatis-sec-test-"));
    tmpDirs.push(dir);

    await writeFile(path.join(dir, ".env.local"), "VITE_STRIPE_SECRET_KEY=sk_test_123\n", "utf8");
    await writeFile(
      path.join(dir, "app.ts"),
      `
const html = { dangerouslySetInnerHTML: { __html: userInput } };
const q = db.query(\`
  SELECT *
  FROM users
  WHERE id = \${userId}
\`);
const agent = { rejectUnauthorized: false };
localStorage.setItem("user_api_key", "123");
`,
      "utf8",
    );

    const runner = new SecurityRunner();
    const res = await runner.run({
      projectName: "vulnerable-vibe-app",
      repoPath: dir,
      stackHint: "web",
      authMode: "none",
    });

    const ids = res.rawOutput.findings.map((f) => f.id);
    expect(ids.some((id) => id.includes("env-not-ignored"))).toBe(true);
    expect(ids.some((id) => id.includes("public-env"))).toBe(true);
    expect(ids.some((id) => id.includes("xss-eval"))).toBe(true);
    expect(ids.some((id) => id.includes("sqli-template"))).toBe(true);
    expect(ids.some((id) => id.includes("tls-disabled"))).toBe(true);
    expect(ids.some((id) => id.includes("localstorage-secret"))).toBe(true);
    expect(res.toolChecks.some((c) => c.tool === "secret-scanner" && c.status === "executed")).toBe(
      true,
    );

    // Path traversal protection for screenshots
    const blocked = await readSafeScreenshotBase64("/etc/passwd", dir);
    expect(blocked).toBeNull();
  });
});
