# Gestão do site — Landing passa a ler `site_config` (hero e contatos)

## Problema

A aba **Gestão do Site** do painel administrativo gravava em `site_config`
(`landing_hero` e `site_contact`), mas a página inicial pública (`Landing`) tinha
todo o conteúdo escrito no código. Ou seja: o formulário salvava valores que
ninguém exibia (inclusive o CTA secundário, que no site real é o botão de login).
Além disso, o registro `landing_hero` no banco ainda guardava um texto antigo
("A gestão completa da sua assistência técnica"), diferente do que o site mostrava.

## O que mudou

- **`src/lib/site-config.ts`** (novo): tipos `LandingHeroConfig` e `SiteContactConfig`,
  conteúdo padrão (`DEFAULT_LANDING_HERO`) igual ao que a Landing exibe hoje, parsers
  tolerantes a JSON parcial/ausente (`parseLandingHero`, `parseSiteContact`,
  `readSiteConfig`) e montagem de links (`whatsappUrl`, `instagramUrl`).
- **`src/hooks/useSiteConfig.ts`** (novo): lê `site_config` (`landing_hero` e
  `site_contact`) com fallback para o padrão enquanto a consulta não volta ou se falhar.
  A leitura anônima funciona pela policy pública de `SELECT` já existente.
- **`src/pages/Landing.tsx`**: hero (selo, título, destaque em gradiente, descrição e
  texto do botão principal) e contatos no rodapé (WhatsApp, e-mail, Instagram, endereço)
  passam a vir de `site_config`. Campos em branco simplesmente não aparecem (selo,
  destaque e contatos). Escapou o `supabase` importado e não usado e o `PUBLIC_PITCH`
  que só existia para o texto fixo do hero.
- **`src/components/admin/SiteTab.tsx`**: alinhado ao que o site realmente consome —
  removido o campo de CTA secundário (o segundo botão do hero é fixo: "Entrar no sistema"),
  carregamento usa os mesmos parsers/padrões da Landing, validação de título, descrição,
  texto do botão e e-mail, estados de salvamento por seção e mensagens via
  `getErrorMessage`.
- **`src/components/admin/ConfigTab.tsx`**: rótulos de auditoria para ações que já são
  gravadas no banco/Edge Functions e apareciam como texto cru:
  `trial_expired_blocked`, `tenant_password_reset_manual` e `subscription_canceled`.
- **`src/pages/AdminMaster.tsx`**: sidebar fixa no desktop (`md:sticky md:top-0 md:h-screen`),
  acompanhando a rolagem do conteúdo.
- **Banco:** `site_config.landing_hero` atualizado para o conteúdo que a Landing já exibia
  (badge, título "Menos planilhas.", destaque "Mais negócio.", descrição e CTA principal).
  Nenhuma alteração de policy/grants foi necessária (já havia leitura pública e escrita
  apenas para platform admin).
- **Testes:** `src/lib/site-config.test.ts` cobre parsers (valor ausente/inválido, JSON
  parcial, leitura das duas chaves) e normalização de links de WhatsApp e Instagram.

## Decisões

- O conteúdo padrão do hero fica numa única fonte (`src/lib/site-config.ts`) usada pela
  Landing e pelo painel — o formulário nunca abre vazio num banco recém-instalado.
- Contatos no rodapé são dados configurados pelo platform admin (não é prova social nem
  promessa de recurso), e só renderizam quando preenchidos.
- O CTA secundário do hero continua sendo o login (rota fixa); não virou campo editável
  para não permitir um texto que leve a uma rota errada.
- `landing_features` (conteúdo antigo de cards da landing) segue sem uso pela página atual
  e não é editado pelo painel.

## Verificação

- RPCs de cortesia/broadcast e payloads das Edge Functions (`admin-reset-tenant-password`,
  `generate-monthly-invoices`) conferidos contra `pg_proc` e o código em `supabase/functions/`:
  nomes de parâmetros (`_org`, `_plan_slug`, `_ate`), campos do body e colunas de `profiles`
  (`email`, `nome`) coincidem com o que o painel envia.
- Colunas de `site_config` (`key`, `value` jsonb), policies e grants de `anon`/`authenticated`
  conferidas por SQL.

## Pendente

- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e e2e (sem runner de
  comandos nesta sessão).
- Conferência visual: Landing (hero e rodapé) e aba **Gestão do Site** após salvar.
