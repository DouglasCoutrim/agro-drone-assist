# Relatório — Gestão do Site passa a editar todas as seções e textos da Landing

## Pedido
O painel administrativo tem a seção **Gestão do Site**, mas só permitia editar o hero e os contatos.
O pedido é que **cada componente e texto do site** possa ser editado pelo painel.

## O que ficou editável
Cada bloco da Landing agora tem uma chave própria em `site_config` (uma linha JSON por seção):

| Aba no painel | Chave em `site_config` | O que edita |
| --- | --- | --- |
| Hero | `landing_hero` | selo, título, destaque, descrição, botão principal, botão secundário, selos de confiança e legenda da demonstração |
| SEO | `landing_seo` | título da aba/redes e descrição para buscadores |
| Menu | `landing_nav` | links do menu superior (texto + destino) e botões de acesso (topo, logado e barra fixa do celular) |
| Segmentos | `landing_segments` | título, texto de apoio e cards de segmentos (adicionar/remover) |
| Módulos | `landing_modules` | selo, título, descrição e título/texto dos 5 cards do bento (ilustrações fixas) |
| Recursos | `landing_glossary` | selo, título, descrição e todos os termos do glossário (termo, texto e aba) |
| O sistema | `landing_system` | selo, título, descrição, chips esquerda/direita, card central (título, texto, etiquetas) e pilares |
| Planos | `landing_pricing` | textos da seção, opção de notas fiscais, nota de rodapé, catálogo por plano (nome, descrição, botão, "você pode", "não inclui"), bloco do módulo de notas fiscais, tabela de comparação (linhas e notas) |
| FAQ | `landing_faq` | rótulo, título, descrição, botão e lista de perguntas/respostas |
| Chamada final | `landing_cta` | selo, título, descrição, botão principal e link secundário |
| Rodapé | `landing_footer` | descrição, coluna de links (texto + destino), textos de acesso, direitos autorais e frase final |
| Contatos | `site_contact` | WhatsApp, e-mail, Instagram e endereço |

- Tokens nos textos: `{preco_notas}` (preço do módulo de notas fiscais) e `{ano}` (ano atual).
- Empresas com seção personalizada continuam lendo o padrão caso a chave não exista ou o valor
  seja inválido (parsers completam campo a campo).
- **Restaurar padrão** apaga a linha da seção no banco e volta aos textos originais.
- **Salvar seção** grava apenas a seção aberta, com validações mínimas (título/descrição/botão do
  hero, título de SEO e e-mail de contato).
- A troca entra no ar imediatamente (a Landing lê `site_config` ao carregar).

## Arquitetura
- **`src/lib/site-config.ts`** — tipos de todas as seções (`LandingHeroConfig`, `LandingNavConfig`,
  `LandingSegmentsConfig`, `LandingModulesConfig`, `LandingGlossaryConfig`, `LandingSystemConfig`,
  `LandingPricingConfig`, `LandingFaqConfig`, `LandingCtaConfig`, `LandingFooterConfig`,
  `SiteSeoConfig`, `SiteConfig`), padrões (`DEFAULT_LANDING_*` / `DEFAULT_SITE_CONFIG`),
  parsers (`parseLanding*`), `SITE_CONFIG_KEYS`, `readSiteConfig`, `serializeSiteSection` e
  `applySiteTokens`. O default do hero ganhou `ctaSecondary`, `trustItems` e `mockupCaption`
  (compatível com o formato snake_case já gravado).
- **`src/hooks/useSiteConfig.ts`** — busca todas as chaves de `SITE_CONFIG_KEYS` e devolve o
  `SiteConfig` completo (antes devolvia só hero e contato).
- **`src/pages/Landing.tsx`** — deixou de ter textos fixos: todas as seções, listas e CTAs vêm do
  `useSiteConfig`, com ícones/ilustrações mapeados por posição/id (`Segmentos`, `pilares`, `chips`
  e `modules.cards`). O efeito de SEO usa `seo.title`/`seo.description` (e o `track` de
  `landing_view` ficou em efeito próprio). `PlanComparison` recebe linhas, notas e nomes dos planos.
- **`src/components/plans/PlanComparison.tsx`** — props opcionais `rows`, `notes` e `planNames`
  (padrão continua sendo o catálogo público, então outros consumidores não mudam).
- **`src/components/admin/site/SiteFieldEditors.tsx` (novo)** — `TextField`,
  `StringListEditor` e `RecordListEditor` reutilizados pelo editor.
- **`src/components/admin/SiteTab.tsx`** — reescrito como editor em abas (12 seções), com
  salvar/restaurar por seção, confirmação ao restaurar (`useConfirm`, devolve o padrão) e
  `data-testid="site-tab-<seção>"` / `data-testid="site-save-<seção>"`.
- **`src/lib/site-config.test.ts`** — novos testes: padrões com `site_config` vazio, leitura das
  chaves novas, filtragem de itens vazios, merge de planos/comparação, serialização do hero e
  substituição de tokens.

## Banco
Nenhuma migration: `site_config` (key/value JSONB) já existia com leitura pública e a policy
`Platform admins can manage site_config` para escrita/remoção.

## Verificação
- `run_type_checks` sem erros nos arquivos alterados (restam 42 erros pré-existentes fora do escopo).
- `run_build` (produção, snapshot isolado) passou.
- Sem runner disponível para Vitest; os novos testes de `site-config.test.ts` não foram executados.

## Observações / limites
- Ilustrações decorativas (mockup do painel na primeira dobra e visuais internos dos cards de
  módulos) continuam fixas — apenas seus textos de apoio/títulos são editáveis.
- Textos calculados de preço (ex.: "equivale a R$ X/mês", "a cada 6 meses") continuam derivados
  dos números de `subscription_plans` + ciclo + add-on, não são literais.
- Sem e2e novo: o fluxo de edição exige usuário platform admin, que não é provisionado nos testes.
