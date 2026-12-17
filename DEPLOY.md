# Deploy do Quatis no Supabase + Render

Este guia coloca o portal do **Quatis** no ar com **login via Supabase Auth**, banco **PostgreSQL com RLS** e hospedagem no **Render** (`render.yaml`).

---

## 1. Configurar o Supabase

1. Crie um projeto no [Supabase](https://supabase.com/dashboard).
2. No menu lateral, abra **SQL Editor** → **New query**.
3. Cole todo o conteúdo de [`supabase/schema.sql`](./supabase/schema.sql) e clique em **Run**.
   - Isso cria as tabelas `public.profiles` e `public.reports`, o trigger que gera automaticamente o token `quatis_...` no cadastro, a função `regenerate_api_token()` e todas as políticas de **Row Level Security (RLS)**.
4. Em **Project Settings → API**, copie:
   - `Project URL` (`SUPABASE_URL` / `VITE_SUPABASE_URL`)
   - `anon` / `publishable` key (`VITE_SUPABASE_ANON_KEY`)
   - `service_role` key (`SUPABASE_SERVICE_ROLE_KEY` — **exclusiva da API no Render, nunca use em `VITE_*`**)
5. Em **Authentication → URL Configuration**:
   - **Site URL**: `https://quatis-web.onrender.com` (ou seu domínio customizado)
   - **Redirect URLs**: adicione `https://quatis-web.onrender.com/**` e `http://localhost:5173/**`

---

## 2. Subir no Render (Blueprint automático)

1. Faça push deste repositório para o GitHub.
2. No [Render Dashboard](https://dashboard.render.com), clique em **New → Blueprint** e selecione o repositório.
3. O Render vai detectar automaticamente o arquivo [`render.yaml`](./render.yaml) e criar os 2 serviços:
   - **`quatis-api`** (Web Service Node.js)
   - **`quatis-web`** (Static Site Vite/React com rewrite SPA e headers de segurança)
4. Preencha as variáveis de ambiente solicitadas:

### Variáveis do `quatis-api`
| Variável | Valor |
|---|---|
| `QUATIS_WEB_ORIGIN` | `https://quatis-web.onrender.com` (URL do Static Site criado) |
| `SUPABASE_URL` | `https://SEU-PROJETO.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Sua chave `service_role` do Supabase |

### Variáveis do `quatis-web`
| Variável | Valor |
|---|---|
| `VITE_QUATIS_API_URL` | `https://quatis-api.onrender.com` (URL do Web Service criado) |
| `VITE_SUPABASE_URL` | `https://SEU-PROJETO.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Sua chave `anon` / `publishable` do Supabase |

> **Dica:** Na primeira criação, se ainda não souber as URLs finais do Render, conclua o Blueprint e depois atualize `QUATIS_WEB_ORIGIN` na API e `VITE_QUATIS_API_URL` no site, disparando um redeploy do `quatis-web`.

---

## 3. Testar localmente com Supabase

Crie `apps/web/.env.local` (ignorado pelo Git) com:

```bash
VITE_QUATIS_API_URL=http://localhost:4321
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=sua-anon-key-publica
```

E suba o portal:

```bash
npm run dev -w @quatis/web
```
