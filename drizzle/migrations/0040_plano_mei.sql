-- Plano MEI (Issue #77): R$ 49,90/mês, 1 acesso, 50 OS/mês.
-- NÃO aplicar sem aprovação de Douglas e sem rodar antes
-- supabase/PRECHECK_plano_mei.sql (somente leitura).
-- Sequência aprovada: precheck -> esta migration -> Edge Functions ->
-- merge do front -> smoke test. O front antigo ignora o slug 'mei', então
-- o plano pode nascer ativo aqui sem aparecer antes da hora.

begin;

-- Colunas que o código já espera e que podem existir só no banco vivo.
alter table public.subscription_plans
  add column if not exists visivel_publicamente boolean not null default true,
  add column if not exists cobravel boolean not null default true;

-- Chave da NFS-e emitida pelo Portal Nacional e registrada na OS.
alter table public.ordens_servico
  add column if not exists nfse_chave text;

-- Libera 'mei' na sessão de checkout (constraint da migration 0033).
alter table public.checkout_sessions
  drop constraint if exists checkout_sessions_plan_slug_check;
alter table public.checkout_sessions
  add constraint checkout_sessions_plan_slug_check
  check (plan_slug in ('mei', 'bronze', 'prata', 'ouro'));

-- Seed do Plano MEI. Reexecutar reafirma preço/limites/features aprovados.
insert into public.subscription_plans
  (slug, name, monthly_price, yearly_price, billing_cycle, max_users,
   max_os_per_month, features, active, visivel_publicamente, cobravel)
values
  ('mei', 'MEI', 49.90, 479.04, 'monthly', 1, 50,
   '["os","clientes","orcamentos","financeiro_basico","relatorios_basicos","nfse_assistida"]'::jsonb,
   true, true, true)
on conflict (slug) do update set
  name = excluded.name,
  monthly_price = excluded.monthly_price,
  yearly_price = excluded.yearly_price,
  billing_cycle = excluded.billing_cycle,
  max_users = excluded.max_users,
  max_os_per_month = excluded.max_os_per_month,
  features = excluded.features,
  active = excluded.active,
  visivel_publicamente = excluded.visivel_publicamente,
  cobravel = excluded.cobravel,
  updated_at = now();

-- Nova chave de recurso `vendas`: planos que já tinham PDV/pedidos mantêm.
update public.subscription_plans
set features = features || '["vendas"]'::jsonb, updated_at = now()
where slug in ('bronze', 'prata', 'ouro')
  and not (features @> '["vendas"]'::jsonb);

-- Trava única de servidor: limite de usuários e de OS/mês no banco,
-- valendo para Data API, Edge Functions (service_role) e Copiloto.
-- O snapshot contratado da empresa manda sobre o catálogo atual
-- (grandfathering: cliente antigo não perde o que já tinha).
create or replace function public.enforce_organization_plan_limits()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org public.organizations%rowtype;
  v_plan_users int;
  v_plan_os int;
  v_limit int;
  v_used bigint;
  v_inicio timestamptz;
  v_fim timestamptz;
begin
  if new.organization_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and new.organization_id is not distinct from old.organization_id
     and (tg_table_name = 'profiles' or new.created_at is not distinct from old.created_at)
  then
    return new;
  end if;

  -- Lock da linha da empresa serializa as duas quotas (sem corrida).
  select * into v_org
  from public.organizations
  where id = new.organization_id
  for update;
  if not found then
    raise exception 'Empresa não encontrada';
  end if;
  if v_org.is_vip
     or (v_org.cortesia_ate is not null and v_org.cortesia_ate >= current_date)
     or (auth.uid() is not null and public.is_platform_admin(auth.uid()))
  then
    return new;
  end if;

  select p.max_users, p.max_os_per_month
    into v_plan_users, v_plan_os
  from public.subscription_plans p
  where p.id = v_org.plan_id
     or (v_org.plan_id is null
         and p.slug = case when v_org.plan = 'trial' then 'bronze' else v_org.plan end)
  limit 1;

  if tg_table_name = 'profiles' then
    v_limit := coalesce(
      case when v_org.plan_id is not null then v_org.max_users end,
      v_plan_users,
      v_org.max_users
    );
    select count(*) into v_used
    from public.profiles
    where organization_id = new.organization_id
      and id is distinct from new.id;
  else
    if auth.role() = 'authenticated' and tg_op = 'INSERT' then
      new.created_at := now();
    end if;
    if auth.role() = 'authenticated' and tg_op = 'UPDATE'
       and new.created_at is distinct from old.created_at then
      raise exception 'Não é permitido alterar a data de criação da OS';
    end if;
    v_limit := coalesce(
      case when v_org.plan_id is not null then v_org.max_os_per_month end,
      v_plan_os,
      v_org.max_os_per_month
    );
    v_inicio := date_trunc('month', coalesce(new.created_at, now()) at time zone 'America/Sao_Paulo')
                  at time zone 'America/Sao_Paulo';
    v_fim := v_inicio + interval '1 month';
    select count(*) into v_used
    from public.ordens_servico
    where organization_id = new.organization_id
      and id is distinct from new.id
      and created_at >= v_inicio
      and created_at < v_fim;
  end if;

  if v_limit is null then
    raise exception 'Não foi possível verificar o limite do plano';
  end if;
  if v_limit <> -1 and v_used >= v_limit then
    raise exception '%',
      case when tg_table_name = 'profiles'
        then 'Sua empresa atingiu o limite de usuários do plano.'
        else 'Limite mensal de ordens de serviço do seu plano foi atingido.'
      end
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_organization_plan_limits() from public, anon, authenticated;

drop trigger if exists trg_enforce_monthly_os_plan_limit on public.ordens_servico;
drop trigger if exists trg_enforce_os_monthly_limit on public.ordens_servico;
drop trigger if exists enforce_os_plan_limit on public.ordens_servico;
drop trigger if exists trg_enforce_plan_limits_os on public.ordens_servico;
create trigger trg_enforce_plan_limits_os
  before insert or update of organization_id, created_at on public.ordens_servico
  for each row execute function public.enforce_organization_plan_limits();

drop trigger if exists enforce_member_plan_limit on public.profiles;
drop trigger if exists trg_enforce_plan_limits_users on public.profiles;
create trigger trg_enforce_plan_limits_users
  before insert or update of organization_id on public.profiles
  for each row execute function public.enforce_organization_plan_limits();

-- Contagem do mês na tela no mesmo fuso da trava (America/Sao_Paulo).
create or replace function public.count_os_current_month(_org uuid)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select case
    when _org is distinct from public.get_user_org_id(auth.uid()) then 0
    else (
      select count(*)::int
      from public.ordens_servico
      where organization_id = _org
        and created_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo')
                            at time zone 'America/Sao_Paulo'
    )
  end
$$;
revoke execute on function public.count_os_current_month(uuid) from public, anon;
grant execute on function public.count_os_current_month(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1 from public.subscription_plans
    where slug = 'mei' and monthly_price = 49.90
      and max_users = 1 and max_os_per_month = 50 and active and cobravel
  ) then
    raise exception 'Plano MEI não congelado corretamente';
  end if;
end;
$$;

-- Anti-duplicidade do registro manual de NFS-e (Portal Nacional).
-- Se o precheck mostrar duplicados históricos, resolver antes de aplicar.
create unique index if not exists nota_fiscal_emitida_org_chave_uidx
  on public.nota_fiscal_emitida (organization_id, chave_acesso)
  where chave_acesso is not null;
create unique index if not exists nota_fiscal_emitida_os_nfse_ativa_uidx
  on public.nota_fiscal_emitida (os_id)
  where os_id is not null and tipo = 'nfse'
    and status in ('processando', 'autorizado', 'registrada_manual');

notify pgrst, 'reload schema';
commit;
