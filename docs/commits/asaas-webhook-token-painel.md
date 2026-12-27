# Token do webhook Asaas gerado pelo painel

## Contexto

Continuação da configuração da integração Asaas pelo painel administrativo. A chave de API já
podia ser salva em `Configurações → Integração Asaas`, mas o webhook
(`asaas-platform-webhook`) ainda dependia do segredo `WEBHOOK_SECRET` cadastrado no Supabase.

## O que mudou

- **Banco (aplicado via SQL):** `platform_asaas_credentials` recebeu
  `encrypted_webhook_token`, `webhook_token_hint` e `webhook_token_updated_at`;
  `encrypted_api_key`, `key_hint` e `ambiente` passaram a aceitar nulo para que chave de API e
  token do webhook sejam salvos de forma independente. A linha continua única (`id = 1`), com
  RLS sem policies e ACL apenas de `service_role`.
- **Helper `supabase/functions/_shared/platform-asaas.ts`:** nova função
  `loadPlatformAsaasWebhookSecret`, que lê e descriptografa o token salvo pelo painel e, se
  não houver, usa `PLATFORM_ASAAS_WEBHOOK_SECRET` e depois `WEBHOOK_SECRET` como fallback.
- **`asaas-admin`:**
  - nova ação `generate-webhook-token`: gera 24 bytes aleatórios (48 caracteres hex),
    criptografa, salva e devolve o token em texto puro **apenas nessa resposta**, além de
    registrar `platform_asaas_webhook_token_rotated` na auditoria (só com máscara);
  - `status` passou a devolver `webhook_configured`, `webhook_source`, `webhook_token_hint` e
    `webhook_token_updated_at`, inclusive quando a chave de API ainda não está configurada.
- **`asaas-platform-webhook`:** autentica pelo token salvo no painel (comparando
  `x-webhook-secret` ou `asaas-access-token`) com fallback para variáveis de ambiente.
  Sem segredo configurado responde 503; token inválido responde 401.
- **Painel (`src/components/admin/ConfigTab.tsx`):** novo bloco **Token de autenticação do
  webhook** com estado atual (origem, máscara e data), botão **Gerar token seguro / Gerar novo
  token** e bloco de cópia única com aviso de que o token anterior deixa de valer.

## Segurança

- O token é criptografado com AES-GCM no servidor e nunca é gravado em texto puro no banco.
- O retorno em texto puro existe apenas na resposta autenticada de platform admin que gerou o
  token; não é incluído em logs nem na auditoria.
- O webhook continua fail-closed: sem segredo salvo ou de ambiente, não processa eventos.

## Pendente

Sem runner neste ambiente: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e
e2e. Teste manual: gerar o token no painel, copiá-lo para o campo de autenticação do webhook
no Asaas, confirmar 401 sem token e processar um pagamento de teste em
`payment_webhook_events`.
