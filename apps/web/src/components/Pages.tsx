import { API_BASE_URL } from "../lib/supabase";

export interface ReportListItem {
  id: string;
  projectName: string;
  appUrl?: string;
  overallScore: number;
  readiness: "red" | "yellow" | "green";
  findingsCount: number;
  isPublic?: boolean;
  publishedAt: string;
}

export function HomePage({
  navigate,
  isAuthenticated,
}: {
  navigate: (to: string) => void;
  isAuthenticated: boolean;
}) {
  return (
    <div className="container">
      <section className="hero">
        <span className="brand-badge">
          ISO 25000 • ISO 27000 • ISO 40500 • NIST SSDF • OWASP Top 10
        </span>
        <h1>O dedo-duro do Vibe Coding.</h1>
        <p>
          Audite seu aplicativo web de ponta a ponta — do código-fonte e testes até a segurança,
          DevTools e usabilidade mobile — com 5 agentes especializados, sem enviar seu código para
          fora da máquina.
        </p>
        <div className="hero-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate(isAuthenticated ? "/dashboard" : "/cadastro")}
          >
            {isAuthenticated ? "Ir para Meu Painel" : "Criar Conta Gratuita"}
          </button>
          <button type="button" className="btn" onClick={() => navigate("/r/demo")}>
            Explorar Relatório Demo
          </button>
          <button type="button" className="btn" onClick={() => navigate("/como-funciona")}>
            Instalar via MCP / CLI
          </button>
        </div>

        <div className="hero-preview card">
          <div className="hero-preview-header">
            <span className="pill pill-yellow">🟡 LANCE COM CAUTELA</span>
            <span className="muted" style={{ fontSize: "0.85rem" }}>
              Exemplo de veredito Quatis
            </span>
          </div>
          <div className="hero-preview-grid">
            <div>
              <div className="muted" style={{ fontSize: "0.8rem" }}>
                Código & Testes
              </div>
              <strong style={{ fontSize: "1.35rem" }}>78/100</strong>
            </div>
            <div>
              <div className="muted" style={{ fontSize: "0.8rem" }}>
                Segurança & RLS
              </div>
              <strong style={{ fontSize: "1.35rem", color: "var(--red)" }}>42/100</strong>
            </div>
            <div>
              <div className="muted" style={{ fontSize: "0.8rem" }}>
                Perf & DevTools
              </div>
              <strong style={{ fontSize: "1.35rem", color: "var(--yellow)" }}>68/100</strong>
            </div>
            <div>
              <div className="muted" style={{ fontSize: "0.8rem" }}>
                Usabilidade & UX
              </div>
              <strong style={{ fontSize: "1.35rem", color: "var(--green)" }}>86/100</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <h2 style={{ marginBottom: 16 }}>4 Especialistas + 1 Orquestrador</h2>
        <div className="grid">
          <div className="card">
            <h3>1. Código & Testes</h3>
            <p className="muted">
              Dedura ausência de testes, <code>.skip</code>, erros TypeScript, arquivos gigantes e
              uso abusivo de <code>any</code> (ISO/IEC 25010).
            </p>
          </div>
          <div className="card">
            <h3>2. Segurança & BaaS</h3>
            <p className="muted">
              Caça chaves hardcoded, <code>VITE_*</code> sensíveis, <code>.env</code> fora do{" "}
              <code>.gitignore</code>, RLS ausente, XSS, SQLi e headers HTTP (ISO/IEC 27001).
            </p>
          </div>
          <div className="card">
            <h3>3. Performance, Acessibilidade & DevTools</h3>
            <p className="muted">
              Usa Playwright + Chrome DevTools Protocol para pegar erros de console, rotas 404/500,
              cookies inseguros, SEO e acessibilidade WCAG.
            </p>
          </div>
          <div className="card">
            <h3>4. Usabilidade & UX</h3>
            <p className="muted">
              Captura screenshots desktop e mobile, detecta layout quebrado em 390px e avalia contra
              as 10 Heurísticas de Nielsen.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

export function HowItWorksPage() {
  return (
    <div className="container section">
      <h1>Como o Quatis funciona</h1>
      <p className="muted">
        Arquitetura híbrida Open Core: ferramentas determinísticas primeiro, interpretação de 5
        agentes depois — rodando localmente com privacidade total e relatórios publicados com sua
        conta Supabase.
      </p>

      <div className="grid" style={{ marginTop: 20 }}>
        <div className="card">
          <h2>1. Via MCP (Antigravity, Claude, Codex)</h2>
          <p className="muted">
            Rode o servidor MCP local e deixe seu próprio agente executar os 5 especialistas sem
            gastar tokens de API extras:
          </p>
          <pre>{`{
  "mcpServers": {
    "quatis": {
      "command": "npx",
      "args": ["-y", "quatis-mcp"]
    }
  }
}`}</pre>
        </div>

        <div className="card">
          <h2>2. Via CLI (1 comando)</h2>
          <p className="muted">
            Gere o relatório técnico em Markdown localmente e publique apenas o JSON sanitizado +
            screenshots na sua conta do portal:
          </p>
          <pre>{`npx quatis audit \\
  --repo ./meu-app \\
  --url http://localhost:3000 \\
  --publish ${API_BASE_URL} \\
  --token <SEU_TOKEN_DO_PAINEL>`}</pre>
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <h2>Auditoria pós-login com Zero Credenciais</h2>
        <p className="muted">
          O Quatis nunca pede nem salva senhas do app auditado. Use <code>--auth manual</code> para
          abrir um navegador local onde você mesmo faz login (inclusive Google/2FA). Antes de
          publicar qualquer relatório, o <code>ReportSanitizer</code> mascara chaves de API, JWTs,
          cookies e e-mails automaticamente.
        </p>
      </div>
    </div>
  );
}
