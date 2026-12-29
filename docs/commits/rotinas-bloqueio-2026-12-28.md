# Rotinas e bloqueio versionados — 2026-12-28

Item 8 das correções priorizadas da auditoria da landing: rotinas agendadas
versionadas e bloqueio também no servidor.

## O que estava frágil

- `check-overdue-tenants` existia, mas nenhum agendamento vivia no
  repositório: sem cron externo não registrado, trial vencido e
  inadimplência nunca bloqueavam.
- A rotina ignorava erros de leitura/escrita (empresa podia não bloquear em
  silêncio), auditava mesmo sem mudar o status e não poupava VIP/cortesia.
- Escritas sensíveis fora do PR #16 seguiam abertas para empresa bloqueada:
  cobranças do tenant na função `asaas`, execução de ação do Copiloto
  (`ai-agent-action`) e troca do token fiscal (`nfe-token`).
- Gerar fatura do mês duas vezes ao mesmo tempo podia duplicar fatura e
  cobrança: a checagem era só no código, sem trava no banco, e erro de
  inserção era só log.

## O que foi feito

- Migration `20261228130000_rotina_bloqueio_pg_cron.sql`: pg_cron + pg_net,
  job diário `livreos-check-overdue-tenants` às 06:10 UTC chamando a Edge
  Function com segredos do Vault (`livreos_functions_url`,
  `livreos_service_role_key`, `livreos_webhook_secret`). Sem os segredos, a
  migration avisa e não agenda; criar os segredos e reaplicar ativa o job.
  Reagendar substitui o job de mesmo nome.
- Mesma migration: índice único parcial de fatura viva por
  empresa/competência (cancelada não conta). Com duplicidade prévia em
  produção, o índice não é criado e o aviso pede a limpeza.
- Decisões puras em `_shared/overdue-tenants.ts`: inadimplência não bloqueia
  quem pagou a competência, VIP/cortesia vigente nunca bloqueia, segunda
  execução é no-op. A função passou a checar erros, aplicar update
  condicional ao status lido e auditar só quando uma linha muda.
- Gate de empresa ativa nas escritas restantes (`asaas` create/delete,
  `ai-agent-action`, `nfe-token`), reaproveitando `_shared/user-access.ts`,
  que agora também poupa VIP/cortesia vigente. Leitura, consulta/cancelamento
  de nota já emitida e o checkout de regularização
  (`create-subscription-checkout`, tela `/assinatura` com `allowBlocked`)
  continuam abertos para a empresa bloqueada se regularizar.
- `generate-monthly-invoices`: conflito do índice único vira `skipped` e a
  cobrança criada na corrida é desfeita no Asaas; outro erro de inserção
  entra em `failed`/`errors` em vez de só log.

## Deploy

1. Criar o segredo dedicado `OVERDUE_CRON_SECRET` nas Edge Functions e os
   três segredos no Vault, com `livreos_webhook_secret` guardando o valor do
   `OVERDUE_CRON_SECRET`. Não usar nem trocar o `WEBHOOK_SECRET`: ele é dos
   webhooks de pagamento (Asaas/Mercado Pago), o valor atual não é
   recuperável no painel e a função só o aceita por compatibilidade.
2. Migration `20261228130000_rotina_bloqueio_pg_cron.sql`.
3. Edge Functions: `check-overdue-tenants`, `asaas`, `ai-agent-action`,
   `nfe-token`, `generate-monthly-invoices` (com `_shared` atual).
4. Conferir `cron.job` e a primeira execução em `cron.job_run_details` e nos
   logs da função. Front não muda.
