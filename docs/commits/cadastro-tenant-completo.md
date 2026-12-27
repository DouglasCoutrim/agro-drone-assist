# Cadastro de tenant completo (contato, endereço e consentimento de marketing)

## Contexto

O cadastro self-service da empresa (`/cadastro-empresa`) pedia só nome da empresa, CNPJ, nome,
e-mail, telefone e senha. Para e-mail marketing, SMS e WhatsApp (e para completar o cliente no
Asaas), é preciso coletar o cadastro completo: CPF/CNPJ válido, e-mail, celular/WhatsApp,
telefone fixo e endereço (CEP, rua, número, complemento, bairro, cidade).

O campo "Identificador externo" da tela do Asaas (`org:<uuid>`) é gerado pelo próprio sistema
(`externalReference` do cliente Asaas) — não é pedido ao usuário.

## O que mudou

- **Banco (aplicado via SQL):** novas colunas em `public.organizations`:
  `email_contato`, `celular`, `documento` (CPF/CNPJ só dígitos), `cep` (8 dígitos), `endereco`,
  `numero`, `complemento`, `bairro`, `cidade`, `marketing_opt_in` (default `false`) e
  `marketing_opt_in_at`. `telefone` continua sendo o telefone fixo. Nenhum grant/policy mudou
  (as colunas herdam o acesso da tabela e o gatilho `protect_org_billing_fields` não as bloqueia,
  então o próprio tenant pode atualizá-las).
- **`src/lib/formatters.ts`:** novo `formatCep` (00000-000). CPF/CNPJ e telefone seguem com
  `formatCpfCnpj`, `validateCpfCnpj` e `formatPhone`.
- **`src/pages/CadastroEmpresa.tsx`:** formulário dividido em **Dados da empresa e do
  responsável** (nome da empresa, CPF/CNPJ, seu nome, e-mail, celular/WhatsApp, telefone fixo),
  **Endereço** (CEP com autopreenchimento via `useViaCep`, rua, número, complemento, bairro,
  cidade), caixa de consentimento de marketing (desmarcada por padrão, texto "Quero receber
  novidades por e-mail, SMS e WhatsApp") e senha. Validações antes de enviar: senha (8+),
  CPF/CNPJ pelos dígitos verificadores, celular com DDD e CEP com 8 dígitos.
- **`supabase/functions/signup-tenant/index.ts`:** revalida no servidor (e-mail, senha, CPF/CNPJ
  com dígitos verificadores, celular, telefone opcional, CEP e endereço obrigatórios), grava em
  `organizations` (`documento`, `email_contato`, `celular`, `telefone`, `cep`, `endereco`,
  `numero`, `complemento`, `bairro`, `cidade`, `marketing_opt_in`, `marketing_opt_in_at`),
  compõe `empresa_config.cnpj` formatado, `empresa_config.telefone` e um
  `empresa_config.endereco` completo, e usa celular/telefone como `profiles.telefone`. Campos
  são limitados em tamanho e a senha mínima passou a ser 8 caracteres no servidor também.
- **`supabase/functions/asaas-admin/index.ts`:** `loadOrgForCustomer` lê as novas colunas e
  `customerPayload` envia ao Asaas `email`, `cpfCnpj`, `mobilePhone`, `phone`, `address`,
  `addressNumber`, `complement`, `province` e `postalCode` (com fallback em
  `empresa_config`/`profiles` para empresas antigas).
- **`src/components/admin/TenantsTab.tsx`:** o diálogo da empresa mostra um bloco **Contato do
  cadastro** (e-mail, celular/WhatsApp, telefone, CPF/CNPJ e se o marketing está autorizado,
  com data) e **Endereço do cadastro**.
- **Testes:** `src/lib/formatters.test.ts` cobre `formatCep`, `formatCpfCnpj`, `validateCpfCnpj`
  e `formatPhone`.

## Observações

- O consentimento de marketing nasce desmarcado (`false`); só vira `true` com a caixa marcada e
  grava `marketing_opt_in_at`.
- Empresas já cadastradas ficam com os novos campos nulos até atualização (podem ser editadas
  pelo próprio tenant; o painel indica "Sem consentimento de marketing").
- O ViaCEP é consultado só no navegador ao completar 8 dígitos do CEP; se falhar, os campos
  continuam editáveis manualmente.

## Pendente

Sem runner neste ambiente: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e
e2e. Teste manual: enviar o cadastro com dados válidos, conferir os campos em `organizations` /
`empresa_config` / `profiles`, a exibição no diálogo do painel e o payload do cliente no Asaas.
