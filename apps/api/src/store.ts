import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditReport } from "@quatis/core";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  apiToken: string;
}

export interface UserRecord extends AuthUser {
  passwordHash: string;
  salt: string;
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
  isPublic: boolean;
  report: AuditReport;
  screenshotsData: Record<string, string>;
  publishedAt: string;
}

export interface QuatisStore {
  readonly mode: "local" | "supabase";
  init(): Promise<void>;
  findUserByApiToken(token: string): Promise<AuthUser | undefined>;
  findUserByJwt?(jwt: string): Promise<AuthUser | undefined>;
  regenerateApiToken(userId: string): Promise<string | undefined>;
  saveReport(
    report: AuditReport,
    screenshotsData: Record<string, string>,
    ownerId: string | null,
    isPublic?: boolean,
  ): Promise<StoredReport>;
  getReport(id: string): Promise<StoredReport | undefined>;
  listReportsByOwner(ownerId: string): Promise<StoredReport[]>;
  setReportPublic(id: string, ownerId: string, isPublic: boolean): Promise<boolean>;
  deleteReport(id: string, ownerId: string): Promise<boolean>;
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

export class LocalStore implements QuatisStore {
  readonly mode = "local" as const;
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
        reports: (parsed.reports ?? []).map((r) => ({
          ...r,
          isPublic: r.isPublic ?? true,
        })),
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

  async findUserByApiToken(token: string): Promise<UserRecord | undefined> {
    return this.state.users.find((u) => verifySecretEqual(u.apiToken, token));
  }

  async regenerateApiToken(userId: string): Promise<string | undefined> {
    const user = this.findUserById(userId);
    if (!user) return undefined;
    user.apiToken = `quatis_${crypto.randomBytes(24).toString("hex")}`;
    await this.persist();
    return user.apiToken;
  }

  async createSession(userId: string): Promise<SessionRecord> {
    const now = Date.now();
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
    isPublic = true,
  ): Promise<StoredReport> {
    const stored: StoredReport = {
      id: report.id,
      ownerId,
      isPublic,
      report,
      screenshotsData,
      publishedAt: new Date().toISOString(),
    };
    this.state.reports = [stored, ...this.state.reports.filter((r) => r.id !== report.id)];
    await this.persist();
    return stored;
  }

  async getReport(id: string): Promise<StoredReport | undefined> {
    return this.state.reports.find((r) => r.id === id);
  }

  async listReportsByOwner(ownerId: string): Promise<StoredReport[]> {
    return this.state.reports.filter((r) => r.ownerId === ownerId);
  }

  async setReportPublic(id: string, ownerId: string, isPublic: boolean): Promise<boolean> {
    const report = this.state.reports.find((r) => r.id === id && r.ownerId === ownerId);
    if (!report) return false;
    report.isPublic = isPublic;
    await this.persist();
    return true;
  }

  async deleteReport(id: string, ownerId: string): Promise<boolean> {
    const prevLen = this.state.reports.length;
    this.state.reports = this.state.reports.filter(
      (r) => !(r.id === id && r.ownerId === ownerId),
    );
    if (this.state.reports.length === prevLen) return false;
    await this.persist();
    return true;
  }
}
