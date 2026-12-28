-- ============================================================================
-- Atomicidade de fluxos (2026-12-28)
--
-- Converte orçamento→OS e recebimento de conta avulsa em RPCs transacionais:
-- ou todas as escritas acontecem, ou nenhuma. Antes o front fazia insert da
-- OS, insert dos itens e update do orçamento em chamadas separadas ignorando
-- erros intermediários (OS sem itens, reconversão, receita sem baixa).
--
-- Segurança: SECURITY DEFINER com guarda interna de organização e papel
-- (admin/técnico da própria org, ou platform admin), seguindo o padrão das
-- RPCs financeiras existentes. EXECUTE revogado de public/anon.
-- Idempotente: create or replace + revoke/grant repetíveis.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- converter_orcamento_em_os: trava o orçamento, recusa reconversão, cria a
-- OS, copia os itens e marca o orçamento como convertido, numa transação.
-- ----------------------------------------------------------------------------
create or replace function public.converter_orcamento_em_os(
  _orcamento_id uuid,
  _tecnico_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  _orc public.orcamentos%rowtype;
  _os_id uuid;
  _item jsonb;
begin
  select * into _orc
    from public.orcamentos
   where id = _orcamento_id
   for update;
  if not found then
    raise exception 'Orçamento não encontrado.';
  end if;

  if not public.is_platform_admin(auth.uid()) then
    if _orc.organization_id is distinct from public.get_user_org_id(auth.uid()) then
      raise exception 'Orçamento de outra empresa.';
    end if;
    if not public.is_admin_or_tecnico(auth.uid()) then
      raise exception 'Sem permissão para converter orçamento em OS.';
    end if;
  end if;

  if _orc.ordem_servico_id is not null or _orc.status = 'convertido' then
    raise exception 'Este orçamento já foi convertido em OS.';
  end if;
  if _orc.status <> 'pendente' then
    raise exception 'Só orçamento pendente pode ser convertido em OS.';
  end if;
  -- Orçamento combinado referencia OS existentes nos itens; nunca cria outra.
  if jsonb_typeof(coalesce(_orc.itens, '[]'::jsonb)) = 'array' and exists (
    select 1
      from jsonb_array_elements(coalesce(_orc.itens, '[]'::jsonb)) as it
     where it ? 'ordem_servico_id' or it ? 'os_numero'
  ) then
    raise exception 'Orçamento combinado já está vinculado a ordens de serviço.';
  end if;

  insert into public.ordens_servico (
    cliente_id, tipo_equipamento, modelo_equipamento, descricao_problema,
    valor_orcamento, numero, tecnico_id, status, prioridade, organization_id
  ) values (
    _orc.cliente_id, 'outro', _orc.equipamento, _orc.descricao,
    _orc.valor, '', _tecnico_id, 'aprovado', 'media', _orc.organization_id
  )
  returning id into _os_id;

  if jsonb_typeof(coalesce(_orc.itens, '[]'::jsonb)) = 'array' then
    for _item in select * from jsonb_array_elements(coalesce(_orc.itens, '[]'::jsonb))
    loop
      insert into public.itens_os (
        ordem_servico_id, tipo, produto_id, item_estoque_id, servico_id,
        descricao, quantidade, valor_unitario, valor_total,
        desconto_percentual, desconto_valor, desconto_maximo_percentual,
        organization_id
      ) values (
        _os_id,
        coalesce(nullif(_item->>'tipo', ''), 'servico'),
        nullif(_item->>'produto_id', '')::uuid,
        nullif(_item->>'item_estoque_id', '')::uuid,
        nullif(_item->>'servico_id', '')::uuid,
        coalesce(nullif(_item->>'descricao', ''), 'Item'),
        coalesce((_item->>'quantidade')::numeric, 1),
        coalesce((_item->>'valor_unitario')::numeric, 0),
        coalesce((_item->>'valor_total')::numeric, 0),
        coalesce((_item->>'desconto_percentual')::numeric, 0),
        coalesce((_item->>'desconto_valor')::numeric, 0),
        coalesce((_item->>'desconto_maximo_percentual')::numeric, 0),
        _orc.organization_id
      );
    end loop;
  end if;

  update public.orcamentos
     set status = 'convertido', ordem_servico_id = _os_id
   where id = _orc.id;

  return _os_id;
end;
$$;

revoke all on function public.converter_orcamento_em_os(uuid, uuid) from public, anon;
grant execute on function public.converter_orcamento_em_os(uuid, uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- registrar_recebimento_conta_avulsa: lança a receita no financeiro e baixa
-- a conta a receber sem OS, numa transação, com a conta travada para não
-- duplicar em cliques simultâneos.
-- ----------------------------------------------------------------------------
create or replace function public.registrar_recebimento_conta_avulsa(
  _conta_id uuid,
  _valor numeric,
  _descricao text,
  _observacoes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  _conta public.contas_receber%rowtype;
  _novo_recebido numeric;
  _saldo numeric;
  _status text;
begin
  if _valor is null or _valor <= 0 then
    raise exception 'Informe um valor válido.';
  end if;

  select * into _conta
    from public.contas_receber
   where id = _conta_id
   for update;
  if not found then
    raise exception 'Conta a receber não encontrada.';
  end if;

  if not public.is_platform_admin(auth.uid()) then
    if _conta.organization_id is distinct from public.get_user_org_id(auth.uid()) then
      raise exception 'Conta de outra empresa.';
    end if;
    if not public.is_admin_or_tecnico(auth.uid()) then
      raise exception 'Sem permissão para registrar recebimento.';
    end if;
  end if;

  if _conta.ordem_servico_id is not null then
    raise exception 'Conta ligada a OS deve usar o recebimento da OS.';
  end if;
  if _conta.status = 'cancelado' then
    raise exception 'Conta cancelada não recebe pagamento.';
  end if;
  if exists (select 1 from public.contas_receber_os where conta_id = _conta.id) then
    raise exception 'Conta agrupada deve usar o recebimento agrupado.';
  end if;

  insert into public.financeiro (
    organization_id, usuario_id, tipo, categoria, descricao, valor,
    data_transacao, observacoes, origem_conta_receber_id
  ) values (
    _conta.organization_id, auth.uid(), 'receita', 'Recebimentos',
    _descricao, _valor, current_date, _observacoes, _conta.id
  );

  _novo_recebido := round(coalesce(_conta.valor_recebido, 0) + _valor, 2);
  _saldo := round(coalesce(_conta.valor, 0) - _novo_recebido, 2);
  _status := case when _saldo <= 0.005 then 'quitado' else 'aberto' end;

  update public.contas_receber
     set valor_recebido = _novo_recebido, status = _status
   where id = _conta.id;

  return jsonb_build_object(
    'conta_id', _conta.id,
    'recebido', _novo_recebido,
    'saldo', _saldo,
    'status', _status
  );
end;
$$;

revoke all on function public.registrar_recebimento_conta_avulsa(uuid, numeric, text, text) from public, anon;
grant execute on function public.registrar_recebimento_conta_avulsa(uuid, numeric, text, text) to authenticated, service_role;
