-- Rotina de bloqueio agendada e versionada (auditoria da landing, item 8).
--
-- Antes: `check-overdue-tenants` existia, mas nenhum agendamento vivia no
-- repositório — trial vencido e inadimplência só bloqueavam se alguém
-- chamasse a função à mão ou houvesse cron externo não registrado.
--
-- Agora: pg_cron chama a Edge Function todo dia às 06:10 UTC (03:10 em
-- America/Sao_Paulo) via pg_net, com nome estável de job. A URL das funções
-- e os segredos ficam no Vault (nunca nesta migration):
--   livreos_functions_url   ex.: https://<project-ref>.supabase.co/functions/v1
--   livreos_service_role_key  Bearer exigido pelo verify_jwt da função
--   livreos_webhook_secret    mesmo valor do secret OVERDUE_CRON_SECRET da
--                             função check-overdue-tenants (segredo dedicado
--                             do cron; NÃO é o WEBHOOK_SECRET, que é dos
--                             webhooks de pagamento Asaas/Mercado Pago e não
--                             deve ser trocado nem copiado para cá)
-- Sem os três segredos, a migration apenas registra aviso e não agenda —
-- criar os segredos no Vault e reaplicar esta migration ativa o job.
-- Idempotente: reagendar substitui o job de mesmo nome, nunca duplica.

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
declare
  v_url text;
  v_service_key text;
  v_webhook_secret text;
begin
  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'livreos_functions_url';
  select decrypted_secret into v_service_key
    from vault.decrypted_secrets where name = 'livreos_service_role_key';
  select decrypted_secret into v_webhook_secret
    from vault.decrypted_secrets where name = 'livreos_webhook_secret';

  if v_url is null or v_service_key is null or v_webhook_secret is null then
    raise notice 'livreos: segredos do Vault ausentes (livreos_functions_url, livreos_service_role_key, livreos_webhook_secret); job de bloqueio nao agendado. Crie os segredos e reaplique esta migration.';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = 'livreos-check-overdue-tenants') then
    perform cron.unschedule('livreos-check-overdue-tenants');
  end if;

  perform cron.schedule(
    'livreos-check-overdue-tenants',
    '10 6 * * *',
    format(
      $cmd$
      select net.http_post(
        url := %L,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || %L,
          'x-webhook-secret', %L
        ),
        body := '{}'::jsonb
      );
      $cmd$,
      rtrim(v_url, '/') || '/check-overdue-tenants',
      v_service_key,
      v_webhook_secret
    )
  );
end
$$;

-- Uma fatura viva por empresa/competência: fecha a corrida de gerar a
-- fatura do mês duas vezes ao mesmo tempo (a checagem no código já pula
-- quem tem fatura; o índice é a trava no banco). Fatura cancelada não
-- conta, para permitir nova tentativa. Se produção já tiver duplicidade,
-- o índice não é criado e o aviso diz o que limpar antes de reaplicar.
do $$
begin
  if exists (
    select 1
    from public.tenant_invoices
    where status in ('pendente', 'vencido', 'pago')
    group by organization_id, competencia
    having count(*) > 1
  ) then
    raise notice 'livreos: ha faturas vivas duplicadas por empresa/competencia; indice unico nao criado. Limpe as duplicidades e reaplique esta migration.';
    return;
  end if;

  create unique index if not exists idx_tenant_invoices_org_competencia_viva
    on public.tenant_invoices (organization_id, competencia)
    where status in ('pendente', 'vencido', 'pago');
end
$$;
