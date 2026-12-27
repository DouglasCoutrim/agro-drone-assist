# Auditoria de Edge Functions e terceira rodada de hardening (2026-12-27)

## Pedido

"Keep going" após a 2ª rodada da auditoria de isolamento. Continuidade: revisar as Edge
Functions e os resíduos de RLS/permissões/segredos que ainda pudessem vazar dados ou permitir
escalada entre tenants.

## Resposta curta

As 34 Edge Functions foram revisadas. Nenhuma permitia leitura cross-tenant direta: todas as
que usam `service_role` resolvem a organização pelo JWT do chamador (ou exigem platform admin /
segredo de webhook). Ainda assim foram fechados resíduos reais no banco, nas funções e no
armazenamento de segredos — incluindo um caminho de INSERT direto em `organizations`, privilégios
`ALL` herdados de migrations e tokens/credenciais em texto puro.

## Correções aplicadas

| # | Onde | Problema | Correção |
|---|------|----------|----------|
| 1 | `public.organizations` (RLS) | Mesmo após remover `"Authenticated can insert organizations"`, a policy `ALL` `"Gerenciamento total da própria empresa"` (`auth.uid() = owner_id`) continuava permitindo que qualquer autenticado inserisse uma organização própria com plano/status/limites arbitrários (e também apagasse a própria org). O gatilho `protect_org_billing_fields` só cobria UPDATE. | Removida a policy `ALL` do dono. Dono/tenant continua lendo a própria org (`get_user_org_id`) e atualizando (`Owner can update organization`, com billing bloqueado pelo gatilho). INSERT/DELETE de organização fica só para platform admin (policies `ALL`) e service role (`signup-tenant`). Teste com RLS simulada: INSERT de tenant agora falha com `new row violates row-level security policy`; owner segue lendo e atualizando campos não-billing. |
| 2 | Privilégios de tabela em `public` | `authenticated` ainda tinha `TRUNCATE`, `REFERENCES` e `TRIGGER` em `ai_agent_pending_actions`, `contas_receber`, `contas_receber_os` e `recebimentos_os_lotes` (herdados de `GRANT ALL` das migrations 0031/0035). `TRUNCATE` ignora RLS. | `REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated, anon, public`. Conferido: `has_table_privilege('authenticated','public.contas_receber','TRUNCATE') = false` e zero linhas restantes com esses privilégios. |
| 3 | `public.registrar_recebimento_os_lote` | A org era resolvida pela primeira OS **antes** da checagem de vínculo com o chamador; a consulta de idempotência (`recebimentos_os_lotes`) acontecia antes dessa checagem e podia devolver `conta_id`/`valor` de outro tenant para quem soubesse um UUID de OS + chave de idempotência. | Inserida guarda logo após resolver `_org`: se `auth.uid()` não é nulo e não é platform admin, `_org` tem de ser `get_user_org_id(auth.uid())` (erro `42501`). Teste com admin de AGROTECHNICA chamando duas OS da VOLT MASTER: `Ordem de servico de outra organizacao.` |
| 4 | Credenciais de gateway em `empresa_config` | `empresa_config` é legível por qualquer membro da org e guardava `gateway_clientes_credentials` em jsonb. Hoje só había PIX manual (chave exibida ao cliente), mas cadastrar Asaas/Mercado Pago pela tela `IntegracoesFinanceiras` gravaria API key/token em local legível por técnico/consulta. | `IntegracoesFinanceiras` passou a gravar Asaas/Mercado Pago em `empresa_gateway_credenciais` (RLS admin-only, unique por org+tipo), gravando `{}` em `empresa_config.gateway_clientes_credentials`; PIX manual (dado não-secreto, mostrado ao cliente) continua em `empresa_config`. Ao trocar para PIX manual/desativado, a tela apaga credenciais antigas de Asaas/MP na tabela nova. `create-customer-charge`, `asaas`, `asaas-tenant-webhook`, `mercadopago-webhook` e `asaas-customer-sync` leem a tabela nova e mantêm fallback para a coluna legada. |
| 5 | Segredos em texto puro no banco | `nfe_config` ainda guardava os tokens Focus NFe em `focus_token_homologacao` / `focus_token_producao` (já havia `*_secret_id` no Vault); `nfe_config_backup_20261111` guardava cópias; `ftp_config` guardava senha FTP e `http_upload_secret`. | Colunas de texto puro de `nfe_config` e da backup anuladas (Vault intacto: `get_focus_token` devolve token para as duas orgs; `withFocusToken` já prioriza o Vault). `ftp_config.password = ''` e `http_upload_secret = NULL`. Conferido que o `audit_trail` gerado pelo cleanup ficou mascarado como `***` (o `audit_row` mascara campos com `token`). |
| 6 | `supabase/functions/signup-tenant` (CAPTCHA) | Verificação só rodava com `if (captchaSecret && captchaToken)`: se `CAPTCHA_SECRET` existisse e o atacante omitisse o token, passava; erro de rede também era "fail open". | Com `CAPTCHA_SECRET` configurado, ausência de token → 400 e falha na chamada de verificação → 503. Hoje o segredo **não** está configurado (conferido em `get_supabase_project_info`), então o fluxo atual não muda. Pendência: widget Turnstile no formulário se o segredo for habilitado. |
| 7 | `supabase/functions/api/index.ts` (service role) | POST/PUT de OS não validava `checklist_equipamento_tipo_id`; POST de Financeiro não validava `ordem_servico_id` nem `usuario_id` — permitiam referências a UUIDs de outra org. | `refsInOrg` valida o tipo de checklist na org; o POST de financeiro valida OS e usuário na org antes de inserir. |

## Auditoria das Edge Functions (resultado)

- **Autenticação/escopo conferidos:** `admin-reset-tenant-password`, `asaas-admin`,
  `asaas-customer-sync`, `asaas-platform-webhook`, `asaas-tenant-webhook`, `asaas`,
  `ai-agent-config`, `ai-agent-action`, `ai-agent-confirm`, `ai-agent-cancel`, `livreos-agent`,
  `api`, `buscar-imagem-produto`, `cancel-subscription`, `cancelar-nota-fiscal`,
  `check-overdue-tenants`, `create-customer-charge`, `create-subscription-checkout`,
  `create-user`, `emitir-devolucao-compra`, `emitir-devolucao-venda`, `emitir-nfe-venda`,
  `emitir-nfse-os`, `focus-webhook`, `ftp-upload`, `generate-monthly-invoices`,
  `mercadopago-webhook`, `nfe-token`, `nfes-recebidas`, `public-checkout`,
  `seed-platform-admin`, `send-web-push`, `signup-tenant`, `suggest-team-access`,
  `test-tenant-gateway`.
- **Pontos positivos:** webhooks Focus/Asaas/MP reconsultam o provedor com a credencial da
  org e validam segredo/HMAC; pagamentos aplicam referência somente dentro da org dona do
  token do provedor (`payment-order-scope.ts`); funções de NF-e/devolução filtram todas as
  consultas por `organization_id` e checam papel admin (ou admin/técnico no caso de NFS-e/NF-e
  de venda); `ai-agent-*` exige pendência do próprio usuário/org, revalida permissão, hash e
  claim atômico; `public-checkout` usa token de 256 bits com SHA-256 no banco; `send-web-push`
  usa token de uso único consumido no banco.
- **Observações não-bloqueantes:** erros de log antigos sem prefixo `[função]` em algumas
  funções; `asaas-tenant-webhook`, `mercadopago-webhook` e `focus-webhook` dependem de
  configuração de `verify_jwt`/headers divergente dos comentários; `send-web-push` chama
  `consume_push_dispatch`, que **não existe** no banco conectado (push provavelmente não envia);
  `asaas/index.ts` ainda detecta o ambiente da chave global de forma invertida
  (`startsWith('$aact_') ? producao : sandbox`).

## Verificação executada (SQL)

- Todas as tabelas de `public` com RLS ligada; nenhuma tabela `public` com RLS desligada.
- Policies com `true`: só `site_config` (leitura pública), `relatorio_fontes` (catálogo de
  relatórios) e `wiki_categories` (leitura autenticada) — todas globais e sem dados de tenant.
- Políticas `TO public` restantes em `user_roles`/`profiles`/`user_permissions` chamam
  `has_role(auth.uid(), ...)`, que é falso para `anon`.
- Tabelas com `organization_id` sem filtro de org na policy: só `profiles` (próprio perfil),
  `notifications` (próprio usuário) e `os_historico`/`movimentacoes_estoque` com UPDATE/DELETE
  negados por policy `false`.
- Tabelas sem `organization_id`: todas herdam org pelo pai (`contas_receber_os`, `venda_itens`,
  `os_apontamentos_horas`, `patrimonio_movimentacoes`, `nota_fiscal_itens/eventos`,
  `technician_payout_invoice_items`) ou são globais/controladas (platform admin, próprio
  usuário, catálogo).
- `SECURITY DEFINER` revisadas: `set_user_roles` (admin da mesma org + não remove o próprio
  admin), cortesias (platform admin), `get_technician_*` (mesma org/admin), comissões/faturas/
  recebimentos/devoluções/demonstrações (org + papel + plataforma quando previsto);
  `os_commission_calc/core` com guarda de org; helpers internos só `service_role`.
- `vw_comissoes_tecnico`: view sem `security_invoker`, porém sem `GRANT SELECT` para
  `authenticated`/`anon` — só funções `SECURITY DEFINER` filtradas por org leem.
- `nfe_config_publica`: `security_invoker=true`; `grant select` só `authenticated`/`service_role`
  (conforme definido na fase de tokens).
- Buckets: `os-anexos` privado; `avatars`, `logos`, `som`, `wiki-media` públicos (por design);
  policies de `os-anexos` conferem org/OS/anexo.
- `anon`: só `SELECT` em `site_config` e `subscription_plans`; nenhuma função executável além
  dos 4 helpers de policy.
- Zero divergências cross-org nas FKs verificadas: OS→cliente/técnico/checklist, `itens_os`,
  orçamento→cliente, venda→cliente, financeiro→OS, `os_anexos`→OS, contas a receber→cliente/OS,
  contas a pagar→fornecedor, apontamentos→técnico, nota fiscal→cliente.
- `nfe_config` sem token em texto (`nfe_texto=0`), Vault com token (2 orgs); backup sem token;
  `ftp_config` sem segredo; `audit_trail` sem token em claro (`hom_exposto=0`, `prod_exposto=0`).
- Testes de guarda (rollback/subtransação): INSERT de organização como tenant recusado; owner
  lê/atualiza a própria org; lote de recebimento cross-org recusado; `registrar_recebimento_os`
  inalterado.

## Pendências

- Sem runner de comandos nesta sessão: `npm run lint`, `npx tsc --noEmit`, `npm run build`,
  `npm test` e e2e continuam sem execução.
- Teste manual recomendado: salvar Configurações → Recebimento em PIX manual e em Asaas
  (verificar linha em `empresa_gateway_credenciais` e `{}` em `empresa_config`); gerar cobrança;
  emitir NFS-e/NF-e (tokens agora só no Vault); cadastro com CAPTCHA desligado/ligado;
  webhooks Asaas/MP.
- Se `CAPTCHA_SECRET` for habilitado, adicionar o widget Turnstile em `CadastroEmpresa.tsx`.
- Rate limit de `signup-tenant` e `public-checkout` é em memória por isolate (não distribuído);
  avaliar Redis/Upstash ou tabela de tentativas.
- Avaliar sob aprovação: remover definitivamente as colunas legadas
  `empresa_config.gateway_credentials` (vazia), `empresa_config.gateway_clientes_credentials`
  (hoje só PIX manual), `nfe_config.focus_token_homologacao/producao` (após tirar o fallback de
  `focus-nfe.ts` e o `select("*")` de `NovaNfse`), e as tabelas `ftp_config` e
  `nfe_config_backup_20261111` (segredos já apagados).
- Corrigir em commit próprio: inversão de ambiente em `asaas/index.ts`; `consume_push_dispatch`
  ausente; `verify_jwt` de `mercadopago-webhook`/`focus-webhook`; prefixes de log nas funções
  antigas.
