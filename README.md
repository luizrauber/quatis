# Quatis — O Dedo-Duro do Vibe Coding

Auditoria de qualidade de software **do código-fonte à usabilidade**, combinando **ferramentas determinísticas primeiro** e **interpretação por agentes de IA depois**.

## Pilares & Normas

- **Código, Testes & 6 Code Smells de IA** (ISO/IEC 25010, NIST SSDF `PW.7`–`PW.8`)
- **Segurança & Vibe Coding** (chaves hardcoded, `.env*`, `VITE_*`/`NEXT_PUBLIC_*`, Supabase RLS, Firestore, XSS, SQLi, TLS, `localStorage`, `npm audit`, headers HTTP — ISO/IEC 27001/27002, NIST SSDF, OWASP Top 10)
- **Performance, Acessibilidade & DevTools (CDP)** (console errors, `4xx/5xx`, cookies inseguros, links 404, SEO, WCAG / ISO/IEC 40500)
- **Usabilidade & UX** (screenshots desktop/mobile, overflow mobile `390px`, 10 Heurísticas de Nielsen e **Login Manual Assistido** sem captura de senhas)

## Como usar localmente

```bash
npm install
npm run build
npm test

# Instalar as 6 skills (/quatis, /quatis-code, /quatis-security, /quatis-perf, /quatis-ux, /quatis-compliance)
npm run quatis -- init --global

# Rodar auditoria pela CLI (gera Markdown técnico offline)
npm run quatis -- audit --repo ./meu-projeto --url http://localhost:3000

# Subir API (127.0.0.1:4321) e Portal Web (localhost:5173)
npm run start -w @quatis/api
npm run dev -w @quatis/web
```

## Privacidade

- Caminhos locais (`repoPath`, `filePath`) ficam **apenas no relatório Markdown offline** — são removidos automaticamente (`stripLocalPathsForWeb`) antes de qualquer publicação no Portal Web.
- O Quatis **nunca executa binários do `node_modules` do repositório auditado** e **nunca solicita nem salva senhas** (use `--auth manual` para telas pós-login).

## Licença

[Apache-2.0](./LICENSE)
