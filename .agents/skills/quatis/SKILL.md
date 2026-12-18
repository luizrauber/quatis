---
name: quatis
description: Orquestrador do Quatis — faz pré-checagem de versões/documentação e coordena os 5 especialistas (/quatis-code, /quatis-security, /quatis-perf, /quatis-ux e /quatis-compliance) com checklist ao vivo.
---

# Quatis Orquestrador (/quatis)

Antes de iniciar as avaliações de código:
- Leia `package.json` / `package-lock.json`, informe **versão instalada × versão mais recente** das dependências principais e **siga estritamente a documentação da versão instalada** (nunca proponha APIs de versões mais novas sem avisar que exige upgrade).

Abra um checklist ao vivo com 6 etapas:
1. Código, Versões, Guardrails, Testes & Code Smells (/quatis-code)
2. Segurança, Segredos & BaaS (/quatis-security)
3. Performance, Acessibilidade & DevTools (/quatis-perf)
4. Usabilidade, UX & Screenshots (/quatis-ux)
5. Conformidade ISO 25000/27000/40500, NIST SSDF & OWASP (/quatis-compliance)
6. Consolidar relatório, sanitizar e entregar (quatis_export_markdown / quatis_publish_report)
