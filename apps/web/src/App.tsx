import { useCallback, useEffect, useState } from "react";
import { AuditLivePage } from "./components/AuditLivePage";
import { AuthPage } from "./components/AuthPage";
import { DashboardPage } from "./components/DashboardPage";
import { HomePage, HowItWorksPage } from "./components/Pages";
import { ReportView } from "./components/ReportView";
import { AuthProvider, useAuth } from "./contexts/AuthContext";
import { DEMO_REPORT } from "./demoReport";
import { API_BASE_URL, supabase } from "./lib/supabase";
import type { StoredReportPayload } from "./types";

function QuatisAppShell() {
  const { user, accessToken } = useAuth();
  const [route, setRoute] = useState<string>(() => window.location.pathname);
  const [activeReport, setActiveReport] = useState<StoredReportPayload | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);

  const navigate = useCallback((to: string) => {
    window.history.pushState({}, "", to);
    setRoute(to);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(window.location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!route.startsWith("/r/")) return;

    const id = route.slice(3).replace(/\/$/, "");
    setReportError(null);
    if (id === "demo") {
      setActiveReport(DEMO_REPORT);
      setLoadingReport(false);
      return;
    }

    let cancelled = false;
    setActiveReport(null);
    setLoadingReport(true);

    async function loadReport() {
      try {
        if (supabase) {
          const { data, error } = await supabase
            .from("reports")
            .select("id, owner_id, report_json, screenshots_data, published_at")
            .eq("id", id)
            .maybeSingle();

          if (!cancelled && !error && data) {
            setActiveReport({
              id: data.id as string,
              report: data.report_json as StoredReportPayload["report"],
              screenshotsData: (data.screenshots_data as Record<string, string>) ?? {},
              publishedAt: data.published_at as string,
            });
            setLoadingReport(false);
            return;
          }
        }

        const res = await fetch(`${API_BASE_URL}/api/reports/${encodeURIComponent(id)}`, {
          credentials: "include",
          headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
        });
        if (!res.ok) throw new Error("Relatório não encontrado ou privado.");
        const data = (await res.json()) as StoredReportPayload;
        if (!cancelled) {
          setActiveReport(data);
        }
      } catch (err) {
        if (!cancelled) {
          setReportError((err as Error).message || "Relatório não encontrado.");
        }
      } finally {
        if (!cancelled) setLoadingReport(false);
      }
    }

    void loadReport();
    return () => {
      cancelled = true;
    };
  }, [route, accessToken]);

  const knownStaticRoutes = new Set([
    "/",
    "/auditar",
    "/como-funciona",
    "/login",
    "/cadastro",
    "/dashboard",
    "/relatorios",
  ]);
  const isReportRoute = route.startsWith("/r/");
  const isNotFound = !knownStaticRoutes.has(route) && !isReportRoute;

  return (
    <div className="app-layout">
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
            <button
              type="button"
              className={`btn ${route === "/auditar" ? "btn-active" : ""}`}
              onClick={() => navigate("/auditar")}
            >
              Auditar
            </button>
            <button
              type="button"
              className={`btn ${route === "/como-funciona" ? "btn-active" : ""}`}
              onClick={() => navigate("/como-funciona")}
            >
              Como Funciona
            </button>
            <button
              type="button"
              className={`btn ${route === "/r/demo" ? "btn-active" : ""}`}
              onClick={() => navigate("/r/demo")}
            >
              Ver Demo
            </button>
            {user ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate("/dashboard")}
              >
                Meu Painel
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`btn ${route === "/login" ? "btn-active" : ""}`}
                  onClick={() => navigate("/login")}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => navigate("/cadastro")}
                >
                  Criar Conta
                </button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="app-main">
        {route === "/" && <HomePage navigate={navigate} isAuthenticated={Boolean(user)} />}
        {route === "/auditar" && <AuditLivePage navigate={navigate} />}
        {route === "/como-funciona" && <HowItWorksPage />}
        {route === "/login" && <AuthPage navigate={navigate} initialMode="login" />}
        {route === "/cadastro" && <AuthPage navigate={navigate} initialMode="register" />}
        {(route === "/dashboard" || route === "/relatorios") && (
          <DashboardPage navigate={navigate} />
        )}

        {isReportRoute && (
          <>
            {loadingReport && (
              <div className="container section">
                <div className="card">Carregando relatório...</div>
              </div>
            )}
            {reportError && (
              <div className="container section">
                <div className="card">
                  <h2 style={{ marginTop: 0 }}>Relatório indisponível</h2>
                  <p className="muted">{reportError}</p>
                  <button type="button" className="btn btn-primary" onClick={() => navigate("/")}>
                    Voltar para o início
                  </button>
                </div>
              </div>
            )}
            {activeReport && <ReportView payload={activeReport} apiBaseUrl={API_BASE_URL} />}
          </>
        )}

        {isNotFound && (
          <div className="container section">
            <div className="card" style={{ maxWidth: 520, margin: "0 auto" }}>
              <h1 style={{ marginTop: 0 }}>Página não encontrada</h1>
              <p className="muted">O endereço solicitado não existe no portal do Quatis.</p>
              <button type="button" className="btn btn-primary" onClick={() => navigate("/")}>
                Ir para a página inicial
              </button>
            </div>
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>
            Quatis — O Dedo-Duro do Vibe Coding • Open Core (Apache-2.0) • ISO/IEC 25000 & 27000
          </span>
          <span className="muted">Privacidade primeiro • Zero credenciais</span>
        </div>
      </footer>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <QuatisAppShell />
    </AuthProvider>
  );
}
