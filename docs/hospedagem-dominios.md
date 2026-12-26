# Hospedagem, DNS e domínios — LivreOS (www x app)

Documento de referência da separação entre o **site comercial** (`www.livreos.net`) e o
**sistema** (`app.livreos.net`). Nada aqui foi aplicado em DNS ou no provedor: são as
configurações necessárias para quando houver autorização explícita.

## 1. Diagnóstico da hospedagem atual

| Item | Situação encontrada |
|---|---|
| Tipo de aplicação | SPA **Vite + React**, build estático em `dist/` (`npm run build`). Sem servidor Node/SSR em produção. |
| Configuração de hospedagem no repositório | **Não existe** `vercel.json`, `netlify.toml`, `Dockerfile` nem script de deploy do SPA. O único workflow de deploy é `.github/workflows/deploy-functions.yml`, que publica apenas Edge Functions no Supabase externo. `.github/workflows/ci.yml` roda typecheck, lint, build e testes. |
| Provedor | Conforme `README.md`, a publicação é feita pelo **Lovable** (Share → Publish) e o domínio personalizado em *Project → Settings → Domains*. O `TODO.md`/relatórios citam a **Hostinger** (auditoria de segurança e possível hospedagem alternativa). O domínio em produção observado nos relatórios é `https://livreos.net` (apex), servindo o SPA tanto para a landing quanto para o app. |
| Fallback de SPA em produção | Segundo `AGENTS.md`, `livreos.net` já responde `index.html` (HTTP 200) para qualquer caminho — ou seja, o fallback está ativo **fora** do repositório. Não havia, porém, nenhum arquivo de fallback versionado (agora `public/_redirects` e `public/.htaccess` cobrem Netlify/Cloudflare Pages e Apache/LiteSpeed). |
| Variáveis de ambiente | Somente públicas no front: `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (`vite.config.ts` ainda tem fallback para o projeto conectado `qanmmpjofbacoxlxcgfy`). Nenhuma chave privada no frontend; segredos vivem nas Edge Functions (`Deno.env`). |
| Roteamento atual | `src/App.tsx`: `/` renderizava `Auth` (com exceção de `/admin*`), `/auth` = login, `/landing` = landing, `*` = NotFound. Rotas internas autenticadas em caminhos próprios (`/dashboard`, `/ordens-servico`, ...) protegidas por `ProtectedRoute`. |
| Links internos analisados | `Landing.tsx` (header, footer e CTAs → `/auth`, `/cadastro-empresa`, `/landing`), `CadastroEmpresa.tsx` (“Entrar” → `/auth`), `CheckoutPublico.tsx` (“Entrar no sistema” → `/auth`), `ResetPassword.tsx` (“Voltar para o login” e pós-atualização → `/auth`), `NotFound.tsx` (`/`), `Auth.tsx` (`/reset-password`, `/cadastro-empresa`) e `Header`/`MobileHeader` (logout → `/auth`). |

**Conclusão:** o mesmo build pode atender os dois domínios porque a decisão é feita no
React a partir de `window.location.hostname`. O provedor precisa apenas apontar
`www.livreos.net` e `app.livreos.net` para a **mesma publicação** e manter o fallback de
SPA. Se o provedor atual não permitir dois domínios/subdomínios na mesma publicação,
publicar o mesmo build em outro host estático para `app.livreos.net` (ver seção 4).

## 2. Roteamento implementado por domínio

Helpers puros em `src/lib/host-routing.ts` (com testes em `src/lib/host-routing.test.ts`):

| Host | Superfície em `/` | Login | `/login` | `/app` | Rotas autenticadas |
|---|---|---|---|---|---|
| `www.livreos.net` / `livreos.net` | Landing | `https://app.livreos.net/auth` | redireciona para `https://app.livreos.net/auth` | redireciona para `https://app.livreos.net/` | redirecionam para `https://app.livreos.net<mesmo caminho+query>` |
| `app.livreos.net` | Login (ou dashboard se houver sessão) | `/auth` | redireciona para `/auth` | abre o app (login/dashboard) | exigem sessão (`ProtectedRoute`); sem sessão → `/auth` |
| localhost / preview / domínio próprio | Landing | `/auth` | redireciona para `/auth` | mostra login (ou dashboard) | sem sessão → `/auth` |

Rotas mantidas sem mudança de caminho: `/auth`, `/landing`, `/dashboard`,
`/ordens-servico`, `/admin/login`, `/admin/dashboard`, `/cadastro-empresa`, `/onboarding`,
`/checkout/:token`, `/checkout-publico/:token`, `/reset-password` e todas as demais.
**Nenhuma rota interna foi movida para `/app`.**

Regras de segurança preservadas:

- `ProtectedRoute` continua sendo a única barreira de autenticação; não houve duplicação
  de lógica de login. No domínio público, ele nem renderiza a rota protegida: redireciona
  para o subdomínio do app.
- A landing consulta apenas `subscription_plans` (catálogo público). O `useOrganization`
  foi removido da landing; usuários logados veem o botão “Acessar painel” apontando para o
  app, sem dados de tenant na página pública.
- Redirecionamentos externos usam apenas URLs montadas pelos helpers (não há parâmetro de
  URL controlado pelo usuário → sem open redirect).

## 3. Configuração DNS necessária

Copie o destino atual de `livreos.net` no painel do provedor/DNS e aplique aos dois hosts
(o valor exato do CNAME/ALIAS depende do provedor e **não** está no repositório):

| Nome | Tipo | Valor | Observação |
|---|---|---|---|
| `www.livreos.net` | `CNAME` | `<destino da publicação atual>` (ex.: o mesmo target de `livreos.net`) | Pode ser `CNAME` para o host fornecido pelo Lovable. |
| `app.livreos.net` | `CNAME` | `<destino da publicação atual>` | Mesmo build/serviço do www. |
| `livreos.net` (apex) | `A`/`ALIAS` (ou `CNAME` flattening) | `<IP/ALIAS atual do provedor>` | O código já trata o apex como site público (landing). Opcional: redirecionar 301 apex → `www.livreos.net`. |
| `www` (opcional) | `CNAME`/redirect | `livreos.net` | Se preferir o apex como canônico, inverta o 301. O código funciona nos dois. |

- Não aponte `app` para um IP diferente do www se for usar a mesma publicação.
- Aguarde a propagação (TTL) antes de validar os certificados TLS.

## 4. Configuração de domínio necessária no provedor

### Lovable (situação atual)

1. *Project → Settings → Domains* → conectar **`www.livreos.net`** e
   **`app.livreos.net`** ao mesmo projeto publicado.
2. Se o plano permitir apenas um domínio personalizado, mantenha `www.livreos.net` (ou o
   apex) no Lovable e publique o **mesmo build** em um host estático para
   `app.livreos.net` (Hostinger, Cloudflare Pages, Netlify ou Vercel) com o fallback de SPA
   da seção 5.
3. Verifique HTTPS nos dois hosts (o Supabase Auth e o service worker exigem HTTPS).

### Supabase Auth (obrigatório para recuperação de senha e confirmação de e-mail)

Em *Authentication → URL Configuration*:

- **Site URL:** `https://app.livreos.net`
- **Redirect URLs:** adicionar
  - `https://app.livreos.net/**`
  - `https://www.livreos.net/**`
  - `https://livreos.net/**`
  - manter as URLs de preview/desenvolvimento já existentes.

Isso garante que `resetPasswordForEmail` e confirmações iniciadas tanto em
`app.livreos.net` quanto em `www.livreos.net` (rota `/reset-password` é pública) concluam
no subdomínio correto.

### Edge Functions

Nada a mudar: `supabase/functions/_shared/cors.ts` responde
`Access-Control-Allow-Origin: *` (decisão documentada no `AGENTS.md`) e a autorização é o
JWT/segredo verificado dentro de cada função. Segredos continuam apenas no servidor.

### Vercel (se for o host do app)

Adicionar `vercel.json` (não versionado porque o provedor atual não é Vercel):

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

## 5. Fallback de SPA (para `/auth`, `/dashboard` e qualquer rota direta)

| Provedor | Como configurar | Status no repositório |
|---|---|---|
| Lovable Publishing | Fallback automático (verificar com acesso direto a `/auth` e `/dashboard` retornando 200). | Já ativo em produção (relatos do `AGENTS.md`). |
| Netlify / Cloudflare Pages | `public/_redirects` com `/* /index.html 200`. | **Adicionado** (`public/_redirects`). |
| Apache / LiteSpeed (ex.: Hostinger) | `public/.htaccess` com `RewriteRule . /index.html [L]` e `no-cache` para `index.html`/`sw.js`. | **Adicionado** (`public/.htaccess`). |
| Vercel | `vercel.json` com rewrite para `/index.html`. | Documentado na seção 4. |
| Nginx | `location / { try_files $uri $uri/ /index.html; }`. | Documentado; não há Nginx no repo. |

Também foi adicionado `allowedHosts: ["www.livreos.net", "app.livreos.net"]` no
`server` do `vite.config.ts` para que o servidor de desenvolvimento aceite os hosts nos
testes e2e (o Vite bloqueia Host desconhecido por padrão).

## 6. Comportamento esperado

### `www.livreos.net`

- `https://www.livreos.net/` → **Landing** comercial.
- Botões claros no cabeçalho, hero e rodapé:
  - **“Entrar no sistema”** → `https://app.livreos.net/auth`.
  - **“Criar minha conta”** → `/cadastro-empresa` (fluxo público existente que
    encadeia onboarding e checkout).
- `https://www.livreos.net/landing` → Landing (compatibilidade).
- `https://www.livreos.net/login` → redireciona para `https://app.livreos.net/auth`.
- `https://www.livreos.net/app` → redireciona para `https://app.livreos.net/`.
- `https://www.livreos.net/dashboard` (ou qualquer rota protegida) → redireciona para
  `https://app.livreos.net/dashboard` (mesmo caminho + query).
- Rotas públicas continuam acessíveis em `www`: `/cadastro-empresa`, `/onboarding`,
  `/checkout/:token`, `/checkout-publico/:token`, `/reset-password`, `/auth`
  (compatibilidade; após o login o app assume no subdomínio).
- Nenhum dado de tenant é exibido/consultado na landing.

### `app.livreos.net`

- `https://app.livreos.net/` → login quando não há sessão; dashboard (`/dashboard`, ou
  `/admin/dashboard` para admin da plataforma) quando há sessão.
- `https://app.livreos.net/auth` → login.
- `https://app.livreos.net/login` → `/auth`.
- `https://app.livreos.net/app` → login/dashboard.
- Rotas autenticadas nunca aparecem para usuário sem sessão: redirecionam para `/auth`.
- Logout → `/auth`.
- Recuperação de senha em `/reset-password` (pública) com retorno no próprio subdomínio.
- Carregamento direto de qualquer rota interna (ex.: `/ordens-servico`) funciona pelo
  fallback de SPA.

## 7. Plano de rollback

1. **Código:** `git revert` do commit desta etapa. O comportamento volta a ser `/` = Auth
   (ou navegação por permissão), `/landing` = Landing, `/auth` = login, com as rotas
   internas intactas. As rotas `/login` e `/app` deixam de existir.
2. **DNS:** remover os registros `www` e `app` criados e manter apenas o apex
   `livreos.net` como estava. Não alterar o registro atual de `livreos.net` durante a
   entrada em produção evita queda.
3. **Provedor:** desconectar os domínios `www.livreos.net`/`app.livreos.net` do projeto e
   reconectar apenas o domínio anterior.
4. **Supabase Auth:** manter as Redirect URLs adicionadas até confirmar o rollback do
   código; depois removê-las e restaurar a *Site URL* anterior (`https://livreos.net`).
5. **Cache/PWA:** após qualquer rollback, limpar cache do service worker (o `.htaccess`
   já envia `no-cache` para `index.html`/`sw.js`) e validar em janela anônima.

Como as mudanças são aditivas (rotas antigas preservadas e host desconhecido continua no
comportamento unificado), o rollback é de baixo risco.

## 8. Testes

### Automatizados (adicionados)

- **Unitários (Vitest):** `src/lib/host-routing.test.ts` cobre `isAppHost`,
  `isPublicSiteHost`, `rootSurfaceFor`, `loginUrlFor`, `appUrlFor` e `isAbsoluteUrl` para
  `www`, apex, `app`, `localhost` e preview. Rodar com `npm test`.
- **E2E (Playwright):** `e2e/dominios.spec.ts`:
  - host unificado (localhost): `/` = landing, `/landing`, `/auth`, `/login` → `/auth`,
    `/app` → login, `/dashboard` e `/ordens-servico` sem sessão → `/auth`, rotas públicas
    de cadastro/recuperação/checkout;
  - `www.livreos.net` (host mapeado para 127.0.0.1 via `--host-resolver-rules`): landing em
    `/` e `/landing`, hrefs dos botões `https://app.livreos.net/auth` e
    `/cadastro-empresa`, nenhuma consulta a tabelas de tenant, `/login` e `/app` externos,
    `/dashboard` redirecionando para o app, rotas públicas acessíveis;
  - `app.livreos.net`: `/` e `/auth` = login, `/login` → `/auth`, `/dashboard` sem sessão →
    `/auth`, login inválido exibe erro, recuperação de senha;
  - fluxo autenticado (login válido, dashboard, rota interna direta e logout) — **gated**
    por `E2E_USER_EMAIL`/`E2E_USER_PASSWORD` para não gravar credenciais no repositório;
  - celular (390×844): landing e botões “Entrar no sistema”/“Criar minha conta” visíveis.
  - Rodar com `npm run test:e2e` (o `playwright.config.ts` sobe o dev server em
    `http://localhost:8080`).

### Teste manual em janela anônima

1. Abrir janela anônima e acessar `https://www.livreos.net/` → conferir landing, sem dados
   de empresa, com botões **Entrar no sistema** e **Criar minha conta**.
2. Conferir o destino do botão **Entrar no sistema** →
   `https://app.livreos.net/auth`.
3. Acessar `https://www.livreos.net/landing` → landing.
4. Acessar `https://www.livreos.net/login` → cair em `https://app.livreos.net/auth`.
5. Acessar `https://app.livreos.net/` → tela de login.
6. Acessar `https://app.livreos.net/dashboard` → redirecionar para `/auth`.
7. Tentar login com e-mail/senha inválidos → mensagem “Email ou senha incorretos”.
8. Login válido → dashboard; abrir uma rota interna e recarregar direto (F5) → continua
   autenticado.
9. Logout → volta para `/auth`; tentar `/dashboard` novamente → `/auth`.
10. Recuperação de senha: `/reset-password` → enviar link; abrir o e-mail e confirmar que
    o link abre `https://app.livreos.net/reset-password` com o formulário de nova senha
    (depende das Redirect URLs do Supabase).
11. Checkout público: abrir `https://www.livreos.net/checkout/<token>` → página carrega.
12. Cadastro: `https://www.livreos.net/cadastro-empresa` → formulário; link “Entrar” →
    `https://app.livreos.net/auth`.
13. Celular (DevTools 390px): landing sem overflow, botões visíveis; login utilizável.
