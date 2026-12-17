---
name: quatis-code
description: Especialista do Quatis em Código, Testes Automatizados e Code Smells de Vibe Coding (arquivos gigantes, any, catch vazio, @ts-ignore, TODOs, console.log, arquivos órfãos e código duplicado).
---

# Quatis — Especialista em Código, Testes & Code Smells (`/quatis-code`)

Use esta skill quando o usuário invocar `/quatis-code` ou pedir revisão focada em qualidade de código, testes e manutenibilidade.

## Procedimento

1. Execute `quatis_run_code_audit` passando `repoPath` e `projectName`.
2. Analise as evidências reais retornadas (nunca chute):
   - **Avaliação de Testes:** presença de suíte, frameworks (`vitest`, `jest`, `playwright`, `cypress`), proporção teste/fonte, testes `.skip`, E2E e cobertura.
   - **Saúde estrutural:** erros `tsc --noEmit`, arquivos `>400` linhas, uso excessivo de `any`.
   - **6 Code Smells de IA:** blocos `catch {}` vazios, `@ts-ignore`/`eslint-disable`, `TODO`/`FIXME`/`Not implemented`, excesso de `console.log`, arquivos órfãos (`*New`, `*V2`, `*Old`, `*Backup`) e blocos duplicados.
3. Para cada achado, produza `technicalEvidence`, `plainLanguage`, `realWorldRisk` e um `fixPrompt` cirúrgico (dizendo exatamente o arquivo e o que **não** alterar).
