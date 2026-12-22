import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import path from "node:path";
import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";
import {
  AuditReportSchema,
  AuditTargetSchema,
  exportTechnicalMarkdown,
  stripLocalPathsForWeb,
} from "@quatis/core";
import {
  readSafeScreenshotBase64,
  runFullDeterministicAudit,
  type AuditProgressStep,
} from "@quatis/runners-web";
import {
  LocalStore,
  hashPassword,
  verifySecretEqual,
  type AuthUser,
  type QuatisStore,
} from "./store.js";
import { SupabaseStore } from "./supabaseStore.js";

const PORT = Number(process.env.PORT ?? process.env.QUATIS_API_PORT ?? 4321);
const HOST =
  process.env.HOST ?? process.env.QUATIS_API_HOST ?? (process.env.RENDER ? "0.0.0.0" : "127.0.0.1");
const WEB_ORIGIN_RAW = process.env.QUATIS_WEB_ORIGIN ?? "http://localhost:5173";
const DATA_DIR = path.resolve(process.env.QUATIS_DATA_DIR ?? ".quatis-tmp/data");
const COOKIE_NAME = "quatis_session";
const DEFAULT_CLOUD_MODE = process.env.QUATIS_CLOUD_MODE === "true" || Boolean(process.env.RENDER);

const RegisterSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const PublishSchema = z.object({
  report: AuditReportSchema,
  screenshotsData: z.record(z.string()).default({}),
  isPublic: z.boolean().optional(),
});

const UpdateReportSchema = z.object({
  isPublic: z.boolean(),
});

interface LiveAuditJob {
  id: string;
  ownerId: string;
  streamToken: string;
  steps: AuditProgressStep[];
  status: "running" | "completed" | "failed";
  reportId?: string;
  url?: string;
  error?: string;
  emitter: EventEmitter;
}

function parseAllowedOrigins(raw: string): string[] {
  const configured = raw
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return Array.from(
    new Set([
      ...configured,
      "http://localhost:5173",
      "http://localhost:4173",
      "http://127.0.0.1:5173",
    ]),
  );
}

function isBlockedCloudUrl(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return true;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host === "[::1]" ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return true;
    }
    if (
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function parseCookies(header?: string): Record<string, string> {
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function buildSessionCookie(token: string, maxAgeSeconds: number, webOrigin: string): string {
  const secure = webOrigin.startsWith("https://") ? "; Secure" : "";
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSeconds}${secure}`;
}

export interface ApiServerOptions {
  dataDir?: string;
  webOrigin?: string;
  cloudMode?: boolean;
  store?: QuatisStore;
}

export async function buildApiServer(options: ApiServerOptions = {}) {
  const app = Fastify({ logger: false, bodyLimit: 15 * 1024 * 1024 });
  const allowedOrigins = parseAllowedOrigins(options.webOrigin ?? WEB_ORIGIN_RAW);
  const primaryWebOrigin = allowedOrigins[0] ?? "http://localhost:5173";
  const cloudMode = options.cloudMode ?? DEFAULT_CLOUD_MODE;

  let store: QuatisStore;
  if (options.store) {
    store = options.store;
  } else if (
    !options.dataDir &&
    process.env.SUPABASE_URL &&
    process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    store = new SupabaseStore(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  } else {
    store = new LocalStore(options.dataDir ?? DATA_DIR);
  }

  await store.init();
  const localStore = store instanceof LocalStore ? store : null;
  const liveJobs = new Map<string, LiveAuditJob>();

  // Simple in-memory rate limiter for auth routes (10 attempts / 15 min per IP)
  const authAttempts = new Map<string, { count: number; resetAt: number }>();
  function checkAuthRateLimit(ip: string): boolean {
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const entry = authAttempts.get(ip);
    if (!entry || entry.resetAt <= now) {
      authAttempts.set(ip, { count: 1, resetAt: now + windowMs });
      return true;
    }
    if (entry.count >= 10) return false;
    entry.count++;
    return true;
  }

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    credentials: true,
  });

  app.addHook("onSend", async (_req, reply) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    reply.header("Content-Security-Policy", "default-src 'self'");
  });

  async function getAuthUser(headers: {
    authorization?: string;
    cookie?: string;
  }): Promise<AuthUser | undefined> {
    if (headers.authorization?.startsWith("Bearer ")) {
      const token = headers.authorization.slice(7).trim();
      if (token.startsWith("quatis_")) {
        const byApi = await store.findUserByApiToken(token);
        if (byApi) return byApi;
      } else if (store.findUserByJwt) {
        const byJwt = await store.findUserByJwt(token);
        if (byJwt) return byJwt;
      }
    }
    if (localStore) {
      const cookies = parseCookies(headers.cookie);
      const sessionToken = cookies[COOKIE_NAME];
      if (sessionToken) {
        return localStore.findUserBySessionToken(sessionToken);
      }
    }
    return undefined;
  }

  app.get("/api/health", async () => ({
    status: "ok",
    service: "quatis-api",
    storage: store.mode,
    cloudMode,
  }));

  app.post("/api/auth/register", async (req, reply) => {
    if (!localStore) {
      return reply.status(400).send({
        error: "Este ambiente usa Supabase Auth. Crie sua conta diretamente pelo portal web.",
      });
    }
    if (!checkAuthRateLimit(req.ip)) {
      return reply.status(429).send({ error: "Muitas tentativas. Aguarde alguns minutos." });
    }
    const parsed = RegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: "Dados inválidos (senha mínima: 8 caracteres)",
        details: parsed.error.flatten(),
      });
    }
    const existing = localStore.findUserByEmail(parsed.data.email);
    if (existing) {
      return reply.status(409).send({ error: "E-mail já cadastrado" });
    }
    const user = await localStore.createUser(
      parsed.data.name,
      parsed.data.email,
      parsed.data.password,
    );
    const session = await localStore.createSession(user.id);
    reply.header(
      "Set-Cookie",
      buildSessionCookie(session.token, 7 * 24 * 60 * 60, primaryWebOrigin),
    );
    return {
      user: { id: user.id, name: user.name, email: user.email },
      apiToken: user.apiToken,
    };
  });

  app.post("/api/auth/login", async (req, reply) => {
    if (!localStore) {
      return reply.status(400).send({
        error: "Este ambiente usa Supabase Auth. Faça login pelo portal web.",
      });
    }
    if (!checkAuthRateLimit(req.ip)) {
      return reply.status(429).send({ error: "Muitas tentativas. Aguarde alguns minutos." });
    }
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Credenciais inválidas" });
    }
    const user = localStore.findUserByEmail(parsed.data.email);
    if (!user) {
      return reply.status(401).send({ error: "E-mail ou senha incorretos" });
    }
    const candidateHash = hashPassword(parsed.data.password, user.salt);
    if (!verifySecretEqual(candidateHash, user.passwordHash)) {
      return reply.status(401).send({ error: "E-mail ou senha incorretos" });
    }
    const session = await localStore.createSession(user.id);
    reply.header(
      "Set-Cookie",
      buildSessionCookie(session.token, 7 * 24 * 60 * 60, primaryWebOrigin),
    );
    return {
      user: { id: user.id, name: user.name, email: user.email },
      apiToken: user.apiToken,
    };
  });

  app.post("/api/auth/logout", async (req, reply) => {
    if (localStore) {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[COOKIE_NAME]) {
        await localStore.revokeSession(cookies[COOKIE_NAME]);
      }
      reply.header("Set-Cookie", buildSessionCookie("", 0, primaryWebOrigin));
    }
    return { ok: true };
  });

  app.get("/api/auth/me", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) return reply.status(401).send({ error: "Não autenticado" });
    return {
      user: { id: user.id, name: user.name, email: user.email },
      apiToken: user.apiToken,
    };
  });

  app.post("/api/auth/token/regenerate", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) return reply.status(401).send({ error: "Não autenticado" });
    const apiToken = await store.regenerateApiToken(user.id);
    if (!apiToken) return reply.status(500).send({ error: "Não foi possível gerar novo token" });
    return { apiToken };
  });

  app.post("/api/audits", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) {
      return reply.status(401).send({ error: "Autenticação obrigatória para iniciar auditorias." });
    }

    const parsed = AuditTargetSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: "Alvo de auditoria inválido", details: parsed.error.flatten() });
    }
    if (!parsed.data.repoPath && !parsed.data.appUrl) {
      return reply
        .status(400)
        .send({ error: "Informe pelo menos um caminho local (repoPath) ou URL (appUrl)." });
    }
    if (cloudMode && parsed.data.repoPath) {
      return reply.status(400).send({
        error:
          "No modo nuvem, auditoria de pasta local é feita pela CLI/MCP na sua máquina. Informe uma URL pública (appUrl).",
      });
    }
    if (cloudMode && parsed.data.appUrl && isBlockedCloudUrl(parsed.data.appUrl)) {
      return reply.status(400).send({
        error:
          "Informe uma URL pública válida (https:// ou http://) fora de redes locais/privadas.",
      });
    }

    const jobId = crypto.randomUUID();
    const streamToken = crypto.randomBytes(24).toString("hex");
    const job: LiveAuditJob = {
      id: jobId,
      ownerId: user.id,
      streamToken,
      steps: [],
      status: "running",
      emitter: new EventEmitter(),
    };
    liveJobs.set(jobId, job);

    void (async () => {
      try {
        const rawReport = await runFullDeterministicAudit(parsed.data, {
          onProgress: (steps) => {
            job.steps = steps;
            job.emitter.emit("progress", steps);
          },
        });

        const allowedBase = parsed.data.repoPath ?? process.cwd();
        const screenshotsData: Record<string, string> = {};
        for (const agent of rawReport.agentReports) {
          for (const s of agent.screenshots) {
            const dataUrl = await readSafeScreenshotBase64(s.filePath, allowedBase);
            if (dataUrl) screenshotsData[s.id] = dataUrl;
          }
        }

        const webSafeReport = stripLocalPathsForWeb(rawReport);
        const saved = await store.saveReport(webSafeReport, screenshotsData, user.id, false);
        job.status = "completed";
        job.reportId = saved.id;
        job.url = `${primaryWebOrigin}/r/${saved.id}`;
        job.emitter.emit("completed", { reportId: saved.id, url: job.url, steps: job.steps });
      } catch (err) {
        job.status = "failed";
        job.error = (err as Error).message;
        job.emitter.emit("failed", { error: job.error, steps: job.steps });
      }
    })();

    return { jobId, streamToken };
  });

  app.get<{ Params: { jobId: string }; Querystring: { token?: string } }>(
    "/api/audits/:jobId/stream",
    async (req, reply) => {
      const job = liveJobs.get(req.params.jobId);
      if (!job) {
        return reply.status(404).send({ error: "Auditoria não encontrada" });
      }

      const queryToken = req.query.token;
      const hasValidStreamToken =
        typeof queryToken === "string" && verifySecretEqual(queryToken, job.streamToken);

      if (!hasValidStreamToken) {
        const user = await getAuthUser(req.headers);
        if (!user || job.ownerId !== user.id) {
          return reply.status(404).send({ error: "Auditoria não encontrada" });
        }
      }

      const reqOrigin = req.headers.origin;
      const corsOrigin =
        reqOrigin && allowedOrigins.includes(reqOrigin) ? reqOrigin : primaryWebOrigin;

      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Credentials": "true",
      });

      const sendEvent = (event: string, data: unknown) => {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      if (job.steps.length > 0) sendEvent("progress", { steps: job.steps });
      if (job.status === "completed") {
        sendEvent("completed", { reportId: job.reportId, url: job.url, steps: job.steps });
        reply.raw.end();
        return reply;
      }
      if (job.status === "failed") {
        sendEvent("failed", { error: job.error, steps: job.steps });
        reply.raw.end();
        return reply;
      }

      const onProgress = (steps: AuditProgressStep[]) => sendEvent("progress", { steps });
      const onCompleted = (payload: unknown) => {
        sendEvent("completed", payload);
        cleanup();
        reply.raw.end();
      };
      const onFailed = (payload: unknown) => {
        sendEvent("failed", payload);
        cleanup();
        reply.raw.end();
      };
      const cleanup = () => {
        job.emitter.off("progress", onProgress);
        job.emitter.off("completed", onCompleted);
        job.emitter.off("failed", onFailed);
      };

      job.emitter.on("progress", onProgress);
      job.emitter.on("completed", onCompleted);
      job.emitter.on("failed", onFailed);
      req.raw.on("close", cleanup);

      return reply;
    },
  );

  app.post("/api/reports/publish", async (req, reply) => {
    const parsed = PublishSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({ error: "Relatório inválido", details: parsed.error.flatten() });
    }
    const user = await getAuthUser(req.headers);
    if (cloudMode && !user) {
      return reply.status(401).send({
        error: "Informe seu token (--token quatis_...) para publicar relatórios na nuvem.",
      });
    }
    const webSafeReport = stripLocalPathsForWeb(parsed.data.report);
    const saved = await store.saveReport(
      webSafeReport,
      parsed.data.screenshotsData,
      user?.id ?? null,
      parsed.data.isPublic ?? true,
    );
    return {
      id: saved.id,
      url: `${primaryWebOrigin}/r/${saved.id}`,
    };
  });

  app.get("/api/reports", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) {
      return reply.status(401).send({ error: "Faça login para listar seus relatórios." });
    }
    const list = await store.listReportsByOwner(user.id);
    return {
      reports: list.map((item) => ({
        id: item.id,
        projectName: item.report.target.projectName,
        appUrl: item.report.target.appUrl,
        overallScore: item.report.overallScore,
        readiness: item.report.readiness,
        findingsCount: item.report.agentReports.reduce((s, a) => s + a.findings.length, 0),
        isPublic: item.isPublic,
        publishedAt: item.publishedAt,
      })),
    };
  });

  app.get<{ Params: { id: string } }>("/api/reports/:id", async (req, reply) => {
    const item = await store.getReport(req.params.id);
    if (!item) return reply.status(404).send({ error: "Relatório não encontrado" });
    if (!item.isPublic) {
      const user = await getAuthUser(req.headers);
      if (!user || user.id !== item.ownerId) {
        return reply.status(404).send({ error: "Relatório não encontrado" });
      }
    }
    return item;
  });

  app.patch<{ Params: { id: string } }>("/api/reports/:id", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) return reply.status(401).send({ error: "Não autenticado" });
    const parsed = UpdateReportSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Dados inválidos" });
    }
    const updated = await store.setReportPublic(req.params.id, user.id, parsed.data.isPublic);
    if (!updated) return reply.status(404).send({ error: "Relatório não encontrado" });
    return { ok: true, isPublic: parsed.data.isPublic };
  });

  app.delete<{ Params: { id: string } }>("/api/reports/:id", async (req, reply) => {
    const user = await getAuthUser(req.headers);
    if (!user) return reply.status(401).send({ error: "Não autenticado" });
    const deleted = await store.deleteReport(req.params.id, user.id);
    if (!deleted) return reply.status(404).send({ error: "Relatório não encontrado" });
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>("/api/reports/:id/markdown", async (req, reply) => {
    const item = await store.getReport(req.params.id);
    if (!item) return reply.status(404).send({ error: "Relatório não encontrado" });
    if (!item.isPublic) {
      const user = await getAuthUser(req.headers);
      if (!user || user.id !== item.ownerId) {
        return reply.status(404).send({ error: "Relatório não encontrado" });
      }
    }
    const md = exportTechnicalMarkdown(item.report);
    return reply.type("text/markdown; charset=utf-8").send(md);
  });

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildApiServer()
    .then((app) => app.listen({ port: PORT, host: HOST }))
    .then(() => {
      console.log(`🕵️  Quatis API rodando em http://${HOST}:${PORT}`);
    })
    .catch((err) => {
      console.error("[quatis-api] Erro fatal:", err);
      process.exit(1);
    });
}
