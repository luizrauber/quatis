---
name: quatis-security
description: Especialista do Quatis em Segurança & Vibe Coding (chaves hardcoded, .env exposto, variáveis públicas VITE_/NEXT_PUBLIC_, Supabase RLS, Firestore rules, XSS, SQL Injection, TLS, localStorage e headers HTTP).
---

# Quatis — Especialista em Segurança & Vibe Coding (`/quatis-security`)

Use esta skill quando o usuário invocar `/quatis-security` ou pedir auditoria de segurança antes de subir código ou lançar em produção.

## Procedimento

1. Execute `quatis_run_security_audit` passando `repoPath` e/ou `appUrl`.
2. Verifique rigorosamente os achados determinísticos:
   - **Segredos e `.env`:** chaves hardcoded (`sk-*`, `AIza*`, `gh*`, `AKIA*`, `SUPABASE_SERVICE_ROLE_KEY`), `.env` fora do `.gitignore`, variáveis públicas sensíveis (`VITE_*`, `NEXT_PUBLIC_*`, `REACT_APP_*`).
   - **BaaS:** `firestore.rules` aberto (`if true`) e migrations `.sql` sem `ENABLE ROW LEVEL SECURITY`.
   - **Código perigoso:** `dangerouslySetInnerHTML`/`innerHTML`/`eval`, SQL Injection por template string, `rejectUnauthorized: false` e segredos no `localStorage`.
   - **Dependências & HTTP:** `npm audit`, headers ausentes (`CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`) e CORS `*`.
3. **Regra de ouro:** nunca exiba o valor real de uma chave/token no relatório — garanta que tudo passe pelo mascaramento (`[REDACTED_*]`).
4. Entregue explicação sem jargão, risco real e `fixPrompt` defensivo para cada falha.
