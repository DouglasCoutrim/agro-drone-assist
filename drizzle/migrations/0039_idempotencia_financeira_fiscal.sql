-- ============================================================================
-- 0039 - Idempotência financeira e fiscal (Lote 4 UX sistema inteiro)
--
-- Venda, recebimento, cobrança e nota não duplicam em duplo clique, retry ou
-- timeout. A chave nasce como intenção na tela e é validada no servidor por
-- empresa + usuário + operação + conteúdo. Repetição devolve o registro já
-- criado (ja_executado) em vez de executar de novo.
--
-- Ordem de deploy: esta migration -> Edge Functions -> merge/deploy do front.
-- Não aplicar sem aprovação de Douglas. SQL de aprovação espelhado em
-- supabase/APROVACAO_idempotencia_financeira_fiscal.sql.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1) Claim genérico (banco e provedor externo)
-- ----------------------------------------------------------------------------
create table if not exists public.operacoes_idempotentes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  operacao text not null check (operacao in (
    'criar_venda', 'registrar_venda_agrupada', 'cancelar_venda',
    'recebimento_os', 'recebimento_os_lote', 'recebimento_conta_agrupada',
    'recebimento_conta_avulsa', 'criar_cobranca_cliente', 'criar_cobranca_asaas',
    'emitir_nfe_venda', 'emitir_nfse_os',
    'emitir_devolucao_venda', 'emitir_devolucao_compra'
  )),
  chave_idempotencia text not null
    check (chave_idempotencia ~ '^[A-Za-z0-9][A-Za-z0-9:_-]{15,159}$'),
  hash_conteudo text not null check (hash_conteudo ~ '^[0-9a-f]{64}$'),
  status text not null default 'processando'
    check (status in ('processando', 'concluida', 'falhou')),
  claim_token uuid not null default gen_random_uuid(),
  lease_until timestamptz,
  recurso_tipo text,
  recurso_id text,
  resultado jsonb,
  erro_codigo text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id, operacao, chave_idempotencia)
);

create index if not exists operacoes_idempotentes_lease_idx
  on public.operacoes_idempotentes (status, lease_until);
create index if not exists operacoes_idempotentes_org_created_idx
  on public.operacoes_idempotentes (organization_id, created_at desc);

alter table public.operacoes_idempotentes enable row level security;
revoke all on public.operacoes_idempotentes from public, anon, authenticated;
grant all on public.operacoes_idempotentes to service_role;

comment on table public.operacoes_idempotentes is
  'Claim de idempotência por empresa, usuário, operação, chave da intenção e hash do conteúdo. Sem acesso direto do app; só RPCs definer e Edge Functions service_role.';

-- ----------------------------------------------------------------------------
-- 2) Colunas fiscais de devolução + backfill + índices únicos parciais
--    A linha processando/autorizado é o claim da nota; o índice torna o
--    insert atômico e fecha a corrida select-then-insert.
-- ----------------------------------------------------------------------------
alter table public.nota_fiscal_emitida
  add column if not exists tipo_operacao text,
  add column if not exists nota_origem_id uuid,
  add column if not exists nota_compra_id uuid;

-- Produção (precheck 2026-12-31): devolucoes_venda já tem nf_id;
-- devolucoes_compra não tem nf_id nem nf_devolucao_id (liga por
-- chave_nfe_devolucao) e usa usuario_id, sem itens/organization_id na lista
-- lida, embora as funções gravem e leiam essas colunas.
-- Aditiva e idempotente: alinha o banco ao código sem mudar regra. Se o
-- precheck mostrar a ligação com outro nome e dado gravado, parar e mapear
-- esse nome antes de aplicar (backfill a partir dele), em vez de duplicar.
alter table public.devolucoes_venda
  add column if not exists nf_id uuid references public.nota_fiscal_emitida(id);
alter table public.devolucoes_compra
  add column if not exists nf_id uuid references public.nota_fiscal_emitida(id),
  add column if not exists organization_id uuid,
  add column if not exists itens jsonb not null default '[]'::jsonb;

-- Linhas antigas de devolução de compra ligam pela chave: preencher nf_id
-- antes do backfill de nota_compra_id, sem inventar ligação.
update public.devolucoes_compra d
   set nf_id = nf.id
  from public.nota_fiscal_emitida nf
 where d.nf_id is null
   and d.chave_nfe_devolucao is not null
   and regexp_replace(d.chave_nfe_devolucao, '^NFe', '') = nf.chave_acesso;

update public.nota_fiscal_emitida nf
   set tipo_operacao = 'devolucao_venda',
       nota_origem_id = d.nota_origem_id
  from public.devolucoes_venda d
 where d.nf_id = nf.id
   and (nf.tipo_operacao is null or nf.nota_origem_id is null);

update public.nota_fiscal_emitida nf
   set tipo_operacao = 'devolucao_compra',
       nota_compra_id = d.nota_compra_id
  from public.devolucoes_compra d
 where d.nf_id = nf.id
   and (nf.tipo_operacao is null or nf.nota_compra_id is null);

-- Se já houver duplicidade ativa, parar antes do índice. Nunca apagar nota
-- autorizada automaticamente: a decisão é manual e registrada.
do $$
begin
  if exists (
    select 1 from public.nota_fiscal_emitida
     where venda_id is not null and tipo = 'nfe'
       and coalesce(tipo_operacao, '') = ''
       and status in ('processando', 'autorizado')
     group by organization_id, venda_id having count(*) > 1
  ) then
    raise exception 'Existem NF-e ativas duplicadas para a mesma venda. Resolva manualmente antes de aplicar o Lote 4.';
  end if;
  if exists (
    select 1 from public.nota_fiscal_emitida
     where os_id is not null and tipo = 'nfse'
       and status in ('processando', 'autorizado')
     group by organization_id, os_id having count(*) > 1
  ) then
    raise exception 'Existem NFS-e ativas duplicadas para a mesma OS. Resolva manualmente antes de aplicar o Lote 4.';
  end if;
  if exists (
    select 1 from public.nota_fiscal_emitida
     where tipo_operacao = 'devolucao_venda' and nota_origem_id is not null
       and status = 'processando'
     group by organization_id, nota_origem_id having count(*) > 1
  ) then
    raise exception 'Existem devoluções de venda em processamento duplicadas. Resolva manualmente antes de aplicar o Lote 4.';
  end if;
  if exists (
    select 1 from public.nota_fiscal_emitida
     where tipo_operacao = 'devolucao_compra' and nota_compra_id is not null
       and status = 'processando'
     group by organization_id, nota_compra_id having count(*) > 1
  ) then
    raise exception 'Existem devoluções de compra em processamento duplicadas. Resolva manualmente antes de aplicar o Lote 4.';
  end if;
end $$;

create unique index if not exists nota_fiscal_emitida_venda_ativa_key
  on public.nota_fiscal_emitida (organization_id, venda_id)
  where venda_id is not null and tipo = 'nfe'
    and coalesce(tipo_operacao, '') = ''
    and status in ('processando', 'autorizado');

create unique index if not exists nota_fiscal_emitida_os_nfse_ativa_key
  on public.nota_fiscal_emitida (organization_id, os_id)
  where os_id is not null and tipo = 'nfse'
    and status in ('processando', 'autorizado');

create unique index if not exists nota_fiscal_emitida_dev_venda_processando_key
  on public.nota_fiscal_emitida (organization_id, nota_origem_id)
  where tipo_operacao = 'devolucao_venda' and nota_origem_id is not null
    and status = 'processando';

create unique index if not exists nota_fiscal_emitida_dev_compra_processando_key
  on public.nota_fiscal_emitida (organization_id, nota_compra_id)
  where tipo_operacao = 'devolucao_compra' and nota_compra_id is not null
    and status = 'processando';

-- ----------------------------------------------------------------------------
-- 3) Helpers internos (sem EXECUTE para o app)
-- ----------------------------------------------------------------------------
create or replace function public.idempotencia_hash(_conteudo jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select encode(sha256(convert_to(coalesce(_conteudo, 'null'::jsonb)::text, 'UTF8')), 'hex')
$$;

create or replace function public.idempotencia_validar_acesso(
  _organization_id uuid,
  _href text,
  _somente_admin boolean default false
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _uid uuid := auth.uid();
  _org public.organizations%rowtype;
  _roles text[];
  _bloqueadas text[];
begin
  if _uid is null then
    raise exception 'Você precisa entrar novamente para executar esta ação.' using errcode = '42501';
  end if;
  if _organization_id is null or _organization_id is distinct from public.get_user_org_id(_uid) then
    raise exception 'Registro de outra empresa.' using errcode = '42501';
  end if;

  select coalesce(array_agg(role), '{}') into _roles
    from public.user_roles where user_id = _uid;
  if _somente_admin then
    if not ('admin' = any(_roles)) then
      raise exception 'Sem permissão para executar esta ação.' using errcode = '42501';
    end if;
  elsif not ('admin' = any(_roles) or 'tecnico' = any(_roles)) then
    raise exception 'Sem permissão para executar esta ação.' using errcode = '42501';
  end if;

  select * into _org from public.organizations where id = _organization_id;
  if not found then
    raise exception 'Empresa não encontrada.' using errcode = '42501';
  end if;
  if not (coalesce(_org.is_vip, false) or coalesce(_org.cortesia_ate, date '1900-01-01') >= current_date) then
    if _org.status in ('blocked', 'canceled') then
      raise exception 'Empresa sem acesso ativo. Regularize a assinatura para continuar.' using errcode = '42501';
    end if;
    if _org.status = 'trial' and _org.trial_ends_at is not null and _org.trial_ends_at < now() then
      raise exception 'Período de teste expirado. Escolha um plano para continuar.' using errcode = '42501';
    end if;
  end if;

  -- Admin da empresa não é barrado pela árvore, igual à tela.
  if _href is not null and not ('admin' = any(_roles)) then
    select coalesce(rotas_bloqueadas, '{}') into _bloqueadas
      from public.user_permissions where user_id = _uid;
    if _href = any(coalesce(_bloqueadas, '{}')) then
      raise exception 'Seu acesso a esta tela foi bloqueado pelo administrador da empresa.' using errcode = '42501';
    end if;
  end if;
  return _uid;
end $$;

create or replace function public.idempotencia_iniciar(
  _organization_id uuid,
  _user_id uuid,
  _operacao text,
  _chave text,
  _conteudo jsonb
) returns table (
  operacao_id uuid,
  claim_token uuid,
  ja_executado boolean,
  processando boolean,
  resultado jsonb
)
language plpgsql
security definer
set search_path = public
as $$
declare
  _hash text := public.idempotencia_hash(jsonb_build_object(
    'organization_id', _organization_id,
    'user_id', _user_id,
    'operacao', _operacao,
    'conteudo', _conteudo
  ));
  _row public.operacoes_idempotentes%rowtype;
  _token uuid := gen_random_uuid();
begin
  if _chave is null or btrim(_chave) !~ '^[A-Za-z0-9][A-Za-z0-9:_-]{15,159}$' then
    raise exception 'Não foi possível identificar esta tentativa. Recarregue a tela e tente novamente.';
  end if;

  insert into public.operacoes_idempotentes (
    organization_id, user_id, operacao, chave_idempotencia, hash_conteudo,
    status, claim_token, lease_until
  ) values (
    _organization_id, _user_id, _operacao, btrim(_chave), _hash,
    'processando', _token, now() + interval '2 minutes'
  )
  on conflict (organization_id, user_id, operacao, chave_idempotencia) do nothing
  returning * into _row;

  if _row.id is not null then
    return query select _row.id, _token, false, false, null::jsonb;
    return;
  end if;

  -- Concorrente: o insert acima espera a transação dona do claim terminar.
  select * into _row
    from public.operacoes_idempotentes
   where organization_id = _organization_id
     and user_id = _user_id
     and operacao = _operacao
     and chave_idempotencia = btrim(_chave)
   for update;

  if _row.hash_conteudo <> _hash and _row.status <> 'falhou' then
    raise exception 'Esta tentativa já foi usada com outros dados. Revise a operação e tente novamente.';
  end if;
  if _row.status = 'concluida' then
    return query select _row.id, _row.claim_token, true, false,
      coalesce(_row.resultado, '{}'::jsonb) || jsonb_build_object('ja_executado', true, 'status', 'concluida');
    return;
  end if;
  if _row.status = 'processando' and coalesce(_row.lease_until, now()) > now() then
    return query select _row.id, _row.claim_token, true, true,
      coalesce(_row.resultado, '{}'::jsonb) || jsonb_build_object('ja_executado', true, 'status', 'processando');
    return;
  end if;

  update public.operacoes_idempotentes
     set status = 'processando', hash_conteudo = _hash, claim_token = _token,
         lease_until = now() + interval '2 minutes', erro_codigo = null, updated_at = now()
   where id = _row.id;
  return query select _row.id, _token, false, false, null::jsonb;
end $$;

create or replace function public.idempotencia_concluir(
  _operacao_id uuid,
  _claim_token uuid,
  _recurso_tipo text,
  _recurso_id text,
  _resultado jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _resultado_final jsonb := coalesce(_resultado, '{}'::jsonb)
    || jsonb_build_object('ja_executado', false, 'status', 'concluida');
begin
  update public.operacoes_idempotentes
     set status = 'concluida', lease_until = null, recurso_tipo = _recurso_tipo,
         recurso_id = _recurso_id, resultado = _resultado_final,
         erro_codigo = null, updated_at = now()
   where id = _operacao_id and claim_token = _claim_token;
  if not found then
    raise exception 'Não foi possível confirmar o resultado da operação. Confira antes de repetir.';
  end if;
  return _resultado_final;
end $$;

revoke all on function public.idempotencia_hash(jsonb) from public, anon, authenticated;
revoke all on function public.idempotencia_validar_acesso(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.idempotencia_iniciar(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.idempotencia_concluir(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.idempotencia_hash(jsonb) to service_role;
grant execute on function public.idempotencia_validar_acesso(uuid, text, boolean) to service_role;
grant execute on function public.idempotencia_iniciar(uuid, uuid, text, text, jsonb) to service_role;
grant execute on function public.idempotencia_concluir(uuid, uuid, text, text, jsonb) to service_role;

-- ----------------------------------------------------------------------------
-- 4) Venda: criar, agrupada e cancelar
-- ----------------------------------------------------------------------------
create or replace function public.criar_venda_idempotente(
  _payload jsonb,
  _chave_idempotencia text,
  _href text default '/vendas'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid := public.get_user_org_id(auth.uid());
  _uid uuid;
  _claim record;
  _venda_id uuid;
begin
  if _href not in ('/vendas', '/pdv') then
    raise exception 'Tela de venda inválida.';
  end if;
  _uid := public.idempotencia_validar_acesso(_org, _href, false);
  if jsonb_typeof(coalesce(_payload->'itens', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(_payload->'itens', '[]'::jsonb)) = 0 then
    raise exception 'Informe ao menos um item da venda.';
  end if;
  if nullif(_payload->>'cliente_id', '') is not null and not exists (
    select 1 from public.clientes
     where id = (_payload->>'cliente_id')::uuid and organization_id = _org
  ) then
    raise exception 'Cliente não encontrado nesta empresa.';
  end if;

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'criar_venda', _chave_idempotencia, _payload);
  if _claim.ja_executado then return _claim.resultado; end if;

  _venda_id := public.criar_venda(_payload);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'venda', _venda_id::text,
    jsonb_build_object('id', _venda_id, 'venda_id', _venda_id));
end $$;

create or replace function public.registrar_venda_agrupada_idempotente(
  _payload jsonb,
  _chave_idempotencia text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid := public.get_user_org_id(auth.uid());
  _uid uuid;
  _claim record;
  _cliente_id uuid := nullif(_payload->>'cliente_id', '')::uuid;
  _os_ids uuid[];
  _item jsonb;
  _venda_id uuid;
  _numero text;
  _sequencia integer;
  _ultimo_numero text;
  _subtotal numeric := greatest(0, coalesce((_payload->>'valor_produtos')::numeric, 0));
  _desconto numeric := greatest(0, coalesce((_payload->>'desconto_total')::numeric, 0));
  _total numeric := greatest(0, coalesce((_payload->>'valor_total')::numeric, 0));
begin
  _uid := public.idempotencia_validar_acesso(_org, '/ordens-servico', false);
  if _cliente_id is null or not exists (
    select 1 from public.clientes where id = _cliente_id and organization_id = _org
  ) then
    raise exception 'Cliente não encontrado nesta empresa.';
  end if;
  select coalesce(array_agg(value::uuid), '{}') into _os_ids
    from jsonb_array_elements_text(coalesce(_payload->'os_ids', '[]'::jsonb));
  if coalesce(array_length(_os_ids, 1), 0) = 0 then
    raise exception 'Selecione ao menos uma ordem de serviço.';
  end if;
  if exists (
    select 1 from unnest(_os_ids) as x(id)
     where not exists (
       select 1 from public.ordens_servico os
        where os.id = x.id and os.organization_id = _org and os.cliente_id = _cliente_id
     )
  ) then
    raise exception 'Todas as ordens devem pertencer ao mesmo cliente desta empresa.';
  end if;
  if jsonb_typeof(coalesce(_payload->'itens', '[]'::jsonb)) <> 'array' then
    raise exception 'Itens da venda agrupada inválidos.';
  end if;

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'registrar_venda_agrupada', _chave_idempotencia, _payload);
  if _claim.ja_executado then return _claim.resultado; end if;

  -- Peças já saíram do estoque na OS: esta venda registra o recibo sem baixar
  -- estoque de novo. Itens informados são validados contra as OS da empresa;
  -- os totais preservam a regra atual da tela (valor final das OS menos o
  -- desconto do agrupamento), sem confiar em organização/cliente do payload.
  for _item in select value from jsonb_array_elements(coalesce(_payload->'itens', '[]'::jsonb)) loop
    if nullif(_item->>'item_os_id', '') is not null and not exists (
      select 1 from public.itens_os i
       where i.id = (_item->>'item_os_id')::uuid
         and i.ordem_servico_id = any(_os_ids)
    ) then
      raise exception 'Item não pertence às ordens selecionadas.';
    end if;
  end loop;
  _subtotal := round(_subtotal, 2);
  _desconto := round(_desconto, 2);
  _total := round(_total, 2);

  perform pg_advisory_xact_lock(hashtext(_org::text));
  select numero into _ultimo_numero from public.vendas
   where organization_id = _org order by numero desc limit 1;
  _sequencia := coalesce(nullif(regexp_replace(coalesce(_ultimo_numero, ''), '\D', '', 'g'), '')::integer, 0) + 1;
  _numero := 'VND-' || lpad(_sequencia::text, 5, '0');

  insert into public.vendas (
    organization_id, numero, data_venda, cliente_id, cliente_nome,
    forma_pagamento, status_pagamento, valor_produtos, valor_desconto,
    valor_impostos, valor_total, vendido_por, obs, nfe_dados
  ) values (
    _org, _numero, current_date, _cliente_id,
    coalesce(nullif(_payload->>'cliente_nome', ''), 'Consumidor'),
    nullif(_payload->>'forma_pagamento', ''), 'pago',
    round(_subtotal, 2), round(_desconto, 2), 0, _total, _uid,
    nullif(_payload->>'obs', ''),
    jsonb_build_object('emitir_nota', false, 'origem', 'orcamento_agrupado')
  ) returning id into _venda_id;

  for _item in select value from jsonb_array_elements(coalesce(_payload->'itens', '[]'::jsonb)) loop
    insert into public.venda_itens (
      venda_id, produto_id, nome_produto, ncm, cfop, quantidade,
      preco_unitario, desconto_percentual, desconto_valor, valor_total,
      quantidade_devolvida
    ) values (
      _venda_id, null, coalesce(nullif(_item->>'nome_produto', ''), 'Item'),
      nullif(_item->>'ncm', ''), null,
      coalesce((_item->>'quantidade')::numeric, 1),
      coalesce((_item->>'preco_unitario')::numeric, 0), 0, 0,
      coalesce((_item->>'valor_total')::numeric, 0), 0
    );
  end loop;

  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'venda', _venda_id::text,
    jsonb_build_object('id', _venda_id, 'venda_id', _venda_id, 'numero', _numero, 'valor_total', _total));
end $$;

create or replace function public.cancelar_venda_idempotente(
  _venda_id uuid,
  _chave_idempotencia text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid := public.get_user_org_id(auth.uid());
  _uid uuid;
  _claim record;
  _status text;
begin
  _uid := public.idempotencia_validar_acesso(_org, '/vendas', false);
  select status_pagamento into _status from public.vendas
   where id = _venda_id and organization_id = _org for update;
  if not found then raise exception 'Venda não encontrada nesta empresa.'; end if;
  if _status = 'cancelado' then
    return jsonb_build_object('id', _venda_id, 'venda_id', _venda_id,
      'ja_executado', true, 'status', 'cancelado');
  end if;

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'cancelar_venda', _chave_idempotencia,
    jsonb_build_object('venda_id', _venda_id));
  if _claim.ja_executado then return _claim.resultado; end if;

  perform public.cancelar_venda(_venda_id);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'venda', _venda_id::text,
    jsonb_build_object('id', _venda_id, 'venda_id', _venda_id, 'status', 'cancelado'));
end $$;

-- ----------------------------------------------------------------------------
-- 5) Recebimento: OS, lote, conta agrupada e conta avulsa
-- ----------------------------------------------------------------------------
create or replace function public.registrar_recebimento_os_idempotente(
  p_os_id uuid,
  p_valor numeric,
  p_forma text,
  p_equipamento text,
  p_condicoes text,
  p_vencimento date,
  p_obs text,
  p_chave_idempotencia text,
  p_href text default '/ordens-servico'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid;
  _uid uuid;
  _claim record;
  _resultado jsonb;
  _conteudo jsonb := jsonb_build_object(
    'os_id', p_os_id, 'valor', p_valor, 'forma', p_forma,
    'equipamento', p_equipamento, 'condicoes', p_condicoes,
    'vencimento', p_vencimento, 'obs', p_obs);
begin
  if p_href not in ('/ordens-servico', '/financeiro', '/contas-receber') then
    raise exception 'Tela de recebimento inválida.';
  end if;
  select organization_id into _org from public.ordens_servico where id = p_os_id;
  if _org is null then raise exception 'Ordem de serviço não encontrada.'; end if;
  _uid := public.idempotencia_validar_acesso(_org, p_href, false);

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'recebimento_os', p_chave_idempotencia, _conteudo);
  if _claim.ja_executado then return _claim.resultado; end if;

  -- Produção (precheck 2027-01-02): registrar_recebimento_os tem 8 argumentos
  -- com defaults, incluindo p_obs e p_grupo_id. Preservar a observação que o
  -- front atual já grava; grupo não é usado por nenhum chamador do wrapper.
  _resultado := public.registrar_recebimento_os(
    p_os_id, p_valor, p_forma, p_equipamento, p_condicoes, p_vencimento,
    p_obs, null);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'recebimento_os', p_os_id::text, _resultado);
end $$;

create or replace function public.registrar_recebimento_os_lote_idempotente(
  p_itens jsonb,
  p_forma text,
  p_vencimento date,
  p_condicoes text,
  p_obs text,
  p_chave_idempotencia text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid;
  _uid uuid;
  _claim record;
  _resultado jsonb;
  _conteudo jsonb := jsonb_build_object(
    'itens', p_itens, 'forma', p_forma, 'vencimento', p_vencimento,
    'condicoes', p_condicoes, 'obs', p_obs);
begin
  select organization_id into _org from public.ordens_servico
   where id = nullif((p_itens->0)->>'os_id', '')::uuid;
  if _org is null then raise exception 'Ordem de serviço não encontrada.'; end if;
  _uid := public.idempotencia_validar_acesso(_org, '/ordens-servico', false);

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'recebimento_os_lote', p_chave_idempotencia, _conteudo);
  if _claim.ja_executado then return _claim.resultado; end if;

  _resultado := public.registrar_recebimento_os_lote(
    p_itens, p_forma, p_vencimento, p_condicoes, p_obs, p_chave_idempotencia);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'recebimento_os_lote',
    coalesce(_resultado->>'conta_id', ''), _resultado);
end $$;

create or replace function public.registrar_recebimento_conta_agrupada_idempotente(
  p_conta_id uuid,
  p_valor numeric,
  p_forma text,
  p_obs text,
  p_chave_idempotencia text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid;
  _uid uuid;
  _claim record;
  _resultado jsonb;
begin
  select organization_id into _org from public.contas_receber where id = p_conta_id;
  if _org is null then raise exception 'Conta a receber não encontrada.'; end if;
  _uid := public.idempotencia_validar_acesso(_org, '/contas-receber', false);

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'recebimento_conta_agrupada', p_chave_idempotencia,
    jsonb_build_object('conta_id', p_conta_id, 'valor', p_valor, 'forma', p_forma, 'obs', p_obs));
  if _claim.ja_executado then return _claim.resultado; end if;

  _resultado := public.registrar_recebimento_conta_agrupada(p_conta_id, p_valor, p_forma, p_obs);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'conta_receber', p_conta_id::text, _resultado);
end $$;

create or replace function public.registrar_recebimento_conta_avulsa_idempotente(
  _conta_id uuid,
  _valor numeric,
  _descricao text,
  _observacoes text,
  _chave_idempotencia text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _org uuid;
  _uid uuid;
  _claim record;
  _resultado jsonb;
begin
  select organization_id into _org from public.contas_receber where id = _conta_id;
  if _org is null then raise exception 'Conta a receber não encontrada.'; end if;
  _uid := public.idempotencia_validar_acesso(_org, '/contas-receber', false);

  select * into _claim from public.idempotencia_iniciar(
    _org, _uid, 'recebimento_conta_avulsa', _chave_idempotencia,
    jsonb_build_object('conta_id', _conta_id, 'valor', _valor,
      'descricao', _descricao, 'observacoes', _observacoes));
  if _claim.ja_executado then return _claim.resultado; end if;

  _resultado := public.registrar_recebimento_conta_avulsa(
    _conta_id, _valor, _descricao, _observacoes);
  return public.idempotencia_concluir(
    _claim.operacao_id, _claim.claim_token, 'conta_receber', _conta_id::text, _resultado);
end $$;

revoke all on function public.criar_venda_idempotente(jsonb, text, text) from public, anon;
revoke all on function public.registrar_venda_agrupada_idempotente(jsonb, text) from public, anon;
revoke all on function public.cancelar_venda_idempotente(uuid, text) from public, anon;
revoke all on function public.registrar_recebimento_os_idempotente(uuid, numeric, text, text, text, date, text, text, text) from public, anon;
revoke all on function public.registrar_recebimento_os_lote_idempotente(jsonb, text, date, text, text, text) from public, anon;
revoke all on function public.registrar_recebimento_conta_agrupada_idempotente(uuid, numeric, text, text, text) from public, anon;
revoke all on function public.registrar_recebimento_conta_avulsa_idempotente(uuid, numeric, text, text, text) from public, anon;

grant execute on function public.criar_venda_idempotente(jsonb, text, text) to authenticated, service_role;
grant execute on function public.registrar_venda_agrupada_idempotente(jsonb, text) to authenticated, service_role;
grant execute on function public.cancelar_venda_idempotente(uuid, text) to authenticated, service_role;
grant execute on function public.registrar_recebimento_os_idempotente(uuid, numeric, text, text, text, date, text, text, text) to authenticated, service_role;
grant execute on function public.registrar_recebimento_os_lote_idempotente(jsonb, text, date, text, text, text) to authenticated, service_role;
grant execute on function public.registrar_recebimento_conta_agrupada_idempotente(uuid, numeric, text, text, text) to authenticated, service_role;
grant execute on function public.registrar_recebimento_conta_avulsa_idempotente(uuid, numeric, text, text, text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
