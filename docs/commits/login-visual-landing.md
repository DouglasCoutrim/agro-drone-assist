# Login com a linguagem visual da landing

Pedido: “deixe a página de login com a mesma pegada visual que a landing page; só não deixe muito
escura e deixe o logo em destaque”.

## O que foi feito

- **`src/pages/Auth.tsx`** reescrito visualmente, mantendo o mesmo fluxo de autenticação.
  - Fundo claro `#f4f9f6` com `.lp-grid` (grade esmaecida) e brilhos `.lp-glow` esmeralda/lima —
    mesma base das seções claras da landing.
  - **Desktop (≥1024px):** cartão escuro `.lp-dark` arredondado ocupando a coluna esquerda, com o
    `LivreOSLogo` em destaque (`size="xl"`, `tone="onDark"`) e halo esmeralda atrás, headline
    “ERP Completo para Assistência Técnica” (o trecho final em gradiente esmeralda→lima), descrição
    e os cinco segmentos em chips translúcidos. A página continua clara: o escuro fica contido
    nesse cartão.
  - **Formulário:** cartão branco com borda suave e sombra da landing, eyebrow “Acesso ao sistema”,
    título “Entre na sua conta”, campos em `bg-[#f4f9f6]` com foco esmeralda, botão `Entrar` no
    gradiente esmeralda→lima (o mesmo CTA da landing) e o bloco “Criar conta grátis” em cinza-claro.
  - **Mobile:** sem painel escuro; logo (`size="lg"`, `tone="onLight"`), headline e descrição
    centralizados sobre o fundo claro, formulário em seguida e segmentos em cartões brancos.
- **`src/index.css`:** removido o bloco `.livreos-login*` do antigo visual “Liquid Glass / Water
  Droplet” (tokens, vidro, gotas, grid proporcional 1612×975, media queries e fallback). O estilo da
  tela agora usa utilitários Tailwind + `.lp-dark` / `.lp-grid` / `.lp-glow` já existentes
  (`.lp-*` têm `prefers-reduced-motion`).
- **`src/pages/Landing.tsx`:** o arquivo estava com marcadores de conflito de merge
  (`<<<<<<< HEAD` / `=======` / `>>>>>>>`), o que quebrava a compilação. Resolvido mantendo a versão
  nova (a que o usuário aprovou) e descartando o código antigo duplicado.

## O que não mudou

- Validação (Zod), `signIn`, mensagens de erro/sucesso, `livreos:remember`, aviso `?expired=1`,
  redirecionamento por perfil (platform admin → `/admin/dashboard`, demais → `/dashboard`).
- Textos de headline/descrição, os cinco segmentos e a ordem deles.
- Links `/reset-password` e `/cadastro-empresa`.
- Seletores usados por `e2e/login.spec.ts`: `login-screen`, `login-panel`, `login-form`,
  `login-submit`, `login-segments`, `.livreos-login__brand`, `.livreos-login__headline`,
  `.livreos-login__description`, `.livreos-login__segment`, checkbox `Lembrar-me`, botão
  `Mostrar senha` / `Ocultar senha`.

## Pendente (sem runner de comandos nesta sessão)

- `npm run lint`, `tsc` / `npm run build`, `npm test`, `npm run test:e2e`.
- Conferência visual em desktop (1024–1536+) e celular: logo em destaque, contraste do headline no
  painel escuro e ausência de rolagem horizontal.
- `public/livreos_login_background_clean.png` ficou sem uso (não foi apagado).
