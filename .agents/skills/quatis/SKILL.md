---
name: quatis
description: Orquestrador do Quatis — audita um projeto web de ponta a ponta coordenando os 5 especialistas (/quatis-code, /quatis-security, /quatis-perf, /quatis-ux e /quatis-compliance), exibindo checklist ao vivo e gerando relatório Markdown + Portal Web.
---

# Quatis Orquestrador (`/quatis`)

Use esta skill quando o usuário invocar `/quatis` ou pedir uma auditoria completa de ponta a ponta.

## Checklist Obrigatório ao Vivo

Ao iniciar, abra o checklist de progresso com 6 etapas e atualize cada uma conforme concluir:

1. Código, Testes & Code Smells (`/quatis-code`)
2. Segurança, Segredos & BaaS (`/quatis-security`)
3. Performance, Acessibilidade & DevTools (`/quatis-perf`)
4. Usabilidade, UX & Screenshots (`/quatis-ux`)
5. Conformidade ISO 25000 / 27000 / 40500, NIST SSDF & OWASP (`/quatis-compliance`)
6. Consolidar relatório, sanitizar e entregar (Markdown + Portal)

## Fluxo de Coordenação

1. **Coletar alvo:** identifique `repoPath` (pasta atual por padrão) e `appUrl` (se houver servidor rodando). Nunca peça senhas — use `authMode: "manual-assisted"` para telas pós-login.
2. **Executar especialistas:** rode os 4 especialistas técnicos em paralelo (via ferramentas do MCP `quatis` ou `quatis_run_full_audit`) e depois aplique `/quatis-compliance` sobre os achados.
3. **Cruzar achados:** relacione erros de tela/DevTools com os arquivos do código-fonte, calcule a nota geral (0–100) e defina o semáforo **"Posso lançar?"** (`red` / `yellow` / `green`).
4. **Entregar:** exporte o Markdown técnico sanitizado (`quatis_export_markdown`) e, se o portal estiver disponível, publique com `quatis_publish_report`.
