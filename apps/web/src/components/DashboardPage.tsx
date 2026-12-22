import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { API_BASE_URL, supabase } from "../lib/supabase";
import type { ReportListItem } from "./Pages";

interface DashboardPageProps {
  navigate: (to: string) => void;
}

export function DashboardPage({ navigate }: DashboardPageProps) {
  const { user, apiToken, accessToken, loading, logout, regenerateApiToken } = useAuth();
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [search, setSearch] = useState("");
  const [filterReadiness, setFilterReadiness] = useState<"all" | "green" | "yellow" | "red">("all");
  const [showToken, setShowToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadReports = useCallback(async () => {
    if (!user) return;
    setLoadingReports(true);
    setActionError(null);
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from("reports")
          .select(
            "id, project_name, app_url, overall_score, readiness, findings_count, is_public, published_at",
          )
          .eq("owner_id", user.id)
          .order("published_at", { ascending: false })
          .limit(100);

        if (error) {
          setActionError(`Erro ao carregar relatórios: ${error.message}`);
          setReports([]);
        } else {
          setReports(
            (data ?? []).map((row) => ({
              id: row.id as string,
              projectName: row.project_name as string,
              appUrl: (row.app_url as string | null) ?? undefined,
              overallScore: row.overall_score as number,
              readiness: row.readiness as "red" | "yellow" | "green",
              findingsCount: row.findings_count as number,
              isPublic: Boolean(row.is_public),
              publishedAt: row.published_at as string,
            })),
          );
        }
      } else {
        const res = await fetch(`${API_BASE_URL}/api/reports`, {
          credentials: "include",
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (res.ok) {
          const data = (await res.json()) as { reports?: ReportListItem[] };
          setReports(data.reports ?? []);
        } else {
          setReports([]);
        }
      }
    } catch {
      setActionError("Não foi possível carregar seus relatórios.");
    } finally {
      setLoadingReports(false);
    }
  }, [user, accessToken]);

  useEffect(() => {
    if (!loading && !user) {
      navigate("/login");
      return;
    }
    if (user) {
      void loadReports();
    }
  }, [loading, user, navigate, loadReports]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (filterReadiness !== "all" && r.readiness !== filterReadiness) return false;
      if (
        q &&
        !r.projectName.toLowerCase().includes(q) &&
        !(r.appUrl ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reports, search, filterReadiness]);

  const stats = useMemo(() => {
    const total = reports.length;
    const avg =
      total > 0 ? Math.round(reports.reduce((sum, r) => sum + r.overallScore, 0) / total) : 0;
    const ready = reports.filter((r) => r.readiness === "green").length;
    const blocked = reports.filter((r) => r.readiness === "red").length;
    return { total, avg, ready, blocked };
  }, [reports]);

  function copyText(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  }

  async function handleRotateToken() {
    setRotatingToken(true);
    setActionError(null);
    const res = await regenerateApiToken();
    if (res.error) setActionError(res.error);
    setRotatingToken(false);
  }

  async function togglePublic(item: ReportListItem) {
    const nextPublic = !item.isPublic;
    setActionError(null);
    if (supabase) {
      const { error } = await supabase
        .from("reports")
        .update({ is_public: nextPublic })
        .eq("id", item.id);
      if (error) {
        setActionError(`Erro ao atualizar visibilidade: ${error.message}`);
        return;
      }
    } else {
      const res = await fetch(`${API_BASE_URL}/api/reports/${item.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ isPublic: nextPublic }),
      });
      if (!res.ok) {
        setActionError("Não foi possível atualizar a visibilidade do relatório.");
        return;
      }
    }
    setReports((prev) => prev.map((r) => (r.id === item.id ? { ...r, isPublic: nextPublic } : r)));
  }

  async function deleteReport(item: ReportListItem) {
    if (
      !window.confirm(`Excluir o relatório "${item.projectName}"? Essa ação não pode ser desfeita.`)
    ) {
      return;
    }
    setActionError(null);
    if (supabase) {
      const { error } = await supabase.from("reports").delete().eq("id", item.id);
      if (error) {
        setActionError(`Erro ao excluir relatório: ${error.message}`);
        return;
      }
    } else {
      const res = await fetch(`${API_BASE_URL}/api/reports/${item.id}`, {
        method: "DELETE",
        credentials: "include",
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
      });
      if (!res.ok) {
        setActionError("Não foi possível excluir o relatório.");
        return;
      }
    }
    setReports((prev) => prev.filter((r) => r.id !== item.id));
  }

  if (loading || !user) {
    return (
      <div className="container section">
        <div className="card">Carregando sua conta...</div>
      </div>
    );
  }

  const cliPublishCmd = `npx quatis audit --repo ./meu-app --url http://localhost:3000 --publish ${API_BASE_URL} --token ${apiToken ?? "<SEU_TOKEN>"}`;

  return (
    <div className="container section">
      <div className="page-header">
        <div>
          <span className="brand-badge">Painel do Usuário</span>
          <h1 style={{ margin: "8px 0 4px" }}>Olá, {user.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {user.email}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={() => navigate("/auditar")}>
            Nova Auditoria
          </button>
          <button
            type="button"
            className="btn"
            onClick={async () => {
              await logout();
              navigate("/");
            }}
          >
            Sair
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid stats-grid" style={{ marginTop: 20 }}>
        <div className="card stat-card">
          <span className="muted">Relatórios publicados</span>
          <strong>{stats.total}</strong>
        </div>
        <div className="card stat-card">
          <span className="muted">Nota média</span>
          <strong>{stats.total > 0 ? `${stats.avg}/100` : "—"}</strong>
        </div>
        <div className="card stat-card">
          <span className="muted">Prontos para lançar</span>
          <strong style={{ color: "var(--green)" }}>{stats.ready}</strong>
        </div>
        <div className="card stat-card">
          <span className="muted">Com bloqueios (P0)</span>
          <strong style={{ color: "var(--red)" }}>{stats.blocked}</strong>
        </div>
      </div>

      {actionError && (
        <div className="alert alert-error" style={{ marginTop: 16 }} role="alert">
          {actionError}
        </div>
      )}

      {/* CLI/MCP Token Card */}
      <div className="card" style={{ marginTop: 20 }}>
        <div className="page-header" style={{ marginBottom: 10 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>Token Pessoal (CLI & MCP)</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
              Use este token para enviar relatórios sanitizados da sua máquina direto para sua
              conta.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn" onClick={() => setShowToken((s) => !s)}>
              {showToken ? "Ocultar" : "Mostrar"}
            </button>
            {apiToken && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => copyText("token", apiToken)}
              >
                {copiedKey === "token" ? "Copiado!" : "Copiar Token"}
              </button>
            )}
            <button
              type="button"
              className="btn"
              disabled={rotatingToken}
              onClick={handleRotateToken}
            >
              {rotatingToken ? "Gerando..." : "Rotacionar Token"}
            </button>
          </div>
        </div>

        <pre style={{ margin: "10px 0" }}>
          {apiToken
            ? showToken
              ? apiToken
              : `${apiToken.slice(0, 12)}••••••••••••••••••••••••••••`
            : "Token ainda não gerado (execute supabase/schema.sql no Supabase)."}
        </pre>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            marginTop: 12,
          }}
        >
          <strong style={{ fontSize: "0.88rem" }}>
            Comando rápido para publicar da sua máquina:
          </strong>
          <button type="button" className="btn" onClick={() => copyText("cli", cliPublishCmd)}>
            {copiedKey === "cli" ? "Copiado!" : "Copiar Comando"}
          </button>
        </div>
        <pre style={{ marginTop: 8, marginBottom: 0 }}>{cliPublishCmd}</pre>
      </div>

      {/* Reports list */}
      <div style={{ marginTop: 28 }}>
        <div className="page-header" style={{ marginBottom: 14 }}>
          <h2 style={{ margin: 0 }}>Meus Relatórios ({filteredReports.length})</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              className="input"
              style={{ width: 220 }}
              type="search"
              placeholder="Filtrar por projeto ou URL..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="input"
              style={{ width: "auto" }}
              value={filterReadiness}
              onChange={(e) =>
                setFilterReadiness(e.target.value as "all" | "green" | "yellow" | "red")
              }
              aria-label="Filtrar por status"
            >
              <option value="all">Todos os status</option>
              <option value="green">Pronto (Verde)</option>
              <option value="yellow">Cautela (Amarelo)</option>
              <option value="red">Bloqueado (Vermelho)</option>
            </select>
          </div>
        </div>

        {loadingReports ? (
          <div className="card">Carregando relatórios...</div>
        ) : filteredReports.length === 0 ? (
          <div className="card">
            <h3 style={{ marginTop: 0 }}>Nenhum relatório encontrado</h3>
            <p className="muted">
              Inicie uma auditoria ao vivo pela URL ou publique um relatório local via CLI usando
              seu token acima. Você também pode explorar o relatório de demonstração.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate("/auditar")}
              >
                Iniciar Auditoria
              </button>
              <button type="button" className="btn" onClick={() => navigate("/r/demo")}>
                Ver Relatório Demo
              </button>
            </div>
          </div>
        ) : (
          <div className="grid">
            {filteredReports.map((item) => {
              const shareUrl = `${window.location.origin}/r/${item.id}`;
              return (
                <div key={item.id} className="card report-card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <span
                      className={`pill ${
                        item.readiness === "red"
                          ? "pill-red"
                          : item.readiness === "yellow"
                            ? "pill-yellow"
                            : "pill-green"
                      }`}
                    >
                      {item.overallScore}/100
                    </span>
                    <span className="pill">{item.isPublic ? "🔗 Link Público" : "🔒 Privado"}</span>
                  </div>

                  <h3 style={{ margin: "12px 0 4px" }}>{item.projectName}</h3>
                  <p className="muted" style={{ margin: "0 0 12px", fontSize: "0.86rem" }}>
                    {item.findingsCount} achado(s) •{" "}
                    {new Date(item.publishedAt).toLocaleString("pt-BR")}
                  </p>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => navigate(`/r/${item.id}`)}
                    >
                      Abrir
                    </button>
                    <button type="button" className="btn" onClick={() => togglePublic(item)}>
                      {item.isPublic ? "Tornar Privado" : "Compartilhar"}
                    </button>
                    {item.isPublic && (
                      <button
                        type="button"
                        className="btn"
                        onClick={() => copyText(`share-${item.id}`, shareUrl)}
                      >
                        {copiedKey === `share-${item.id}` ? "Link Copiado!" : "Copiar Link"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => deleteReport(item)}
                    >
                      Excluir
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
