# AGENTS.md — Projeto agro-drone-assist

## Armazenamento de imagens das OS (Supabase Storage)

As fotos anexadas nas ordens de serviço são gravadas no bucket **privado** `os-anexos`
do Supabase Storage, em uma pasta por empresa. Em `public.os_anexos` fica apenas o
registro + o **caminho** do objeto — nem URL pública, nem base64 no banco.

> **Histórico:** a primeira versão gravava na hospedagem via script PHP
> (`https://livreos.net/upload-os-image.php`) com FTP como fallback. Quando o
> `livreos.net` passou a servir o próprio SPA, qualquer caminho do domínio devolveu o
> `index.html` com HTTP 200, o `JSON.parse` da função quebrava e o upload morria em
> "Resposta inválida do servidor PHP". O caminho PHP/FTP está **retirado**: o arquivo
> `hosting/upload-os-image.php` foi **removido do repositório** em 2026-11-22 (tinha o
> `$SECRET` fixo no código) e a tabela `public.ftp_config` continua no banco sem nenhum
> leitor no código.

### Fluxo

1. Técnico clica em "Anexar Imagens" na OS → câmera do celular abre.
2. A imagem é comprimida no navegador (máx. 1200px, JPEG qualidade 0.7).
3. O navegador envia a imagem para a Edge Function `ftp-upload` via `fetch` (multipart).
4. A Edge Function autentica o JWT, confere que a OS é da empresa do usuário e sobe a
   imagem no bucket `os-anexos` em
   `{organization_id}/{ordem_servico_id}/{timestamp}_{arquivo}.jpg`, usando o token do
   **próprio usuário** (não a service role) para a policy de INSERT do bucket validar
   organização e papel.
5. A Edge Function grava o caminho do objeto em `public.os_anexos.url`.
6. A tela assina a leitura na hora (`createSignedUrls`, 7 dias) e usa a URL assinada no
   `<img>`; URL que expira não vira dado no banco. Excluir o anexo também remove o
   objeto do bucket.

### Estrutura dentro do bucket `os-anexos`

```
{organization_id}/          <- uma pasta por empresa
  {ordem_servico_id}/       <- uma pasta por OS
    {timestamp}_{arquivo}.jpg
```

O bucket é privado e as policies escopam por organização (`Org admin_tecnico upload`,
`Org members view`); excluir exige `admin`.

### Configuração

- Bucket `os-anexos` (privado). A policy de INSERT aceita caminho começando pela
  `organization_id` do usuário (ou pelo id da OS da organização); a de SELECT libera o
  `owner` do objeto e `admin`/`tecnico` da mesma organização.
- A policy de SELECT libera **qualquer membro da organização** dona do arquivo
  (policy `Org members veem anexos da organizacao`, criada em 2026-11-22), inclusive o
  papel `consulta`, que antes não conseguia assinar a URL e via a miniatura quebrada.
  A escrita continua exigindo `admin`/`tecnico`.
- `public.ftp_config` (linha `id = 1`) continua no banco apenas como histórico; nada
  mais a lê. A tabela está protegida (RLS ligada, sem policy, ACL só para `postgres` e
  `service_role`); em 2026-12-27 a senha e o `http_upload_secret` foram apagados
  (`password = ''`, `http_upload_secret = NULL`), restando só host/usuário/caminhos.

### Deploy

Função em `supabase/functions/ftp-upload/index.ts` — o nome é histórico; publicada
automaticamente ao salvar.

## LivreOS Copiloto operacional (confirmação segura)

- **Catálogo único de ações no backend**: `supabase/functions/_shared/actions.ts`.
  Cada ação define `name`, `risk`, `permission`, `requiresConfirmation`,
  `requiresTypedConfirmation`, `schema`, `preview` (sempre somente leitura) e
  `execute`. O frontend tem um espelho em `src/lib/ai-agent-actions.ts` só para
  exibição/validação de formulário — **o backend é a fonte de verdade**.
- **Ações pendentes**: tabela `ai_agent_pending_actions` (RLS por organização e
  usuário). Estados: `draft`, `awaiting_confirmation`, `confirmed`, `executing`,
  `executed`, `cancelled`, `expired`, `failed`.
- **Fluxo**: `livreos-agent` classifica a intenção (OpenRouter), consultas rodam
  direto; mutações geram prévia + linha pendente (hash SHA-256 do payload).
  `ai-agent-confirm` valida status/expiração/hash/permissão (exige digitar
  `CONFIRMAR` nas críticas) e move para `confirmed`. `ai-agent-action` faz claim
  atômico (`confirmed` -> `executing`), revalida tudo e executa. `ai-agent-cancel`
  encerra a pendência. `livreos-agent` também aceita `cancel_action`.
- **Dois clients**: executores recebem `ExecCtx { admin, caller, orgId, userId }`.
  `admin` (service_role) é usado para leituras/escritas filtradas por
  `organization_id`; `caller` (JWT do usuário) é usado nos RPCs oficiais que
  dependem de `auth.uid()` (ex.: `criar_venda`, `registrar_recebimento_os`,
  `pagar_conta_pagar`, `ajustar_estoque`, `cancelar_*`, `gerar_relatorio`).
- **Permissão igual à da tela (Lote 1, 2026-12-30)**: cada ação declara
  `access` (href da tela, papéis, operação, recurso do plano) e a decisão é
  única em `_shared/copilot-access.ts` (`decideCopilotAccess`): papel
  admin/tecnico/consulta (consulta nunca muta), telas bloqueadas em
  `user_permissions.rotas_bloqueadas` (admin passa, como na tela), empresa
  ativa (bloqueada/cancelada/trial vencido barra consulta e mutação; VIP/
  cortesia isenta) e recurso do plano via `_shared/plan-features.ts`.
  Catálogo ao modelo e executor usam a MESMA decisão, revalidada em
  `livreos-agent`, `ai-agent-confirm` e `ai-agent-action`. As colunas legadas
  `acesso_*` NÃO decidem mais nada no Copiloto — não reintroduzir. Limite de
  OS/mês do plano barra `criar_ordem_servico` antes da prévia.
- **Resolução sem UUID**: campos de entidade têm `entityFields` (id interno +
  campo `*_ref` com nome/número/telefone/documento como o usuário falou).
  `_shared/copilot-entities.ts` resolve dentro da organização antes da
  prévia; ambiguidade volta como `desambiguacao` com candidatos em botões
  (continuação `action_name/action_args`), não encontrado diz que não achou
  sem inventar registro, e o registro aberto na tela preenche o campo.
  Itens de venda pelo nome resolvem para produto/serviço do catálogo.
- **Idempotência**: chave derivada de empresa+usuário+ação+payload+dia
  (`deriveIdempotencyKey`); pedir duas vezes reaproveita a pendente, já
  executada não repete, confirmar/executar duas vezes responde sucesso sem
  reexecutar. Índice único parcial na migration
  `drizzle/migrations/0037_copiloto_pendentes_idempotencia.sql` (que também
  versiona `ai_agent_pending_actions`); ordem de deploy no arquivo.
- **Execução confirmada não falha na resposta (2026-12-30)**: o desfecho de
  `ai-agent-action` mora em `_shared/copilot-action-execution.ts`. A duração é
  calculada uma vez e sai como `duration_ms: durationMs` na auditoria e na
  resposta; nunca usar a forma abreviada `duration_ms` sem variável com esse
  nome, pois a mutação já gravou quando a resposta quebra. Erro interno ou em
  inglês vira português claro sem nome de variável, e falha ao gravar
  auditoria depois da execução não transforma sucesso em erro para o usuário.
- **Arquivo de relatório no chat (Lote 2, 2026-12-30)**: `gerar_relatorio`
  aceita `formato` texto/pdf/csv e filtro validado contra o catálogo da fonte.
  PDF/CSV são gerados no servidor (`_shared/copilot-report-file.ts`, jsPDF
  injetado pela `livreos-agent`) a partir da RPC chamada com o JWT do usuário,
  com a mesma permissão da tela e da fonte, e entregues em cartão de arquivo
  com URL assinada de 15 minutos do bucket privado `copiloto-arquivos`
  (migration 0038, sem policy para anon/authenticated, caminho
  `{organization_id}/{user_id}/{uuid}`, limpeza oportunista após 24h).
  Limites: texto 500 linhas, PDF 1.000, CSV 5.000, arquivo até 5 MB; relatório
  maior volta parcial com aviso, nunca promete o que não gerou. Auditoria
  grava só formato/tamanho/linhas, nunca URL nem caminho. Não mandar o usuário
  para a tela Relatórios para baixar o que o chat já gera.
- **Relatório organizado + arquivo garantido (2026-12-30)**: contas a
  receber/pagar são fontes de `gerar_relatorio` montadas da tabela (fora do
  catálogo da RPC), só em aberto por padrão, com permissão da tela de contas.
  Pedido explícito de PDF/CSV é corrigido no servidor (`routeFileRequest`):
  mesmo que o modelo escolha a consulta em texto, sai arquivo da fonte
  pedida; sem fonte identificável, pergunta em vez de gerar vendas. Chips de
  consulta inequívocos executam sem o modelo (`routeDeterministicConsult`).
  Resposta de consulta é lista markdown de verdade (`- item`, título em
  negrito, linha em branco): bullet `•` com quebra simples colapsava em
  parágrafo único no renderizador. Contas mostram total em aberto e
  vencidas; indicadores um por linha, português correto, sem feed cru.
- **Preview nunca executa e é fiel**: funções `prev*` só leem e montam
  `{ summary, warnings }` com tudo que será gravado — itens e total em
  venda/orçamento (preço do catálogo), antes → depois em edição, saldo
  depois em recebimento/pagamento, registro pelo nome em exclusão. Campo
  oculto relevante é defeito.
- **Auditoria minimizada**: `ai_agent_audit` (status
  `success|error|blocked`) grava ação, motivo, hash e `origem: "copiloto"`,
  sem mensagem, sem args e sem a prévia completa (PII).
- **Componentes UI**: `src/components/ai/Agent*.tsx` (`ActionPreview`,
  `ConfirmationDialog`, `RiskBadge`, `ActionResult`, `ActionError`,
  `MissingFields`). Página: `src/pages/LivreOSCopiloto.tsx`.
- **Habilitação por empresa**: `ai_agent_settings.enabled` é a chave do recurso.
  Salvar a chave OpenRouter (`ai-agent-config` ação `save`) apenas valida e grava
  a chave — **não habilita** o Copiloto. A ativação é explícita pela ação
  `set_enabled` (ou pelo Switch em `AiAgentConfigCard`, tela Empresa e fiscal) e
  só é aceita com `encrypted_api_key` preenchida; ao remover a chave o registro é
  apagado (desabilita). O Copiloto só aparece no menu (`navConfig` feature
  `copilot`), no botão flutuante e na página quando a RPC
  `public.copiloto_habilitado()` (SECURITY DEFINER, sem segredos) retorna true —
  consumida pelo hook `useCopilotEnabled` (TanStack Query, invalidado pela
  configuração). `livreos-agent`, `ai-agent-confirm` e `ai-agent-action` negam
  (403) quando o Copiloto não está habilitado, inclusive em continuações.
  Fonte única da regra nas Edge Functions: `_shared/copilot-gate.ts`
  (`copilotHabilitado` = chave salva + `enabled`; `podeHabilitarCopilot` = só
  exige a chave), coberta por `e2e-tests/copiloto-habilitacao.spec.ts`.
- **Modelo sempre Nemotron + contexto (2026-12-29)**: o OpenRouter usa sempre
  `nvidia/nemotron-3-ultra-550b-a55b:free` (`NEMOTRON_MODEL` em
  `_shared/copilot-core.ts`), nunca `openrouter/free` nem modelo digitado.
  Modelo salvo diferente migra com aviso na tela/configuração, sem troca em
  silêncio. A classificação valida contrato JSON (`parseClassification`),
  confiança abaixo de 0,6 pede esclarecimento com alternativas, e texto cru
  do modelo nunca chega ao usuário. O chat envia histórico (últimas 10) e
  contexto da tela (rota + registro aberto via `?os=`); o servidor injeta
  empresa, segmentos configurados, plano, usuário/papel e catálogo filtrado
  por permissão com descrição e enums. Auditoria grava confiança, tokens
  (`input_tokens`/`output_tokens`) e metadados, sem a mensagem nem args.
- **Chat sobre a tela, não página**: o Copiloto abre em tela cheia no celular
  e em painel lateral largo no desktop (`CopilotChatPopup` + `CopilotChat`),
  controlado pelo estado global `src/lib/copilot-chat.ts`
  (`openCopilotChat`/`closeCopilotChat`, `useCopilotChatOpen`). O mascote
  `src/assets/copilot-mascot.gif` é o botão flutuante (`FloatingCopilotButton`)
  e o ícone do Copiloto; o item do menu (`NavModules`, `feature: "copilot"`)
  chama `openCopilotChat()` em vez de navegar. `/copiloto` só abre o chat e
  redireciona para `/dashboard` (ou mostra “Copiloto não habilitado”); não
  recriar uma página de chat nem voltar à janelinha parcial que cobria ações
  da tela atrás. Texto do chat nunca expõe nome interno de ação/campo, UUID,
  JSON cru ou jargão; a tradução para português claro mora em
  `src/lib/copilot-presentation.ts` e o markdown é renderizado por
  `CopilotMessageContent`.

### Observações técnicas

- Extensão do arquivo é forçada para `.jpg` na Edge Function para evitar que um
  nome malicioso termine executável dentro da pasta pública (defesa em profundidade).
- Limite de 5 MB por imagem; a compressão no navegador mantém bem abaixo disso.
- A exclusão de um anexo apaga a linha em `os_anexos` e, em seguida, o objeto no
  bucket; se a remoção do objeto falhar, sobra um objeto órfão (a linha já foi apagada).

## Segurança no banco

- Função `SECURITY DEFINER` roda como o dono e **ignora a RLS**: se ela for exposta
  pela API, todo o controle de acesso precisa estar dentro dela. Antes de criar ou
  alterar uma, conferir a ACL em `pg_proc.proacl` — `=X/postgres` é o PUBLIC (qualquer
  role, inclusive `anon`) e `anon=X` deixa visitante sem login executar.
- RPC privilegiada termina com `REVOKE ALL ... FROM public, anon` e um `GRANT EXECUTE`
  só para quem realmente chama (`authenticated` e/ou `service_role`).
- RPC que recebe id de OS ou de empresa compara a organização do dono com
  `public.get_user_org_id(auth.uid())`. `auth.uid()` nulo é o caminho de Edge
  Function/cron (`service_role`) e `public.is_platform_admin(auth.uid())` é a exceção
  do admin da plataforma. Modelo: `os_commission_calc` / `os_commission_core`
  (guarda acrescentada em 2026-11-22).
- O papel `anon` **não** tem privilégio de escrita nem `EXECUTE` de RPC. O schema nasceu
  com o padrão do Supabase (tudo concedido a `anon`, `EXECUTE` via `PUBLIC`); em 2026-11-22
  isso foi revogado (`TRUNCATE`/`MAINTAIN` não passam por RLS, e as RPC `SECURITY DEFINER`
  davam para chamar sem login). Ficaram abertas a `anon` só `SELECT` nas tabelas e as 4
  auxiliares usadas em policies de RLS (`get_user_org_id`, `has_role`, `is_admin_or_tecnico`,
  `is_platform_admin`). Objeto novo aplicado por SQL: se for função chamada por policy, ela
  precisa de `GRANT EXECUTE ... TO anon`; se for RPC de app, só `authenticated`/`service_role`.
- **Segunda rodada da auditoria de isolamento (2026-12-27):** regras que não podem regredir:
  - Policy de escrita/leitura que usa `has_role(..., 'admin')` **sempre** soma
    `organization_id = get_user_org_id(auth.uid())` — `OR has_role(...)` solto vaza todos os
    tenants (foi o caso da SELECT de `admin_audit_log`, corrigida).
  - `registrar_recebimento_os` não é executável por `anon` (EXECUTE revogado de `anon`/`public`,
    mantido para `authenticated`/`service_role`) e a guarda interna só aceita `auth.uid()` nulo
    quando `auth.role() = 'service_role'` (PostgREST de Edge Function/cron), nunca visitante.
  - RPCs financeiras que usam o padrão `_uid is not null ...` dependem do REVOKE de `anon`:
    não devolver EXECUTE a `anon`/`public`.
  - `fiscal_regras`: SELECT só da própria organização ou das linhas globais
    (`organization_id IS NULL`); sem policy de platform admin em linhas de tenant.
  - `reverter_alteracao`: só admin da própria organização, compara `audit_trail.organization_id`
    com `get_user_org_id(auth.uid())`, aceita apenas tabelas da whitelist com `organization_id`,
    usa SQL parametrizado (`jsonb_populate_record`), nunca `value::text` concatenado, e recusa
    reversão quando o `antes` contém valores mascarados (`***`).
  - Helpers internos `SECURITY DEFINER` sem guarda própria (`reservar_numero_nfe`,
    `tech_sale_commission`, `recalcular_contas_apos_estorno`, `recalc_os_commission_internal`,
    `repassar_os_sem_recebimento`) têm EXECUTE só para `service_role`. `venda_linha_calcular` é
    chamado por `criar_venda`/`editar_venda` (SECURITY INVOKER) e por isso valida
    `_organization_id = get_user_org_id(auth.uid())` por dentro.
  - `organizations`: gatilho `protect_org_billing_fields` bloqueia plano/status/cortesia/bloqueio/
    VIP/limites/`owner_id`/`slug`/`cancel_at_period_end`/`canceled_at` para usuário autenticado
    que não é platform admin (service role e painel admin continuam podendo). `profiles` também
    protege `nivel_tecnico` e `valor_hora_tecnica` (só admin da própria org altera).
  - `anon` não tem privilégio em tabela nenhuma de `public` além de `SELECT` em `site_config` e
    `subscription_plans` (landing/checkout), e não executa RPC além dos 4 helpers de policy.
  - Na `storage.objects` do bucket `os-anexos`, DELETE exige `admin` **e** que o caminho/OS/anexo
    pertença à organização do usuário.
  - Avaliação de separação física: o admin da plataforma já tem identidade própria em
    `platform_admins` e dados de plataforma em tabelas próprias (`tenant_invoices`,
    `checkout_sessions`, `payment_webhook_events`, `subscription_plans`, `site_config`, `wiki_*`,
    `relatorio_fontes`, `admin_audit_log`). Só `organizations`, `profiles`, `user_roles` e
    `support_*` são metadados de tenant lidos pelo painel — mantidos por RLS, sem duplicar tabelas.
- **Terceira rodada (auditoria de Edge Functions + resíduos, 2026-12-27):**
  - `organizations` **não** tem mais policy `ALL` para dono/tenant (`"Gerenciamento total da
    própria empresa"` e `"Authenticated can insert organizations"` removidas). Dono só lê a
    própria org (`get_user_org_id`) e atualiza (`owner_id = auth.uid()`, com o gatilho de
    billing bloqueando plano/status/valores). INSERT/DELETE de organização é só platform admin
    ou service role (`signup-tenant`). Não recriar policy `ALL` em `organizations`.
  - `authenticated`/`anon` não têm `TRUNCATE`, `REFERENCES` nem `TRIGGER` em tabela nenhuma de
    `public` (as migrations 0031/0035 tinham `GRANT ALL` em `contas_receber`, `contas_receber_os`,
    `recebimentos_os_lotes` e `ai_agent_pending_actions`; revogado). Usar somente CRUD.
  - `registrar_recebimento_os_lote` compara a org da primeira OS com `get_user_org_id` **antes**
    de consultar a chave de idempotência/devolver dados; chamada cross-tenant é recusada.
  - **Segredos de gateway (Asaas/Mercado Pago) ficam em `empresa_gateway_credenciais`**
    (RLS admin-only), nunca em `empresa_config` (que qualquer membro lê): `IntegracoesFinanceiras`
    grava/ lê a tabela nova e limpa `empresa_config.gateway_clientes_credentials` para
    `asaas`/`mercadopago`; PIX manual (dado público ao cliente) continua em `empresa_config`.
    `create-customer-charge`, `asaas`, `asaas-tenant-webhook`, `mercadopago-webhook` e
    `asaas-customer-sync` leem a tabela nova com fallback para a coluna legada.
  - Tokens da Focus NFe existem só no Vault (`focus_token_*_secret_id`): as colunas legadas em
    texto puro de `nfe_config` e de `nfe_config_backup_20261111` foram anuladas em 2026-12-27
    (`withFocusToken`/`get_focus_token` já leem do Vault; o `audit_row` mascara `token` como
    `***`). Não gravar token em texto puro nem reintroduzir fallback de leitura legado sem
    aprovação. `ftp_config.password` também foi esvaziada.
  - `signup-tenant` com `CAPTCHA_SECRET` configurado exige `captchaToken` e falha fechado (hoje o
    segredo não está configurado e falta o widget no formulário — pendência registrada).
  - `api/index.ts` valida que `checklist_equipamento_tipo_id`, `cliente_id`, `tecnico_id`,
    `ordem_servico_id` e `usuario_id` enviados pertencem à org do chamador.
  - `vw_comissoes_tecnico` não tem `GRANT SELECT` para `authenticated`/`anon` (só funções
    `SECURITY DEFINER` filtradas por org leem). Views expostas ao app devem usar
    `security_invoker=true` ou filtro explícito.
- **Quarta rodada (resíduos de isolamento, 2026-12-27):**
  - `audit_valor` mascara também `credential` (inglês), além de `senha`/`password`/`token`/
    `secret`/`api_key`/`chave`/`credencial`/`certificate`/`authorization`/`asaas`/`xml`/`payload`.
  - `confirmar_recebimento_os` exige `tecnico_id = auth.uid()` **e**
    `organization_id = get_user_org_id(auth.uid())`.
  - Ações do Copiloto (`_shared/actions.ts`) que gravam com service role validam contra
    `ctx.orgId` todo id de referência recebido do payload (técnico, cliente, OS, fornecedor);
    `criar_venda` valida `cliente_id` contra `_org` antes de inserir. Idempotência de
    `ai-agent-action` filtra por organização.
  - **`os-anexos`: policies de `storage.objects` não podem consultar `os_anexos.url`** (o campo
    é gravável pelo usuário). As policies usam somente pasta da org ou id de OS da org; o
    trigger `protect_os_anexos_url` deriva `organization_id` da OS e exige caminhos dentro de
    `{organization_id}/...` (http(s) legado permitido).
  - `asaas-tenant-webhook` e `mercadopago-webhook` são funções públicas (`verify_jwt = false`)
    autenticadas por segredo/HMAC, sem exigir `Authorization: Bearer` (Asaas/MP não mandam JWT).
    Mercado Pago: `x-signature` é `ts=...,v1=...` separado por vírgula; `data.id` vem da
    query/body; sem `MP_WEBHOOK_SECRET`/`WEBHOOK_SECRET` a função responde 503 (fail-closed).
  - Push: `push_dispatch_tokens` (RLS ligada, sem policies, sem grant de API),
    `consume_push_dispatch` só `service_role`, e `trg_send_web_push` envia
    `{notification_id, dispatch_token}` para `send-web-push` (sem depender de segredo no Vault).
  - `asaas/index.ts`: chave global é sandbox quando começa com `$aact_hmlg`.
  - Filhos de OS/estoque (`itens_os`, `os_checklist_itens`, `os_historico`,
    `movimentacoes_estoque`): o gatilho `protect_os_child_org` deriva a org da OS/item pai,
    recusa divergência (`42501`) e valida produto/serviço/item de estoque/checklist/nota. Não
    gravar filho com `organization_id` próprio apontando para OS/item de outro tenant;
    `os_historico` não tem mais a policy de INSERT redundante.
- Edge Function nova importa `corsHeaders` de `_shared/cors.ts`, que devolve
  `Access-Control-Allow-Origin: '*'`. Motivo: o cabeçalho é estático e o mesmo app roda
  em produção (`https://livreos.net`), no preview do editor e em domínios próprios; com
  uma origem só, o navegador bloqueia o preflight e o front mostra "Failed to fetch" sem
  mensagem do servidor. A fronteira de segurança é o JWT verificado dentro da função —
  CORS não autentica. `ALLOWED_ORIGIN` continua exportado (valor `*`) porque 8 funções
  montam o próprio `corsHeaders` com ele.

## Prazo e atraso da OS

- Fonte única da regra: `src/lib/os-prazo.ts` (`calcularPrazoOS` / `osEmAtraso`).
  Nunca comparar `data_previsao` direto na tela — uma OS recém-recebida aparecia
  como atrasada antes mesmo do diagnóstico.
- Fases: **diagnóstico** (`recebido`, `aberta`, `aguardando_diagnostico`) vence em
  `data_entrada + prazo_diagnostico_horas` (coluna nova em `ordens_servico`, padrão
  **48h**, ajustável por OS pelo técnico); **aprovação** (`aguardando_aprovacao`) não
  corre prazo; **entrega** (demais status abertos) usa `data_previsao`; **encerradas**
  nunca atrasam.
- O prazo por OS é editável no formulário da OS e no diálogo de detalhes; o painel do
  técnico (`get_technician_dashboard`) devolve `prazo_diagnostico_horas` para o cálculo
  no cliente.

## Recebimento de OS (parcial/total) e contas a receber

- Todo recebimento de OS passa pelo RPC `public.registrar_recebimento_os`
  (`SECURITY DEFINER`, guarda de organização **e** de papel admin/técnico por dentro).
  Ele lança a receita em `financeiro` e faz upsert da conta a receber do saldo.
  Helper no front: `registrarRecebimentoOS` em `src/lib/os-billing.ts`.
- Tabela `contas_receber`: `valor` = total da OS, `valor_recebido` = soma paga,
  `saldo` (coluna gerada) = em aberto; `status` `aberto`/`quitado`/`cancelado`;
  guarda `vencimento`, `condicoes_pagamento` e `equipamento` (um por OS — `ordem_servico_id` é único).
- Regra: recebimento **parcial** deixa a OS **em aberto** (não muda o status) até quitar;
  a conta a receber vira o valor a cobrar depois. Pagamento total pode avançar o status.
- `fetchOsComValores` (mesmo arquivo) agora devolve `totalPago` e `saldo` (antes só `pago`);
  a tela de Financeiro lista o saldo em aberto e permite "Receber".
- **Ponto único de recebimento na tela de OS**: o botão **"Receber OS"** (ao lado de
  "Agrupar em orçamento") abre `src/components/os/ReceberOSDialog.tsx`, que lista as OS com
  saldo em aberto (fonte: `fetchOsComValores`) e permite selecionar **uma ou mais**. No modo
  "total" cada OS é quitada pelo próprio saldo; no modo "parcial" o valor informado é
  **rateado entre as OS selecionadas em cascata** (mais antigas primeiro, cada uma quitada
  pelo próprio saldo), com prévia "Como será aplicado". Cada lançamento chama
  `registrarRecebimentoOS` (mesmo RPC) **sempre por OS** — não existe recebimento em grupo,
  pois é o `ordem_servico_id` do lançamento que alimenta badge, comissão e `contas_receber`.
- **Regra de mesmo cliente**: só é permitido agrupar OS **do mesmo cliente**, tanto no
  orçamento quanto no recebimento. No `AgruparOSDialog` isso é garantido pela consulta (o
  cliente é escolhido antes e as OS são filtradas por `cliente_id`). No `ReceberOSDialog` a
  lista é agrupada por cliente e, ao marcar a primeira OS, as OS dos outros clientes ficam
  **bloqueadas** (checkbox desabilitado + aviso com botão "Limpar").
  A opção "Registrar Recebimento" foi **removida** do menu de ações da OS e do detalhe da OS
  (e o antigo `PaymentConfirmDialog`, que ficou sem uso, foi apagado).

## Contas a pagar

- Tela `/contas-pagar` (`src/pages/ContasPagar.tsx`, item "Contas a Pagar" no grupo
  Financeiro, `requiredPermission="acesso_financeiro"`): CRUD de despesas com fornecedor,
  categoria, valor, vencimento e recorrência (semanal/mensal/anual), filtro por status
  e KPIs (a vencer, atrasado, pago no mês, total em aberto).
- A tabela `public.contas_pagar` já existia (migration `20260919230049`) com RLS; ganhou
  `valor_pago`, `saldo` (coluna gerada), `observacoes` e `updated_at`, a policy de DELETE
  que faltava (havia grant sem policy) e a RPC `public.pagar_conta_pagar`.
- Pagamento (parcial ou total) passa por `public.pagar_conta_pagar`: soma `valor_pago`,
  grava a nota em `observacoes` e marca `status = 'pago'` só quando o saldo zera (parcial
  fica `pendente`/`atrasado`). "Reabrir" zera `valor_pago` e o `data_pagamento`.
- **O pagamento não lança nada em `financeiro` de propósito**: o DRE
  (`get_dre_simplificada`) lê as despesas operacionais de `contas_pagar` com `status = 'pago'`
  (receitas vêm de `financeiro`). Lançar nos dois lugares duplicaria a despesa.
- A tabela é financeira: `anon` não tem acesso (SELECT revogado).

## Contas a receber (tela)

- Tela `/contas-receber` (`src/pages/ContasReceber.tsx`, item "Contas a Receber" no grupo
  Financeiro logo após "Contas a Pagar", `requiredPermission="acesso_financeiro"`): lista
  as contas de `public.contas_receber` com KPIs (a vencer, atrasado, recebido, total em
  aberto), filtro por status e busca por descrição/cliente/OS.
- Regras de exibição em `src/lib/contas-receber.ts` (com teste): `saldoEmAberto`,
  `estaAtrasada` (aberta + vencimento vencido + saldo), `estaQuitada` e
  `calcularKpisContasReceber`. "Atrasada" é leitura do saldo, não um status gravado — a
  coluna `status` só tem `aberto`/`quitado`/`cancelado`.
- **Recebimento de conta ligada à OS** usa o mesmo RPC `registrar_recebimento_os` (fonte
  única do valor da OS). **Conta avulsa** (sem OS, criada na tela): o recebimento lança a
  receita em `financeiro` e atualiza `valor_recebido`/`status` no front, mesmo padrão já
  usado pela tela de Financeiro.
- Contas ligadas à OS têm o **valor travado** no formulário (vem da OS). Não há exclusão:
  correções são `status = 'cancelado'` (com "Reabrir"), para não apagar registro financeiro.

## NF-e recebidas (Focus NFe / MDe)

- Tabela `public.notas_recebidas` — colunas reais: `chave` (44 dígitos, com CHECK),
  `nome_emitente`, `documento_emitente`, `valor_total`, `data_emissao`, `situacao`,
  `manifestacao`, `nfe_completa`, `versao`, `digest_value`, `tipo_nfe`, `payload`,
  `recebido_em`, `atualizado_em` e `nota_compra_id`. Única por (`organization_id`, `chave`).
  **Não existem** `chave_acesso`, `numero`, `serie`, `cnpj_emitente`, `situacao_sefaz`,
  `manifestacao_destinatario`, `tem_xml`, `importada` nem `xml_conteudo`. Conferir o
  esquema antes de mexer aqui: o erro `column notas_recebidas.chave_acesso does not exist`
  nasceu de código escrito contra um esquema que nunca existiu no banco.
- A Edge Function `nfes-recebidas` é a fronteira: grava as colunas reais e devolve para a
  tela `numero` (nNF, dígitos 26 a 34 da chave) e `importada` (`nota_compra_id != null`)
  **derivados**, porque não são colunas. A tela `ImportarXmlNfe` não deve consultar
  `notas_recebidas` com nomes inventados.
- O XML não é guardado no banco: cada download é lido da Focus; ao obter o XML completo a
  função marca `nfe_completa` e, quando registra Ciência da Operação, `manifestacao`.
- O cursor da sincronização incremental vive em `public.sincronizacao_nfe_recebidas`
  (`ultima_versao`, `ultima_consulta`, `status`), uma linha por organização.

## Regra de comissão da OS

- **Fonte única de valor:** `public.os_commission_calc(_os_id)` (leitura) e
  `public.os_commission_core(_os_id, _force)` (grava). Nenhuma tela calcula o valor por conta
  própria: `src/lib/commission.ts` é só o espelho da tela, travado nos mesmos exemplos por
  `src/lib/commission.test.ts`. Mudou a regra? Mude os dois lados e os testes.
- **Fórmula:** base = **soma dos serviços** — as peças não entram e o desconto do cabeçalho
  **não** reduz a base (é concessão da loja, não do técnico); imposto =
  `nfe_config.nfse_aliquota` sobre a base, **só quando a OS tem nota emitida** e descontado
  antes da divisão, então cada lado absorve metade do ISS; saldo = base − imposto −
  `itens_os.custo_servico` (nunca negativo); loja = metade do saldo; comissão = o resto.
  `valor_os` continua no retorno só para a tela mostrar quanto o cliente pagou.
- **Não existe taxa sobre OS sem nota** (retirada em `drizzle/migrations/0034`, aplicada em
  2026-12-01): sem nota, o técnico fica com a metade exata do saldo.
  `empresa_config.commission_no_note_fee` e `ordens_servico.commission_no_note_fee` continuam
  no banco só como histórico das OS calculadas pela regra antiga — a regra não lê mais esses
  valores.
- **A tela não fala em "regra nova"**: `CommissionBreakdown` mostra o cálculo da regra para a
  OS em aberto (é o valor gravado nela) e a comissão gravada para a congelada. Divergência
  entre as duas é assunto da Conferência da comissão (`/comissoes`), não um aviso no detalhe
  da OS.
- **Congelamento:** OS concluída grava o rateio em `ordens_servico.commission_*` e não muda mais
  sozinha. Reprocessar é decisão explícita do gestor: "Recalcular em lote" em `/comissoes`
  (`relatorio_impacto_comissao` + `recalcular_comissoes_em_lote`), que lança ajuste
  (`commission_adjustments`) para as OS já pagas em vez de corrigi-las em silêncio.
- **Ajuste manual** (`commission_override`, só admin) substitui a comissão calculada: a loja
  absorve a diferença e `taxa_sem_nota` fica 0.

## Menu de navegação

- Fonte única: `src/components/layout/navConfig.ts` (`navSections`). `Sidebar.tsx`,
  `BottomNav.tsx` e `NavModules.tsx` apenas renderizam o que vem de lá, e a tela de
  permissões (`PermissionTree.tsx`) monta a árvore de checkboxes a partir do mesmo
  arquivo.
- As oito áreas são: Início, Oficina, Vendas, Notas Fiscais, Estoque, Financeiro,
  Configurações e Ajuda. Cada assunto mora num lugar só: emitir, importar XML e devolver
  nota fica em **Notas Fiscais**; dinheiro fica em **Financeiro**; material, fornecedor,
  transportadora, ferramenta e demonstração ficam em **Estoque**.
- **Menu híbrido (escolha de Douglas, 2027-01-01)**: celular é Modelo B, gaveta por
  tarefa **Atender, Vender, Controlar e Configurar** (`taskGroups`/`taskSectionsForRoles`
  no `navConfig`, um grupo aberto por vez, busca no topo, toque mínimo de 44px);
  computador é Modelo C, trilho de assuntos + painel com busca, **favoritos e recentes**.
  Os grupos de tarefa cobrem os 39 itens exatamente uma vez (teste trava cobertura e
  duplicidade) e usam o mesmo filtro de papel, tela bloqueada, Copiloto e plano do menu
  por assunto — reagrupar nunca cria rota, permissão ou gate novo.
- **Favoritos e recentes** (`src/lib/nav-preferences.ts` +
  `useNavPreferences`): preferência local ao navegador, chave por usuário + empresa
  (`livreos:nav-pref:v1:<user>:<org>`), sem migration. Sem empresa identificada nada é
  lido nem gravado, e a leitura descarta href que papel, bloqueio ou plano escondeu —
  favorito nunca fura permissão nem vaza entre empresas. Teto de 8 favoritos e 6
  recentes; recente que já é favorito não repete no painel.
- **Menu sempre escuro (pedido de Douglas, 2027-01-01)**: gaveta do celular,
  trilho/painel do computador e menu administrativo usam os tokens `sidebar`
  (fundo escuro da marca) com logo `tone="onDark"`; nunca aplicar logo ou item
  pensado para fundo escuro sobre o fundo claro padrão de gaveta/diálogo.
  Busca, grupos, item ativo, favoritos e recentes mantêm contraste legível
  (trava em `src/lib/menu-contrast.test.ts`).
- **Tirar um item do menu não remove a rota.** As rotas continuam todas em `src/App.tsx`.
  Consequências de tirar um item: ele deixa de ser destacado no menu, sai da árvore de
  permissões da Equipe (bloqueios antigos daquele href ficam inertes no banco) e
  `pageTitleFor` passa a resolver o título pela rota base.
- Ao tirar um item, entregue um caminho alternativo se a tela continuar necessária (foi
  o caso de "Meu Financeiro", que virou botão no painel do técnico).

## Dependências

- `package.json` tem um bloco `overrides` com `"cross-spawn": "^7.1.0"`. O pacote é dependência
  transitiva (`eslint` e `foreground-child`, ambos pedindo `^7.0.6`) e a 7.0.6 tinha execução de
  comando arbitrário no Windows quando um argumento não confiável chegava a um `.bat`/`.cmd`
  (CWE-78). **Não remova o override**: sem ele o lock volta para 7.0.6, porque os pais continuam
  aceitando a faixa antiga. Versão resolvida: 7.1.2 (só dependência de desenvolvimento).

## Histórico de migrations

Existem duas pastas de migrations e elas **não** são equivalentes:

- `drizzle/migrations/` — pasta em que o projeto **escreve** (0000 a 0032). É o registro das
  mudanças feitas aqui. O `meta/_journal.json` e os snapshots param no `0023`: de `0024` em diante
  os arquivos são escritos à mão, sem `drizzle-kit generate`.
- `supabase/migrations/` — 88 arquivos gerados pelo CLI, congelados em 2026-10-03. Fica como
  **arquivo morto**: nada é acrescentado nem apagado ali.

Consequências práticas:

- O banco **não** tem esquema de controle de migrations (`supabase_migrations` não existe): o que
  está aplicado só se sabe inspecionando objetos.
- **Não rode `supabase db push`** contra produção: sem histórico no banco ele tentaria reaplicar os
  88 arquivos antigos.
- **Não rode `drizzle-kit generate`**: o snapshot para no `0023`, então ele diffs a partir dali e
  reemitiria mudanças já aplicadas.
- Mudança de banco se faz escrevendo `supabase/APROVACAO_*.sql`, mostrando o SQL, aplicando com
  aprovação e registrando o mesmo comando em `drizzle/migrations/NNNN_*.sql`.
- A migration `supabase/migrations/20260618123536_...sql` tem `TRUNCATE` de 23 tabelas e
  `DELETE FROM auth.users`, mas é **opt-in**: só executa com `platform_config.allow_full_reset`
  ligado, e essa tabela não existe no banco. Rodá-la hoje não apaga nada.


## Padrão sistêmico de listagens e tabelas

A partir de 2026-12-01, novas listagens devem reutilizar `src/components/data-table/` e, quando aplicável, `PremiumTable`. O cabeçalho deve diferenciar-se dos registros por meio de `bg-muted`, borda inferior reforçada e texto de maior contraste; status de negócio continuam representados por `Badge`, não pela cor integral da linha. Tabelas semânticas legadas recebem os tokens globais de listagem em `src/index.css`, enquanto grids manuais devem usar `data-table-grid-header` e `data-table-grid-row`. O padrão mobile oficial para listagens principais é resumo da linha com detalhes expansíveis. Exceções precisam ser documentadas no componente.

- **Painel administrativo também é sistema**: tabela larga do Admin Master não pode depender só de rolagem lateral no celular. Empresas, detalhe da empresa, recebimentos, margem e auditoria usam `AdminMobileList`/`AdminMobileCard` abaixo de `md` e mantêm a tabela no desktop, com as mesmas ações e alvo tocável mínimo de 44px. Correção de responsividade só na tela principal não fecha a tarefa; inventariar usuário, landing, checkout, Copiloto e admin.
- **`RecordList` sem filtros**: `filters` e `onFilterChange` são opcionais (padrão `{}` e no-op). Listagens que não usam filtros estruturados (ex.: Estoque/Inventário) podem omitir as props — nunca acessar `Object.values(filters)` sem o default do componente.
- **`useUrlState`**: a gravação na URL só chama `navigate` quando a query string realmente muda. `navigate` muda de identidade a cada navegação no React Router; regravar a mesma URL re-dispara o efeito em loop (o app inteiro navegava sem parar e gerava `page_view` em série). `useAnalytics` conta `page_view` apenas quando o `pathname` muda.

### Contrato de listas/toque/tabelas mobile (Lote 2 UX, Issue #60, 2026-12-31)

- **`PremiumTable` mobile por papel de coluna**: toda chamada marca
  `mobileRole` — `summary` no título (primeira coluna `summary`) e no
  valor/status que o acompanha à direita, `action` na coluna de ações
  (sempre visível, fora do expandir, alvo mínimo de 44px) e o resto é
  detalhe expansível. Sem marcação vale só a compatibilidade antiga (duas
  primeiras colunas + coluna "ações"); chamada nova sem `mobileRole` é
  defeito. Ligadas neste lote: Contas a Pagar/Receber, Financeiro,
  Orçamentos, Vendas (vendas/ganhos/notas), despesas do técnico,
  Fechamento do dia e Parceiros (fornecedores/transportadoras).
- **Erro não é lista vazia**: chamada de lista passa `error` + `onRetry`
  (estado próprio com "Tentar novamente"), `filtered` + `onClearFilters`
  quando o vazio vem de busca/filtro/aba e `resetKey` (busca/filtro/aba)
  para voltar à primeira página e fechar detalhes. Onde a tela só tinha
  toast de carga, cria-se `loadError` mínimo na tela — sem mudar regra,
  tenant ou permissão — e o toast de carga sai para não duplicar o estado
  de erro. No `RecordList` vale o mesmo: `error` real (nunca `error={null}`
  com toast escondendo a falha), `onErrorRetry` religando a consulta e
  `toastOnError={false}`; `getRowLabel` humano (nome/descrição) onde há
  seleção em massa, para o leitor de tela não anunciar UUID.
- **Busca/filtro externo à lista**: campo de busca e select de filtro fora
  da tabela não usam `h-9`/`text-xs` crus — `min-h-11` + `text-base` no
  celular (44px e sem zoom do iOS) e o denso anterior só de `md:` para cima
  (`md:h-9 md:min-h-0 md:text-xs`; no `SelectTrigger`, `sm:min-h-11` segura
  os 44px até o `md`, porque a base libera em `sm:`). Ação local pequena de
  linha não força `h-7`/`h-8`: sem a altura crua, a base do `Button`
  (`sm`/`icon`) dá 44px no celular e o desktop denso de volta.
- **Toque na base, 44 no desktop só onde é intencional**: `Button sm` é
  44px no celular e 40px (`h-10`) no desktop; `icon` idem com `min-w-11`.
  Quem precisa de 44px também no desktop força `sm:min-h-11` (e
  `sm:min-w-11` no ícone) explicitamente — feito onde o `min-h-11` antigo
  já valia fora do celular (ações compartilhadas cartão+tabela de
  Notas Fiscais e empresas do admin, cartões mobile do admin até `md`,
  CTA primário do extrato de OS). Não varrer `min-h-11` às cegas: em botão
  de tamanho padrão ele é redundante (`h-11`).
- **Ícones de ação pelo mapa único** (`src/lib/action-icons.ts` +
  `ActionIconButton`/`kind` no `RecordList`): ver = olho, editar = lápis
  (`Pencil`, nunca o ícone `Edit` do lucide), excluir = lixeira vermelha
  (`text-destructive` no ícone). Botão só-ícone migra para
  `ActionIconButton` onde o layout não muda ou o ganho é claro (rótulo
  acessível); botão com texto mantém o texto, com o ícone no padrão.
  Olho de mostrar/ocultar senha/chave **não** migra (não é ação de ver
  registro). O teste de fonte em `src/lib/action-icons.test.ts` barra
  regressão: sem import/uso de `Edit`, sem `<Trash2>` sem vermelho e sem
  `icon: Trash2` fora da allowlist justificada (ícone branco sobre botão
  `destructive` em `fiscalShared` e o próprio mapa único).
- **Resíduos conhecidos (não corrigidos neste lote, não fingir que sim)**:
  a consulta de OS busca só pelo número (placeholder honesto "Filtrar por
  número da OS...") e a coluna Cliente perdeu o `sortable` porque
  `cliente` não é coluna de `ordens_servico` e ordenar quebrava a
  consulta — busca por cliente/defeito e ordenação por nome exigem
  consulta própria; a paginação/total da lista de OS (`total` =
  `ordens.length`) e a reação da consulta a busca/página/ordenação/
  filtros precisam de validação própria. No Estoque, Produtos e
  Inventário dividem os itens da mesma página server-side (filtro local
  por finalidade, `total` = tamanho filtrado, mesma
  paginação/busca/ordenação e mesmo erro nas duas listas) — separar as
  consultas é lote próprio. Ícones densos de admin/diálogo (ex.: Wiki,
  anexos de OS) ganharam só o vermelho, sem migração de layout.

### Fundação visual (fonte, escala, superfícies)

- **Fonte única**: `Plus Jakarta Sans` em toda a interface, carregada por `<link>` no
  `index.html` (com `preconnect`), nunca por script — o carregamento via JS deixava um
  flash de fonte do sistema. `JetBrains Mono` só para código, número de OS/documento e
  valores tabulares (`font-mono tabular-nums`). `DM Sans` e `Syne` foram retiradas: o
  `body` declarava `DM Sans` e anulava a fonte definida no Tailwind.
- **Escala tipográfica** (fonte única: regras `h1`/`h2`/`h3` em `src/index.css`):
  título de página **22px no celular / 28px no desktop** (`PageHeader` repete a escala),
  título de seção **18px**, título de card **15px**, texto comum **14px**, apoio **12–13px**,
  valores de KPI **24–26px com `tabular-nums`**. Os títulos usam **px**, não rem: o `html`
  muda de 14px a 16px conforme a largura, e em rem a mesma classe renderizava tamanhos
  diferentes por tela. Não reintroduzir `clamp()` nos títulos.
- **Módulo no cabeçalho**: `PageHeader` aceita `eyebrow` (nome do módulo, maiúsculas em
  verde) acima do título. É o único lugar do título de página — telas novas não devem
  montar `<h1>` próprio.
- **Superfícies (linguagem do login/landing, 2026-12-26)**: canvas claro `#f4f9f6`
  (token `--background`) com grade esmaecida (`.lp-grid`) e brilhos `.lp-glow` atrás do
  conteúdo (`MainLayout` e `AdminMaster`). Cards brancos `rounded-2xl` com
  `border-emerald-950/[0.07]` e sombra `shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)]`
  (hover: `hover:-translate-y-0.5 hover:border-emerald-600/25 hover:shadow-[0_34px_70px_-34px_rgba(4,120,87,0.4)]`).
  É o que `PremiumCard`, `KpiCard` e `DataTableShell` já aplicam — telas novas devem usar
  esses componentes em vez de recriar o cartão. Sidebar e cabeçalho móvel usam o verde
  profundo `#03140f` (tokens `--sidebar-*`), com brilho esmeralda no topo da sidebar. O
  botão flutuante “Adicionar” da `BottomNav` usa o gradiente esmeralda→lima do CTA do login
  (`from-emerald-400 to-lime-300 text-emerald-950`). Pílula só para badge, filtro e seletor —
  não arredondar cards nem botões em pílula.
- **Tokens**: `--background` `#f4f9f6`, `--foreground` `#06231a`, `--primary` esmeralda
  (hsl 161 94% 25%), `--border` com tinta esmeralda, `--radius-card: 1rem`,
  `--primary-glow` (emerald-400) para gráficos/sparklines e `--gradient-brand` com o
  `#03140f`. O tema é forçado claro em `useTheme`.
- **Cor por token**: `primary`, `foreground`, `muted`, `success`/`vc-green`,
  `warning`/`vc-amber`, `info`/`vc-blue`, `destructive`, `border`, `card`. Os tokens
  `--green/--amber/--red/--blue/--slate` (e as variantes `-light`/`-text`) têm valor
  próprio no `.dark`; sem isso o status ficava ilegível no tema escuro. Evitar paleta
  crua (`text-gray-900`, `bg-emerald-600`) e não colorir linha inteira de tabela.
- **Cards não são recolhíveis por padrão**: `PremiumCard` só mostra "Encolher" com
  `recolhivel` explícito (ou dentro de um bloco do painel, que já tem o próprio
  controle). Antes todo card virava configurável e poluía a tela.
- **Sidebar**: os grupos abertos ficam no `localStorage` (`livreos:nav-grupos-abertos`) e
  a chave do grupo é só o título da seção — trocar de rota não remonta o menu nem fecha o
  que o usuário abriu. O item ativo usa fundo suave + barra verde à esquerda, em vez de
  preencher a linha inteira de verde.

### Padrão visual das telas (referência aprovada)

As telas seguem este desenho, de cima para baixo: **cabeçalho**, **indicadores** e **cartão da lista**.

- **Cabeçalho**: usar `PageHeader` (`src/components/layout/PageHeader.tsx`) — título em
  `font-display text-2xl font-bold` + subtítulo cinza + ações à direita. Fica **direto sobre o
  fundo** (sem cartão em volta). Passe `dataTour` para manter a âncora dos tours de ajuda.
- **Indicadores**: `KpiCard` (premium) no formato rótulo cinza / valor grande em negrito /
  rodapé curto colorido. **Sem ícone** e sem fundo tonal; o `color` pinta apenas o rodapé.
  Os props `icon`/`delay` seguem aceitos por compatibilidade, mas não são renderizados.
- **Cartão da lista**: `DataTableShell` + `DataTableToolbar` (título + `N registros` + ação
  primária verde) e `PremiumTable`. Cabeçalho da tabela em `bg-secondary` (verde claro),
  rótulos maiúsculos em negrito, linhas separadas por borda fina.
- **Paginação**: `RecordPagination` com "Exibindo X–Y de Z registros", seletor de itens por
  página e **páginas numeradas** (a atual em verde).
- **Status da OS**: usar `OsStatusBadge` (`src/components/os/OsStatusBadge.tsx`) — pílula
  arredondada em **verde cheio com texto branco em negrito**; status de espera
  (aguardando diagnóstico/aprovação/peça) em verde claro com texto verde; cancelada em
  vermelho. Os selos curtos "Pago" (verde) e "Parcial" (âmbar) acompanham a pílula na
  mesma célula.
- Botões primários usam `gradient-primary`; ícones são sempre `lucide-react`.

Páginas com identidade própria (login, landing, PDV, Oficina ao Vivo, Central de Ajuda,
painel do Admin Master) ficam fora deste padrão.

### Landing pública (www.livreos.net)

- Direção visual própria: hero escuro (`#03140f`) com brilho verde, mockup de painel em
  camadas, bento de módulos, glossário de recursos, bloco de amplitude, planos com destaque no
  Profissional, comparação de planos, FAQ e CTA final escuro. Seções alternam fundo escuro e claro.
- Estilos escopados em `src/index.css` com prefixo `.lp-*` (`lp-dark`, `lp-grid`, `lp-glow`,
  `lp-float`, `lp-reveal`), todos desligados em `prefers-reduced-motion`. Não criar utilitário
  global para a landing.
- Manter `data-testid` (`landing-page`, `landing-*-link`, `landing-hero-*`,
  `landing-footer-*`, `landing-faq-signup`, `landing-cta-signup`, `landing-mobile-*`) e o
  roteamento por domínio (`HostLink` + `loginUrlFor`/`appUrlFor`). A landing consulta apenas
  `subscription_plans` — nunca dados de tenant.

## Domínios e roteamento público x app (www x app.livreos.net)

- **Um build, dois domínios:** `www.livreos.net` (e o apex `livreos.net`) é o site
  comercial; `app.livreos.net` é o login e o sistema autenticado. A decisão é feita no
  React por `window.location.hostname` com os helpers puros de `src/lib/host-routing.ts`
  (`isAppHost`, `isPublicSiteHost`, `rootSurfaceFor`, `loginUrlFor`, `appUrlFor`), cobertos
  por `src/lib/host-routing.test.ts`. Hosts unificados (localhost, preview, domínio
  próprio) continuam servindo as duas superfícies na mesma origem e usam rotas relativas.
- **Rotas:** `/` renderiza `Landing` no site público e `Auth` (login/dashboard conforme a
  sessão) em `app.livreos.net` (`RootEntry`); `/landing` e `/auth` continuam existindo;
  `/login` redireciona para o login e `/app` para o sistema. Nenhuma rota interna foi
  movida para `/app` — `/dashboard`, `/ordens-servico`, etc. permanecem nos caminhos atuais.
- **Autenticação não duplicada:** `ProtectedRoute` continua sendo a única barreira. No
  domínio público ele redireciona para `https://app.livreos.net<mesmo caminho+query>` sem
  renderizar a rota; nos demais hosts, sem sessão vai para `/auth`. Links de login/retorno
  usam `HostLink` + `loginUrlFor` (em `www` apontam para `https://app.livreos.net/auth`).
- **Landing sem dados de tenant:** a landing só consulta `subscription_plans` (catálogo
  público) e usa apenas `useAuth()` para saber se há sessão; não usa `useOrganization`.
- **Fallback de SPA:** `public/_redirects` (Netlify/Cloudflare Pages) e `public/.htaccess`
  (Apache/LiteSpeed) versionados; Lovable Publishing já aplica fallback automático. O
  `server.allowedHosts` do `vite.config.ts` libera `www.livreos.net`/`app.livreos.net` no
  dev server para os testes e2e com `--host-resolver-rules`.
- **Configuração externa (documentada em `docs/hospedagem-dominios.md`):** DNS de `www` e
  `app` apontando para a mesma publicação; Redirect URLs do Supabase Auth incluindo
  `https://app.livreos.net/**` e `https://www.livreos.net/**`. Nada disso é alterado pelo
  código.

## Catálogo público de planos (matriz 2027)

- **Fonte única de conteúdo:** `src/lib/plan-catalog.ts` — nomes públicos (`bronze` → Essencial,
  `prata` → Profissional, `ouro` → Escala), frases, listas “Você pode”, itens não incluídos,
  tabela de comparação (`PLAN_COMPARISON_ROWS`), glossário (`FEATURE_GLOSSARY`), oferta do módulo
  fiscal (`NOTAS_FISCAIS_INFO`) e FAQ (`PUBLIC_FAQ`). Landing, cadastro, onboarding, checkout e
  Assinatura consomem esse arquivo; não duplicar listas de recursos nas telas.
- **Fonte única de números:** `subscription_plans` via `src/hooks/usePublicPlans.ts`
  (`mergePublicPlans` combina preço/limites do banco com o catálogo). `FALLBACK_PLAN_NUMBERS` só
  vale se a consulta falhar. Preço/limite de plano não é constante de tela.
- **Slugs são contrato:** `bronze`, `prata`, `ouro` são usados por `organizations.plan`,
  `signup-tenant`, `create-subscription-checkout`, `create-customer-charge`, `create-user`,
  `public-checkout` e webhook. Renomear plano é mudar `name`/conteúdo; trocar slug quebra dados.
- **Glossário da Landing:** `FEATURE_GLOSSARY` traz `group` (`cadastros`, `vendas`,
  `atendimento`, `financeiro`, `gestao`); `GLOSSARY_GROUPS` define as abas e
  `groupGlossaryItems` agrupa. A seção `#recursos` usa `GlossaryTabs` (abas compactas) para
  não alongar a página — não voltar para grade longa nem accordion de 18 linhas.
- **`subscription_plans.features` é permissão**, não vitrine: controla entitlements (ex.:
  `cobrancas_asaas` na `create-customer-charge`). Não usar o array para montar card público nem
  alterá-lo por causa de texto comercial.
- **Regras de comunicação da matriz:** `—` na comparação sempre vira “Não incluído neste plano”;
  recursos condicionais aparecem como “quando liberado/publicado” ou “contratado separadamente”;
  nunca anunciar “OS ilimitadas” (Escala tem limite técnico de 2.000/mês), API REST, white label
  incluso, WhatsApp oficial, Mercado Livre ou suporte 24h; botão evita “Assinar agora”.
- **Notas fiscais:** apenas texto informativo (`Até 100 notas fiscais emitidas ou recebidas por
  mês, para 1 empresa.`, contratado separadamente). Contador/limite de notas não foi implementado.
- **Comparação visual:** `src/components/plans/PlanComparison.tsx` (tabela no desktop, blocos
  expansíveis no celular) é reutilizada pela landing (`#comparar`) e pelo diálogo da Assinatura.
- **`public-checkout` (info/create):** além de `slug` e `nome`, devolve `mensal`, `max_users` e
  `max_os_per_month` dentro de `plano`; a tela de checkout usa fallback se a função estiver
  defasada.
- **Ciclos de pagamento:** `BILLING_CYCLES` (mensal 0%, semestral 10%, anual 20% no valor do plano)
  e `computePlanPrice` vivem em `src/lib/plan-catalog.ts` e espelham a regra de `public-checkout`,
  `create-subscription-checkout` e `asaas-platform-webhook`. Landing e cadastro levam
  `ciclo=mensal|semestral|anual` na URL; `signup-tenant` grava o ciclo em `checkout_sessions` e em
  `organizations.billing_cycle`.
- **Módulo de notas fiscais (add-on):** `NOTAS_FISCAIS_MODULE` = **R$ 79,90/mês por CNPJ**
  (decidido por Douglas em 2026-12-28), contratado separadamente. Landing e cadastro têm a
  caixa “Incluir módulo de notas fiscais” que soma o valor na simulação (sem desconto do ciclo) e
  envia `notas_fiscais=1` / `add_notas_fiscais` até `checkout_sessions.add_notas_fiscais`. O módulo
  **não é cobrado nem ativado automaticamente**: o link de pagamento cobre apenas o plano e a
  contratação é feita com o suporte. Não transformar essa preferência em entitlement sem antes
  criar cobrança recorrente e ativação seguras.
- **Limite de pessoas do Escala:** 50 pessoas (`subscription_plans.max_users` = 50; fallback em
  `useUsageLimits`, `create-user` e `FALLBACK_PLAN_NUMBERS` também 50).

## Checkout e assinatura da plataforma

- **A fatura manda:** `tenant_invoices` guarda o que foi comprado (`plan_slug`, `billing_cycle`,
  `valor`, `competencia`) e é a fonte usada por `asaas-platform-webhook` para ativar a empresa
  (`status = active`, `subscription_status = active`, desbloqueio, `plan`/`plan_id`,
  `monthly_fee`, limites, `cycle_discount`, `next_due_date = pagamento + meses do ciclo`). Não
  alterar `organizations.plan/billing_cycle` antes do pagamento confirmado.
- **Webhook:** autentica pelo token do painel; acha a fatura por `asaas_charge_id`, por
  `externalReference` = id da fatura (formato do `create-subscription-checkout`) ou por
  `tenant:<org>:<competencia>`. Evento já `processed` é `idempotent`; evento que falhou/ficou em
  `processing` é reprocessado na retentativa. Ao confirmar pagamento cancela as outras faturas em
  aberto da mesma competência.
- **Uma cobrança em aberto por empresa/competência:** `create-subscription-checkout` e
  `public-checkout` chamam `_shared/platform-invoices.ts` (`cancelarFaturasEmAberto`) antes de
  emitir nova cobrança (DELETE no Asaas quando há `asaas_charge_id`; mantém a fatura se o Asaas
  não confirmar). Fatura sem cobrança/link nasce `cancelado` — não fica pendente para bloquear o
  cliente.
- **`_shared/subscription-cycle.ts`** centraliza meses/desconto/valor/avanço de vencimento
  (`mensal` 1/0%, `semestral` 6/10%, `anual` 12/20%), espelhando `src/lib/plan-catalog.ts`
  (teste de consistência em `src/lib/subscription-cycle.test.ts`).
- **`_shared/asaas-customer.ts`** é o único lugar que monta o cliente Asaas do tenant: usa
  `organizations.asaas_customer_id`, depois busca por CPF/CNPJ e e-mail, e cria com o cadastro
  completo (`externalReference: org:<id>`). `asaas-admin`, `create-subscription-checkout`,
  `generate-monthly-invoices` usam esse helper; o `public-checkout` reaproveita o cliente da
  empresa quando quem paga é a própria empresa (mesmo CPF/CNPJ).
- **Rotina mensal (`generate-monthly-invoices`):** pula teste grátis vigente e empresa com
  `next_due_date` posterior ao vencimento da fatura; usa o ciclo da empresa para valor e
  `billing_cycle`; fatura sem cobrança nasce `cancelado` e não conta como existente na
  competência (permite nova tentativa).
- **Bloqueio (`check-overdue-tenants`):** só considera faturas com `asaas_charge_id` ou
  `payment_url`; não bloqueia quem tem fatura `pago` na mesma competência; mantém o bloqueio de
  `status = 'trial'` com `trial_ends_at` vencido.
- **Telas:** `/assinatura` (rota `allowBlocked`, exige admin) mostra a faixa de situação
  (teste/ativa/cancelada/bloqueada) e recarrega a página quando o polling confirma o pagamento;
  `/mensalidade-em-atraso` leva para `/assinatura` (quem está bloqueado assina por lá) e tem
  "Já paguei — atualizar acesso".

### Cancelamento e suspensão por cancelamento

- **Cancelar = agendar para o fim do período pago:** `organizations.cancel_at_period_end` (default
  `false`) + `canceled_at`. `cancel-subscription` (`{ action: 'cancel' }`) mantém o acesso até
  `next_due_date` (preenche com `addCycleMonths(hoje, cycle)` se estiver vazio), não mexe em
  `status`/`subscription_status`. Teste grátis (ou período já vencido) cancela na hora
  (`status = 'canceled'`, `blocked_reason` próprio).
- **Reativar sem cobrança:** `cancel-subscription` com `{ action: 'reactivate' }` só limpa
  `cancel_at_period_end`/`canceled_at` quando `status = 'active'`. O botão **Reativar assinatura**
  substitui o "Plano atual" no cartão do plano atual em `/assinatura`.
- **Fim do período:** `check-overdue-tenants` suspende quem tem `cancel_at_period_end = true` e
  `next_due_date < hoje` (`status = 'canceled'`, `subscription_status = 'canceled'`, `blocked_at`,
  `blocked_reason`, `cancel_at_period_end = false`; auditoria
  `subscription_canceled_effective`). `canceled` agora **bloqueia de verdade** no
  `ProtectedRoute` (redireciona para `/mensalidade-em-atraso`, salvo `allowBlocked`) e é excluído
  de `generate-monthly-invoices` — não deixar `canceled` voltar a significar "acesso livre".
- **Nada de cobrança para quem cancelou:** `generate-monthly-invoices` filtra
  `cancel_at_period_end = false`. Pagamento confirmado no webhook limpa `cancel_at_period_end` e
  `canceled_at` (reativação por novo plano).
- **Proteção:** `cancel_at_period_end` e `canceled_at` estão em `protect_org_billing_fields`
  (tenant não altera pela Data API). Ações do painel (desbloquear/reativar, alterar plano,
  conceder cortesia) limpam o agendamento; `OverviewTab` exclui agendadas do MRR.

## Cadastro de tenant (self-signup)

- **Formulário completo:** `src/pages/CadastroEmpresa.tsx` coleta nome da empresa, CPF/CNPJ,
  responsável, e-mail, celular/WhatsApp, telefone fixo, CEP (autopreenchido pelo ViaCEP), rua,
  número, complemento, bairro e cidade, mais o consentimento de marketing
  (`marketing_opt_in`, desmarcado por padrão). Máscaras/validações vêm de
  `src/lib/formatters.ts` (`formatCpfCnpj`, `formatPhone`, `formatCep`, `validateCpfCnpj`).
- **Persistência:** `signup-tenant` revalida no servidor (CPF/CNPJ com dígitos verificadores,
  celular, CEP e endereço) e grava em `organizations` (`documento`, `email_contato`, `celular`,
  `telefone`, `cep`, `endereco`, `numero`, `complemento`, `bairro`, `cidade`,
  `marketing_opt_in`, `marketing_opt_in_at`), além de `empresa_config`
  (`cnpj`, `telefone`, `endereco` compostos) e `profiles.telefone`. Esses dados são a base para
  e-mail marketing, SMS e WhatsApp.
- **Asaas:** `asaas-admin` (`loadOrgForCustomer`/`customerPayload`) envia ao cliente da
  plataforma `email`, `cpfCnpj`, `mobilePhone`, `phone`, `address`, `addressNumber`,
  `complement`, `province` e `postalCode`; o `externalReference` continua `org:<id>` (o
  "Identificador externo" não é pedido ao usuário).
- **Painel:** `TenantsTab` exibe contato, endereço e o consentimento de marketing no diálogo da
  empresa.

## Painel administrativo (platform admin)

- **Acesso:** `/admin/dashboard` com `ProtectedRoute requiredPlatformAdmin`; abas por query
  `?tab=overview|tenants|plans|recebimentos|checkout|support|broadcast|wiki|site|config`
  (`AdminMaster` + `PlatformSidebar`). `recebimentos` e `checkout` renderizam o mesmo
  `RecebimentosTab` com `initialTab` diferente (Faturas / Checkout).
- **Somente painel:** o platform admin nunca renderiza telas de tenant — `ProtectedRoute`
  redireciona para `/admin/dashboard` quando `isPlatformAdmin` e a rota não é
  `requiredPlatformAdmin`. O `useOrganization` mantém `loading = true` até o resultado
  corresponder ao usuário atual (`resolvedUserId`); decidir com `isPlatformAdmin=false`
  antes da consulta era o que jogava o admin para `/dashboard` no F5.
- **RLS de platform admin só nas tabelas do painel:** `organizations`, `profiles`,
  `user_roles`, `tenant_invoices`, `checkout_sessions`, `payment_webhook_events`,
  `subscription_plans`, `support_tickets`/`support_messages`, `site_config`,
  `platform_admins`, `admin_audit_log`, `wiki_*` e catálogos globais (`relatorio_fontes`;
  em `fiscal_regras` o platform admin só alcança as linhas globais `organization_id IS NULL`,
  nunca as regras de um tenant). As tabelas operacionais dos tenants (`ordens_servico`, `itens_os`,
  `clientes`, `orcamentos`, `financeiro`, `itens_estoque`, `movimentacoes_estoque`,
  `os_anexos`, `os_historico`, `contas_receber`, `contas_receber_os`, `empresa_config`,
  `notifications`, `audit_trail`, faturas de saque/comissão) **não** têm política para
  platform admin — não recriar sem necessidade real do painel. A conta do platform admin
  também não deve ter papéis de tenant em `user_roles` nem `profiles.organization_id`.
- **Isolamento entre tenants na RLS:** toda política de tabela com `organization_id` usa
  `get_user_org_id(auth.uid())`. Nunca usar `has_role(auth.uid(),'admin')` sozinho (a
  política antiga `"Admins view all organizations"` deixava qualquer admin de tenant listar
  todas as organizações — removida em 2026-12-27). `profiles` só pode ser inserido pelo
  próprio usuário com `organization_id IS NULL` (ou por admin da própria org/platform admin);
  vínculo a um tenant é feito por admin/service role. Helpers `notify_org_all`,
  `notify_org_role` e `notify_user` não têm `EXECUTE` para `authenticated` (uso interno por
  gatilhos/RPCs `SECURITY DEFINER`).
- **Papéis:** papéis de usuário ficam em `user_roles`; `profiles` **não** tem coluna `role`.
- **Resolução da empresa (`useOrganization`, 2027-01-01):** a empresa do usuário resolve em
  camadas (`src/lib/organization-resolution.ts`): `profiles.organization_id`, RPC
  `get_user_org_id` (mesma fonte da RLS) e, por último, `organizations.owner_id = usuário`
  com exatamente uma empresa (mais de uma é ambiguidade, ninguém escolhe pela pessoa).
  Falha na checagem `is_platform_admin` **não** aborta a empresa — antes ela devolvia
  organização nula com o perfil vinculado e só a tela que depende do objeto (Dados da
  Empresa) quebrava, enquanto as telas que leem pela RLS seguiam normais. O hook expõe
  `organizationId` separado da linha de `organizations`: empresa identificada com linha
  invisível ainda lê `empresa_config` pelo id. Resultado incompleto (falha de leitura)
  não vai para o cache e o "Tentar novamente" de Dados da Empresa recarrega a resolução
  (`recarregarOrganizacao`), não só a configuração. Sem empresa em nenhuma camada, a
  mensagem diz se foi falha de leitura, ambiguidade ou falta de vínculo — nunca sugere
  que o cadastro foi apagado nem manda sair e entrar quando isso não resolve.
- **Carregando não é erro nem vazio (2027-01-01):** sessão resolvendo
  (`useAuth.loading`, incluindo o papel em `user_roles`) e empresa resolvendo
  (`useOrganization.loading`, regra pura `carregandoOrganizacao`) são estado de
  carregando em todo o sistema — nunca "sem empresa", "sem permissão", lista
  vazia ou plano padrão. Hook que depende da empresa espera `orgLoading` antes
  de desligar o próprio `loading` ou limpar dado (`useEmpresaConfig`,
  `useOrgSegments`, `useChecklistConfig`, `useUsageLimits`, `useVendasData`,
  `useTeamMembers`, `useFeatureAccess`, `usePermissions`). Erro só aparece
  depois que a resolução termina sem empresa ou a leitura falha de verdade;
  nova tentativa volta a carregando sem piscar o erro anterior. Com dado já
  carregado da mesma empresa, recarga em segundo plano não volta para
  esqueleto nem troca conteúdo por erro (`apresentacaoEmpresaConfig`).
  `PremiumTable`/`RecordList` já têm precedência carregando > erro > vazio:
  quem chama passa `loading` incluindo `orgLoading`/query desabilitada
  (`enabled: !!organization?.id` tem `isLoading=false` enquanto espera).
  Busca com debounce liga o carregando ao digitar, não depois do debounce.
- **Leitura de pagamento:** `checkout_sessions`, `payment_webhook_events` e `admin_audit_log`
  têm policy de `SELECT` para `is_platform_admin(auth.uid())` (e `GRANT SELECT` para
  `authenticated` nas duas tabelas de pagamento). Escrita continua restrita a RPC/Edge
  Function/service role — o painel é somente leitura nelas.
- **Planos:** o painel edita nome, preços, `max_users`, `max_os_per_month`, `active`,
  `visivel_publicamente` e `cobravel`. `slug` não muda após criado (é contrato do checkout) e
  `features` é permissão — aparece somente leitura.
- **Cortesia:** sempre pelos RPCs `conceder_cortesia` / `revogar_cortesia` (plano com
  `cobravel = false` + data final). **Plano comercial:** `organizations.plan_id/plan/monthly_fee/
  max_users/max_os_per_month` + status ativo, limpando campos de cortesia.
- **Assinatura do Asaas:** a chave de API da conta da plataforma é cadastrada no painel
  (`ConfigTab`, ação `save-credentials` da `asaas-admin`). A função valida a chave em
  `GET /myAccount` antes de salvar, criptografa com AES-GCM (segredo
  `AI_AGENT_ENCRYPTION_KEY` ou `SUPABASE_SERVICE_ROLE_KEY`) e grava em
  `public.platform_asaas_credentials` (linha única `id = 1`, RLS ligada sem policies, ACL só
  service role — nem `authenticated`/`anon` nem platform admin leem direto). A chave nunca
  volta para o navegador; o painel mostra apenas `key_hint`, ambiente, conta e data. A mesma
  linha guarda o token de autenticação do webhook (`encrypted_webhook_token`), gerado pela
  ação `generate-webhook-token`, exibido em texto puro **uma única vez** ao platform admin e
  nunca mais; o `asaas-platform-webhook` lê por `loadPlatformAsaasWebhookSecret` e usa
  `PLATFORM_ASAAS_WEBHOOK_SECRET`/`WEBHOOK_SECRET` apenas como fallback. O painel também
  mostra a URL do webhook (`/functions/v1/asaas-platform-webhook`), o último evento, os
  ambientes usados nas faturas e o log de auditoria (`admin_audit_log`). Não recriar a tela
  `platform_config` (tabela não existe).
- **Ambiente do Asaas da plataforma:** `supabase/functions/_shared/platform-asaas.ts`
  (`loadPlatformAsaasConfig`) é a fonte única: lê e descriptografa a credencial do painel e,
  se não houver, cai para `PLATFORM_ASAAS_API_KEY` (ou `ASAAS_API_KEY`). O ambiente é deduzido
  do prefixo: `$aact_hmlg` = sandbox (`api-sandbox.asaas.com/v3`), resto = produção; gravar
  `tenant_invoices.asaas_environment`. Usam a chave da plataforma: `asaas-admin`,
  `create-subscription-checkout`, `generate-monthly-invoices`, `public-checkout` e o fallback
  global de `asaas` (apenas platform admin). Não voltar a ler a chave direto de `Deno.env`
  nessas funções. `status active = false` em `subscription_plans` bloqueia venda/checkout do
  plano.
- **Faturamento:** "Gerar faturas do mês" chama `generate-monthly-invoices` (rotina mensal);
  ciclos semestral/anual entram pelo checkout da assinatura.
- **Cliente Asaas por tenant:** `organizations.asaas_customer_id` (+ `asaas_customer_synced_at`,
  `asaas_customer_error`) guarda o cliente da empresa na conta Asaas da plataforma; gatilho
  `protect_org_asaas_fields` só deixa platform admin (JWT) ou service role alterar esses campos.
  Toda operação privilegiada com o Asaas no painel passa pela Edge Function `asaas-admin`
  (`status`, `save-credentials`, `generate-webhook-token`, `create-customer`, `sync-customers`,
  `sync-invoices`, `cancel-invoice`, `sync-subscription`), que exige `platform_admin`. Asaas é a fonte de verdade
  das cobranças; `tenant_invoices` é espelho, e o efeito de negócio do pagamento
  (plano/bloqueio) continua no `asaas-platform-webhook`.
- **Tipos gerados:** `src/integrations/supabase/types.ts` está defasado (faltam
  `checkout_sessions`, `payment_webhook_events`, colunas de cortesia/planos e os RPCs de
  cortesia). Nessas consultas o padrão é cast `as any` no builder; ao regenerar os tipos,
  remover os casts.
- **Gestão do Site:** `site_config` é o conteúdo real da Landing, uma linha JSON por seção
  (`landing_hero`, `landing_seo`, `landing_nav`, `landing_segments`, `landing_modules`,
  `landing_glossary`, `landing_system`, `landing_pricing`, `landing_faq`, `landing_cta`,
  `landing_footer`, `site_contact`). Padrões, tipos, parsers (`parseLanding*`), o mapa
  `SITE_CONFIG_KEYS`, `readSiteConfig` e `serializeSiteSection` ficam em
  `src/lib/site-config.ts`, compartilhados pela Landing (`useSiteConfig`) e pelo `SiteTab`
  (editor em abas, salvar/restaurar por seção). Textos com preço usam tokens `{preco_notas}`
  e `{ano}` resolvidos por `applySiteTokens`. Os defaults das seções vêm de
  `src/lib/plan-catalog.ts` (FAQ, glossário, planos, comparação, notas fiscais) — ao mudar o
  catálogo, os padrões acompanham; o que o admin salva no painel tem prioridade. Ilustrações
  (mockup do painel e visuais dos cards de módulos) e ícones são fixos; `modules.cards` tem
  ids fixos (`vendas`, `estoque`, `financeiro`, `os`, `clientes`). `landing_features` não é
  lido pela Landing.
  
  ## Assinatura recorrente no Asaas e financeiro da plataforma (Focus)
  
  - **Assinaturas:** a mensalidade é uma **assinatura recorrente** no Asaas (`POST /subscriptions`),
    criada por `create-subscription-checkout` (painel, `billing_type` `'cartao'`/`'credit_card'` →
    `CREDIT_CARD`, `'pix_boleto'` → `UNDEFINED`) e por `public-checkout` (`UNDEFINED`). Helpers em
    `supabase/functions/_shared/asaas-subscription.ts`. `organizations.asaas_subscription_id`,
    `asaas_subscription_status`, `asaas_subscription_billing_type` (protegidos pelo gatilho de
    faturamento) e `tenant_invoices.asaas_subscription_id` vinculam a assinatura.
  - **Webhook:** cobranças com `payment.subscription` são resolvidas pela assinatura da org; se não
    houver fatura local da competência, o webhook cria (renovações). `next_due_date` avança a partir
    de `max(hoje, next_due_date)` + ciclo. `generate-monthly-invoices` pula orgs com
    `asaas_subscription_id` (fallback para quem ficou sem assinatura recorrente).
  - **Cancelar/reativar:** `cancel-subscription` remove a assinatura no Asaas (`DELETE
    /subscriptions/{id}`) ao cancelar (senão o Asaas cobraria o próximo ciclo) e a recria ao
    reativar com plano, ciclo e forma de pagamento salvos.
  - **Consistência no painel:** `asaas-admin` ação `sync-subscription` alinha a assinatura ao
    estado da empresa — atualiza valor/ciclo/descrição (`updatePlatformSubscription`,
    `updatePendingPayments: false`) ou remove a assinatura quando VIP/cortesia ativa/plano não
    cobrável/cancelada. `TenantsTab` chama essa ação após alterar plano, conceder cortesia e
    alternar VIP.
  - **Financeiro da plataforma:** `platform_cost_settings` (linha única com plano Focus: base
    119,90, 3 CNPJs, 100 docs/CNPJ, 39,90 por CNPJ extra, 0,11 por doc extra e
    `focus_payer_organization_id` — empresa que paga a fatura Focus pela plataforma),
    `platform_focus_bills` (fatura real por competência) e RPC `platform_finance_overview(p_competencia)`
    (contagem de docs emitidos autorizado/cancelado + recebidos por org). Tudo só para
    `is_platform_admin`. Aba `AdminMaster` `tab=finance` (`FinanceiroTab`).

## Notas fiscais (NF-e / NFS-e Nacional)

- **NF-e (produtos):** Focus NFe `/v2/nfe`, numeração reservada por `reservar_numero_nfe`.
- **NFS-e (serviços):** emitida **somente pelo Emissor Nacional** (Portal Nacional de NFS-e / DPS)
  pela rota Focus `/v2/nfsen` (`POST /v2/nfsen?ref=`, `GET /v2/nfsen/{ref}`,
  `DELETE /v2/nfsen/{ref}` com `{ justificativa }`, webhook evento `nfsen`). A rota municipal
  (`/v2/nfse`) ficou **apenas como legado** para consulta/cancelamento/webhook de notas antigas.
- **Rota por nota:** `nota_fiscal_emitida.nfse_padrao` (`'nacional' | 'municipal'`) é a fonte de
  verdade; helpers `rotaNfse()` e `padraoNotaNfse()` em `supabase/functions/_shared/focus-nfe.ts`
  são usados em emissão, consulta, cancelamento e webhook. `nfe_config.nfse_padrao` fica sempre
  `'nacional'` (não há mais select de “Onde emitir”).
- **Regras puras da NFS-e Nacional** (payload do DPS e validação) ficam em
  `supabase/functions/_shared/nfse-nacional.ts` (`buildPayloadNacional`, `validarNfseNacional`,
  `tributacaoIss`) — módulo sem APIs do Deno, coberto por `e2e-tests/nfse-nacional.spec.ts`.
- **Numeração DPS:** `nfe_config.nfse_serie_dps` / `nfse_proximo_numero_dps`; a RPC
  `public.reservar_numero_dps(_org)` (só `service_role`) reserva `serie_dps`/`numero_dps` de forma
  atômica. Lacunas por rejeição síncrona são aceitas.
- **Obrigatórios no padrão nacional:** `codigo_tributacao_nacional_iss` (cTribNac, 6 dígitos —
  `nfe_config.nfse_codigo_tributacao_nacional`), `ibs_cbs_classificacao_tributaria` (6) e
  `ibs_cbs_situacao_tributaria` (3), `finalidade_emissao = 0`, `descricao_servico` ≤ 1000,
  `tributacao_iss` (1 tributável, 2 imunidade, 3 exportação, 4 não incidência — armazenado em
  `nfse_natureza_operacao`). Endereço do tomador, IM e cTribMun (3 dígitos) são opcionais.
- **ISS:** a alíquota não vai no payload nacional (o município calcula); `nfse_aliquota` serve só
  para a estimativa local de impostos.
- **Configuração fiscal:** `NfeConfigCard` lê `nfe_config_publica` (sem tokens). O campo
  `nfse_codigo_tributario_municipio` virou o cTribMun (3 dígitos) e `nfse_codigo_tributacao_nacional`
  é o cTribNac. Nunca gravar `nfse_proximo_numero_dps` pelo front (só servidor).
- **Diagnóstico:** botão “Testar conexão e diagnosticar” exige `habilita_nfsen_producao` /
  `habilita_nfsen_homologacao` conforme o ambiente e registra hooks `nfe`, `nfse` e `nfsen`.
- Relatório da migração: `docs/commits/nfse-nacional-focus.md`.

## Processo: Issue + PR para toda tarefa (2026-12-29)

Padrão pedido por Douglas e válido para qualquer agente, de qualquer modelo:

1. **Toda tarefa** de correção, melhoria ou nova função começa com uma **Issue
   no GitHub** (`DouglasCoutrim/agro-drone-assist`) descrevendo o problema ou
   objetivo, o escopo e o critério de pronto. Tarefa sem Issue não começa,
   salvo emergência de produção — nesse caso, abrir a Issue logo depois,
   registrando o que foi feito.
2. O trabalho vai em branch própria e é entregue por **Pull Request**; é o PR
   que gerencia o deploy (merge na `main` dispara o deploy do front; migration
   e Edge Function seguem o fluxo próprio já documentado neste arquivo).
3. A **descrição do PR menciona a Issue** (`Closes #NN` quando o PR resolve a
   tarefa por completo, ou `Refs #NN` quando é parte dela), além de resumir o
   que mudou e o resultado da validação local (typecheck, lint, testes, build).
4. **Sem depender de GitHub pago nem de CI pago**: a validação oficial é local
   (gate completo antes do PR). Actions bloqueado por cobrança não trava o
   fluxo e não deve ser tratado como caminho obrigatório.
5. Um PR por tarefa/Issue sempre que possível; não misturar correção, melhoria
   e função nova no mesmo PR sem registrar o motivo na descrição.

## Motion: skeleton, lazy loading e animação funcional (2026-12-29)

Referência conceitual: princípios de movimento de
`github.com/kylezantos/design-principles` (sem copiar código). Regras do
LivreOS, pensadas para o balcão não esperar enfeite:

- **Skeleton** no formato do conteúdo final (`PageSkeleton` nas rotas,
  `Skeleton` com shimmer nos blocos), nunca tela branca nem spinner solto.
- **Lazy loading** das telas pesadas continua em `src/App.tsx` (`React.lazy` +
  `Suspense`); tela nova entra lazy por padrão, salvo entrada crítica.
- **Animação curta e funcional**: entrada de rota/tela em 180ms
  (`.motion-enter` / `.motion-route-enter`), saída em 120ms (`.motion-exit`),
  progresso indeterminado com `.motion-progress-indeterminate` no `Progress`
  sem `value`. Nada de animação longa, parallax ou efeito que atrase o clique.
- **`prefers-reduced-motion: reduce` sempre respeitado**: o CSS global zera
  duração e repetição; animação nova não pode furar essa regra.
- Transição de rota não remonta a tela (não perder formulário aberto).

## Observabilidade e qualidade (2026-12-29)

- **Observabilidade preparada e desligada**: fachada única em
  `src/lib/observability.ts` (`captureEvent`, `captureError`,
  `installGlobalErrorHandlers`) sobre o relatório mínimo de
  `src/lib/error-monitoring.ts`, que o `ErrorBoundary` já chama. Nenhum
  serviço (Sentry, Datadog, New Relic, OpenTelemetry) está contratado, nenhuma
  chave fica no código e nada sai do navegador por padrão. Para ligar: instalar
  o SDK do serviço escolhido, registrar o sink/repórter no `main.tsx` e pôr a
  chave em variável de ambiente do deploy. Payload mínimo, sem dado pessoal
  (LGPD): rota sanitizada, mensagem limpa, propriedades só primitivas.
- **Qualidade**: o gate oficial continua typecheck + ESLint + Vitest + build,
  rodando local e sem custo. Ferramentas avaliadas e decisão registrada em
  `docs/qualidade-observabilidade.md` (Biome, Knip, Stryker, Archcontract,
  Comilint, Codecov, Playwright): só entra no gate o que não duplicar o lint
  atual nem exigir conta/serviço pago.
- **Testes**: unitários e de integração no Vitest (`npm test`); end-to-end com
  Playwright já configurado em `playwright.config.ts` + `e2e/` (rodar com
  `npm run test:e2e`, exige navegador do Playwright instalado localmente; não
  faz parte do gate rápido). Cobertura/Codecov só como configuração preparada
  (`codecov.yml`), sem envio de dado sem aprovação.

## Leis de UX (2026-12-29)

Auditoria completa em `docs/leis-ux.md`. Regras permanentes:

- **Alvo de toque mínimo de 44px** (`min-h-11`, token `ds.touchTarget`) em
  botão, campo, select, aba, item de menu, fechar de diálogo e ação de
  linha. Botão `sm` (40px) é só ação secundária densa em tabela no
  computador, nunca ação principal nem alvo único no celular.
- **Fluxo com mais de 2 etapas mostra progresso**: etapa atual, total e
  próxima (gradiente de meta). Modelo: onboarding
  (`src/lib/onboarding-progress.ts`) e passos do PDV.
- **Fim de fluxo aponta o próximo passo concreto** em destaque (pico-fim);
  pular/sair é ação quieta (`ghost`), nunca a primária.
- **Etapa sem decisão não existe** (Occam/Tesler): tela que só mostra dado
  desabilitado vira resumo na etapa seguinte ou sai.
- Uma ação principal por tela, menu por assunto e ícones padronizados
  continuam valendo (Hick, Miller, Jakob, Von Restorff).

## Idempotência financeira e fiscal (Lote 4 UX, Issue #64, 2026-12-31)

- **Intenção na tela**: venda (Vendas/PDV/agrupada), cancelamento de venda,
  recebimento (OS, lote, conta agrupada e conta avulsa), cobrança ao cliente
  (PayButton, Cobranças e OS) e emissão fiscal (NF-e, NFS-e e devoluções)
  usam `src/lib/idempotencia.ts`: a chave é estável para o mesmo escopo e
  conteúdo enquanto a resposta não confirma, sobrevive a retry/recarregar na
  sessão, muda quando o conteúdo muda e é limpa após sucesso para permitir
  operação nova legítima idêntica. Não gerar UUID novo a cada chamada.
- **Claim no servidor**: `public.operacoes_idempotentes` (migration 0039) é
  única por empresa + usuário + operação + chave, com hash do conteúdo,
  lease, recurso e resultado. Sem acesso direto do app (RLS ligada, sem
  grant para `anon`/`authenticated`); só RPCs `SECURITY DEFINER` e Edge
  Functions com service role. Repetição concluída devolve o registro já
  criado (`ja_executado`); processando devolve esse estado; mesma chave com
  conteúdo divergente é recusada; falha definitiva libera correção.
- **Banco**: wrappers `criar_venda_idempotente`,
  `registrar_venda_agrupada_idempotente`, `cancelar_venda_idempotente` e
  `registrar_recebimento_*_idempotente` validam tenant, papel, tela
  bloqueada e empresa ativa antes do claim e chamam o núcleo existente na
  mesma transação. Venda agrupada não baixa estoque de novo (peças já
  saíram pela OS). Cancelamento trava a venda e repetição não estorna de
  novo. Copiloto usa os mesmos wrappers com a chave derivada dele.
- **Provedor externo**: cobrança e nota fazem claim antes de
  Asaas/Mercado Pago/Focus, com referência externa determinística derivada
  do hash (preservando o UUID alvo para o webhook). Retomada após lease
  primeiro procura o provedor pela referência e só cria se ele não conhecer;
  nunca repostar às cegas. Erro ambíguo (rede/5xx/429) mantém
  `processando`; recusa definitiva libera a intenção.
- **Fiscal**: índices únicos parciais garantem uma NF-e ativa por venda, uma
  NFS-e ativa por OS e uma devolução em processamento por nota de origem/
  compra. Claim antes de reservar DPS. Saldo de devolução desconta também
  devolução autorizada ainda sem baixa. Se já houver duplicidade ativa, a
  migration para para resolução manual — nunca apagar nota autorizada.
- **Erro e permissão**: erro ao usuário é português claro sem detalhe
  interno (`mensagemErroOperacao`/`mensagemErroFuncao`); permissão igual à
  tela, tenant e gates de plano/fiscal são revalidados no servidor.
- **Ordem de deploy**: migration 0039 aprovada → Edge Functions
  (`create-customer-charge`, `asaas`, quatro emissões e Copiloto) →
  merge/deploy do front. RPCs antigas continuam chamáveis na transição;
  revogar o caminho direto é passo posterior, depois do front novo no ar.
