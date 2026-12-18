# AGENTS.md — Instruções para Agentes do Quatis

O **Quatis** ("O Dedo-Duro do Vibe Coding") audita projetos de software de ponta a ponta — do código-fonte à usabilidade — combinando **ferramentas determinísticas primeiro** e **interpretação por IA depois**.

## Arquitetura dos 5 Agentes

Ao auditar um projeto com o Quatis, o trabalho é dividido em **1 Orquestrador + 4 Especialistas**:

1. **Orquestrador (`orchestrator`)**
   - Coordena a execução dos 4 especialistas em paralelo.
   - Cruza achados de tela com causas no código (ex.: erro de console ou LCP ruim ligado a um componente específico).
   - Calcula a nota geral (0–100), o semáforo **"Posso lançar?"** (`red` / `yellow` / `green`) e gera o plano priorizado (P0 / P1 / P2).

2. **Especialista 1 — Código, Testes & Manutenibilidade (`code-quality`)**
   - Ferramentas: `ESLint`, `tsc --noEmit`, `Knip` (arquivos/deps mortos), `jscpd` (duplicação), `Prettier --check` e **Avaliador de Testes** (presença de suíte, cobertura, proporção teste/código, `.skip` e E2E).
   - Foco: saúde estrutural, código morto gerado por IA, erros de tipo, testabilidade e manutenibilidade (ISO/IEC 25010).

3. **Especialista 2 — Segurança & Vibe Coding (`security`)**
   - Ferramentas: `Gitleaks`, `npm audit` / `Trivy`, checagem de `.env` e variáveis públicas (`VITE_*`, `NEXT_PUBLIC_*`), regras de BaaS (Supabase RLS / Firebase rules) e headers HTTP.
   - Foco: vazamento de segredos, exposição de banco, vulnerabilidades críticas e controles técnicos da **ISO/IEC 27001/27002 (A.8.8, A.8.24–A.8.29)**.

4. **Especialista 3 — Performance, Acessibilidade & DevTools (`perf-a11y`)**
   - Ferramentas: `Lighthouse`, `axe-core`, `Playwright + Chrome DevTools Protocol (CDP)`, detector de links 404 e SEO básico.
   - Foco: erros silenciosos de console, requisições `4xx/5xx`, cookies inseguros, Core Web Vitals, WCAG e rotas quebradas.

5. **Especialista 4 — Usabilidade & UX (`usability-ux`)**
   - Ferramentas: `Playwright` (screenshots desktop `1440x900` e mobile `390x844` + DOM semântico) + visão multimodal.
   - Foco: inspeção heurística (10 Heurísticas de Nielsen), responsividade mobile, clareza de interface e feedback visual.
   - **Nota:** Sempre deixar claro que a avaliação é uma *Inspeção Heurística Automatizada*, não substitui testes com usuários reais.

## Regras de Ouro

- **Pré-checagem de Versões & Documentação (Obrigatório antes de avaliar código):** Antes de julgar código ou propor correções, identifique as versões instaladas das dependências principais (`package.json` / `package-lock.json`), informe a versão instalada × a mais recente disponível e **siga estritamente a documentação e APIs da versão instalada** (nunca sugira APIs de versões mais novas sem avisar explicitamente que exige upgrade).
- **Ferramenta determinística primeiro, IA depois:** Nunca chute vulnerabilidades, contraste ou erros de lint. Sempre execute o `ToolRunner` correspondente e interprete a evidência real.
- **Privacidade e Zero Credenciais:** Nunca peça nem salve senhas do usuário. Para áreas autenticadas, use o **Modo Login Manual Assistido** (navegador `headed` onde o usuário faz login diretamente).
- **Sanitização obrigatória:** Todo relatório deve passar pelo `ReportSanitizer` antes de ser salvo ou publicado, mascarando chaves de API, JWTs, cookies e emails.
- **Prompts de Correção cirúrgicos:** Todo achado deve incluir um `fixPrompt` defensivo indicando o arquivo/alvo exato, o que alterar e o que **não** modificar.

## Convenções do Repositório

- Monorepo TypeScript usando `npm workspaces` (`packages/*`, `apps/*`).
- Schemas e contratos vivem em `packages/core` (validados com `zod`).
- Dependências devem manter licenças permissivas (`MIT`, `Apache-2.0`, `BSD`, `ISC`, `MPL-2.0`).
- Execute `npm run typecheck` e `npm test` antes de finalizar alterações.
