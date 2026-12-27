# Auditoria de isolamento e quarta rodada de hardening (2026-12-27)

## Pedido

"Keep going" após a terceira rodada. Continuidade da revisão de resíduos de isolamento entre
tenants, credenciais, storage, webhooks e automações que gravam com `service_role`.

## Resposta curta

Foram fechados dois caminhos reais de isolamento que ainda restavam:

1. **Leitura/exclusão cross-tenant no bucket `os-anexos`** pelas policies de
   `storage.objects`, que confiavam em `os_anexos.url` (valor que o usuário autenticado podia
   gravar/alterar via API com RLS de anexos da própria OS).
2. **Referências cross-org em gravações com `service_role`/`SECURITY DEFINER`** nas ações do
   LivreOS Copiloto (`_shared/actions.ts`) e em `criar_venda` (técnico, cliente, OS e
   fornecedor de outra organização sem validação de vínculo).

Também foram corrigidos o mascaramento de `audit_valor`, a falta de guarda de organização em
`confirmar_recebimento_os`, o mecanismo quebrado de push (`consume_push_dispatch` inexistente),
a autenticação dos webhooks de tenant e a detecção de ambiente da chave global do Asaas.

## Correções aplicadas

| # | Onde | Problema | Correção |
|---|------|----------|----------|
| 1 | `public.audit_valor(text, jsonb)` | O regex mascarava `credencial` (pt), mas não `credential` (en). `empresa_config.gateway_clientes_credentials` (e `gateway_credentials`) podia entrar em `audit_trail` em texto claro em uma gravação futura. | Regex passou a incluir `credential`. Teste direto: `audit_valor('gateway_clientes_credentials', {"api_key":"segredo"})` retorna `***`. Varredura histórica em `audit_trail` (`tabela='empresa_config'`): zero linhas com `api_key`/`token` não vazios em `antes`/`depois`. |
| 2 | `public.confirmar_recebimento_os(uuid)` | `SECURITY DEFINER` filtrava `id` e `tecnico_id = auth.uid()`, mas não a organização da OS; um usuário que fosse designado em OS de outra org poderia confirmar recebimento cross-tenant. | `UPDATE` passou a exigir `organization_id = public.get_user_org_id(auth.uid())`. |
| 3 | `_shared/actions.ts` (ações do Copiloto com service role) | `criar_ordem_servico` aceitava `tecnico_id` de outra org; `criar_conta_receber` aceitava `ordem_servico_id`/`cliente_id` de outra org; `criar_conta_pagar` aceitava `fornecedor_id` de outra org. Em `ai-agent-action`, a consulta de idempotência não filtrava por org. | Adicionados `findTecnico`/`findFornecedor` e validação contra `ctx.orgId` antes de gravar; `findOs`/`findCliente` já filtravam org. Consulta de idempotência passou a filtrar `organization_id = orgId`. |
| 4 | `public.criar_venda(jsonb)` | Inserção gravava `cliente_id` do payload sem conferir se o cliente pertencia à organização do chamador (o RPC é `SECURITY INVOKER` e `venda_linha_calcular` validava só o catálogo). | Guarda explícita: se `cliente_id` vier preenchido, precisa existir em `clientes` com `organization_id = _org`, senão `42501`. |
| 5 | Bucket `os-anexos` (`storage.objects`) + `public.os_anexos` | As policies de SELECT/DELETE tinham um ramo `EXISTS (SELECT 1 FROM os_anexos a WHERE a.organization_id = minha_org AND a.url = objects.name OR a.url LIKE '%' || objects.name)`. Como `os_anexos.url` é gravável por admin/técnico da própria OS, um usuário podia inserir uma linha com o caminho de outro tenant e assinar/baixar (ou, como admin, apagar) o objeto alheio. | Os ramos que consultavam `os_anexos.url` foram removidos das policies `Org admin delete os-anexos`, `Org members veem anexos da organizacao` e `Org members view os-anexos`; agora só vale a pasta da própria org ou o id de OS da própria org. Novo trigger `protect_os_anexos_url` (BEFORE INSERT/UPDATE em `os_anexos`) deriva `organization_id` da OS e exige que caminhos de Storage fiquem em `{organization_id}/...` (URLs http(s) legadas continuam aceitas), rejeitando `..` e barra invertida. Conferido: os 3 anexos existentes seguem o padrão `organization_id/...`; policies não têm mais `os_anexos`. |
| 6 | `supabase/functions/asaas-tenant-webhook` e `mercadopago-webhook` | Exigiam `Authorization: Bearer`, que Asaas/Mercado Pago não enviam, e o Mercado Pago lia a assinatura com `URLSearchParams` (formato real é `ts=...,v1=...` separado por vírgula) e com regex no corpo. Na prática, webhook legítimo levava 401 e `mercadopago-webhook` não validava HMAC de verdade. | Removida a exigência de `Authorization`. `asaas-tenant-webhook` exige `WEBHOOK_SECRET` (header `asaas-access-token`/`x-webhook-secret`). `mercadopago-webhook` falha fechado (503) sem `MP_WEBHOOK_SECRET`/`WEBHOOK_SECRET`; assinatura `x-signature` é lida como pares `ts`/`v1` separados por vírgula, com `data.id` vindo da query/body, e comparada ao HMAC-SHA256. |
| 7 | `supabase/functions/send-web-push` + banco | A função chamava `consume_push_dispatch`, inexistente; o trigger `send_web_push` tentava pegar `service_role_key` no Vault, que não existe na base conectada, e enviava sem `dispatch_token`. Push estava totalmente quebrado (fail-open no código, sem chegar a enviar). | Criada `public.push_dispatch_tokens` (RLS ligada, sem policies; `REVOKE ALL` de `anon`/`authenticated`; grant só `service_role`). Criada RPC `consume_push_dispatch(uuid,uuid)` (`SECURITY DEFINER`, EXECUTE só `service_role`), que consome token válido por até 10 min e limpa tokens antigos. O trigger `trg_send_web_push` agora gera o token e chama a função com `notification_id` + `dispatch_token`, sem depender de segredo no Vault. |
| 8 | `supabase/functions/asaas/index.ts` | Ao usar a chave global `ASAAS_API_KEY` como fallback para platform admin, o ambiente era decidido por `startsWith('$aact_')` — qualquer chave (inclusive sandbox `$aact_hmlg...`) ia para produção. | Regra alinhada com `public-checkout`/`asaas-admin`: `startsWith('$aact_hmlg') ? 'sandbox' : 'producao'`. |
| 9 | `focus-webhook` e `cancelar-nota-fiscal` | Updates em `vendas`/`ordens_servico` usavam só o id vindo da nota, sem reforçar a org; logs sem prefixo `[função]`. | Updates passaram a filtrar `organization_id` junto com o id; logs corrigidos nos arquivos tocados. |
| 10 | Filhos de OS/estoque (`itens_os`, `os_checklist_itens`, `os_historico`, `movimentacoes_estoque`) | Policies checavam apenas `organization_id` da própria linha (ou a OS no caso de apontamentos); um usuário podia inserir `itens_os`/`os_checklist_itens`/`os_historico`/`movimentacoes_estoque` com a própria org e o UUID da OS/item de outro tenant. Em `itens_os` isso ainda podia alimentar cálculo de comissão da OS alheia. `os_historico` tinha policy de INSERT redundante e mais permissiva. | Novo gatilho `protect_os_child_org` (BEFORE INSERT/UPDATE) deriva a org da OS/item pai, recusa divergência (`42501`), preenche `organization_id` quando nulo e valida produto/serviço/item de estoque (em `itens_os`), item de checklist e OS/nota fiscal (em movimentações). Removida a policy redundante `Org users can insert historico`. |

## Verificação executada (SQL)

- `audit_valor` retorna `***` para `gateway_clientes_credentials` e `gateway_credentials`;
  campos não sensíveis seguem intactos.
- `audit_trail` de `empresa_config`: 0 linhas com `api_key`/`token` não vazios em `antes` ou
  `depois`.
- `criar_venda`: definição contém a guarda `Cliente não pertence à organização` (`42501`).
- `os_anexos`: todos os 3 registros existentes têm `organization_id` igual ao primeiro segmento
  de `url`; trigger `protect_os_anexos_url` anexado; policies de `os-anexos` sem referência a
  `os_anexos`.
- Filhos de OS/estoque: zero divergências cross-org em `itens_os` (OS/produto/serviço/item de
  estoque), `os_checklist_itens` (OS/item) e `movimentacoes_estoque` (item/OS/nota). Em
  `os_historico`, 344 linhas (337 com `organization_id` nulo por histórico legado, 7 corretas e
  nenhuma com org diferente da OS); os novos inserts passam pelo gatilho que preenche/valida a
  org. Gatilhos `protect_os_child_org` anexados nas 4 tabelas; policy redundante removida.
- `push_dispatch_tokens`: RLS ligada, ACL só `postgres`/`service_role`; `consume_push_dispatch`
  com EXECUTE só `postgres`/`service_role`; trigger `send_web_push` ativo.
- Nenhuma tabela `public` com RLS desligada; policy de `relatorio_fontes` escrita só platform
  admin; `anon` segue sem RPC além dos helpers de policy.
- Conferido o `supabase/config.toml` **sem editá-lo** (regra do projeto): ainda consta
  `verify_jwt = true` para `asaas-tenant-webhook` e `mercadopago-webhook` (além de
  `check-overdue-tenants`, `test-tenant-gateway` e `seed-platform-admin`). Como o gateway do
  Supabase pode aplicar esse valor antes da função, um webhook sem JWT seria barrado com 401
  antes de chegar ao código; o código agora está pronto para `verify_jwt = false`. Ajuste do
  config/deploy depende de autorização.

## Pendências

- Sem runner de comandos nesta sessão: `npm run lint`, `npx tsc --noEmit`, `npm run build`,
  `npm test` e e2e continuam sem execução.
- Testes manuais recomendados: anexar/abrir/excluir imagem na OS (upload e assinatura de URL);
  criar OS/conta a receber/conta a pagar pelo Copiloto com ids de outra org (deve recusar);
  receber webhook Asaas (`asaas-access-token`) e Mercado Pago (`x-signature`) após deploy com
  `verify_jwt = false`; testar notificação push com assinatura ativa (depende também de
  `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` configuradas na função); cancelar nota fiscal.
- `supabase/config.toml`: revisar/ajustar com autorização explícita os `verify_jwt` de webhooks
  de tenant (arquivo não foi tocado nesta rodada).
- CAPTCHA do `signup-tenant` (widget Turnstile) e rate limit distribuído de
  `signup-tenant`/`public-checkout` seguem pendentes da rodada anterior.
- Avaliar sob aprovação a remoção das colunas/tabelas legadas já esvaziadas
  (`empresa_config.gateway_credentials`/`gateway_clientes_credentials`,
  `nfe_config.focus_token_*`, `ftp_config`, `nfe_config_backup_20261111`).
- Avaliar sob aprovação o backfill de `os_historico.organization_id` nas 337 linhas legadas
  nulas (hoje visíveis pela policy que usa a OS; o gatilho já preenche novos registros).
