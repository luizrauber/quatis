import { useEffect, useState } from "react";
import { AuditLivePage } from "./components/AuditLivePage";
import {
  HomePage,
  HowItWorksPage,
  ReportsListPage,
  type ReportListItem,
} from "./components/Pages";
import { ReportView } from "./components/ReportView";
import { DEMO_REPORT } from "./demoReport";
import type { StoredReportPayload } from "./types";

const API_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_QUATIS_API_URL ??
  "http://localhost:4321";

export function App() {
  const [route, setRoute] = useState<string>(() => window.location.pathname);
  const [reports, setReports] = useState<ReportListItem[]>([]);
  const [activeReport, setActiveReport] = useState<StoredReportPayload | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  const [authMode, setAuthMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [apiToken, setApiToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}/api/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { user?: { email: string }; apiToken?: string } | null) => {
        if (data?.user?.email) {
          setUserEmail(data.user.email);
          setApiToken(data.apiToken ?? null);
        }
      })
      .catch(() => {});
  }, []);

  function navigate(to: string) {
    window.history.pushState({}, "", to);
    setRoute(to);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (route === "/relatorios") {
      fetch(`${API_BASE}/api/reports`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : { reports: [] }))
        .then((data: { reports?: ReportListItem[] }) => setReports(data.reports ?? []))
        .catch(() => setReports([]));
    }

    if (route.startsWith("/r/")) {
      const id = route.slice(3);
      setReportError(null);
      if (id === "demo") {
        setActiveReport(DEMO_REPORT);
        return;
      }
      setActiveReport(null);
      fetch(`${API_BASE}/api/reports/${id}`)
        .then((r) => {
          if (!r.ok) throw new Error("Relatório não encontrado");
          return r.json();
        })
        .then((data: StoredReportPayload) => setActiveReport(data))
        .catch((err: Error) => setReportError(err.message));
    }
  }, [route, apiToken]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthMessage(null);
    const endpoint = authMode === "register" ? "/api/auth/register" : "/api/auth/login";
    const body = authMode === "register" ? { name, email, password } : { email, password };
    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as {
        error?: string;
        apiToken?: string;
        user?: { email: string };
      };
      if (!res.ok || !data.apiToken) {
        setAuthMessage(data.error ?? "Erro na autenticação");
        return;
      }
      setApiToken(data.apiToken);
      setUserEmail(data.user?.email ?? email);
      setAuthMessage("Conectado via sessão HttpOnly! Use o token abaixo apenas na CLI/MCP.");
    } catch {
      setAuthMessage("Não foi possível conectar à API local (porta 4321).");
    }
  }

  async function logout() {
    await fetch(`${API_BASE}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
    setApiToken(null);
    setUserEmail(null);
  }

  return (
    <div>
      <header className="nav">
        <div className="nav-inner">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
          >
            <span>🕵️ Quatis</span>
            <span className="brand-badge">Open Core</span>
          </a>
          <nav className="nav-links" aria-label="Navegação principal">
            <button type="button" className="btn" onClick={() => navigate("/auditar")}>
              Auditar Agora
            </button>
            <button type="button" className="btn" onClick={() => navigate("/como-funciona")}>
              Como Funciona
            </button>
            <button type="button" className="btn" onClick={() => navigate("/relatorios")}>
              Relatórios
            </button>
            <button type="button" className="btn" onClick={() => navigate("/r/demo")}>
              Ver Demo
            </button>
            <button type="button" className="btn btn-primary" onClick={() => navigate("/login")}>
              {userEmail ? "Minha Conta" : "Entrar"}
            </button>
          </nav>
        </div>
      </header>

      <main>
        {route === "/" && <HomePage navigate={navigate} />}
        {route === "/auditar" && (
          <AuditLivePage apiBaseUrl={API_BASE} apiToken={apiToken} navigate={navigate} />
        )}
        {route === "/como-funciona" && <HowItWorksPage />}
        {route === "/relatorios" && <ReportsListPage reports={reports} navigate={navigate} />}

        {route === "/login" && (
          <div className="container section">
            <h1>{userEmail ? "Sua Conta Quatis" : "Entrar ou Criar Conta"}</h1>
            {userEmail && apiToken ? (
              <div className="card" style={{ maxWidth: 620 }}>
                <p>
                  Conectado como <strong>{userEmail}</strong>
                </p>
                <p className="muted">
                  Use este token no MCP ou CLI (<code>--token</code>) para vincular seus relatórios
                  publicados à sua conta:
                </p>
                <pre>{apiToken}</pre>
                <button type="button" className="btn" onClick={logout}>
                  Sair
                </button>
              </div>
            ) : (
              <div className="card" style={{ maxWidth: 500 }}>
                <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
                  <button
                    type="button"
                    className={`btn ${authMode === "register" ? "btn-primary" : ""}`}
                    onClick={() => setAuthMode("register")}
                  >
                    Criar Conta
                  </button>
                  <button
                    type="button"
                    className={`btn ${authMode === "login" ? "btn-primary" : ""}`}
                    onClick={() => setAuthMode("login")}
                  >
                    Já tenho conta
                  </button>
                </div>

                <form className="form-stack" onSubmit={handleAuthSubmit}>
                  {authMode === "register" && (
                    <input
                      className="input"
                      type="text"
                      placeholder="Seu nome"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  )}
                  <input
                    className="input"
                    type="email"
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                  <input
                    className="input"
                    type="password"
                    placeholder="Senha (mín. 6 caracteres)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button type="submit" className="btn btn-primary">
                    {authMode === "register" ? "Criar conta e gerar token" : "Entrar"}
                  </button>
                  {authMessage && <p className="muted">{authMessage}</p>}
                </form>
              </div>
            )}
          </div>
        )}

        {route.startsWith("/r/") && (
          <>
            {reportError && (
              <div className="container section">
                <div className="card">Erro: {reportError}</div>
              </div>
            )}
            {activeReport && <ReportView payload={activeReport} apiBaseUrl={API_BASE} />}
          </>
        )}
      </main>

      <footer className="footer">
        <div className="container">
          Quatis — O Dedo-Duro do Vibe Coding • Open Core (MIT/Apache) • ISO/IEC 25000 & 27000
        </div>
      </footer>
    </div>
  );
}
