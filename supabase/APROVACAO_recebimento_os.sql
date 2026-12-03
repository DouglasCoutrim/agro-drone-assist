-- ===========================================================================
-- LivreOS - ETAPA 3: Registro de recebimento de OS com idempotencia
-- ===========================================================================
-- STATUS: AGUARDANDO APROVACAO. Este arquivo contem o bloco de VERIFICACAO
-- (somente SELECT) e o bloco de ATUALIZACAO (atualizacao da funcao
-- registrar_recebimento_os com idempotencia). O bloco de ATUALIZACAO so deve
-- ser executado apos aprovacao.
--
-- IMPORTANTE - ASSINATURA MANTIDA
--   A funcao usa a MESMA assinatura ja publicada no banco:
--     registrar_recebimento_os(p_os_id, p_valor, p_forma, p_equipamento,
--                              p_condicoes, p_vencimento, p_obs)
--   Assim o front continua funcionando antes e depois da aprovacao - nada
--   quebra por assinatura diferente. A idempotencia e calculada INTERNAMENTE
--   a partir de (ordem_servico_id, valor, forma e data do lancamento), sem
--   exigir parametro novo no front.
--
-- OBJETIVO
--   Atualizar a funcao para evitar lancamentos duplicados: se ja existir um
--   lancamento de receita com a mesma OS, mesmo valor, mesma forma e mesmo dia,
--   retorna o resultado existente sem gravar outro. Tambem garante que nao
--   altera valor_final da OS.
--
-- ------------------------------------------------------------------------------
-- 1) VERIFICACAO (somente leitura). Rode antes de qualquer escrita.
-- ------------------------------------------------------------------------------
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'financeiro'
       and column_name in ('ordem_servico_id','valor','tipo','data_transacao','observacoes')) as colunas_financeiro_presentes,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'contas_receber'
       and column_name in ('ordem_servico_id','valor','valor_recebido','saldo','status','vencimento','condicoes_pagamento','equipamento')) as colunas_contas_receber_presentes,
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'ordens_servico'
       and column_name in ('valor_final','valor_orcamento','id'))) as colunas_os_presentes,
  -- Assinatura atual da funcao publicada (deve ser a de 7 argumentos ja conhecida)
  (select pg_get_function_identity_arguments(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'registrar_recebimento_os') as assinatura_atual;

-- ------------------------------------------------------------------------------
-- 2) ATUALIZACAO (executar somente apos aprovacao)
-- ------------------------------------------------------------------------------
begin;

create or replace function public.registrar_recebimento_os(
  p_os_id uuid,
  p_valor numeric,
  p_forma text default null,
  p_equipamento text default null,
  p_condicoes text default null,
  p_vencimento date default null,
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
  _numero text;
  _valor_final numeric(12,2);
  _total numeric(12,2);
  _pago numeric(12,2);
  _saldo numeric(12,2);
  _conta uuid;
  _obs text;
  _ja_pago numeric(12,2);
  _conta_existente uuid;
begin
  if p_valor is null or p_valor <= 0 then
    raise exception 'Informe um valor recebido maior que zero.';
  end if;

  select os.organization_id, os.cliente_id, os.numero, os.valor_final
    into _org, _cliente, _numero, _valor_final
    from public.ordens_servico os
   where os.id = p_os_id
   for update;

  if _org is null then
    raise exception 'Ordem de servico nao encontrada.';
  end if;

  -- Guarda de organizacao (mesmo modelo das demais RPCs de comissao).
  if _uid is not null
     and not public.is_platform_admin(_uid)
     and _org is distinct from public.get_user_org_id(_uid) then
    raise exception 'Ordem de servico de outra organizacao.' using errcode = '42501';
  end if;

  -- Gravar no Financeiro exige admin ou tecnico.
  if _uid is not null
     and not public.is_platform_admin(_uid)
     and not public.is_admin_or_tecnico(_uid) then
    raise exception 'Sem permissao para registrar recebimento.' using errcode = '42501';
  end if;

  -- Total cobravel: valor_final > orcamento > itens - desconto.
  _total := coalesce(_valor_final, 0);
  if _total <= 0 then
    select coalesce(os.valor_orcamento, 0) into _total from public.ordens_servico os where os.id = p_os_id;
  end if;
  if _total <= 0 then
    select greatest(0,
             coalesce(sum(i.valor_total), 0)
             - coalesce((select os.desconto from public.ordens_servico os where os.id = p_os_id), 0))
      into _total
      from public.itens_os i
     where i.ordem_servico_id = p_os_id;
  end if;

  -- Quanto ja foi recebido nessa OS antes deste lancamento.
  select coalesce(sum(f.valor), 0) into _pago
    from public.financeiro f
   where f.ordem_servico_id = p_os_id and f.tipo = 'receita';

  -- --- IDEMPOTENCIA ---------------------------------------------------------
  -- Se ja existir receita com a mesma OS, valor, forma e data (o mesmo "chave"
  -- de idempotencia), nao grava de novo: devolve o estado atual.
  select coalesce(sum(f.valor), 0) into _ja_pago
    from public.financeiro f
   where f.ordem_servico_id = p_os_id
     and f.tipo = 'receita'
     and f.valor = p_valor
     and f.data_transacao = current_date
     and coalesce(f.observacoes, '') like '%Forma: ' || coalesce(btrim(p_forma), '') || '%';

  if _ja_pago > 0 then
    select cr.id into _conta_existente
      from public.contas_receber cr
     where cr.ordem_servico_id = p_os_id
     limit 1;
    _saldo := round(_total - _pago, 2);
    if _saldo < 0 then _saldo := 0; end if;
    return jsonb_build_object(
      'os_id', p_os_id, 'total', _total, 'pago', _pago, 'saldo', _saldo,
      'conta_id', _conta_existente,
      'status_pagamento', case when _saldo <= 0.004 then 'pago' when _pago > 0 then 'parcial' else 'pendente' end,
      'idempotente', true);
  end if;
  -- -------------------------------------------------------------------------

  _obs := nullif(concat_ws(' | ',
            nullif('Forma: ' || coalesce(btrim(p_forma), ''), 'Forma: '),
            nullif(btrim(p_obs), '')), '');

  insert into public.financeiro
    (organization_id, ordem_servico_id, usuario_id, tipo, categoria, descricao, valor, data_transacao, observacoes, origem_recebimento_os)
  values
    (_org, p_os_id, _uid, 'receita', 'Serviços',
     'Recebimento OS ' || coalesce(_numero, ''), p_valor, current_date, _obs, 'recebimento_os');

  _pago := round(_pago + p_valor, 2);
  _saldo := round(_total - _pago, 2);

  if _saldo > 0.004 then
    insert into public.contas_receber
      (organization_id, ordem_servico_id, cliente_id, descricao, equipamento, valor, valor_recebido, vencimento, condicoes_pagamento, status, observacoes, created_by)
    values
      (_org, p_os_id, _cliente, 'Saldo da OS ' || coalesce(_numero, ''), nullif(btrim(p_equipamento), ''),
       _total, _pago, p_vencimento, nullif(btrim(p_condicoes), ''), 'aberto', _obs, _uid)
    on conflict (ordem_servico_id) do update
      set valor = excluded.valor,
          valor_recebido = excluded.valor_recebido,
          vencimento = coalesce(excluded.vencimento, public.contas_receber.vencimento),
          condicoes_pagamento = coalesce(excluded.condicoes_pagamento, public.contas_receber.condicoes_pagamento),
          equipamento = coalesce(excluded.equipamento, public.contas_receber.equipamento),
          status = 'aberto',
          updated_at = now()
    returning id into _conta;
  else
    update public.contas_receber
       set valor_recebido = _pago, status = 'quitado', updated_at = now()
     where ordem_servico_id = p_os_id
     returning id into _conta;
    _saldo := 0;
  end if;

  -- Garante valor_final preenchido quando a OS ainda nao tinha valor (nao altera
  -- quando ja existe - o recebimento nunca reescreve um valor ja definido).
  if coalesce(_valor_final, 0) <= 0 and _total > 0 then
    update public.ordens_servico set valor_final = _total where id = p_os_id;
  end if;

  return jsonb_build_object(
    'os_id', p_os_id, 'total', _total, 'pago', _pago, 'saldo', _saldo,
    'conta_id', _conta,
    'status_pagamento', case when _saldo <= 0.004 then 'pago' when _pago > 0 then 'parcial' else 'pendente' end);
end
$function$;

comment on function public.registrar_recebimento_os(uuid, numeric, text, text, text, date, text) is
  'Registra um pagamento (parcial ou total) de uma OS: lanca a receita no Financeiro e cria/atualiza a conta a receber do saldo. Idempotente por (OS, valor, forma, dia). Nao altera valor_final ja definido.';

revoke all on function public.registrar_recebimento_os(uuid, numeric, text, text, text, date, text) from public;
revoke all on function public.registrar_recebimento_os(uuid, numeric, text, text, text, date, text) from anon;
grant execute on function public.registrar_recebimento_os(uuid, numeric, text, text, text, date, text) to authenticated;
grant execute on function public.registrar_recebimento_os(uuid, numeric, text, text, text, date, text) to service_role;

notify pgrst, 'reload schema';

commit;

-- ------------------------------------------------------------------------------
-- 3) TESTE DEPOIS DE APLICAR (somente SELECT)
-- ------------------------------------------------------------------------------
-- select public.registrar_recebimento_os('<os-id>', 100, 'pix') as resultado;
-- Rodar duas vezes seguidas: a segunda deve devolver 'idempotente': true e nao criar outro lancamento.

-- ------------------------------------------------------------------------------
-- 4) PENDENCIAS / DECISIONES AGUARDAR
-- ------------------------------------------------------------------------------
-- - Base do desconto de 3.5% (sem nota): sobre a parte do tecnico (padrao) ou sobre o saldo.
-- - Arredondamento: meio para cima (padrao).
-- - Vendas gerarem lancamento em financeiro (desativado por padrao, atraves de flag).
-- - Ocultar comissao no painel do tecnico durante a correcao (ativado por padrao).
