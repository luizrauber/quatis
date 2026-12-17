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

    // Toggle report private -> unauthenticated GET returns 404, owner still sees 200
    const makePrivate = await app.inject({
      method: "PATCH",
      url: "/api/reports/rep-safe-1",
      headers: { authorization: `Bearer ${apiToken}` },
      payload: { isPublic: false },
    });
    expect(makePrivate.statusCode).toBe(200);

    const hiddenFetch = await app.inject({ method: "GET", url: "/api/reports/rep-safe-1" });
    expect(hiddenFetch.statusCode).toBe(404);

    const ownerFetch = await app.inject({
      method: "GET",
      url: "/api/reports/rep-safe-1",
      headers: { authorization: `Bearer ${apiToken}` },
    });
    expect(ownerFetch.statusCode).toBe(200);

    // Token rotation invalidates old token
    const rotated = await app.inject({
      method: "POST",
      url: "/api/auth/token/regenerate",
      headers: { authorization: `Bearer ${apiToken}` },
    });
    expect(rotated.statusCode).toBe(200);
    const { apiToken: newToken } = rotated.json() as { apiToken: string };
    expect(newToken).not.toBe(apiToken);

    const oldTokenCheck = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { authorization: `Bearer ${apiToken}` },
    });
    expect(oldTokenCheck.statusCode).toBe(401);

    // Delete report with new token
    const del = await app.inject({
      method: "DELETE",
      url: "/api/reports/rep-safe-1",
      headers: { authorization: `Bearer ${newToken}` },
    });
    expect(del.statusCode).toBe(200);

    await app.close();
  });

  it("blocks repoPath and private URLs in cloud mode", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "quatis-cloud-test-"));
    tmpDirs.push(dir);
    const app = await buildApiServer({ dataDir: dir, cloudMode: true });

    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { name: "Cloud User", email: "cloud@example.com", password: "strongpassword123" },
    });
    const { apiToken } = reg.json() as { apiToken: string };

    const repoBlocked = await app.inject({
      method: "POST",
      url: "/api/audits",
      headers: { authorization: `Bearer ${apiToken}` },
      payload: { projectName: "x", repoPath: "/etc" },
    });
    expect(repoBlocked.statusCode).toBe(400);

    const ssrfBlocked = await app.inject({
      method: "POST",
      url: "/api/audits",
      headers: { authorization: `Bearer ${apiToken}` },
      payload: { projectName: "x", appUrl: "http://169.254.169.254/latest/meta-data" },
    });
    expect(ssrfBlocked.statusCode).toBe(400);

    await app.close();
  });
});
