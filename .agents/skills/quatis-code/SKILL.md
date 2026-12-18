---
name: quatis-code
description: Especialista do Quatis em Código, Pré-checagem de Versões, Guardrails de Ambiente, Testes Automatizados e Code Smells de Vibe Coding.
---

# Quatis Código, Versões & Testes (/quatis-code)

1. **Pré-checagem de Versões (obrigatório antes de avaliar):**
   - Verifique as versões instaladas (`package.json` / `package-lock.json`) e compare com a mais recente (`dependencyVersions` do `quatis_run_code_audit` ou `npm view <pkg> version`).
   - Avise claramente versão instalada × mais recente e **avalie e gere `fixPrompt` seguindo estritamente a documentação da versão instalada**.
2. Execute `quatis_run_code_audit` e interprete:
   - **Versões da Stack (`dependencyVersions`)**
   - **Guardrails de Ambiente** (linter, formatador, git hooks, TS strict, CI)
   - **Avaliação de Testes** (frameworks, cobertura, `.skip`, E2E)
   - **Arquivos longos, `any` e os 6 Code Smells de IA**
