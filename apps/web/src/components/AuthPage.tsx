import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";

interface AuthPageProps {
  navigate: (to: string) => void;
  initialMode?: "login" | "register";
}

export function AuthPage({ navigate, initialMode = "login" }: AuthPageProps) {
  const { user, loading, authProvider, login, register, resetPassword } = useAuth();
  const [mode, setMode] = useState<"login" | "register" | "reset">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user) {
      navigate("/dashboard");
    }
  }, [loading, user, navigate]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (mode === "register" && password.length < 8) {
      setError("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "login") {
        const res = await login(email.trim(), password);
        if (res.error) {
          setError(res.error);
        } else {
          navigate("/dashboard");
        }
      } else if (mode === "register") {
        const res = await register(name.trim(), email.trim(), password);
        if (res.error) {
          setError(res.error);
        } else if (res.needsEmailConfirmation) {
          setSuccess(
            "Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme para entrar no painel.",
          );
        } else {
          navigate("/dashboard");
        }
      } else {
        const res = await resetPassword(email.trim());
        if (res.error) {
          setError(res.error);
        } else {
          setSuccess(
            "Se o e-mail estiver cadastrado, enviamos instruções de recuperação de senha.",
          );
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="container section">
      <div className="auth-shell">
        <div className="auth-intro">
          <span className="brand-badge">
            {authProvider === "supabase" ? "Autenticação via Supabase" : "Modo API Local"}
          </span>
          <h1 style={{ margin: "14px 0 12px", fontSize: "clamp(1.8rem, 3.6vw, 2.5rem)" }}>
            {mode === "register"
              ? "Crie sua conta no Quatis"
              : mode === "reset"
                ? "Recupere seu acesso"
                : "Bem-vindo de volta"}
          </h1>
          <p className="muted" style={{ marginBottom: 20 }}>
            Centralize seus relatórios de auditoria, compartilhe links sanitizados com seu time e
            gere seu token pessoal para publicar direto da CLI ou MCP.
          </p>

          <ul className="feature-list">
            <li>
              <strong>Zero código enviado:</strong> seus arquivos locais nunca saem da máquina; o
              portal guarda apenas o diagnóstico sanitizado.
            </li>
            <li>
              <strong>RLS ativo no Supabase:</strong> seus relatórios privados só são visíveis por
              você até marcar como link compartilhável.
            </li>
            <li>
              <strong>Token CLI / MCP:</strong> rode <code>npx quatis audit --publish</code> e
              acompanhe o histórico de evolução da nota.
            </li>
          </ul>
        </div>

        <div className="card auth-card">
          <div className="tab-group" role="tablist" aria-label="Modo de autenticação">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "login"}
              className={`tab-btn ${mode === "login" ? "active" : ""}`}
              onClick={() => {
                setMode("login");
                setError(null);
                setSuccess(null);
              }}
            >
              Entrar
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "register"}
              className={`tab-btn ${mode === "register" ? "active" : ""}`}
              onClick={() => {
                setMode("register");
                setError(null);
                setSuccess(null);
              }}
            >
              Criar Conta
            </button>
          </div>

          <form className="form-stack" style={{ maxWidth: "100%" }} onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="field">
                <span>Nome</span>
                <input
                  className="input"
                  type="text"
                  autoComplete="name"
                  placeholder="Seu nome"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </label>
            )}

            <label className="field">
              <span>E-mail</span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                placeholder="voce@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>

            {mode !== "reset" && (
              <label className="field">
                <span>Senha</span>
                <input
                  className="input"
                  type="password"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  placeholder={mode === "register" ? "Mínimo de 8 caracteres" : "Sua senha"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={mode === "register" ? 8 : 1}
                />
              </label>
            )}

            {error && (
              <div className="alert alert-error" role="alert">
                {error}
              </div>
            )}

            {success && (
              <div className="alert alert-success" role="status">
                {success}
              </div>
            )}

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting
                ? "Processando..."
                : mode === "register"
                  ? "Criar conta gratuita"
                  : mode === "reset"
                    ? "Enviar link de recuperação"
                    : "Entrar no Painel"}
            </button>

            <div className="auth-links">
              {mode === "login" && authProvider === "supabase" && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setMode("reset");
                    setError(null);
                    setSuccess(null);
                  }}
                >
                  Esqueci minha senha
                </button>
              )}
              {mode === "reset" && (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setMode("login");
                    setError(null);
                    setSuccess(null);
                  }}
                >
                  Voltar para o login
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
