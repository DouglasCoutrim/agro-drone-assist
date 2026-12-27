# Credencial Asaas da plataforma configurada pelo painel

## Contexto

O cartão **Integração Asaas** em `Configurações e auditoria da plataforma` informava que o
token não estava configurado e mandava abrir os segredos das Edge Functions no painel do
Supabase. O pedido foi configurar a integração pelo próprio painel administrativo do app.

## O que mudou

- **Banco (aplicado via SQL):** nova tabela `public.platform_asaas_credentials` com linha
  única (`id = 1`), guardando `encrypted_api_key`, `key_hint`, `ambiente`, `account_name`,
  `account_email`, `last_tested_at`, `last_error`, `updated_at` e `updated_by`. A tabela tem
  RLS ligada **sem policies** e ACL apenas para `service_role` (revogado de
  `anon`/`authenticated`). A chave é criptografada no servidor com AES-GCM usando
  `AI_AGENT_ENCRYPTION_KEY` ou, na ausência, `SUPABASE_SERVICE_ROLE_KEY`.
- **Novo helper `supabase/functions/_shared/platform-asaas.ts`:** centraliza a leitura da
  credencial (`loadPlatformAsaasConfig`), criptografia/descriptografia e detecção de ambiente
  (`$aact_hmlg` = sandbox). A credencial salva pelo painel tem prioridade; as variáveis
  `PLATFORM_ASAAS_API_KEY`/`ASAAS_API_KEY` continuam como fallback legado.
- **`asaas-admin`:**
  - nova ação `save-credentials`: valida a chave em `GET /myAccount` antes de salvar, grava
    criptografada e registra `platform_asaas_credentials_saved` em `admin_audit_log` sem
    incluir a chave;
  - ação `status` agora devolve `source` (`database`/`environment`), `key_hint`, `ambiente`,
    `conta` e `updated_at`;
  - mensagens de erro não citam mais o segredo de ambiente.
- **Demais funções da plataforma:** `create-subscription-checkout`,
  `generate-monthly-invoices`, `public-checkout` e o fallback global de `asaas` (somente
  platform admin) passaram a usar `loadPlatformAsaasConfig`.
- **Painel (`src/components/admin/ConfigTab.tsx`):** o bloco de credenciais agora tem campo
  de chave de API (mostrar/ocultar), botão **Salvar e testar**, indicação de origem
  (painel ou variável de ambiente), máscara `••••••••1234`, ambiente e data da última
  atualização. O botão que abria os segredos do Supabase foi removido.
- **`src/pages/Assinatura.tsx`:** o erro ao escolher um plano agora usa
  `mensagemDoErroFuncao`, mostrando a mensagem real da função (ex.: pagamento indisponível)
  em vez do erro genérico do `functions.invoke`.

## Segurança

- A chave nunca é devolvida ao navegador nem gravada em texto puro no banco.
- A tabela não tem grants nem policies para `authenticated`/`anon`; o acesso é exclusivo do
  `service_role` dentro das Edge Functions.
- A ação de salvar só é aceita para `platform_admin` autenticado e é auditada sem o segredo.

## Pendente

Sem runner neste ambiente: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e
e2e. Teste manual: salvar chave sandbox e produção em Configurações → Integração Asaas,
conferir status conectado, gerar fatura pelo painel e concluir um checkout público.
