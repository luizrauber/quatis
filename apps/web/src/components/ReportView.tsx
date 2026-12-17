import { useState } from "react";
import type { Finding, StoredReportPayload } from "../types";

interface ReportViewProps {
  payload: StoredReportPayload;
  apiBaseUrl: string;
}

const PILLAR_LABELS = {
  "code-quality": "Código, Testes & Manutenibilidade",
  security: "Segurança & Vibe Coding",
  "perf-a11y": "Performance, Acessibilidade & DevTools",
  "usability-ux": "Usabilidade & UX",
} as const;

const READINESS_META = {
  red: { label: "🔴 NÃO LANCE AINDA", cls: "pill-red" },
  yellow: { label: "🟡 LANCE COM CAUTELA", cls: "pill-yellow" },
  green: { label: "🟢 PRONTO PARA LANÇAR", cls: "pill-green" },
} as const;

const STATUS_BADGE = {
  pass: { text: "✅ Conforme", cls: "pill-green" },
  warning: { text: "⚠️ Atenção", cls: "pill-yellow" },
  fail: { text: "❌ Não conforme", cls: "pill-red" },
  "not-evaluated": { text: "➖ Não avaliado", cls: "" },
} as const;

export function ReportView({ payload, apiBaseUrl }: ReportViewProps) {
  const { report, screenshotsData } = payload;
  const [mode, setMode] = useState<"plain" | "technical">("plain");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const readiness = READINESS_META[report.readiness];
  const allFindings: Finding[] = report.agentReports.flatMap((a) => a.findings);
  const allScreenshots = report.agentReports.flatMap((a) => a.screenshots);

  function copyPrompt(finding: Finding) {
    navigator.clipboard?.writeText(finding.fixPrompt).catch(() => {});
    setCopiedId(finding.id);
    setTimeout(() => setCopiedId(null), 2000);
  }

  return (
    <div className="container section">
      <div className="card" style={{ marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span className={`pill ${readiness.cls}`}>{readiness.label}</span>
              <span className="pill">
                {report.enrichedByAI ? "✨ Enriquecido por IA" : "⚙️ Análise Determinística"}
              </span>
            </div>
            <h1 style={{ margin: "10px 0 4px", fontSize: "1.9rem" }}>
              {report.target.projectName}
            </h1>
            <p className="muted" style={{ margin: 0 }}>
              {report.target.appUrl ?? "Auditoria local (caminhos omitidos no portal)"} •{" "}
              {new Date(report.createdAt).toLocaleString("pt-BR")}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: "2.4rem", fontWeight: 800, lineHeight: 1 }}>
              {report.overallScore}
              <span className="muted" style={{ fontSize: "1rem" }}>
                /100
              </span>
            </div>
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn ${mode === "plain" ? "btn-primary" : ""}`}
                onClick={() => setMode("plain")}
              >
                Modo Sem Jargão
              </button>
              <button
                type="button"
                className={`btn ${mode === "technical" ? "btn-primary" : ""}`}
                onClick={() => setMode("technical")}
              >
                Modo Técnico
              </button>
              {payload.id !== "demo" && (
                <a
                  className="btn"
                  href={`${apiBaseUrl}/api/reports/${payload.id}/markdown`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Baixar Markdown
                </a>
              )}
            </div>
          </div>
        </div>

        <p style={{ marginTop: 16, fontSize: "1.02rem" }}>
          {mode === "plain" ? report.plainLanguageSummary : report.executiveSummary}
        </p>
      </div>

      {/* Pilares */}
      <div className="grid" style={{ marginBottom: 24 }}>
        {report.agentReports.map((agent) => (
          <div key={agent.agentId} className="card">
            <div className="muted" style={{ fontSize: "0.82rem", textTransform: "uppercase" }}>
              {PILLAR_LABELS[agent.pillar]}
            </div>
            <div style={{ fontSize: "1.8rem", fontWeight: 800, margin: "4px 0" }}>
              {agent.score}/100
            </div>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
              {agent.summary}
            </p>
          </div>
        ))}
      </div>

      {/* Achados + Prompt de Correção */}
      <div className="section" style={{ paddingTop: 0 }}>
        <h2>O que o Quatis dedurado encontrou ({allFindings.length})</h2>
        {allFindings.length === 0 ? (
          <div className="card">Nenhum achado crítico ou técnico registrado nesta auditoria.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {allFindings.map((f) => (
              <div key={f.id} className="card">
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong style={{ fontSize: "1.05rem" }}>{f.title}</strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span
                      className={`pill ${
                        f.severity === "critical" || f.severity === "high"
                          ? "pill-red"
                          : f.severity === "medium"
                            ? "pill-yellow"
                            : "pill-green"
                      }`}
                    >
                      {f.severity}
                    </span>
                    <span className="pill">{f.tool}</span>
                  </div>
                </div>

                {mode === "plain" ? (
                  <>
                    <p style={{ margin: "6px 0" }}>{f.plainLanguage}</p>
                    <p className="muted" style={{ margin: "6px 0", fontSize: "0.92rem" }}>
                      <strong>Risco real:</strong> {f.realWorldRisk}
                    </p>
                  </>
                ) : (
                  <>
                    <p style={{ margin: "6px 0" }}>{f.technicalDescription}</p>
                    <pre>{f.technicalEvidence}</pre>
                    {(f.iso25010.length > 0 ||
                      f.iso27001.length > 0 ||
                      (f.iso40500?.length ?? 0) > 0 ||
                      (f.nistSsdf?.length ?? 0) > 0 ||
                      (f.owaspTop10?.length ?? 0) > 0) && (
                      <p className="muted" style={{ fontSize: "0.85rem" }}>
                        <strong>Normas:</strong>{" "}
                        {[
                          ...f.iso25010.map((c) => `ISO 25010:${c}`),
                          ...f.iso27001.map((c) => `ISO 27001:${c}`),
                          ...(f.iso40500 ?? []).map((c) => `ISO 40500:${c}`),
                          ...(f.nistSsdf ?? []).map((c) => `NIST SSDF:${c}`),
                          ...(f.owaspTop10 ?? []).map((c) => `OWASP:${c}`),
                        ].join(" • ")}
                      </p>
                    )}
                  </>
                )}

                <div style={{ marginTop: 12 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <strong style={{ fontSize: "0.88rem" }}>
                      Prompt de Correção (faça commit antes de aplicar):
                    </strong>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => copyPrompt(f)}
                    >
                      {copiedId === f.id ? "Copiado!" : "Copiar Prompt"}
                    </button>
                  </div>
                  <pre style={{ margin: 0 }}>{f.fixPrompt}</pre>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Avaliação de Testes */}
      {report.testEvaluation && (
        <div className="card" style={{ marginBottom: 24 }}>
          <h2>Avaliação de Testes Automatizados</h2>
          <div className="grid">
            <div>
              <div className="muted">Possui testes</div>
              <strong>{report.testEvaluation.hasTests ? "Sim" : "Não"}</strong>
            </div>
            <div>
              <div className="muted">Frameworks</div>
              <strong>
                {report.testEvaluation.frameworksDetected.join(", ") || "Nenhum"}
              </strong>
            </div>
            <div>
              <div className="muted">Arquivos teste / fonte</div>
              <strong>
                {report.testEvaluation.testFilesCount} / {report.testEvaluation.sourceFilesCount}
              </strong>
            </div>
            <div>
              <div className="muted">Testes .skip / E2E</div>
              <strong>
                {report.testEvaluation.skippedTestsCount} pulados • E2E:{" "}
                {report.testEvaluation.hasE2eTests ? "Sim" : "Não"}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Matrizes ISO 25000 e ISO 27000 */}
      {report.isoCompliance && (
        <div className="grid" style={{ marginBottom: 24 }}>
          <div className="card">
            <h2>ISO/IEC 25000 (ISO/IEC 25010)</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Característica</th>
                    <th>Status</th>
                    <th>Achados</th>
                  </tr>
                </thead>
                <tbody>
                  {report.isoCompliance.iso25000.map((row) => (
                    <tr key={row.code}>
                      <td>{row.label}</td>
                      <td>
                        <span className={`pill ${STATUS_BADGE[row.status].cls}`}>
                          {STATUS_BADGE[row.status].text}
                        </span>
                      </td>
                      <td>{row.findingsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <h2>ISO/IEC 27000 (ISO/IEC 27001/27002)</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Controle</th>
                    <th>Status</th>
                    <th>Achados</th>
                  </tr>
                </thead>
                <tbody>
                  {report.isoCompliance.iso27000.map((row) => (
                    <tr key={row.code}>
                      <td>
                        <code>{row.code}</code> — {row.label}
                      </td>
                      <td>
                        <span className={`pill ${STATUS_BADGE[row.status].cls}`}>
                          {STATUS_BADGE[row.status].text}
                        </span>
                      </td>
                      <td>{row.findingsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {report.isoCompliance.iso40500 && report.isoCompliance.iso40500.length > 0 && (
            <div className="card">
              <h2>ISO/IEC 40500 (WCAG)</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Critério</th>
                      <th>Status</th>
                      <th>Achados</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.isoCompliance.iso40500.map((row) => (
                      <tr key={row.code}>
                        <td>
                          <code>{row.code}</code> — {row.label}
                        </td>
                        <td>
                          <span className={`pill ${STATUS_BADGE[row.status].cls}`}>
                            {STATUS_BADGE[row.status].text}
                          </span>
                        </td>
                        <td>{row.findingsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {report.isoCompliance.nistSsdf && report.isoCompliance.nistSsdf.length > 0 && (
            <div className="card">
              <h2>NIST SSDF (SP 800-218)</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Prática</th>
                      <th>Status</th>
                      <th>Achados</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.isoCompliance.nistSsdf.map((row) => (
                      <tr key={row.code}>
                        <td>
                          <code>{row.code}</code> — {row.label}
                        </td>
                        <td>
                          <span className={`pill ${STATUS_BADGE[row.status].cls}`}>
                            {STATUS_BADGE[row.status].text}
                          </span>
                        </td>
                        <td>{row.findingsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {report.isoCompliance.owaspTop10 && report.isoCompliance.owaspTop10.length > 0 && (
            <div className="card">
              <h2>OWASP Top 10</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Categoria</th>
                      <th>Status</th>
                      <th>Achados</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.isoCompliance.owaspTop10.map((row) => (
                      <tr key={row.code}>
                        <td>
                          <code>{row.code}</code> — {row.label}
                        </td>
                        <td>
                          <span className={`pill ${STATUS_BADGE[row.status].cls}`}>
                            {STATUS_BADGE[row.status].text}
                          </span>
                        </td>
                        <td>{row.findingsCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Screenshots */}
      {allScreenshots.length > 0 && (
        <div className="card">
          <h2>Screenshots Capturados (Desktop & Mobile)</h2>
          <div className="grid">
            {allScreenshots.map((shot) => {
              const src = screenshotsData[shot.id];
              return (
                <div key={shot.id}>
                  <p style={{ marginTop: 0, fontWeight: 600 }}>{shot.label}</p>
                  {src ? (
                    <img
                      className="screenshot-img"
                      src={src}
                      alt={`Captura de tela ${shot.label} de ${report.target.projectName}`}
                    />
                  ) : (
                    <p className="muted">Arquivo local: {shot.filePath}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
