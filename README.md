# Quatis

> **Vibe Coding para verificar problemas em Vibe Coding.**  
> Auditoria de qualidade de software **do código-fonte à usabilidade**, combinando **ferramentas determinísticas primeiro** e **interpretação pelos agentes do harness depois**.

---

## Visão Geral & Arquitetura

O **Quatis** audita projetos web de ponta a ponta — da saúde do código, versões de dependências e testes até segurança de *vibe coding*, Chrome DevTools (CDP), acessibilidade e usabilidade mobile — gerando:

1. **Relatório Técnico em Markdown (100% offline):** inclui evidências completas, caminhos locais, matrizes de conformidade e tabela de ferramentas executadas.
2. **Portal Web (`apps/web` + `apps/api`):** exibe o relatório em **Modo Sem Jargão** e **Modo Técnico**, com semáforo **"Posso lançar?"** (🔴/🟡/🟢), **Prompts de Correção** cirúrgicos copiáveis, checklist ao vivo (SSE) e screenshots — **sem nunca enviar código-fonte nem caminhos locais**.

```mermaid
flowchart TD
    subgraph Entradas
        HARNESS["Antigravity / Claude Code / Codex (/quatis*)"]
        CLI["CLI Local (quatis audit / --fast / --gate / init --hooks)"]
        CI["GitHub Actions (.github/workflows/quatis-gate.yml)"]
        WEB["Portal Web (apps/web)"]
    end

    HARNESS -->|"MCP stdio"| MCP["@quatis/mcp"]
    CLI --> RUN
    CI -->|"Quality Gate (exit 0/1)"| CLI
    MCP --> RUN["@quatis/runners-web (4 Runners + Login Manual Assistido)"]

    RUN --> CORE["@quatis/core (Zod, Sanitizador, Score, 5 Normas, Markdown)"]
    CORE -->|"100% Offline (com caminhos locais)"| MD["Relatório Técnico (.md)"]
    CORE -->|"stripLocalPathsForWeb (ZERO caminhos locais)"| API["@quatis/api (Fastify + Cookie HttpOnly + SSE)"]
    WEB <-->|"REST + SSE (credentials: include)"| API
```

---

## Estrutura do Monorepo (`npm workspaces`)

| Workspace | Pacote | Responsabilidade |
| :--- | :--- | :--- |
| `packages/core` | `@quatis/core` | Contratos Zod (`AuditTarget`, `Finding`, `AgentReport`, `AuditReport`, `DependencyVersionInfo`, `ToolExecutionCheck`), `ReportSanitizer`, `stripLocalPathsForWeb`, cálculo de nota/semáforo, motor de conformidade (5 normas) e exportador Markdown. |
| `packages/runners-web` | `@quatis/runners-web` | 4 runners determinísticos (`CodeQualityRunner`, `SecurityRunner`, `PerfDevToolsRunner`, `UxRunner`), `captureManualAssistedSession`, `readSafeScreenshotBase64` e consolidador com progresso ao vivo (`onProgress`). |
| `packages/providers` | `@quatis/providers` | Camada de LLM desacoplada (`GeminiProvider` e `OllamaProvider` com `capabilities`) pronta para enriquecimento fora do harness. |
| `apps/mcp` | `@quatis/mcp` | Servidor MCP (`stdio`) expondo 7 ferramentas (`quatis_run_*`, `quatis_export_markdown`, `quatis_publish_report`) + CLI (`quatis init` e `quatis audit`). |
| `apps/api` | `@quatis/api` | API Fastify em `127.0.0.1` (padrão), autenticação `scrypt` + `timingSafeEqual` + rate limit + cookie `HttpOnly; SameSite=Lax` (7 dias), `POST /api/audits` + SSE stream e isolamento de relatórios por usuário. |
| `apps/web` | `@quatis/web` | Site institucional + Portal de Relatórios (`/`, `/auditar`, `/como-funciona`, `/login`, `/relatorios`, `/r/:id`, `/r/demo`). |

---

## 6 Skills Modulares (`.agents/skills/`)

Cada especialista possui contexto enxuto e pode ser invocado individualmente ou pelo orquestrador:

| Comando | Papel | Foco |
| :--- | :--- | :--- |
| `/quatis` | **Orquestrador** | Pré-checagem de versões, checklist ao vivo de 6 etapas, coordenação dos especialistas e entrega consolidada. |
| `/quatis-code` | **Código, Versões & Testes** | Versão instalada × mais recente (trava na documentação instalada), Guardrails de Ambiente, testes (`.skip`, cobertura, E2E) e 6 Code Smells de IA. |
| `/quatis-security` | **Segurança & Vibe Coding** | Chaves hardcoded, `gitleaks`, `.env*`, `VITE_*`/`NEXT_PUBLIC_*`, Supabase RLS, Firestore `if true`, XSS/`eval`, SQLi multilinha, TLS, `localStorage`, `npm audit`, headers HTTP e CORS. |
| `/quatis-perf` | **Performance, Acessibilidade & DevTools** | Playwright + CDP (`console.error`, `4xx/5xx`, cookies sem `HttpOnly`/`Secure`), links 404, tempo de carga, SEO e acessibilidade WCAG. |
| `/quatis-ux` | **Usabilidade & UX** | Screenshots desktop (`1440x900`) e mobile (`390x844`), overflow horizontal em 390px, hierarquia `<h1>`, 10 Heurísticas de Nielsen e Login Manual Assistido. |
| `/quatis-compliance` | **Conformidade Orientativa** | Classificação baseada em evidências (`pass` / `warning` / `fail` / `not-evaluated`) para as 5 normas internacionais com disclaimer obrigatório. |

---

## O que o Quatis Verifica

- **Pré-checagem de Versões & Documentação:** compara as dependências principais do `package.json` contra o registry npm (com fallback offline) e exige que toda avaliação e `fixPrompt` siga estritamente a **documentação da versão instalada**.
- **Guardrails de Ambiente:** linter (ESLint/Biome), formatador (Prettier/Biome), Git hooks (Husky/Lefthook/`pre-commit`), TypeScript `strict: true` e CI/CD (`.github/workflows` / `.gitlab-ci.yml`).
- **6 Code Smells típicos de IA:** blocos `catch {}` vazios, `@ts-ignore`/`eslint-disable`, `TODO`/`FIXME`/`Not implemented`, excesso de `console.log`, arquivos órfãos (`*V2`/`*New`/`*Old`/`*Backup`) e blocos duplicados entre arquivos.
- **Transparência (`toolChecks`):** todo relatório declara explicitamente o status de cada ferramenta (`executed`, `skipped`, `not-installed`, `error`).
- **5 Normas Internacionais (Avaliação Orientativa):**
  1. **ISO/IEC 25000 (ISO/IEC 25010):** 8 características de qualidade de produto de software.
  2. **ISO/IEC 27000 (ISO/IEC 27001/27002:2022):** 7 controles técnicos (`A.8.8`, `A.8.24`–`A.8.29`).
  3. **ISO/IEC 40500 (WCAG 2.1/2.2):** 5 critérios de acessibilidade web (`1.1.1`, `1.4.10`, `2.4.2`, `3.1.1`, `4.1.2`).
  4. **NIST SSDF (SP 800-218):** 6 práticas de desenvolvimento seguro (`PS.1`, `PW.4`, `PW.5`, `PW.7`, `PW.8`, `RV.1`).
  5. **OWASP Top 10:** 5 categorias (`A01`, `A02`, `A03`, `A05`, `A06`).

---

## Instalação e Uso

### Pré-requisitos
- **Node.js >= 20** (testado em Node 22)
- **Chromium** (opcional, detectado automaticamente para DevTools/CDP e screenshots desktop/mobile)

### 1. Instalar e compilar o projeto
```bash
git clone https://github.com/luizrauber/quatis.git
cd quatis
npm install
npm run build
npm test
```

### 2. Instalar as 6 Skills (`/quatis*`), MCP e Git Hook
```bash
# Instala as 6 skills globalmente (~/.gemini/config/skills e ~/.claude/skills) + gera quatis.mcp.json
npm run quatis -- init --global

# Instala também o hook pre-commit rápido (< 2s) no projeto atual
npm run quatis -- init --hooks
```

### 3. Rodar auditoria pela CLI (e Quality Gate)
```bash
# Auditoria completa (gera quatis-report.md offline)
npm run quatis -- audit --repo ./meu-projeto --url http://localhost:3000

# Modo rápido para pre-commit (apenas segurança estática, bloqueia em status RED)
npm run quatis -- audit --repo ./meu-projeto --fast --gate red

# Quality Gate com nota mínima e publicação no Portal Web
npm run quatis -- audit --repo ./meu-projeto --url http://localhost:3000 --gate red --min-score 80 --publish http://localhost:4321

# Auditoria pós-login sem capturar senhas (abre navegador para você logar)
npm run quatis -- audit --repo ./meu-projeto --url http://localhost:3000 --auth manual
```

### 4. Subir API + Portal Web localmente
```bash
# Terminal 1 — API (escuta em 127.0.0.1:4321 por padrão)
npm run start -w @quatis/api

# Terminal 2 — Site Institucional + Portal de Relatórios (http://localhost:5173)
npm run dev -w @quatis/web
```

---

## Quality Gate Agnóstico de Plataforma (CI/CD & Local)

O Quality Gate do **Quatis** é um comando padrão de terminal (`quatis audit --repo . --gate red`) que retorna **`exit 0`** quando passa e **`exit 1`** quando falha — por isso é **100% agnóstico de plataforma Git** e funciona em qualquer provedor:

- **GitHub Actions:** [.github/workflows/quatis-gate.yml](./.github/workflows/quatis-gate.yml) (já incluído como exemplo; ignorado automaticamente fora do GitHub).
- **Local (sem plataforma):** `npm run quatis -- init --hooks` instala um hook `.git/hooks/pre-commit` rápido (`--fast --gate red`).

### GitLab CI (`.gitlab-ci.yml`)
```yaml
quatis_gate:
  image: node:22
  script:
    - npm ci
    - npx -y @quatis/mcp audit --repo . --gate red --out quatis-report.md
  artifacts:
    when: always
    paths:
      - quatis-report.md
```

### Bitbucket Pipelines (`bitbucket-pipelines.yml`)
```yaml
image: node:22
pipelines:
  default:
    - step:
        name: Quatis Quality Gate
        script:
          - npm ci
          - npx -y @quatis/mcp audit --repo . --gate red --out quatis-report.md
        artifacts:
          - quatis-report.md
```

### Azure DevOps (`azure-pipelines.yml`)
```yaml
trigger:
  - main
pool:
  vmImage: ubuntu-latest
steps:
  - task: NodeTool@0
    inputs:
      versionSpec: "22.x"
  - script: npm ci && npx -y @quatis/mcp audit --repo . --gate red --out quatis-report.md
    displayName: Quatis Quality Gate
```

### Jenkins (`Jenkinsfile`)
```groovy
pipeline {
  agent { docker { image 'node:22' } }
  stages {
    stage('Quatis Quality Gate') {
      steps {
        sh 'npm ci'
        sh 'npx -y @quatis/mcp audit --repo . --gate red --out quatis-report.md'
      }
    }
  }
}
```

---

## Garantias de Segurança & Privacidade

- **Zero execução de código do alvo:** o Quatis nunca executa `npm install` nem binários do `node_modules` do repositório auditado.
- **Zero caminhos locais na nuvem:** `stripLocalPathsForWeb` remove `repoPath`, `filePath` e caminhos absolutos antes de publicar no site; caminhos ficam apenas no Markdown offline.
- **Bloqueio de leitura arbitrária:** `readSafeScreenshotBase64` aceita apenas arquivos `.png` dentro de `<repoPath>/.quatis-tmp/screenshots/`.
- **Zero credenciais no pós-login:** o **Login Manual Assistido** (`--auth manual`) captura `storageState` apenas em memória e descarta ao encerrar — nenhuma senha é solicitada ou gravada.
- **API endurecida:** escuta em `127.0.0.1`, usa `crypto.timingSafeEqual`, rate limit em autenticação, sessões em cookie `HttpOnly; SameSite=Lax` e isolamento de relatórios por usuário.

---

## Roadmap

- **Deploy Cloud (Render + Supabase):** `apps/web` no Render Static Site + `apps/api` no Render Web Service + Supabase (Postgres para usuários/relatórios e Storage para screenshots).
- **Publicação no npm:** publicar `@quatis/mcp`, `@quatis/core` e `@quatis/runners-web` para uso direto via `npx -y @quatis/mcp`.
- **Estágio 2 (Escala & Multi-stack):**
  - Containers Docker efêmeros (`--network=none`) para executar `Lighthouse`, `axe-core`, `ESLint`, `Knip` e `jscpd` de forma isolada.
  - Suporte a projetos **Java** (`packages/runners-java`: detecção de `pom.xml`/`build.gradle`, SpotBugs, PMD, Checkstyle).
  - Enriquecimento automático opcional via `GeminiProvider` / `OllamaProvider` na tela `/auditar`.

---

## Licença

Distribuído sob a licença [Apache-2.0](./LICENSE).
