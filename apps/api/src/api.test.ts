import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildApiServer } from "./index.js";

describe("Quatis API Security & Auth", () => {
  const tmpDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tmpDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("enforces auth on /api/reports and /api/audits, sets HttpOnly cookie, and strips local paths on publish", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quatis-api-test-"));
    tmpDirs.push(dir);
    const app = await buildApiServer({ dataDir: dir });

    // Unauthenticated access blocked
    const unauthReports = await app.inject({ method: "GET", url: "/api/reports" });
    expect(unauthReports.statusCode).toBe(401);

    const unauthAudit = await app.inject({
      method: "POST",
      url: "/api/audits",
      payload: { projectName: "x", repoPath: dir },
    });
    expect(unauthAudit.statusCode).toBe(401);

    // Register sets HttpOnly cookie
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { name: "Luiz", email: "luiz@example.com", password: "strongpassword123" },
    });
    expect(reg.statusCode).toBe(200);
    const setCookie = String(reg.headers["set-cookie"] ?? "");
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const { apiToken } = reg.json() as { apiToken: string };

    // Wrong password rejected
    const badLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "luiz@example.com", password: "wrong" },
    });
    expect(badLogin.statusCode).toBe(401);

    // Publish strips local repoPath
    const pub = await app.inject({
      method: "POST",
      url: "/api/reports/publish",
      headers: { authorization: `Bearer ${apiToken}` },
      payload: {
        report: {
          id: "rep-safe-1",
          createdAt: "2026-12-17T17:00:00.000Z",
          target: {
            projectName: "meu-app",
            repoPath: "/home/luiz/segredo/meu-app",
            stackHint: "web",
            authMode: "none",
          },
          overallScore: 95,
          readiness: "green",
          executiveSummary: "Ok",
          plainLanguageSummary: "Ok",
          agentReports: [],
          topPriorities: [],
          enrichedByAI: false,
          sanitized: true,
        },
        screenshotsData: {},
      },
    });
    expect(pub.statusCode).toBe(200);

    const fetched = await app.inject({ method: "GET", url: "/api/reports/rep-safe-1" });
    expect(fetched.statusCode).toBe(200);
    const body = fetched.json() as { report: { target: { repoPath?: string } } };
    expect(body.report.target.repoPath).toBeUndefined();

    // Authenticated user sees their own report
    const list = await app.inject({
      method: "GET",
      url: "/api/reports",
      headers: { authorization: `Bearer ${apiToken}` },
    });
    expect(list.statusCode).toBe(200);
    expect((list.json() as { reports: unknown[] }).reports.length).toBe(1);

    await app.close();
  });
});
