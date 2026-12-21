# Auditoria de planos, limites e custos — LivreOS

**Data:** 21/12/2026
**Escopo:** cadastro e administração de empresas, atribuição de planos, cortesia/VIP, limites de usuários e OS, recursos liberados, checkout, cobrança e emissão fiscal.

## 1. Problema corrigido: plano Cortesia solicitava assinatura

A administração gravava `plan: plan.name` (por exemplo, `Cortesia`) na organização. Os hooks de limite e a Edge Function `create-user` procuravam o plano por `subscription_plans.slug` (por exemplo, `cortesia`). Quando não encontravam o registro, aplicavam o fallback de 2 usuários e 30 OS/mês. Por isso a tela de equipe abria o upgrade mesmo para uma empresa marcada como cortesia.

A correção grava o slug e o `plan_id`, sincroniza preço, limite de usuários e limite de OS, e trata o plano Cortesia com mensalidade zero. A migration também normaliza organizações antigas que tenham o nome do plano armazenado no lugar do slug.

Além disso, `is_vip` passou a ser considerado pelos limites e pelos recursos: VIP tem usuários e OS ilimitados e recebe os recursos disponíveis para exceções administrativas. O plano Cortesia também foi criado de forma idempotente, com limites `-1` (ilimitado) e recursos configuráveis.

## 2. Proteções implementadas

- Resolução do plano por `organizations.plan_id`, com fallback por slug.
- Correção do `TenantsTab` para não gravar nomes exibidos como identificadores técnicos.
- Sincronização de `max_users` e `max_os_per_month` ao alterar o plano.
- `create-user` aplica a mesma regra do frontend e não rejeita empresa Cortesia/VIP por fallback indevido.
- `useFeatureAccess` aceita qualquer plano cadastrado, em vez de converter planos desconhecidos para Bronze.
- A administração de planos permite configurar limites ilimitados com `-1`.
- A administração de planos permite editar explicitamente os recursos liberados, inclusive `fiscal_nfe`, `fiscal_nfse` e `fiscal_recepcao`.
- Trigger no banco impede que inserções pela API, integrações ou clientes alternativos ultrapassem o limite mensal de OS. VIP e limite `-1` ficam liberados.

## 3. Matriz configurada atualmente

Os planos comerciais existentes na migration atual continuam sendo:

| Plano | Mensalidade | Usuários | OS/mês | Recursos configurados |
|---|---:|---:|---:|---|
| Bronze | R$ 39,90 | 2 | 30 | OS, clientes, estoque, orçamentos |
| Prata | R$ 59,90 | 4 | 60 | Bronze + financeiro, cobranças Asaas, Mercado Livre, modelos WhatsApp |
| Ouro | R$ 69,90 | 10 | ilimitadas | Prata + rotas, white label, API REST, suporte prioritário |
| Cortesia | R$ 0,00 | ilimitados | ilimitadas | Recursos configurados pela administração; migration inicial libera todos |

**Observação:** a coluna de recursos agora é administrável. O código não deve mais assumir que somente Bronze, Prata e Ouro existem.

## 4. Custos de emissão fiscal

A emissão fiscal estava habilitada por configuração/token e não tinha limite de plano nem contador de custo. Isso significa que, antes desta auditoria, qualquer organização com configuração fiscal válida poderia gerar custo externo independentemente do plano.

A página oficial de preços da Focus NFe consultada em 21/12/2026 informa, entre outros pontos:

- Plano Solo: R$ 94,90/mês, 1 CNPJ/CPF, 100 documentos incluídos e R$ 0,11 por documento adicional.
- Plano Start: R$ 119,90/mês, 3 CNPJs/CPFs, 100 documentos por CNPJ e R$ 0,11 por documento adicional.
- Cada documento emitido ou recebido conta como uma unidade.
- Os pacotes incluem emissão de NF-e, NFS-e e outros documentos, além de recebimento de NF-e, CT-e e NFS-e Nacional.

Fonte: [Focus NFe — preços](https://focusnfe.com.br/precos/).

### Impacto para os planos LivreOS

Os preços atuais do LivreOS (R$ 39,90, R$ 59,90 e R$ 69,90) são inferiores ao custo mensal do pacote fiscal Solo da Focus NFe. Portanto, **não é seguro incluir emissão fiscal ilimitada nos planos atuais sem repassar custo, contratar condição comercial específica ou subsidiar conscientemente essa diferença**.

A administração agora possui as flags fiscais para definir a oferta, mas a aplicação de franquia mensal e cobrança excedente por documento ainda deve ser implementada como uma etapa própria. Até essa etapa, recomenda-se:

1. Não prometer emissão fiscal ilimitada nos cards públicos.
2. Liberar fiscal somente nos planos/tenants em que a empresa aceitar subsidiar o custo ou houver preço adicional.
3. Registrar quantidade de documentos emitidos e recebidos por organização e mês.
4. Definir franquia, preço excedente e tratamento de cancelamentos antes de ativar cobrança variável.
5. Considerar no custo total Asaas, e-mail, armazenamento, infraestrutura, suporte e eventuais custos municipais da NFS-e; esses valores não foram encontrados no repositório e não devem ser inventados.

## 5. Pontos ainda pendentes

- Criar contador transacional de documentos fiscais por organização/mês e enforcement nas Edge Functions de NF-e, NFS-e e recebimento.
- Definir comercialmente se fiscal será add-on, franquia por plano ou repasse integral do provedor.
- Atualizar Landing e checkout para carregar a mesma matriz do banco, sem preços/recursos hardcoded.
- Criar testes automatizados específicos para hooks e Edge Functions de planos; a validação atual cobriu o build e a suíte unitária existente.
- Aplicar a migration no projeto Supabase e testar em uma empresa Cortesia real antes do deploy comercial.

## 6. Validação realizada

- `git diff --check`: aprovado.
- `npm run test:unit`: 13 arquivos, 99 testes aprovados.
- `npm run build`: aprovado.
- O comando `npm run typecheck` não existe no `package.json`; o build Vite foi usado como validação de TypeScript/transpilação.
