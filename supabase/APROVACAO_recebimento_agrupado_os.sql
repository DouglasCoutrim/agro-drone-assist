-- ============================================================================
-- APROVACAO - Recebimento agrupado de OS em uma única conta a receber
-- Execute este arquivo somente após revisar o bloco completo no SQL Editor do Supabase.
-- A operação é transacional no banco e não deve ser dividida em comandos parciais.
-- ============================================================================

-- ============================================================================
-- 0035 - Recebimento agrupado de OS em uma única conta a receber
--
-- Mantém o fluxo antigo para uma OS e adiciona:
--   * contas_receber_os: vínculo da conta agregada com cada OS e seus saldos;
--   * recebimentos_os_lotes: chave de idempotência do lote;
--   * registrar_recebimento_os_lote: registra o lote em uma transação;
--   * registrar_recebimento_conta_agrupada: baixa futura distribuída nas OS.
--
-- A receita continua sendo lançada em financeiro por OS, para não perder a
-- origem nem quebrar os cálculos de saldo da OS. Apenas a conta a receber é
-- consolidada em uma linha para o cliente/grupo.
-- ============================================================================

create table if not exists public.contas_receber_os (
  conta_id uuid not null references public.contas_receber(id) on delete cascade,
  ordem_servico_id uuid not null references public.ordens_servico(id) on delete restrict,
  ordem smallint not null default 0,
  valor numeric(12,2) not null default 0,
  valor_recebido numeric(12,2) not null default 0,
  saldo numeric(12,2) generated always as (valor - valor_recebido) stored,
  primary key (conta_id, ordem_servico_id)
);

create index if not exists contas_receber_os_os_idx
  on public.contas_receber_os (ordem_servico_id);

create table if not exists public.recebimentos_os_lotes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  chave_idempotencia text not null,
  conta_id uuid references public.contas_receber(id) on delete set null,
  valor numeric(12,2) not null default 0,
  created_by uuid,
  created_at timestamptz not null default now(),
  constraint recebimentos_os_lotes_chave_check check (length(btrim(chave_idempotencia)) between 16 and 120),
  unique (organization_id, chave_idempotencia)
);

create index if not exists recebimentos_os_lotes_org_idx
  on public.recebimentos_os_lotes (organization_id, created_at desc);

alter table public.contas_receber_os enable row level security;
alter table public.recebimentos_os_lotes enable row level security;

revoke all on public.contas_receber_os from public, anon;
revoke all on public.recebimentos_os_lotes from public, anon;
grant select, insert, update, delete on public.contas_receber_os to authenticated;
grant select on public.recebimentos_os_lotes to authenticated;
grant all on public.contas_receber_os, public.recebimentos_os_lotes to service_role;

drop policy if exists "Org members view contas_receber_os" on public.contas_receber_os;
create policy "Org members view contas_receber_os" on public.contas_receber_os
  for select to authenticated
  using (exists (
    select 1 from public.contas_receber cr
    where cr.id = conta_id
      and cr.organization_id = public.get_user_org_id(auth.uid())
  ));

drop policy if exists "Org admin_tecnico manage contas_receber_os" on public.contas_receber_os;
create policy "Org admin_tecnico manage contas_receber_os" on public.contas_receber_os
  for all to authenticated
  using (exists (
    select 1 from public.contas_receber cr
    where cr.id = conta_id
      and cr.organization_id = public.get_user_org_id(auth.uid())
      and public.is_admin_or_tecnico(auth.uid())
  ))
  with check (exists (
    select 1 from public.contas_receber cr
    where cr.id = conta_id
      and cr.organization_id = public.get_user_org_id(auth.uid())
      and public.is_admin_or_tecnico(auth.uid())
  ));

drop policy if exists "Platform admins manage contas_receber_os" on public.contas_receber_os;
create policy "Platform admins manage contas_receber_os" on public.contas_receber_os
  for all to authenticated
  using (public.is_platform_admin(auth.uid()))
  with check (public.is_platform_admin(auth.uid()));

drop policy if exists "Org members view recebimentos_os_lotes" on public.recebimentos_os_lotes;
create policy "Org members view recebimentos_os_lotes" on public.recebimentos_os_lotes
  for select to authenticated
  using (organization_id = public.get_user_org_id(auth.uid()) or public.is_platform_admin(auth.uid()));

create or replace function public.registrar_recebimento_os_lote(
p_itens jsonb,
p_forma text default null,
p_vencimento date default null,
p_condicoes text default null,
p_obs text default null,
p_chave_idempotencia text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _org uuid;
  _org_atual uuid;
  _cliente uuid;
  _cliente_atual uuid;
  _numero text;
  _numero_lista text := '';
  _os_id uuid;
  _valor_item numeric(12,2);
  _total_os numeric(12,2);
  _pago_antes numeric(12,2);
  _pago_depois numeric(12,2);
  _total_grupo numeric(12,2) := 0;
  _pago_grupo numeric(12,2) := 0;
  _lancado numeric(12,2) := 0;
  _saldo_grupo numeric(12,2);
  _conta uuid;
  _lote uuid;
  _obs text;
  _quantidade integer;
  _duplicados integer;
  _item jsonb;
  _indice smallint := 0;
  _status text;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'Informe as OS do recebimento agrupado.';
  end if;

  select count(*)::integer into _quantidade from jsonb_array_elements(p_itens);
  if _quantidade < 2 then
    raise exception 'O recebimento agrupado exige pelo menos duas OS.';
  end if;
  if _quantidade > 100 then
    raise exception 'O lote não pode conter mais de 100 OS.';
  end if;
  if p_chave_idempotencia is null or length(btrim(p_chave_idempotencia)) < 16 then
    raise exception 'Chave de idempotência inválida.';
  end if;

  if _uid is not null and not public.is_platform_admin(_uid)
     and not public.is_admin_or_tecnico(_uid) then
    raise exception 'Sem permissao para registrar recebimento.' using errcode = '42501';
  end if;

  -- Resolve a organização pelo primeiro item antes da idempotência. Isso
  -- também funciona para platform admins, que não possuem organização própria.
  begin
    select os.organization_id into _org
      from public.ordens_servico os
     where os.id = ((p_itens->0)->>'os_id')::uuid
       and os.status <> 'cancelada';
  exception when others then
    raise exception 'Item de OS inválido no recebimento agrupado.';
  end;
  if _org is null then
    raise exception 'Ordem de serviço não encontrada ou cancelada.';
  end if;

  select r.id into _lote
    from public.recebimentos_os_lotes r
   where r.organization_id = _org
     and r.chave_idempotencia = btrim(p_chave_idempotencia)
   limit 1;
  if _lote is not null then
    select r.conta_id, r.valor into _conta, _saldo_grupo
      from public.recebimentos_os_lotes r where r.id = _lote;
    return jsonb_build_object('idempotente', true, 'conta_id', _conta, 'valor', _saldo_grupo);
  end if;

  for _item in select value from jsonb_array_elements(p_itens)
  loop
    begin
      _os_id := (_item->>'os_id')::uuid;
      _valor_item := round((_item->>'valor')::numeric, 2);
    exception when others then
      raise exception 'Item de OS inválido no recebimento agrupado.';
    end;
    if _valor_item is null or _valor_item < 0 then
      raise exception 'O valor de cada OS não pode ser negativo.';
    end if;
  end loop;

  select count(*)::integer - count(distinct (x.item->>'os_id')) into _duplicados
    from jsonb_array_elements(p_itens) as x(item);
  if _duplicados > 0 then
    raise exception 'A mesma OS não pode aparecer duas vezes no lote.';
  end if;

  -- Primeiro valida e lança cada parcela preservando a origem no Financeiro.
  for _item in select value from jsonb_array_elements(p_itens)
  loop
    _os_id := (_item->>'os_id')::uuid;
    _valor_item := round((_item->>'valor')::numeric, 2);

    select os.organization_id, os.cliente_id, os.numero, os.valor_final
      into _org_atual, _cliente_atual, _numero, _total_os
      from public.ordens_servico os
     where os.id = _os_id
       and os.status <> 'cancelada'
     for update;
    if _org_atual is null then raise exception 'Ordem de serviço não encontrada ou cancelada.'; end if;
    if _org is null then _org := _org_atual;
    elsif _org is distinct from _org_atual then
      raise exception 'Todas as OS agrupadas devem pertencer à mesma organização.';
    end if;
    if _uid is not null and not public.is_platform_admin(_uid)
       and _org_atual is distinct from public.get_user_org_id(_uid) then
      raise exception 'Ordem de serviço de outra organização.' using errcode = '42501';
    end if;
    if _cliente is null then _cliente := _cliente_atual;
    elsif _cliente is distinct from _cliente_atual then
      raise exception 'Todas as OS agrupadas devem pertencer ao mesmo cliente.';
    end if;

    if coalesce(_total_os, 0) <= 0 then
      select coalesce(os.valor_orcamento, 0) into _total_os
        from public.ordens_servico os where os.id = _os_id;
    end if;
    if coalesce(_total_os, 0) <= 0 then
      select greatest(0, coalesce(sum(i.valor_total), 0) - coalesce((select os.desconto from public.ordens_servico os where os.id = _os_id), 0))
        into _total_os from public.itens_os i where i.ordem_servico_id = _os_id;
    end if;

    select coalesce(sum(f.valor), 0) into _pago_antes
      from public.financeiro f where f.ordem_servico_id = _os_id and f.tipo = 'receita';
    if _valor_item > round(greatest(0, _total_os - _pago_antes), 2) + 0.004 then
      raise exception 'O valor recebido da OS % excede o saldo disponível.', _numero;
    end if;

    _obs := nullif(concat_ws(' | ',
      nullif('Forma: ' || coalesce(btrim(p_forma), ''), 'Forma: '),
      nullif('Recebimento agrupado' , ''),
      nullif(btrim(p_obs), '')), '');
    if _valor_item > 0 then
      insert into public.financeiro
        (organization_id, ordem_servico_id, usuario_id, tipo, categoria, descricao, valor, data_transacao, observacoes, origem_recebimento_os)
      values
        (_org, _os_id, _uid, 'receita', 'Serviços', 'Recebimento agrupado OS ' || coalesce(_numero, ''), _valor_item, current_date, _obs, 'recebimento_os');
    end if;

    _pago_depois := round(_pago_antes + _valor_item, 2);
    _lancado := round(_lancado + _valor_item, 2);
    _total_grupo := round(_total_grupo + _total_os, 2);
    _pago_grupo := round(_pago_grupo + _pago_depois, 2);
    _numero_lista := concat_ws(', ', _numero_lista, _numero);
    _indice := _indice + 1;

    if coalesce((select os.valor_final from public.ordens_servico os where os.id = _os_id), 0) <= 0 and _total_os > 0 then
      update public.ordens_servico set valor_final = _total_os where id = _os_id;
    end if;
  end loop;

  if _lancado <= 0.004 then
    raise exception 'Informe um valor recebido maior que zero.';
  end if;

  _saldo_grupo := round(greatest(0, _total_grupo - _pago_grupo), 2);
  if _saldo_grupo > 0.004 then
    -- O título individual anterior não pode continuar aparecendo junto do
    -- título consolidado. O histórico permanece auditado como cancelado.
    for _item in select value from jsonb_array_elements(p_itens)
    loop
      _os_id := (_item->>'os_id')::uuid;
      update public.contas_receber
         set status = 'cancelado',
             observacoes = concat_ws(' | ', nullif(observacoes, ''), 'Consolidada em recebimento agrupado')
       where ordem_servico_id = _os_id and status <> 'cancelado';
    end loop;

    insert into public.contas_receber
      (organization_id, ordem_servico_id, cliente_id, descricao, valor, valor_recebido, vencimento, condicoes_pagamento, status, observacoes, created_by)
    values
      (_org, null, _cliente, 'Saldo agrupado das OS ' || ltrim(_numero_lista, ', '), _total_grupo, _pago_grupo,
       p_vencimento, nullif(btrim(p_condicoes), ''), 'aberto', _obs, _uid)
    returning id into _conta;

    _indice := 0;
    for _item in select value from jsonb_array_elements(p_itens)
    loop
      _os_id := (_item->>'os_id')::uuid;
      _valor_item := round((_item->>'valor')::numeric, 2);
      select os.numero, os.valor_final into _numero, _total_os from public.ordens_servico os where os.id = _os_id;
      select coalesce(sum(f.valor), 0) into _pago_depois from public.financeiro f where f.ordem_servico_id = _os_id and f.tipo = 'receita';
      insert into public.contas_receber_os(conta_id, ordem_servico_id, ordem, valor, valor_recebido)
      values (_conta, _os_id, _indice, _total_os, _pago_depois);
      _indice := _indice + 1;
    end loop;
    _status := 'aberto';
  else
    _saldo_grupo := 0;
    for _item in select value from jsonb_array_elements(p_itens)
    loop
      _os_id := (_item->>'os_id')::uuid;
      update public.contas_receber
         set valor_recebido = valor, status = 'quitado', updated_at = now()
       where ordem_servico_id = _os_id and status <> 'cancelado';
    end loop;
    _status := 'quitado';
  end if;

  insert into public.recebimentos_os_lotes(organization_id, chave_idempotencia, conta_id, valor, created_by)
  values (_org, btrim(p_chave_idempotencia), _conta, _pago_grupo, _uid);

  return jsonb_build_object(
    'idempotente', false, 'conta_id', _conta, 'total', _total_grupo,
    'pago', _pago_grupo, 'saldo', _saldo_grupo, 'status_pagamento', _status,
    'os_ids', p_itens);
end
$function$;

create or replace function public.registrar_recebimento_conta_agrupada(
  p_conta_id uuid,
  p_valor numeric,
  p_forma text default null,
  p_obs text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  _uid uuid := auth.uid();
  _org uuid;
  _cliente uuid;
  _valor_conta numeric(12,2);
  _pago_conta numeric(12,2);
  _saldo_conta numeric(12,2);
  _aplicar numeric(12,2);
  _saldo_os numeric(12,2);
  _pago_os numeric(12,2);
  _total_os numeric(12,2);
  _os_id uuid;
  _numero text;
  _obs text;
begin
  if p_valor is null or p_valor <= 0 then raise exception 'Informe um valor recebido maior que zero.'; end if;
  select cr.organization_id, cr.cliente_id, cr.valor, cr.valor_recebido
    into _org, _cliente, _valor_conta, _pago_conta
    from public.contas_receber cr where cr.id = p_conta_id and cr.ordem_servico_id is null for update;
  if _org is null then raise exception 'Conta agrupada não encontrada.'; end if;
  if _uid is not null and not public.is_platform_admin(_uid) and _org is distinct from public.get_user_org_id(_uid) then
    raise exception 'Conta de outra organização.' using errcode = '42501';
  end if;
  if _uid is not null and not public.is_platform_admin(_uid) and not public.is_admin_or_tecnico(_uid) then
    raise exception 'Sem permissao para registrar recebimento.' using errcode = '42501';
  end if;
  _saldo_conta := round(greatest(0, _valor_conta - _pago_conta), 2);
  if p_valor > _saldo_conta + 0.004 then raise exception 'O valor recebido excede o saldo da conta.'; end if;

  _obs := nullif(concat_ws(' | ', nullif('Forma: ' || coalesce(btrim(p_forma), ''), 'Forma: '), nullif('Baixa de conta agrupada', ''), nullif(btrim(p_obs), '')), '');
  for _os_id, _total_os, _pago_os in
    select cro.ordem_servico_id, cro.valor, cro.valor_recebido
      from public.contas_receber_os cro where cro.conta_id = p_conta_id and cro.saldo > 0.004 order by cro.ordem
  loop
    exit when p_valor <= 0.004;
    _saldo_os := round(_total_os - _pago_os, 2);
    _aplicar := round(least(_saldo_os, p_valor), 2);
    select os.numero into _numero from public.ordens_servico os where os.id = _os_id for update;
    insert into public.financeiro
      (organization_id, ordem_servico_id, usuario_id, tipo, categoria, descricao, valor, data_transacao, observacoes, origem_recebimento_os)
    values
      (_org, _os_id, _uid, 'receita', 'Serviços', 'Baixa conta agrupada OS ' || coalesce(_numero, ''), _aplicar, current_date, _obs, 'recebimento_os');
    update public.contas_receber_os
       set valor_recebido = round(valor_recebido + _aplicar, 2)
     where conta_id = p_conta_id and ordem_servico_id = _os_id;
    p_valor := round(p_valor - _aplicar, 2);
  end loop;

  if p_valor > 0.004 then raise exception 'Não foi possível distribuir todo o recebimento.'; end if;
  -- O valor original recebido é recuperado pela diferença do saldo antes/depois.
  select round(coalesce(sum(cro.valor_recebido), 0), 2) into _pago_conta from public.contas_receber_os cro where cro.conta_id = p_conta_id;
  _saldo_conta := round(greatest(0, _valor_conta - _pago_conta), 2);
  update public.contas_receber
     set valor_recebido = _pago_conta, status = case when _saldo_conta <= 0.004 then 'quitado' else 'aberto' end, updated_at = now()
   where id = p_conta_id;
  return jsonb_build_object('conta_id', p_conta_id, 'total', _valor_conta, 'pago', _pago_conta, 'saldo', _saldo_conta, 'status_pagamento', case when _saldo_conta <= 0.004 then 'pago' else 'parcial' end);
end
$function$;

revoke all on function public.registrar_recebimento_os_lote(jsonb, text, date, text, text, text) from public, anon;
revoke all on function public.registrar_recebimento_conta_agrupada(uuid, numeric, text, text) from public, anon;
grant execute on function public.registrar_recebimento_os_lote(jsonb, text, date, text, text, text) to authenticated, service_role;
grant execute on function public.registrar_recebimento_conta_agrupada(uuid, numeric, text, text) to authenticated, service_role;

comment on table public.contas_receber_os is 'Vínculo das OS que compõem uma conta a receber agrupada; mantém valor e recebimento por OS.';
comment on function public.registrar_recebimento_os_lote(jsonb, text, date, text, text, text) is 'Registra recebimento de várias OS do mesmo cliente em uma transação e cria uma única conta a receber para o saldo agregado.';
comment on function public.registrar_recebimento_conta_agrupada(uuid, numeric, text, text) is 'Baixa conta agrupada distribuindo o pagamento nas OS vinculadas, preservando a origem no Financeiro.';

notify pgrst, 'reload schema';
