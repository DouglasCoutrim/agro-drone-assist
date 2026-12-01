-- ===========================================================================
-- APROVACAO — comissao da OS: base so de servicos, sem taxa sobre OS sem nota
--
-- Pedido (duas partes):
--   1) "quando houver nota o ISS deve continuar; quando nao houver, nao tem
--       nenhuma taxa";
--   2) "so pega o valor dos servicos e divide ao meio, se houver nota abate
--       metade do ISS da comissao do tecnico e metade da loja".
--
-- Regra HOJE (public.os_commission_calc):
--   base     = servicos x (valor cobrado / total dos itens)
--              (o desconto do cabecalho reduzia a base na mesma proporcao)
--   com nota : imposto  = base x nfe_config.nfse_aliquota / 100
--              comissao = parte do tecnico
--   sem nota : imposto  = 0
--              comissao = parte do tecnico x (100 - empresa_config.commission_no_note_fee) / 100
--              a diferenca ia para ordens_servico.commission_no_note_fee (padrao 3,5%)
--
-- Regra NOVA:
--   base     = soma dos servicos, sem rateio (pecas nao entram e o desconto do
--              cabecalho NAO reduz a base — ele e uma concessao da loja)
--   com nota : imposto  = base x nfe_config.nfse_aliquota / 100, descontado antes da
--              divisao, entao metade do ISS sai do tecnico e metade da loja
--   sem nota : imposto  = 0 e comissao = metade exata da base
--   loja = saldo / 2 · comissao = o resto (garante saldo = loja + comissao)
--
-- Impacto medido no banco antes de escrever (49 OS):
--   0 OS com custo de servico lancado  -> o abatimento do custo segue na regra sem
--                                          alterar nenhum valor hoje;
--   10 OS com desconto no cabecalho     -> a base deixa de encolher com o desconto;
--   16 OS com peca e servico na mesma OS -> a base deixa de incluir a peca;
--   42 OS com taxa sem nota gravada (R$ 793,25 no total) -> ficam como estao ate o
--                                          recalculo em lote (bloco 4).
--
-- Escopo: vale para todas as organizacoes. So `os_commission_calc` muda:
--   - `os_commission_core` apenas grava o que ela devolve
--     (commission_no_note_fee = taxa_sem_nota, que passa a ser 0);
--   - `get_org_commissions_report`, `get_technician_commission_summary` e
--     `get_technician_os_statement` apenas leem as colunas gravadas;
--   - faturas de saque ja emitidas guardam o proprio snapshot: nada muda nelas.
--
-- OS JA CONCLUIDAS: nada muda sozinho. O rateio continua congelado em
--   ordens_servico.commission_* ate alguem rodar o recalculo em lote
--   (Comissoes -> Conferencia da comissao). O comando esta no bloco 4, comentado,
--   porque reprocessar comissao ja paga e decisao de negocio. A tela "Conferencia da
--   comissao" (`relatorio_impacto_comissao`) ja mostra a diferenca exata por OS.
--
-- Nao apaga lancamento financeiro, nao altera valor recebido e nao mexe em RLS.
-- ===========================================================================
-- APLICADO EM PRODUCAO em 2026-12-01:
--   * bloco 2 — `create or replace function public.os_commission_calc` (regra nova);
--   * recalculo das 10 OS em aberto (grupo ABERTA), uma a uma:
--       select public.os_commission_core(id, true) from public.ordens_servico
--        where os_status_grupo(status::text) = 'ABERTA' and payout_invoice_id is null;
--     Resultado: base = servicos, taxa_sem_nota = 0 e comissao = metade em todas;
--     nenhuma ficou congelada (commission_frozen_at continua nulo).
--     Conferido: as 39 OS concluidas seguem intactas (R$ 16.531,49 de comissao e
--     R$ 599,54 de taxa sem nota gravada, das OS que ainda estao com o valor antigo).
--   * bloco 4 (recalculo das concluidas) NAO foi rodado.
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1) VERIFICACAO (somente leitura). Rode antes de qualquer escrita.
-- ---------------------------------------------------------------------------
select
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('os_commission_calc','os_commission_core')) as funcoes_presentes,
  (select count(*) from information_schema.columns
    where table_schema = 'public' and table_name = 'ordens_servico'
      and column_name = 'commission_no_note_fee') as coluna_no_note_fee_presente,
  -- OS congeladas que ainda carregam desconto de taxa sem nota (ficam como estao
  -- ate o recalculo em lote)
  (select count(*) from public.ordens_servico
    where coalesce(commission_no_note_fee, 0) > 0) as os_com_taxa_gravada,
  (select coalesce(sum(commission_no_note_fee), 0) from public.ordens_servico
    where coalesce(commission_no_note_fee, 0) > 0) as total_taxa_gravada,
  -- OS em que a base muda com a regra nova (peca junto de servico, ou desconto)
  (select count(*) from public.ordens_servico o
    where coalesce(o.desconto, 0) > 0) as os_com_desconto,
  (select count(distinct o.id) from public.ordens_servico o
     join public.itens_os i on i.ordem_servico_id = o.id and i.tipo = 'produto') as os_com_peca;

-- ACL atual da funcao (o CREATE OR REPLACE preserva os privilegios; confira que
-- nao ha anon/public executando):
-- select p.proname, coalesce(array_to_string(p.proacl, ' | '), '(padrao)') as acl
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public' and p.proname in ('os_commission_calc','os_commission_core');

-- Comportamento atual em uma OS sem nota (troque o uuid por uma OS de teste):
-- select public.os_commission_calc(id) from public.ordens_servico
--  where coalesce(nfe_emitida, false) = false order by created_at desc limit 1;


-- ---------------------------------------------------------------------------
-- 2) ATUALIZACAO — os_commission_calc com base de servicos e sem taxa sem nota
-- ---------------------------------------------------------------------------
create or replace function public.os_commission_calc(_os_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_os record;
  v_itens numeric := 0;
  v_servicos numeric := 0;
  v_custo numeric := 0;
  v_cobrado numeric := 0;
  v_base numeric := 0;
  v_aliquota numeric := 0;
  v_imposto numeric := 0;
  v_saldo numeric := 0;
  v_loja numeric := 0;
  v_bruta numeric := 0;
  v_taxa numeric := 0;
  v_comissao numeric := 0;
  v_calculada numeric := 0;
  v_override numeric;
begin
  select os.valor_final, coalesce(os.desconto, 0) as desconto,
         coalesce(os.nfe_emitida, false) as nfe, os.organization_id,
         os.commission_override
    into v_os
    from public.ordens_servico os
   where os.id = _os_id;

  if not found then
    return jsonb_build_object(
      'valor_os', 0, 'total_itens', 0, 'total_servicos', 0, 'base', 0, 'imposto', 0,
      'custo', 0, 'saldo', 0, 'loja', 0, 'parte_bruta', 0, 'taxa_sem_nota', 0,
      'comissao', 0, 'comissao_calculada', 0, 'ajuste_manual', 0, 'ajuste_ativo', false,
      'aliquota', 0, 'taxa_percentual', 0, 'nfe_emitida', false, 'rate', 50);
  end if;

  -- Guarda de organizacao (2026-11-22): esta funcao e SECURITY DEFINER e nao
  -- tinha checagem nenhuma. Sem isto, qualquer usuario logado podia ler o
  -- detalhamento financeiro de uma OS de outra organizacao pela API.
  -- Chamada sem sessao (service_role / Edge Function) e de platform admin seguem.
  if auth.uid() is not null
     and not public.is_platform_admin(auth.uid())
     and v_os.organization_id is distinct from public.get_user_org_id(auth.uid()) then
    raise exception 'Ordem de servico de outra organizacao (os %).', _os_id
      using errcode = '42501';
  end if;

  v_override := v_os.commission_override;

  select coalesce(sum(i.valor_total), 0),
         coalesce(sum(i.valor_total) filter (where i.tipo = 'servico'), 0),
         coalesce(sum(i.custo_servico), 0)
    into v_itens, v_servicos, v_custo
    from public.itens_os i
   where i.ordem_servico_id = _os_id;

  -- Valor cobrado da OS: sai no retorno como 'valor_os' e serve para a tela mostrar
  -- quanto o cliente pagou. Nao entra mais no calculo da base.
  v_cobrado := coalesce(nullif(v_os.valor_final, 0), v_itens - v_os.desconto);
  if v_cobrado < 0 then v_cobrado := 0; end if;

  -- Base da comissao = soma dos servicos. Pecas nao entram e o desconto do cabecalho
  -- nao reduz a base: ele e uma concessao da loja, nao do tecnico.
  v_base := coalesce(v_servicos, 0);
  if v_base < 0 then v_base := 0; end if;

  -- Imposto: ISS configurado, somente com nota emitida. Sem nota nao ha imposto.
  if v_os.nfe then
    select coalesce(c.nfse_aliquota, 0) into v_aliquota
      from public.nfe_config c
     where c.organization_id = v_os.organization_id
     limit 1;
    v_aliquota := coalesce(v_aliquota, 0);
  end if;

  -- O imposto sai antes da divisao, entao cada lado absorve metade do ISS.
  v_imposto := case when v_aliquota > 0 then round(v_base * v_aliquota / 100, 2) else 0 end;
  v_saldo := greatest(round(v_base - v_imposto - v_custo, 2), 0);
  v_loja := round(v_saldo / 2, 2);
  v_bruta := round(v_saldo - v_loja, 2);

  -- Sem taxa sobre OS sem nota: a parte do tecnico nao sofre mais nenhum
  -- desconto, com ou sem nota.
  v_comissao := v_bruta;
  v_taxa := 0;

  v_calculada := v_comissao;

  -- Ajuste manual (admin): o valor informado substitui a comissão calculada. A loja absorve
  -- a diferença (saldo continua igual a loja + comissão).
  if v_override is not null then
    v_comissao := round(v_override, 2);
    v_loja := round(v_saldo - v_comissao, 2);
    v_bruta := v_comissao;
    v_taxa := 0;
  end if;

  return jsonb_build_object(
    'valor_os', round(v_cobrado, 2),
    'total_itens', round(v_itens, 2),
    'total_servicos', round(v_servicos, 2),
    'base', v_base,
    'imposto', v_imposto,
    'custo', round(v_custo, 2),
    'saldo', v_saldo,
    'loja', v_loja,
    'parte_bruta', v_bruta,
    'taxa_sem_nota', v_taxa,
    'comissao', v_comissao,
    'comissao_calculada', v_calculada,
    'ajuste_manual', round(v_comissao - v_calculada, 2),
    'ajuste_ativo', (v_override is not null),
    'aliquota', round(v_aliquota, 2),
    'taxa_percentual', 0,
    'nfe_emitida', v_os.nfe,
    'rate', 50);
end $function$;


-- ---------------------------------------------------------------------------
-- 3) CONFERENCIA (somente leitura). Rode depois de aplicar.
-- ---------------------------------------------------------------------------
-- Numa OS sem nota, taxa_sem_nota deve vir 0 e comissao = parte_bruta:
-- select public.os_commission_calc(id)
--   from public.ordens_servico
--  where coalesce(nfe_emitida, false) = false
--  order by created_at desc limit 1;
--
-- Numa OS com nota, o imposto continua igual a base x aliquota:
-- select public.os_commission_calc(id)
--   from public.ordens_servico
--  where coalesce(nfe_emitida, false) = true
--  order by created_at desc limit 1;
--
-- Numa OS com peca, base deve ser igual a total_servicos (e nao ao valor cobrado):
-- select public.os_commission_calc(o.id)
--   from public.ordens_servico o
--  where exists (select 1 from public.itens_os i
--                 where i.ordem_servico_id = o.id and i.tipo = 'produto')
--  limit 3;


-- ---------------------------------------------------------------------------
-- 4) RECALCULO DAS OS JA CONCLUIDAS (opcional, DECISAO DE NEGOCIO)
-- ---------------------------------------------------------------------------
-- Deixado comentado: refaz a comissao de OS ja congeladas e pode alterar valor
-- ja pago ao tecnico. So rode depois de decidir, e confira o total antes/depois.
-- Pela tela: Comissoes -> Conferencia da comissao -> "Recalcular em lote"
-- (`relatorio_impacto_comissao` mostra a diferenca por OS e
-- `recalcular_comissoes_em_lote` lanca ajuste nas ja pagas).
--
-- select count(*), coalesce(sum(commission_total), 0) as comissao_hoje
--   from public.ordens_servico
--  where commission_frozen_at is not null and payout_invoice_id is null;
--
-- select public.os_commission_core(id, true)
--   from public.ordens_servico
--  where commission_frozen_at is not null
--    and payout_invoice_id is null;
