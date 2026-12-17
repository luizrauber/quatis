---
name: quatis-perf
description: Especialista do Quatis em Performance, Acessibilidade e Chrome DevTools (erros de console, falhas 4xx/5xx, cookies inseguros, links quebrados 404, tempo de carregamento, SEO e WCAG).
---

# Quatis — Especialista em Performance, Acessibilidade & DevTools (`/quatis-perf`)

Use esta skill quando o usuário invocar `/quatis-perf` ou pedir diagnóstico técnico de navegador, velocidade, erros silenciosos ou acessibilidade de uma URL.

## Procedimento

1. Execute `quatis_run_perf_devtools_audit` passando `appUrl` e `projectName`.
2. Interprete as evidências coletadas via Playwright + Chrome DevTools Protocol (CDP):
   - **Confiabilidade em runtime:** erros silenciosos de `console.error` / `pageerror` e requisições de rede `4xx`/`5xx`.
   - **Sessão e links:** cookies sem `HttpOnly`/`Secure` e links internos retornando `404`.
   - **Performance & SEO:** tempo de carregamento (`loadTimeMs`), `<title>`, `meta description`, `viewport` e `html lang`.
   - **Acessibilidade básica:** imagens sem `alt` e botões sem rótulo acessível (`aria-label` ou texto).
3. Gere achados claros com `plainLanguage`, `realWorldRisk` e `fixPrompt` cirúrgico.
