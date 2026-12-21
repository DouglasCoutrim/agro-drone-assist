# Auditoria de aderência: funcionalidades reais x planos

**Data:** 21/12/2026
**Objetivo:** não anunciar no LivreOS uma funcionalidade que ainda não esteja implementada e utilizável pelo cliente.

## Conclusão executiva

O usuário está correto: **Mercado Livre não está implementado como integração funcional**. O termo aparece em migrations antigas, textos da Central de Ajuda e no JSON histórico dos planos, mas não há no código atual uma integração real com a API do Mercado Livre, autenticação OAuth, armazenamento de token, sincronização de anúncios, importação de pedidos ou webhook do marketplace.

Por isso, `mercado_livre` deve ser removido dos planos comerciais e da comunicação até que a integração seja desenvolvida e testada.

Também há outros recursos que estavam sendo tratados como se fossem produtos prontos, mas precisam ser reclassificados:

- **WhatsApp:** existe compartilhamento via link/app do WhatsApp e geração de mensagens/templates. Não é uma API oficial de WhatsApp com envio automático, fila, webhook ou número conectado.
- **Rotas:** há tabela e referências de dados de rotas, mas não encontrei uma tela `/rotas` registrada no `App.tsx`. O recurso não deve ser vendido como módulo completo antes de existir uma jornada utilizável.
- **White label:** há suporte parcial para dados/identidade em documentos e configurações, mas não há evidência suficiente de white label completo para vender como remoção de marca, domínio personalizado e identidade integral.
- **API REST:** existe uma Edge Function `api`, mas isso não equivale automaticamente a uma API REST comercial documentada, versionada, com credenciais, limites, logs e suporte.
- **Suporte prioritário:** existe o módulo de tickets/suporte, mas não encontrei um SLA ou mecanismo técnico que diferencie prioridade por plano.
- **Fiscal:** existe integração real com Focus NFe para emissão e recebimento, mas ainda sem franquia/cobrança por documento vinculada ao plano.
- **Asaas:** há integração real para clientes, cobranças e mensalidade da plataforma, sujeita à configuração das credenciais.

## Inventário real por módulo

| Recurso | Evidência encontrada | Classificação comercial recomendada |
|---|---|---|
| Dashboard e indicadores | `/dashboard`, `Index.tsx`, KPIs e relatórios | Disponível |
| Clientes | `/clientes`, cadastro e sincronização Asaas | Disponível |
| Produtos e estoque | `/estoque`, compras, movimentações e importação XML | Disponível |
| Vendas/PDV | `/vendas` e `/pdv` | Disponível |
| Orçamentos | `/orcamentos`, conversão e envio/compartilhamento | Disponível |
| Ordens de serviço | `/ordens-servico`, itens, status, anexos, recebimentos e PDF | Disponível |
| Financeiro | `/financeiro`, contas a pagar e receber | Disponível |
| Cobranças Asaas | Edge Functions `asaas`, `create-customer-charge`, sincronização de clientes e webhooks | Disponível, condicionado a credenciais |
| Mercado Pago | Campo/configuração aparece em `IntegracoesFinanceiras`, mas não encontrei fluxo backend equivalente completo | Parcial/não vender |
| WhatsApp por link | `openWhatsApp`, templates, compartilhamento de PDF e mensagens | Disponível como compartilhamento manual |
| WhatsApp API automática | Não encontrada | Inexistente |
| NF-e | `emitir-nfe-venda`, devoluções, complementar, Focus NFe e webhook | Disponível, condicionado a Focus/configuração |
| NFS-e | `emitir-nfse-os`, configuração e Focus NFe | Disponível, condicionado a Focus/configuração |
| Notas recebidas | `nfes-recebidas` e tela fiscal | Disponível/parcial, depende da Focus e sincronização |
| Rotas | tabela `rotas` e migrations; não há rota de navegação `/rotas` no `App.tsx` | Parcial, não vender como módulo completo |
| White label completo | Não há evidência de domínio personalizado e identidade integral | Não vender ainda |
| API REST comercial | Edge Function `api` existe, mas sem evidência de portal/documentação/credencial/limites comerciais | Parcial, não prometer como produto pronto |
| Suporte prioritário | Tela de suporte/tickets existe; não há SLA ou priorização por plano | Disponível como suporte comum; prioridade ainda não comprovada |
| Equipe e permissões | `/equipe`, `/permissoes`, papéis e limites de usuários | Disponível |
| Relatórios | `/relatorios` e relatórios operacionais/financeiros | Disponível |
| Wiki/Central de ajuda | `/wiki`, artigos e tours | Disponível |

## Problemas encontrados nos dados dos planos

Os JSONs de recursos históricos dos planos ainda carregam chaves que não correspondem necessariamente a uma funcionalidade real:

- `mercado_livre` aparece nos planos e em migrations antigas, mas não existe integração atual.
- `rotas`, `whitelabel`, `api_rest` e `suporte_prioritario` aparecem como recursos comerciais sem que exista comprovação equivalente de produto completo.
- O hook de recursos precisou receber a chave `mercado_livre`, mas isso apenas permite marcar a feature; não cria a integração.
- A Central de Ajuda possui textos antigos sugerindo “importação Mercado Livre”, o que pode induzir o cliente ao erro.
- `Assinatura.tsx` ainda possui preços e limites hardcoded antigos, diferentes da nova matriz da Landing e do banco.

## Matriz honesta recomendada antes de qualquer nova venda

### Plano Essencial

Deve incluir somente os recursos comprovadamente disponíveis:

- Dashboard
- Clientes
- Produtos e estoque
- Vendas/PDV
- Orçamentos
- Ordens de serviço
- Relatórios básicos
- 2 usuários
- Limite mensal de OS definido após medir custo de infraestrutura

### Plano Gestão

Adicionar somente recursos comprovados e utilizáveis:

- Tudo do Essencial
- Financeiro
- Contas a pagar e receber
- Cobranças Asaas, quando configuradas
- Equipe e permissões
- Compartilhamento/manual de mensagens e documentos via WhatsApp
- Mais usuários e maior limite de OS

### Plano Operação

Adicionar recursos que já existem, sem chamar de integração aquilo que não existe:

- Tudo do Gestão
- Comissões
- Compras e patrimônio
- Relatórios avançados
- Rotinas de técnico e acompanhamento operacional
- Mais usuários e OS ilimitadas somente se o custo operacional suportar

### Add-on fiscal

NF-e, NFS-e e recebimento fiscal devem ser tratados como add-on ou franquia separada até existir contador mensal. O custo da Focus NFe precisa ser repassado, subsidiado conscientemente ou limitado por documentos.

### Recursos futuros

Mercado Livre, WhatsApp API oficial, rotas completas, white label completo, API REST comercial e suporte prioritário com SLA devem ficar em “Em desenvolvimento” ou fora da oferta até serem implementados e validados.

## Recomendação imediata

1. **Não aplicar ainda** a migration `20261221162000_reprice_commercial_plans.sql` como matriz definitiva, pois ela contém `mercado_livre` e outros recursos ainda não comprovados como produtos comerciais completos.
2. Remover `mercado_livre` dos planos e da Central de Ajuda até a integração existir.
3. Revisar `Assinatura.tsx`, `UpgradePlanModal.tsx`, Landing, cadastro e checkout para que todos usem uma única fonte de verdade.
4. Definir os planos somente com a matriz “Disponível” acima.
5. Criar uma segunda etapa específica para desenvolver Mercado Livre antes de voltar a cobrar por esse recurso.

## Evidências principais

- Rotas registradas em `src/App.tsx`: não há `/rotas`.
- Referências de Mercado Livre encontradas principalmente em migrations/textos; não há Edge Function ou cliente OAuth específico do Mercado Livre.
- Integrações reais encontradas: Focus NFe e Asaas.
- Compartilhamento de WhatsApp encontrado via `openWhatsApp` e Web Share, não via API oficial.
