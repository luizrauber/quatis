export interface ReportListItem {
  id: string;
  projectName: string;
  appUrl?: string;
  overallScore: number;
  readiness: "red" | "yellow" | "green";
  findingsCount: number;
  publishedAt: string;
}

export function HomePage({ navigate }: { navigate: (to: string) => void }) {
  return (
    <div className="container">
      <section className="hero">
        <span className="brand-badge">ISO 25000 • ISO 27000 • ISO 40500 • NIST SSDF • OWASP Top 10</span>
        <h1>O dedo-duro do Vibe Coding.</h1>
        <p>
          Audite seu aplicativo web de ponta a ponta — do código-fonte e testes até a segurança,
          DevTools e usabilidade mobile — com 5 agentes especializados, sem enviar seu código para
          fora da máquina.
        </p>
        <div className="hero-actions">
          <button type="button" className="btn btn-primary" onClick={() => navigate("/r/demo")}>
            Explorar Relatório Demo
          </button>
          <button type="button" className="btn" onClick={() => navigate("/como-funciona")}>
            Instalar via MCP / CLI
          </button>
        </div>
      </section>

      <section className="section">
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
        agentes depois — rodando localmente com privacidade total.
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
            screenshots neste portal:
          </p>
          <pre>{`npx quatis audit \\
  --repo ./meu-app \\
  --url http://localhost:3000 \\
  --publish http://localhost:4321`}</pre>
        </div>
      </div>

      <div className="card" style={{ marginTop: 20 }}>
        <h2>Auditoria pós-login com Zero Credenciais</h2>
        <p className="muted">
          O Quatis nunca pede nem salva senhas. Use <code>--auth manual</code> para abrir um
          navegador local onde você mesmo faz login (inclusive Google/2FA). Antes de publicar
          qualquer relatório, o <code>ReportSanitizer</code> mascara chaves de API, JWTs, cookies e
          e-mails automaticamente.
        </p>
      </div>
    </div>
  );
}

export function ReportsListPage({
  reports,
  navigate,
}: {
  reports: ReportListItem[];
  navigate: (to: string) => void;
}) {
  return (
    <div className="container section">
      <h1>Relatórios Publicados</h1>
      <div className="grid" style={{ marginTop: 16 }}>
        <div className="card">
          <span className="pill pill-red">DEMO</span>
          <h2 style={{ margin: "10px 0 6px" }}>loja-vibe-demo</h2>
          <p className="muted">Nota 54/100 • Relatório interativo de exemplo</p>
          <button type="button" className="btn btn-primary" onClick={() => navigate("/r/demo")}>
            Abrir Demo
          </button>
        </div>

        {reports.map((item) => (
          <div key={item.id} className="card">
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
            <h2 style={{ margin: "10px 0 6px" }}>{item.projectName}</h2>
            <p className="muted">
              {item.findingsCount} achado(s) • {new Date(item.publishedAt).toLocaleString("pt-BR")}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(`/r/${item.id}`)}
            >
              Ver Relatório Completo
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
