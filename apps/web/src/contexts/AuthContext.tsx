import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { API_BASE_URL, IS_SUPABASE_CONFIGURED, supabase } from "../lib/supabase";

export interface AuthUserState {
  id: string;
  name: string;
  email: string;
}

interface AuthResult {
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface AuthContextValue {
  user: AuthUserState | null;
  apiToken: string | null;
  accessToken: string | null;
  loading: boolean;
  authProvider: "supabase" | "local";
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (name: string, email: string, password: string) => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  regenerateApiToken: () => Promise<{ apiToken?: string; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUserState | null>(null);
  const [apiToken, setApiToken] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSupabaseProfile = useCallback(async (session: Session | null) => {
    if (!supabase || !session?.user) {
      setUser(null);
      setApiToken(null);
      setAccessToken(null);
      return;
    }

    setAccessToken(session.access_token);
    const metaName =
      typeof session.user.user_metadata?.name === "string"
        ? session.user.user_metadata.name
        : (session.user.email?.split("@")[0] ?? "Usuário");

    setUser({
      id: session.user.id,
      name: metaName,
      email: session.user.email ?? "",
    });

    const { data: profile } = await supabase
      .from("profiles")
      .select("name, api_token")
      .eq("id", session.user.id)
      .maybeSingle<{ name: string; api_token: string }>();

    if (profile) {
      setUser({
        id: session.user.id,
        name: profile.name || metaName,
        email: session.user.email ?? "",
      });
      setApiToken(profile.api_token);
    }
  }, []);

  useEffect(() => {
    let active = true;

    if (supabase) {
      supabase.auth
        .getSession()
        .then(({ data }) => (active ? loadSupabaseProfile(data.session) : undefined))
        .finally(() => {
          if (active) setLoading(false);
        });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!active) return;
        void loadSupabaseProfile(session);
      });

      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    // Fallback: local API HttpOnly cookie mode
    fetch(`${API_BASE_URL}/api/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: { user?: { id: string; name: string; email: string }; apiToken?: string } | null,
        ) => {
          if (!active) return;
          if (data?.user) {
            setUser(data.user);
            setApiToken(data.apiToken ?? null);
          }
        },
      )
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadSupabaseProfile]);

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    if (supabase) {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return {
          error:
            error.message === "Invalid login credentials"
              ? "E-mail ou senha incorretos."
              : error.message === "Email not confirmed"
                ? "Confirme seu e-mail antes de entrar (verifique sua caixa de entrada)."
                : error.message,
        };
      }
      return {};
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        user?: AuthUserState;
        apiToken?: string;
      };
      if (!res.ok || !data.user) {
        return { error: data.error ?? "Erro ao entrar." };
      }
      setUser(data.user);
      setApiToken(data.apiToken ?? null);
      return {};
    } catch {
      return { error: `Não foi possível conectar à API (${API_BASE_URL}).` };
    }
  }, []);

  const register = useCallback(
    async (name: string, email: string, password: string): Promise<AuthResult> => {
      if (supabase) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { name },
            emailRedirectTo: `${window.location.origin}/dashboard`,
          },
        });
        if (error) {
          return { error: error.message };
        }
        if (!data.session) {
          return { needsEmailConfirmation: true };
        }
        return {};
      }

      try {
        const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        });
        const data = (await res.json()) as {
          error?: string;
          user?: AuthUserState;
          apiToken?: string;
        };
        if (!res.ok || !data.user) {
          return { error: data.error ?? "Erro ao criar conta." };
        }
        setUser(data.user);
        setApiToken(data.apiToken ?? null);
        return {};
      } catch {
        return { error: `Não foi possível conectar à API (${API_BASE_URL}).` };
      }
    },
    [],
  );

  const resetPassword = useCallback(async (email: string): Promise<AuthResult> => {
    if (!supabase) {
      return { error: "Recuperação de senha por e-mail está disponível com Supabase Auth." };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) return { error: error.message };
    return {};
  }, []);

  const logout = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    } else {
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
    }
    setUser(null);
    setApiToken(null);
    setAccessToken(null);
  }, []);

  const regenerateApiToken = useCallback(async (): Promise<{
    apiToken?: string;
    error?: string;
  }> => {
    if (supabase) {
      const { data, error } = await supabase.rpc("regenerate_api_token");
      if (error || typeof data !== "string") {
        return { error: error?.message ?? "Não foi possível gerar novo token." };
      }
      setApiToken(data);
      return { apiToken: data };
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/token/regenerate`, {
        method: "POST",
        credentials: "include",
      });
      const data = (await res.json()) as { apiToken?: string; error?: string };
      if (!res.ok || !data.apiToken) {
        return { error: data.error ?? "Erro ao gerar token." };
      }
      setApiToken(data.apiToken);
      return { apiToken: data.apiToken };
    } catch {
      return { error: "Falha de conexão com a API." };
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        apiToken,
        accessToken,
        loading,
        authProvider: IS_SUPABASE_CONFIGURED ? "supabase" : "local",
        login,
        register,
        resetPassword,
        logout,
        regenerateApiToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
