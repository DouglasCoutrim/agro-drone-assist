# Gate de recursos por plano — 2026-12-28

Risco nº 4 da auditoria da landing: o plano não limitava recurso. Fora
usuários e OS/mês, só cobranças tinham gate no servidor; Essencial usava
financeiro completo, anexos, relatórios e fiscal fora da tabela, o módulo
fiscal não tinha contador de 100 notas e VIP/cortesia era barrado em cobranças.

## Matriz aplicada (fontes)

`src/lib/plan-catalog.ts` (matriz pública) e
`docs/commits/matriz-publica-planos-2027.md`:

- **Essencial (bronze):** OS, clientes, estoque, orçamentos, financeiro
  básico, relatórios básicos. Sem contas a receber/pagar completas, cobranças,
  anexos, checklists e tags.
- **Profissional (prata):** + financeiro completo, contas a receber/pagar,
  cobranças, relatórios financeiros, anexos, checklists e tags.
- **Escala (ouro):** + relatórios avançados e suporte prioritário. Agenda/
  rotas, propostas, pedidos e integrações seguem condicionais na landing
  ("quando liberado"), sem recurso correspondente para liberar.
- **Notas fiscais:** módulo separado em qualquer plano (R$ 79,90/mês por CNPJ,
  até 100 documentos emitidos ou recebidos/mês). Sem módulo contratado a
  emissão é bloqueada; a 101ª nota do mês é bloqueada com mensagem de
  ampliação, sem alterar a OS/venda. Consulta e cancelamento de nota já
  emitida continuam livres.
- **Trial:** segue os recursos do plano escolhido (a empresa nasce com o slug
  do plano). O texto padrão "conheça o painel completo" virou "teste o plano
  escolhido"; se `site_config` em produção tiver o texto antigo, ajustar lá.

Conflito de fonte tratado sem inventar: `subscription_plans.features` do
prata/ouro já trazia `whatsapp_templates`/`mercado_livre` (e ouro `rotas`,
`whitelabel`, `api_rest`), embora a matriz pública trate integrações/WhatsApp
oficial como fora do plano ou contratação separada. As chaves legadas foram
preservadas para não retirar entitlement configurado pela administração; a
matriz pública continua sendo o que se vende.

## Desenho

- Helper puro único: `supabase/functions/_shared/plan-features.ts`
  (`resolvePlanFeatures`, `hasPlanFeature`, `fiscalUsageDecision`,
  `planUpgradeMessage`), usado pelo front (`useFeatureAccess`) e pelo
  servidor (`_shared/plan-gate.ts`).
- Entitlement fiscal é `organizations.fiscal_module_active`, ativado pela
  plataforma (toggle "Fiscal" em Admin → Empresas) quando o módulo é
  contratado. A preferência `add_notas_fiscais` do checkout continua não sendo
  entitlement. Tenant não se autoativa: os campos novos entraram em
  `protect_org_billing_fields()`.
- Contador fiscal: documentos do mês corrente em America/Sao_Paulo —
  emitidos (autorizado/cancelado/processando) + recebidos
  (`coalesce(recebido_em, data_emissao)`), como cobra a Focus.
- VIP e cortesia ativa liberam tudo, inclusive cobranças (correção do bug em
  que slug fora de bronze/prata/ouro caía para bronze no servidor).

## Onde o gate atua

- **Front:** rotas `/contas-pagar`, `/contas-receber`, `/cobrancas`,
  `/admin/configuracao-os`, `/fiscal/nfse`, `/fiscal/nfe/*`,
  `/estoque/importar-xml` mostram tela de upgrade com link para Assinatura
  (`ProtectedRoute requiredFeature`); itens fora do plano somem do menu
  (`navConfig.planFeature`); novo anexo bloqueado no diálogo (existentes
  continuam visíveis); `/financeiro`, `/relatorios` e `/fiscal/notas`
  continuam abertos porque a matriz inclui financeiro/relatórios básicos e a
  consulta de notas.
- **Servidor:** `create-customer-charge` (cobranças), `emitir-nfe-venda`,
  `emitir-nfse-os`, `emitir-devolucao-compra`, `emitir-devolucao-venda`
  (só ação `emitir`), `nfes-recebidas` (`sincronizar`/`buscar_chave`) e
  `ftp-upload` (anexos). Erro de banco no gate falha fechado.

## Clientes existentes (grandfathering)

Migration `20261228100000_gate_recursos_plano.sql` (idempotente, não aplicada
pelo agente): empresas existentes recebem `plan_features_snapshot` com todos
os recursos que já usavam e quem já emite/recebe nota (configuração fiscal
habilitada ou documento no histórico) nasce com o módulo fiscal ativo.
Empresa nova nasce com snapshot nulo e segue a matriz. Troca explícita de
plano (painel Master ou pagamento de plano diferente no webhook) limpa o
snapshot; renovação do mesmo plano preserva.

Impacto esperado: nenhuma empresa atual perde recurso ao aplicar a migration.
A AGROTECHNICA (VIP/cortesia e fiscal, conforme documentos do repo) continua
liberada; o contador de 100/mês passa a valer também para ela — se o arranjo
com a parceira que paga a Focus for diferente, ampliar a franquia é decisão
comercial antes de ela bater no limite.

## Ordem de deploy

1. Migration `20261228100000_gate_recursos_plano.sql` (cria colunas, matriz em
   `features`, snapshot e ativação fiscal de quem já emite).
2. Edge Functions: `create-customer-charge`, `emitir-nfe-venda`,
   `emitir-nfse-os`, `emitir-devolucao-compra`, `emitir-devolucao-venda`,
   `nfes-recebidas`, `ftp-upload`, `asaas-platform-webhook`.
3. Front.

Sem a migration, o front resolve pela matriz por slug e o servidor falha ao
ler as colunas novas — por isso migration primeiro. Front antes das functions
só esconde menu/rota; a emissão continuaria sem gate até o passo 2.
