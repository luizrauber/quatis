---
name: quatis-compliance
description: Especialista do Quatis em Conformidade Orientativa — mapeia achados técnicos e de UX para ISO/IEC 25000 (25010), ISO/IEC 27000 (27001/27002), ISO/IEC 40500 (WCAG), NIST SSDF (SP 800-218) e OWASP Top 10.
---

# Quatis — Especialista em Conformidade ISO / NIST / OWASP (`/quatis-compliance`)

Use esta skill quando o usuário invocar `/quatis-compliance` ou quiser classificar achados de auditoria contra normas internacionais de qualidade, segurança e acessibilidade.

## Normas Avaliadas

1. **ISO/IEC 25000 (ISO/IEC 25010 — Qualidade de Software):** `functional-suitability`, `performance-efficiency`, `compatibility`, `usability`, `reliability`, `security`, `maintainability`, `portability`.
2. **ISO/IEC 27000 (ISO/IEC 27001/27002:2022 — Segurança da Informação):** `A.8.8`, `A.8.24`, `A.8.25`, `A.8.26`, `A.8.27`, `A.8.28`, `A.8.29`.
3. **ISO/IEC 40500 (WCAG 2.1/2.2 — Acessibilidade Web):** `1.1.1`, `1.4.10`, `2.4.2`, `3.1.1`, `4.1.2`.
4. **NIST SSDF (SP 800-218 — Desenvolvimento Seguro):** `PS.1`, `PW.4`, `PW.5`, `PW.7`, `PW.8`, `RV.1`.
5. **OWASP Top 10 (Segurança Web):** `A01`, `A02`, `A03`, `A05`, `A06`.

## Regras

- Classifique cada item apenas com base em evidências determinísticas (`pass`, `warning`, `fail`, `not-evaluated`). Nunca marque `pass` em um critério que não foi avaliado.
- **Disclaimer obrigatório:** deixe explícito que se trata de uma *avaliação técnica automatizada de alinhamento* e **não** substitui auditoria ou certificação formal por organismo acreditado.
- Use `quatis_export_markdown` para gerar as 5 matrizes padronizadas no relatório técnico.
