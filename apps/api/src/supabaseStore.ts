import crypto from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AuditReport } from "@quatis/core";
import type { AuthUser, QuatisStore, StoredReport } from "./store.js";

interface ProfileRow {
  id: string;
  name: string;
  email: string;
  api_token: string;
}

interface ReportRow {
  id: string;
  owner_id: string | null;
  is_public: boolean;
  report_json: AuditReport;
  screenshots_data: Record<string, string>;
  published_at: string;
}

export class SupabaseStore implements QuatisStore {
  readonly mode = "supabase" as const;
  private readonly client: SupabaseClient;

  constructor(supabaseUrl: string, serviceRoleKey: string) {
    this.client = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  async init(): Promise<void> {
    // Schema is managed via supabase/schema.sql in Supabase SQL Editor.
  }

  private async ensureProfile(id: string, email: string, name?: string): Promise<AuthUser> {
    const { data: existing } = await this.client
      .from("profiles")
      .select("id, name, email, api_token")
      .eq("id", id)
      .maybeSingle<ProfileRow>();

    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        email: existing.email,
        apiToken: existing.api_token,
      };
    }

    const apiToken = `quatis_${crypto.randomBytes(24).toString("hex")}`;
    const fallbackName = name || email.split("@")[0] || "Usuário";
    const { data: inserted, error } = await this.client
      .from("profiles")
      .insert({
        id,
        name: fallbackName,
        email,
        api_token: apiToken,
      })
      .select("id, name, email, api_token")
      .single<ProfileRow>();

    if (error || !inserted) {
      return { id, name: fallbackName, email, apiToken };
    }

    return {
      id: inserted.id,
      name: inserted.name,
      email: inserted.email,
      apiToken: inserted.api_token,
    };
  }

  async findUserByApiToken(token: string): Promise<AuthUser | undefined> {
    if (!token.startsWith("quatis_")) return undefined;
    const { data, error } = await this.client
      .from("profiles")
      .select("id, name, email, api_token")
      .eq("api_token", token)
      .maybeSingle<ProfileRow>();

    if (error || !data) return undefined;
    return {
      id: data.id,
      name: data.name,
      email: data.email,
      apiToken: data.api_token,
    };
  }

  async findUserByJwt(jwt: string): Promise<AuthUser | undefined> {
    const { data, error } = await this.client.auth.getUser(jwt);
    if (error || !data.user) return undefined;
    const email = data.user.email ?? "";
    const metaName =
      typeof data.user.user_metadata?.name === "string"
        ? data.user.user_metadata.name
        : undefined;
    return this.ensureProfile(data.user.id, email, metaName);
  }

  async regenerateApiToken(userId: string): Promise<string | undefined> {
    const newToken = `quatis_${crypto.randomBytes(24).toString("hex")}`;
    const { error } = await this.client
      .from("profiles")
      .update({ api_token: newToken, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) return undefined;
    return newToken;
  }

  async saveReport(
    report: AuditReport,
    screenshotsData: Record<string, string>,
    ownerId: string | null,
    isPublic = true,
  ): Promise<StoredReport> {
    const findingsCount = report.agentReports.reduce((sum, a) => sum + a.findings.length, 0);
    const publishedAt = new Date().toISOString();

    const { error } = await this.client.from("reports").upsert({
      id: report.id,
      owner_id: ownerId,
      project_name: report.target.projectName,
      app_url: report.target.appUrl ?? null,
      overall_score: report.overallScore,
      readiness: report.readiness,
      findings_count: findingsCount,
      is_public: isPublic,
      report_json: report,
      screenshots_data: screenshotsData,
      published_at: publishedAt,
    });

    if (error) {
      throw new Error(`Falha ao salvar relatório no Supabase: ${error.message}`);
    }

    return {
      id: report.id,
      ownerId,
      isPublic,
      report,
      screenshotsData,
      publishedAt,
    };
  }

  async getReport(id: string): Promise<StoredReport | undefined> {
    const { data, error } = await this.client
      .from("reports")
      .select("id, owner_id, is_public, report_json, screenshots_data, published_at")
      .eq("id", id)
      .maybeSingle<ReportRow>();

    if (error || !data) return undefined;
    return {
      id: data.id,
      ownerId: data.owner_id,
      isPublic: data.is_public,
      report: data.report_json,
      screenshotsData: data.screenshots_data ?? {},
      publishedAt: data.published_at,
    };
  }

  async listReportsByOwner(ownerId: string): Promise<StoredReport[]> {
    const { data, error } = await this.client
      .from("reports")
      .select("id, owner_id, is_public, report_json, screenshots_data, published_at")
      .eq("owner_id", ownerId)
      .order("published_at", { ascending: false })
      .limit(100);

    if (error || !data) return [];
    return (data as ReportRow[]).map((row) => ({
      id: row.id,
      ownerId: row.owner_id,
      isPublic: row.is_public,
      report: row.report_json,
      screenshotsData: row.screenshots_data ?? {},
      publishedAt: row.published_at,
    }));
  }

  async setReportPublic(id: string, ownerId: string, isPublic: boolean): Promise<boolean> {
    const { data, error } = await this.client
      .from("reports")
      .update({ is_public: isPublic })
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  }

  async deleteReport(id: string, ownerId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from("reports")
      .delete()
      .eq("id", id)
      .eq("owner_id", ownerId)
      .select("id");
    return !error && Array.isArray(data) && data.length > 0;
  }
}
