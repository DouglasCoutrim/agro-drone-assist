# Landing comercial — reformulação visual premium

Data: 2026-12-26

## Problema

A landing anterior estava correta em conteúdo e roteamento, mas com aparência de template
básico: muito espaço branco, hero sem impacto, mockup simples, seções repetitivas e planos
densos. Não transmitia a percepção de um SaaS premium para tráfego pago.

## Nova direção visual

- **Hero escuro** (`#03140f`) com brilho verde da identidade LivreOS, grade sutil com máscara
  radial, headline em duas linhas com destaque em gradiente esmeralda → lima e CTAs claros
  (“Começar 7 dias grátis” e “Entrar no sistema”).
- **Mockup do painel em camadas:** janela com chrome de navegador, sidebar de módulos, KPIs,
  gráfico de faturamento, lista de OS com status e dois cards flutuantes com animação leve
  (pagamento recebido e estoque atualizado). Legenda “dados ilustrativos” — sem prova social
  inventada.
- **Faixa de segmentos** (escura) logo abaixo do hero, com quatro cartões compactos.
- **Seção de módulos em bento** (clara): Vendas/PDV, Estoque, Financeiro, Ordens de serviço e
  Clientes, cada um com um mini-widget visual próprio (PDV, barras de estoque, entradas x
  saídas, pipeline de OS e lista de clientes).
- **Bloco de amplitude** (escuro): hub “Base única de dados” cercado pelos módulos (Vendas,
  Estoque, Financeiro, Cobranças, Clientes, OS, Notas fiscais, Relatórios) + três pilares
  (base única, ativar sob demanda, acesso controlado).
- **Planos** (claro): cartões mais sofisticados, com o plano Prata em destaque (cartão escuro
  elevado, selo “Mais escolhido”), preço em destaque, limites e benefícios com leitura rápida.
- **FAQ** em duas colunas com `<details>` estilizados e CTA lateral.
- **CTA final escuro** com brilho e rodapé escuro estruturado (Produto / Acesso).
- **Celular como prioridade:** hero empilhado, mockup compacto, bento e planos em coluna
  única e barra fixa inferior com “Entrar” e “Testar grátis” (safe-area respeitada).
- **Animações discretas:** fade-up com `IntersectionObserver` (`Reveal`), flutuação leve dos
  cards do mockup e brilho pulsante — todas desligadas em `prefers-reduced-motion`.

## Arquivos

- `src/pages/Landing.tsx` — reescrito com a nova composição.
- `src/index.css` — bloco escopado `.lp-*` (fundo escuro, grade, flutuação, brilho, reveal e
  regras de `prefers-reduced-motion`).
- `docs/commits/landing-redesign-premium.md` — este relatório.
- `AGENTS.md` / `CONTEXTO.md` — registro breve da direção visual.

## Preservado

- Roteamento por domínio: botões de login usam `loginUrlFor` (em `www.livreos.net` apontam
  para `https://app.livreos.net/auth`); cadastro aponta para `/cadastro-empresa`.
- `data-testid` usados pelos testes e2e (`landing-page`, `landing-login-link`,
  `landing-signup-link`, `landing-app-link`, `landing-hero-login`, `landing-hero-signup`,
  `landing-faq-signup`, `landing-cta-signup`, `landing-footer-login`,
  `landing-footer-signup`) + novos `landing-mobile-login` / `landing-mobile-signup`.
- Analytics: `landing_view` no carregamento, `signup_start` nos CTAs e `pricing_view` quando a
  seção de planos entra na viewport.
- Dados de planos continuam vindo de `subscription_plans` (com fallback local) e a landing
  segue sem consultar tabelas de tenant (`useOrganization` não é usado).
- Nenhuma alteração em financeiro, fiscal, permissões, RLS ou banco.
