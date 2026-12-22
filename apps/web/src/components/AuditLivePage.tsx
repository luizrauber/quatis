import { useEffect, useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { API_BASE_URL, IS_CLOUD_MODE } from "../lib/supabase";

interface AuditStep {
  id: string;
  title: string;
  status: "pending" | "in_progress" | "done" | "skipped" | "failed";
  detail?: string;
  durationMs?: number;
}

interface AuditLivePageProps {
  navigate: (to: string) => void;
}

const DEFAULT_STEPS: AuditStep[] = [
  { id: "code-quality", title: "Avaliando Código, Testes & Code Smells", status: "pending" },
  { id: "security", title: "Avaliando Segurança, Segredos & BaaS", status: "pending" },
  { id: "perf-a11y", title: "Avaliando Performance, Acessibilidade & DevTools", status: "pending" },
  { id: "usability-ux", title: "Avaliando Usabilidade, UX & Screenshots", status: "pending" },
  {
    id: "consolidate",
    title: "Consolidando notas e normas (ISO 25000 / 27000 / 40500 / NIST / OWASP)",
    status: "pending",
  },
];

export function AuditLivePage({ navigate }: AuditLivePageProps) {
  const { user, accessToken, apiToken, loading } = useAuth();
  const [projectName, setProjectName] = useState("meu-projeto");
  const [repoPath, setRepoPath] = useState("");
  const [appUrl, setAppUrl] = useState("");
  const [running, setRunning] = useState(false);
  const [steps, setSteps] = useState<AuditStep[]>(DEFAULT_STEPS);
  const [reportId, setReportId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const esRef = useRef<EventSource | null>(null);

  useEffect(() => {
    return () => {
      esRef.current?.close();
    };
  }, []);

  async function startAudit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setReportId(null);
    setSteps(DEFAULT_STEPS);
    esRef.current?.close();

    if (!IS_CLOUD_MODE && !repoPath.trim() && !appUrl.trim()) {
      setError("Informe pelo menos o caminho local do repositório ou a URL do site.");
      return;
    }
    if (IS_CLOUD_MODE && !appUrl.trim()) {
      setError("Informe a URL pública da aplicação que deseja auditar.");
      return;
    }

    const bearer = accessToken ?? apiToken;
    setRunning(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/audits`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
        },
        body: JSON.stringify({
          projectName: projectName.trim() || "meu-projeto",
          repoPath: IS_CLOUD_MODE ? undefined : repoPath.trim() || undefined,
          appUrl: appUrl.trim() || undefined,
          stackHint: "web",
          authMode: "none",
        }),
      });

      const data = (await res.json()) as {
        jobId?: string;
        streamToken?: string;
        error?: string;
      };
      if (!res.ok || !data.jobId) {
        setError(data.error ?? "Não foi possível iniciar a auditoria.");
        setRunning(false);
        return;
      }

      const streamUrl = data.streamToken
        ? `${API_BASE_URL}/api/audits/${data.jobId}/stream?token=${encodeURIComponent(data.streamToken)}`
        : `${API_BASE_URL}/api/audits/${data.jobId}/stream`;

      const es = new EventSource(streamUrl, {
        withCredentials: !data.streamToken,
      });
      esRef.current = es;

      es.addEventListener("progress", (ev) => {
        const payload = JSON.parse((ev as MessageEvent).data) as { steps: AuditStep[] };
        setSteps(payload.steps);
      });

      es.addEventListener("completed", (ev) => {
        const payload = JSON.parse((ev as MessageEvent).data) as {
          reportId: string;
          steps?: AuditStep[];
        };
        if (payload.steps) setSteps(payload.steps);
        setReportId(payload.reportId);
        setRunning(false);
        es.close();
      });

      es.addEventListener("failed", (ev) => {
        const payload = JSON.parse((ev as MessageEvent).data) as { error?: string };
        setError(payload.error ?? "Falha durante a execução da auditoria.");
        setRunning(false);
        es.close();
      });

      es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) return;
        setError("Conexão ao vivo interrompida com a API do Quatis.");
        setRunning(false);
        es.close();
      };
    } catch {
      setError(`Não foi possível conectar à API do Quatis (${API_BASE_URL}).`);
      setRunning(false);
    }
  }

  if (!loading && !user) {
    return (
      <div className="container section">
        <div className="card" style={{ maxWidth: 580, margin: "0 auto" }}>
          <span className="brand-badge">Acesso Autenticado</span>
          <h1 style={{ margin: "12px 0 8px" }}>Faça login para auditar ao vivo</h1>
          <p className="muted">
            Para iniciar auditorias e salvar relatórios vinculados à sua conta, entre ou crie uma
            conta gratuita no Quatis.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 16 }}>
            <button type="button" className="btn btn-primary" onClick={() => navigate("/login")}>
              Entrar
            </button>
            <button type="button" className="btn" onClick={() => navigate("/cadastro")}>
              Criar Conta Gratuita
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container section">
      <h1>Auditar Projeto ao Vivo</h1>
      <p className="muted">
        {IS_CLOUD_MODE
          ? "Informe a URL pública do seu site para acompanhar os especialistas de segurança web, DevTools, acessibilidade e UX em tempo real. Para auditar código-fonte local sem enviá-lo para a nuvem, use a CLI/MCP no seu painel."
          : "Informe a pasta local e/ou URL rodando para acompanhar cada especialista avaliando seu software em tempo real."}
      </p>

      <div className="grid" style={{ marginTop: 20, alignItems: "start" }}>
        <div className="card">
          <h2>Configurar Alvo</h2>
          <form className="form-stack" onSubmit={startAudit}>
            <label className="field">
              <span>Nome do projeto</span>
              <input
                className="input"
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                required
              />
            </label>

            {!IS_CLOUD_MODE && (
              <label className="field">
                <span>Caminho local do repositório (opcional)</span>
                <input
                  className="input"
                  type="text"
                  placeholder="/caminho/para/meu-projeto"
                  value={repoPath}
                  onChange={(e) => setRepoPath(e.target.value)}
                />
              </label>
            )}

            <label className="field">
              <span>
                {IS_CLOUD_MODE ? "URL pública da aplicação" : "URL da aplicação rodando (opcional)"}
              </span>
              <input
                className="input"
                type="url"
                placeholder={
                  IS_CLOUD_MODE ? "https://meu-app.onrender.com" : "http://localhost:3000"
                }
                value={appUrl}
                onChange={(e) => setAppUrl(e.target.value)}
                required={IS_CLOUD_MODE}
              />
            </label>

            <button type="submit" className="btn btn-primary" disabled={running}>
              {running ? "Auditando..." : "Iniciar Auditoria Quatis"}
            </button>

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}
          </form>
        </div>

        <div className="card">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 14,
            }}
          >
            <h2 style={{ margin: 0 }}>O que está sendo avaliado</h2>
            <span className={`pill ${running ? "pill-yellow" : reportId ? "pill-green" : ""}`}>
              {running ? "Em andamento" : reportId ? "Concluído" : "Pronto"}
            </span>
          </div>

          <div className="checklist-box">
            {steps.map((step) => (
              <div key={step.id} className={`checklist-row status-${step.status}`}>
                <span className="checklist-icon" aria-hidden="true">
                  {step.status === "done" && "✓"}
                  {step.status === "in_progress" && "◌"}
                  {step.status === "pending" && "○"}
                  {step.status === "skipped" && "–"}
                  {step.status === "failed" && "!"}
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: "0.94rem" }}>{step.title}</div>
                  {step.detail && (
                    <div className="muted" style={{ fontSize: "0.82rem" }}>
                      {step.detail}
                      {step.durationMs !== undefined ? ` • ${step.durationMs}ms` : ""}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {reportId && (
            <div style={{ marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate(`/r/${reportId}`)}
              >
                Abrir Relatório Completo
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
