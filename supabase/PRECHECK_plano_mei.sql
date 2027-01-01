-- Precheck SOMENTE LEITURA do Plano MEI (Issue #77).
-- Rodar antes de aprovar supabase/APROVACAO_plano_mei.sql e revisar:
-- 1) colunas esperadas pelo código; 2) plano 'mei' já existe?;
-- 3) constraint atual do checkout; 4) triggers atuais de limite;
-- 5) divergências snapshot x catálogo (quem muda de limite com
--    grandfathering por snapshot); 6) empresas acima de 1 usuário/50 OS.

select table_name, column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public'
  and ((table_name = 'subscription_plans' and column_name in ('visivel_publicamente', 'cobravel'))
    or (table_name = 'tenant_invoices' and column_name = 'plan_slug')
    or (table_name = 'ordens_servico' and column_name in ('nfse_numero', 'nfse_chave'))
    or (table_name = 'organizations' and column_name in ('plan_features_snapshot', 'fiscal_module_active', 'cancel_at_period_end', 'asaas_subscription_id')))
order by 1, 2;

select slug, name, monthly_price, yearly_price, max_users, max_os_per_month, active, features
from public.subscription_plans
order by monthly_price;

select conname, pg_get_constraintdef(oid) as definicao
from pg_constraint
where conrelid = 'public.checkout_sessions'::regclass and contype = 'c';

select tgrelid::regclass as tabela, tgname, tgfoid::regproc as funcao
from pg_trigger
where not tgisinternal
  and tgrelid in ('public.ordens_servico'::regclass, 'public.profiles'::regclass);

select o.plan, count(*) as empresas,
       count(*) filter (
         where o.max_users is distinct from p.max_users
            or o.max_os_per_month is distinct from p.max_os_per_month
       ) as divergentes_snapshot_catalogo
from public.organizations o
left join public.subscription_plans p on p.id = o.plan_id
group by o.plan
order by 1;

select o.id, o.plan,
  (select count(*) from public.profiles pr where pr.organization_id = o.id) as usuarios,
  (select count(*) from public.ordens_servico os
    where os.organization_id = o.id
      and os.created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo')
                             at time zone 'America/Sao_Paulo') as os_mes
from public.organizations o
where o.status not in ('canceled')
  and ((select count(*) from public.profiles pr where pr.organization_id = o.id) > 1
    or (select count(*) from public.ordens_servico os
          where os.organization_id = o.id
            and os.created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo')
                                   at time zone 'America/Sao_Paulo') >= 50);

-- Duplicados que impediriam os índices anti-duplicidade da NFS-e.
select organization_id, chave_acesso, count(*) as registros
from public.nota_fiscal_emitida
where chave_acesso is not null
group by organization_id, chave_acesso
having count(*) > 1;

select os_id, count(*) as registros
from public.nota_fiscal_emitida
where os_id is not null and tipo = 'nfse'
  and status in ('processando', 'autorizado', 'registrada_manual')
group by os_id
having count(*) > 1;
