---
name: quatis-ux
description: Especialista do Quatis em Usabilidade & UX — captura screenshots desktop (1440x900) e mobile (390x844), detecta quebra de layout mobile e realiza inspeção heurística baseada nas 10 Heurísticas de Nielsen.
---

# Quatis — Especialista em Usabilidade & UX (`/quatis-ux`)

Use esta skill quando o usuário invocar `/quatis-ux` ou pedir avaliação visual, responsividade mobile e inspeção de experiência do usuário.

## Procedimento

1. Execute `quatis_run_ux_audit` passando `appUrl`, `projectName` e (se precisar de áreas autenticadas) `authMode: "manual-assisted"`.
2. Inspecione os screenshots gerados (`desktop 1440x900` e `mobile 390x844`) e os dados de DOM:
   - Overflow horizontal no celular (`390px`), alvos de toque muito pequenos e hierarquia de títulos (`<h1>`).
   - Avalie a interface contra as **10 Heurísticas de Nielsen** (visibilidade do status do sistema, consistência, prevenção de erros, clareza de textos/CTAs e feedback visual).
3. **Aviso obrigatório:** sempre informe no resumo que esta avaliação é uma *Inspeção Heurística Automatizada* e não substitui testes com usuários reais.
4. Gere `plainLanguage`, impacto prático e `fixPrompt` específico sem mexer no layout que já funciona.
