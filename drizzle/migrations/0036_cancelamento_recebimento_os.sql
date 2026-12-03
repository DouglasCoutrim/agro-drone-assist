-- ============================================================================
-- 0036 - Cancelamento seguro de recebimentos de OS e contas a receber
-- Mantém o lançamento original auditável, mas zera o valor ativo e recompõe
-- contas individuais e agrupadas.
-- ============================================================================

alter table public.financeiro
  add column if not exists origem_recebimento_os text,
  add column if not exists origem_conta_receber_id uuid,
  add column if not exists valor_original numeric(12,2),
  add column if not exists estornado_em timestamptz,
  add column if not exists estornado_por uuid references auth.users(id),
  add column if not exists estorno_motivo text;

update public.financeiro
   set origem_recebimento_os = 'recebimento_os'
 where origem_recebimento_os is null
   and ordem_servico_id is not null
   and tipo = 'receita'
   and (descricao like 'Recebimento OS %'
        or descricao like 'Recebimento agrupado OS %'
        or descricao like 'Baixa conta agrupada OS %');

update public.financeiro set valor_original = valor where valor_original is null;

-- Compatibilidade com instalações que ainda não aplicaram a versão atualizada
-- dos RPCs: somente os três prefixos canônicos de recebimento são marcados.
create or replace function public.marcar_origem_recebimento_os()
returns trigger language plpgsql security definer set search_path = '' as $function$
begin
  if new.origem_recebimento_os is null
     and new.tipo = 'receita'
     and new.ordem_servico_id is not null
     and (new.descricao like 'Recebimento OS %'
          or new.descricao like 'Recebimento agrupado OS %'
          or new.descricao like 'Baixa conta agrupada OS %') then
    new.origem_recebimento_os := 'recebimento_os';
  end if;
  if new.valor_original is null then new.valor_original := new.valor; end if;
  return new;
end
$function$;

drop trigger if exists trg_marcar_origem_recebimento_os on public.financeiro;
create trigger trg_marcar_origem_recebimento_os
before insert on public.financeiro
for each row execute function public.marcar_origem_recebimento_os();

create index if not exists financeiro_recebimento_os_idx
  on public.financeiro (ordem_servico_id, estornado_em)
  where origem_recebimento_os = 'recebimento_os';

create or replace function public.recalcular_contas_apos_estorno(_os_id uuid)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  _pago numeric(12,2);
  _cro record;
  _pago_os numeric(12,2);
  _saldo numeric(12,2);
begin
  select round(coalesce(sum(f.valor), 0), 2) into _pago
    from public.financeiro f
   where f.ordem_servico_id = _os_id
     and f.tipo = 'receita'
     and f.estornado_em is null;

  update public.contas_receber cr
     set valor_recebido = least(cr.valor, greatest(0, _pago)),
         status = case when cr.status = 'cancelado' then 'cancelado'
                       when greatest(0, cr.valor - least(cr.valor, greatest(0, _pago))) <= 0.004 then 'quitado'
                       else 'aberto' end,
         updated_at = now()
   where cr.ordem_servico_id = _os_id;

  for _cro in
    select cro.conta_id, cro.valor
      from public.contas_receber_os cro
     where cro.ordem_servico_id = _os_id
  loop
    select least(_cro.valor, round(coalesce(sum(f.valor), 0), 2)) into _pago_os
      from public.financeiro f
     where f.ordem_servico_id = _os_id
       and f.tipo = 'receita'
       and f.estornado_em is null;
    update public.contas_receber_os
       set valor_recebido = greatest(0, coalesce(_pago_os, 0))
     where conta_id = _cro.conta_id and ordem_servico_id = _os_id;

    select round(coalesce(sum(x.valor_recebido), 0), 2),
           round(coalesce(sum(x.valor), 0), 2)
      into _pago_os, _saldo
      from public.contas_receber_os x where x.conta_id = _cro.conta_id;
    update public.contas_receber
       set valor_recebido = _pago_os,
           status = case when status = 'cancelado' then 'cancelado'
                         when _saldo - _pago_os <= 0.004 then 'quitado' else 'aberto' end,
           updated_at = now()
     where id = _cro.conta_id;
  end loop;
end
$function$;

create or replace function public.cancelar_recebimento_financeiro(p_financeiro_id uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  _uid uuid := auth.uid();
  _f record;
  _org uuid;
  _os uuid;
  _conta uuid;
begin
  select f.* into _f from public.financeiro f where f.id = p_financeiro_id for update;
  if _f.id is null then raise exception 'Lançamento financeiro não encontrado.'; end if;
  _org := _f.organization_id;
  if _uid is not null and not public.is_platform_admin(_uid)
     and _org is distinct from public.get_user_org_id(_uid) then
    raise exception 'Lançamento de outra organização.' using errcode = '42501';
  end if;
  if _uid is not null and not public.is_platform_admin(_uid)
     and not public.is_admin_or_tecnico(_uid) then
    raise exception 'Sem permissão para estornar recebimento.' using errcode = '42501';
  end if;
  if coalesce(_f.origem_recebimento_os, '') <> 'recebimento_os'
     and _f.origem_conta_receber_id is null then
    raise exception 'Somente recebimentos gerados pelo LivreOS podem ser estornados por esta ação.';
  end if;
  if _f.estornado_em is not null then
    return jsonb_build_object('idempotente', true, 'financeiro_id', p_financeiro_id);
  end if;

  update public.financeiro
     set valor_original = coalesce(valor_original, valor), valor = 0,
         estornado_em = now(), estornado_por = _uid,
         estorno_motivo = coalesce(nullif(btrim(p_motivo), ''), 'Cancelamento de recebimento')
   where id = p_financeiro_id;

  _os := _f.ordem_servico_id;
  _conta := _f.origem_conta_receber_id;
  if _os is not null then perform public.recalcular_contas_apos_estorno(_os); end if;
  if _conta is not null then
    update public.contas_receber
       set valor_recebido = greatest(0, valor_recebido - coalesce(_f.valor, 0)),
           status = case when status = 'cancelado' then 'cancelado'
                         when valor - greatest(0, valor_recebido - coalesce(_f.valor, 0)) <= 0.004 then 'quitado'
                         else 'aberto' end,
           updated_at = now()
     where id = _conta;
  end if;
  return jsonb_build_object('idempotente', false, 'financeiro_id', p_financeiro_id,
                            'ordem_servico_id', _os, 'valor_estornado', coalesce(_f.valor, 0));
end
$function$;

create or replace function public.cancelar_recebimento_conta(p_conta_id uuid, p_motivo text default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  _uid uuid := auth.uid();
  _org uuid;
  _os uuid;
  _q integer := 0;
  _f record;
begin
  select organization_id into _org from public.contas_receber where id = p_conta_id for update;
  if _org is null then raise exception 'Conta a receber não encontrada.'; end if;
  if _uid is not null and not public.is_platform_admin(_uid)
     and _org is distinct from public.get_user_org_id(_uid) then
    raise exception 'Conta de outra organização.' using errcode = '42501';
  end if;
  if _uid is not null and not public.is_platform_admin(_uid) and not public.is_admin_or_tecnico(_uid) then
    raise exception 'Sem permissão para cancelar recebimento.' using errcode = '42501';
  end if;

  for _os in
    select ordem_servico_id from public.contas_receber where id = p_conta_id and ordem_servico_id is not null
    union
    select ordem_servico_id from public.contas_receber_os where conta_id = p_conta_id
  loop
    for _f in
      select f.id from public.financeiro f
       where f.ordem_servico_id = _os and f.estornado_em is null
         and f.origem_recebimento_os = 'recebimento_os'
    loop
      perform public.cancelar_recebimento_financeiro(_f.id, coalesce(p_motivo, 'Cancelamento da conta a receber'));
      _q := _q + 1;
    end loop;
    perform public.recalcular_contas_apos_estorno(_os);
  end loop;

  -- Conta avulsa: os lançamentos passam a carregar a origem da conta.
  for _f in select f.id from public.financeiro f
    where f.origem_conta_receber_id = p_conta_id and f.estornado_em is null
  loop
    perform public.cancelar_recebimento_financeiro(_f.id, coalesce(p_motivo, 'Cancelamento da conta a receber'));
    _q := _q + 1;
  end loop;

  update public.contas_receber set status = 'cancelado', updated_at = now() where id = p_conta_id;
  return jsonb_build_object('conta_id', p_conta_id, 'lancamentos_estornados', _q);
end
$function$;

revoke all on function public.recalcular_contas_apos_estorno(uuid) from public, anon;
revoke all on function public.marcar_origem_recebimento_os() from public, anon;
revoke all on function public.cancelar_recebimento_financeiro(uuid, text) from public, anon;
revoke all on function public.cancelar_recebimento_conta(uuid, text) from public, anon;
grant execute on function public.cancelar_recebimento_financeiro(uuid, text) to authenticated, service_role;
grant execute on function public.cancelar_recebimento_conta(uuid, text) to authenticated, service_role;
notify pgrst, 'reload schema';
