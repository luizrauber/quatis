import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditReport } from "@quatis/core";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  salt: string;
  apiToken: string;
  createdAt: string;
}

export interface SessionRecord {
  token: string;
  userId: string;
  expiresAt: string;
}

export interface StoredReport {
  id: string;
  ownerId: string | null;
  report: AuditReport;
  screenshotsData: Record<string, string>;
  publishedAt: string;
}

interface DatabaseState {
  users: UserRecord[];
  sessions: SessionRecord[];
  reports: StoredReport[];
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

export function verifySecretEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export class LocalStore {
  private readonly filePath: string;
  private state: DatabaseState = { users: [], sessions: [], reports: [] };

  constructor(dataDir: string) {
    this.filePath = path.join(dataDir, "quatis-store.json");
  }

  async init(): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    try {
      const raw = await readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<DatabaseState>;
      this.state = {
        users: parsed.users ?? [],
        sessions: parsed.sessions ?? [],
        reports: parsed.reports ?? [],
      };
    } catch {
      await this.persist();
    }
  }

  private async persist(): Promise<void> {
    await writeFile(this.filePath, JSON.stringify(this.state, null, 2), "utf8");
  }

  findUserByEmail(email: string): UserRecord | undefined {
    return this.state.users.find((u) => u.email.toLowerCase() === email.toLowerCase());
  }

  findUserById(id: string): UserRecord | undefined {
    return this.state.users.find((u) => u.id === id);
  }

  findUserByApiToken(token: string): UserRecord | undefined {
    return this.state.users.find((u) => verifySecretEqual(u.apiToken, token));
  }

  async createSession(userId: string): Promise<SessionRecord> {
    const now = Date.now();
    // Prune expired sessions
    this.state.sessions = this.state.sessions.filter(
      (s) => new Date(s.expiresAt).getTime() > now,
    );
    const session: SessionRecord = {
      token: `sess_${crypto.randomBytes(32).toString("hex")}`,
      userId,
      expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
    };
    this.state.sessions.push(session);
    await this.persist();
    return session;
  }

  findUserBySessionToken(token: string): UserRecord | undefined {
    const now = Date.now();
    const session = this.state.sessions.find(
      (s) =>
        new Date(s.expiresAt).getTime() > now && verifySecretEqual(s.token, token),
    );
    if (!session) return undefined;
    return this.findUserById(session.userId);
  }

  async revokeSession(token: string): Promise<void> {
    this.state.sessions = this.state.sessions.filter(
      (s) => !verifySecretEqual(s.token, token),
    );
    await this.persist();
  }

  async createUser(name: string, email: string, password: string): Promise<UserRecord> {
    const salt = crypto.randomBytes(16).toString("hex");
    const user: UserRecord = {
      id: crypto.randomUUID(),
      name,
      email: email.toLowerCase(),
      salt,
      passwordHash: hashPassword(password, salt),
      apiToken: `quatis_${crypto.randomBytes(24).toString("hex")}`,
      createdAt: new Date().toISOString(),
    };
    this.state.users.push(user);
    await this.persist();
    return user;
  }

  async saveReport(
    report: AuditReport,
    screenshotsData: Record<string, string>,
    ownerId: string | null,
  ): Promise<StoredReport> {
    const stored: StoredReport = {
      id: report.id,
      ownerId,
      report,
      screenshotsData,
      publishedAt: new Date().toISOString(),
    };
    this.state.reports = [stored, ...this.state.reports.filter((r) => r.id !== report.id)];
    await this.persist();
    return stored;
  }

  getReport(id: string): StoredReport | undefined {
    return this.state.reports.find((r) => r.id === id);
  }

  listReportsByOwner(ownerId: string): StoredReport[] {
    return this.state.reports.filter((r) => r.ownerId === ownerId);
  }
}
