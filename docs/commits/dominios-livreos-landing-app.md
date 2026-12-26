# Separação de domínios: www.livreos.net (landing) x app.livreos.net (sistema)

Data: 2026-12-26

## 1. Diagnóstico da hospedagem atual

- Aplicação **SPA Vite + React** com build estático (`dist/`), sem servidor de produção.
- O repositório **não possui** configuração de hospedagem do SPA (`vercel.json`,
  `netlify.toml`, `Dockerfile` etc.). `.github/workflows/ci.yml` apenas valida
  (typecheck/lint/build/test) e `.github/workflows/deploy-functions.yml` publica somente
  Edge Functions no Supabase externo.
- Conforme `README.md`, a publicação é feita pelo **Lovable** (Share → Publish, domínio
  personalizado em *Project → Settings → Domains*). O domínio em produção citado nos
  relatórios é `https://livreos.net` (apex), que já devolve `index.html` (HTTP 200) para
  qualquer caminho — fallback de SPA ativo fora do repositório. `TODO.md` e relatórios
  também citam a **Hostinger**.
- Variáveis de ambiente: somente as públicas `VITE_SUPABASE_URL` e
  `VITE_SUPABASE_PUBLISHABLE_KEY` (com fallback para o projeto conectado no
  `vite.config.ts`). Nenhuma chave privada no frontend; segredos permanecem nas Edge
  Functions.
- Roteamento anterior: `/` renderizava `Auth`, `/auth` = login, `/landing` = landing.
  Rotas internas autenticadas (`/dashboard`, `/ordens-servico`, ...) já existiam e foram
  **mantidas nos mesmos caminhos** — nada foi movido para `/app`.

## 2. Arquivos alterados/criados

**Novos**

- `src/lib/host-routing.ts` — helpers puros: `isAppHost`, `isPublicSiteHost`,
  `isAbsoluteUrl`, `rootSurfaceFor`, `loginUrlFor`, `appUrlFor`.
- `src/lib/host-routing.test.ts` — testes unitários (Vitest).
- `src/components/routing/HostLink.tsx` — link que escolhe `Link` (SPA) ou `<a>` (externo).
- `src/components/routing/ExternalRedirect.tsx` — redirecionamento seguro de janela.
- `src/components/routing/HostRouting.tsx` — `RootEntry`, `LoginRedirect`, `AppEntry`.
- `e2e/dominios.spec.ts` — testes Playwright de domínio, rotas públicas, login inválido,
  fluxo autenticado (gated) e celular.
- `public/_redirects` — fallback de SPA (Netlify / Cloudflare Pages).
- `public/.htaccess` — fallback de SPA (Apache/LiteSpeed, ex.: Hostinger) + no-cache para
  `index.html`/`sw.js`/`push-sw.js`.
- `docs/hospedagem-dominios.md` — diagnóstico, DNS, provedor, fallback, rollback e
  roteiro de teste manual.
- `docs/commits/dominios-livreos-landing-app.md` — este relatório.

**Alterados**

- `src/App.tsx` — `/` → `RootEntry`; novas rotas `/login` (`LoginRedirect`) e `/app`
  (`AppEntry`); `/auth` e `/landing` preservadas; demais rotas intactas.
- `src/components/ProtectedRoute.tsx` — no domínio público redireciona para
  `https://app.livreos.net<mesmo caminho+query>` sem renderizar a rota; sem sessão nos
  demais hosts continua indo para `/auth`. Lógica de autenticação não duplicada.
- `src/pages/Landing.tsx` — botões claros “Entrar no sistema” (→
  `https://app.livreos.net/auth` no domínio público) e “Criar minha conta” (→
  `/cadastro-empresa`) no cabeçalho, hero e rodapé; removeu `useOrganization` (nenhum dado
  de tenant na landing); “Acessar painel” aponta para o app; canonical/og:url para
  `https://www.livreos.net/`.
- `src/pages/CadastroEmpresa.tsx`, `src/pages/CheckoutPublico.tsx`,
  `src/pages/ResetPassword.tsx`, `src/pages/NotFound.tsx` — links de login/retorno passam a
  usar o helper de domínio (em `www` vão para o login no app; em `app`/unificado continuam
  internos).
- `index.html` — canonical e `og:url` para `https://www.livreos.net/`.
- `vite.config.ts` — `server.allowedHosts: ["www.livreos.net", "app.livreos.net"]` para o
  dev server aceitar os hosts nos testes e2e.
- `AGENTS.md` e `CONTEXTO.md` — registro da decisão e da sessão.

## 3. Configuração DNS necessária

| Nome | Tipo | Valor |
|---|---|---|
| `www.livreos.net` | CNAME | destino da publicação atual (mesmo alvo de `livreos.net` no provedor) |
| `app.livreos.net` | CNAME | mesmo destino da publicação atual |
| `livreos.net` (apex) | A/ALIAS atual | manter; o código trata o apex como site público. Opcional: 301 apex → www |

O valor exato do alvo é o que aparece hoje no painel do provedor (não está no repositório).

## 4. Configuração de domínio necessária no provedor

- **Lovable:** conectar `www.livreos.net` e `app.livreos.net` ao mesmo projeto publicado
  (*Project → Settings → Domains*). Se o plano não permitir dois domínios, manter o www no
  Lovable e publicar o mesmo build em host estático para `app.livreos.net` (Hostinger,
  Cloudflare Pages, Netlify ou Vercel) com fallback de SPA.
- **Supabase Auth (Authentication → URL Configuration):** Site URL =
  `https://app.livreos.net`; Redirect URLs += `https://app.livreos.net/**`,
  `https://www.livreos.net/**`, `https://livreos.net/**` (mantendo as de preview) — garante
  recuperação de senha e confirmação de e-mail.
- **Edge Functions:** nenhuma mudança (CORS `*` já documentado no `AGENTS.md`; segredos só
  no servidor).
- **Fallback de SPA:** Lovable já cobre; Netlify/Cloudflare via `public/_redirects`;
  Apache/LiteSpeed via `public/.htaccess`; Vercel via `vercel.json` (documentado);
  Nginx via `try_files` (documentado).

## 5. Comportamento esperado para www.livreos.net

- `/` → Landing; `/landing` → Landing.
- “Entrar no sistema” → `https://app.livreos.net/auth`.
- “Criar minha conta” → `/cadastro-empresa` (fluxo público existente).
- `/login` → `https://app.livreos.net/auth`; `/app` → `https://app.livreos.net/`.
- Rotas autenticadas (ex.: `/dashboard`) → `https://app.livreos.net/dashboard`.
- Rotas públicas (`/cadastro-empresa`, `/onboarding`, `/checkout/:token`,
  `/checkout-publico/:token`, `/reset-password`) continuam funcionando.
- Nenhum dado de tenant é consultado/exibido na landing (teste verifica que só
  `subscription_plans` é consultado em `/rest/v1/`).

## 6. Comportamento esperado para app.livreos.net

- `/` → login sem sessão; dashboard (`/dashboard` ou `/admin/dashboard` para admin da
  plataforma) com sessão.
- `/auth` → login; `/login` → `/auth`; `/app` → login/dashboard.
- Rotas autenticadas sem sessão → `/auth` (nunca renderizam a rota).
- Logout → `/auth`; recuperação de senha em `/reset-password`; carregamento direto de
  rotas internas funciona pelo fallback de SPA.

## 7. Plano de rollback

1. `git revert` do commit: volta `/` = Auth, `/landing`, `/auth`, sem `/login` e `/app`.
2. DNS: remover os registros de `www` e `app`; manter o apex como estava.
3. Provedor: desconectar os domínios novos e reconectar apenas o anterior.
4. Supabase Auth: restaurar Site URL anterior e remover as Redirect URLs novas após o
   rollback do código.
5. Limpar cache do service worker e revalidar em janela anônima.

Mudanças aditivas e rotas antigas preservadas tornam o rollback de baixo risco.

## 8. Testes automatizados

- Vitest: `src/lib/host-routing.test.ts` (hosts, superfície da raiz, URLs de login/app).
- Playwright: `e2e/dominios.spec.ts`
  - host unificado (localhost): `/` landing, `/landing`, `/auth`, `/login`→`/auth`,
    `/app` login, `/dashboard` e `/ordens-servico` sem sessão→`/auth`, rotas públicas;
  - `www.livreos.net` mapeado via `--host-resolver-rules`: landing em `/` e `/landing`,
    hrefs dos botões, ausência de consultas de tenant, `/login` e `/app` externos,
    `/dashboard`→`app`, rotas públicas;
  - `app.livreos.net`: `/` e `/auth` login, `/login`→`/auth`, `/dashboard` sem sessão→`/auth`,
    login inválido, recuperação de senha;
  - fluxo autenticado (login válido, dashboard, rota interna direta, logout) **gated** por
    `E2E_USER_EMAIL`/`E2E_USER_PASSWORD`;
  - celular 390×844 com botões visíveis.

Comandos: `npm test` e `npm run test:e2e` (com `E2E_USER_EMAIL`/`E2E_USER_PASSWORD` para
os testes autenticados). **Observação:** neste ambiente não há executor de comandos; os
testes foram adicionados e revisados, mas a execução de `npm test`, `npm run lint`,
`tsc`/`npm run build` e Playwright deve ser confirmada no ambiente local/CI.

## 9. Teste manual em janela anônima

Roteiro completo na seção 8 de `docs/hospedagem-dominios.md` (landing, `/landing`,
`/login`, app root, login inválido/válido, dashboard sem sessão, rota interna direta,
logout, recuperação de senha, checkout público, cadastro e celular).

## 10. Fora do escopo / não alterado

- Nenhuma alteração em regras financeiras, fiscais, permissões, RLS ou banco de dados.
- Nenhum deploy, alteração de DNS ou mudança no provedor foi executado.
- Rotas internas não foram movidas para `/app`; `/auth` continua compatível.
- Próximos prompts de padronização de tabelas **não** foram iniciados.
