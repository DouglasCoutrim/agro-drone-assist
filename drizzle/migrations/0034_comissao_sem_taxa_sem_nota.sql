-- =====================================================================
-- 0034 — Comissão da OS: base só de serviços, sem taxa sobre OS sem nota
--
-- Pedido (duas partes):
--   1) "quando houver nota o ISS deve continuar; quando não houver, não tem
--       nenhuma taxa";
--   2) "só pega o valor dos serviços e divide ao meio, se houver nota abate
--       metade do ISS da comissão do técnico e metade da loja".
--
-- Regra anterior (vinda da 0024/0028):
--   base     = serviços x (valor cobrado / total dos itens) — o desconto do
--              cabeçalho reduzia a base na mesma proporção
--   com nota : imposto = base x nfe_config.nfse_aliquota / 100
--   sem nota : imposto = 0 e a parte do técnico levava um desconto de
--              empresa_config.commission_no_note_fee (padrão 3,5%), que ia para
--              ordens_servico.commission_no_note_fee
--
-- Regra nova:
--   base     = soma dos serviços, sem rateio: as peças não entram e o desconto
--              do cabeçalho não reduz a base (é concessão da loja, não do técnico)
--   com nota : imposto = base x nfe_config.nfse_aliquota / 100, descontado antes
--              da divisão — metade do ISS sai do técnico, metade da loja
--   sem nota : imposto = 0 e comissão = metade exata da base
--   loja = saldo / 2 · comissão = o resto (saldo = loja + comissão continua válido)
--
-- O que mudou na função, exatamente:
--   1) `v_base := round(v_servicos * (v_cobrado / v_itens), 2)` virou
--      `v_base := coalesce(v_servicos, 0)` — `v_cobrado` continua sendo
--      calculado, mas só para sair no retorno como 'valor_os';
--   2) o `ELSE` do bloco do imposto, que lia `commission_no_note_fee`, foi
--      removido: a alíquota só é lida quando a OS tem nota;
--   3) o `IF v_os.nfe / ELSE` que aplicava o percentual sobre a parte do técnico
--      virou `v_comissao := v_bruta; v_taxa := 0;`;
--   4) `taxa_percentual` no retorno passou a ser sempre 0.
--   Nada mais foi tocado: a guarda de organização da 0028, o ajuste manual
--   (commission_override) e o abatimento de `itens_os.custo_servico` continuam
--   iguais. (Nenhuma das 49 OS tinha custo de serviço lançado, então o custo
--   segue na regra sem alterar valor nenhum hoje.)
--
-- Impacto medido no banco antes de escrever: 10 OS têm desconto no cabeçalho
-- (a base deixa de encolher com ele) e 16 OS têm peça junto de serviço (a peça
-- deixa de entrar na base). 42 OS carregam taxa sem nota gravada, somando
-- R$ 793,25.
--
-- Escopo: só `os_commission_calc` muda. `os_commission_core` grava o que ela
-- devolve (`commission_no_note_fee = taxa_sem_nota`, agora 0);
-- `relatorio_impacto_comissao`, `get_org_commissions_report`,
-- `get_technician_commission_summary` e `get_technician_os_statement` só leem as
-- colunas gravadas. Faturas de saque já emitidas guardam o próprio snapshot e não
-- são alteradas.
--
-- OS já concluídas: o rateio continua congelado em ordens_servico.commission_*
-- até alguém rodar "Recalcular em lote" (Comissões → Conferência da comissão).
-- `relatorio_impacto_comissao` passa a mostrar a diferença exata da regra nova, e
-- `recalcular_comissoes_em_lote` lança ajuste para as OS já pagas em vez de
-- corrigi-las em silêncio. A coluna empresa_config.commission_no_note_fee e a
-- coluna homônima em ordens_servico continuam existindo: ficam só como histórico
-- das OS calculadas pela regra antiga.
--
-- Comando registrado em supabase/APROVACAO_comissao_sem_taxa_sem_nota.sql.
--
-- Aplicado em produção em 2026-12-01, junto com o recálculo das 10 OS que ainda
-- estavam em aberto (`select public.os_commission_core(id, true) ... where
-- os_status_grupo(status) = 'ABERTA' and payout_invoice_id is null`): elas passaram a
-- ter base = serviços, taxa sem nota 0 e comissão = metade, sem congelar. As 39 OS
-- concluídas não foram tocadas.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.os_commission_calc(_os_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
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
BEGIN
  SELECT os.valor_final, coalesce(os.desconto, 0) AS desconto,
         coalesce(os.nfe_emitida, false) AS nfe, os.organization_id,
         os.commission_override
    INTO v_os
    FROM public.ordens_servico os
   WHERE os.id = _os_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'valor_os', 0, 'total_itens', 0, 'total_servicos', 0, 'base', 0, 'imposto', 0,
      'custo', 0, 'saldo', 0, 'loja', 0, 'parte_bruta', 0, 'taxa_sem_nota', 0,
      'comissao', 0, 'comissao_calculada', 0, 'ajuste_manual', 0, 'ajuste_ativo', false,
      'aliquota', 0, 'taxa_percentual', 0, 'nfe_emitida', false, 'rate', 50);
  END IF;

  -- Guarda de organizacao (2026-11-22): esta funcao e SECURITY DEFINER e nao
  -- tinha checagem nenhuma. Sem isto, qualquer usuario logado podia ler o
  -- detalhamento financeiro de uma OS de outra organizacao pela API.
  -- Chamada sem sessao (service_role / Edge Function) e de platform admin seguem.
  IF auth.uid() IS NOT NULL
     AND NOT public.is_platform_admin(auth.uid())
     AND v_os.organization_id IS DISTINCT FROM public.get_user_org_id(auth.uid()) THEN
    RAISE EXCEPTION 'Ordem de servico de outra organizacao (os %).', _os_id
      USING ERRCODE = '42501';
  END IF;

  v_override := v_os.commission_override;

  SELECT coalesce(sum(i.valor_total), 0),
         coalesce(sum(i.valor_total) filter (where i.tipo = 'servico'), 0),
         coalesce(sum(i.custo_servico), 0)
    INTO v_itens, v_servicos, v_custo
    FROM public.itens_os i
   WHERE i.ordem_servico_id = _os_id;

  -- Valor cobrado da OS: sai no retorno como 'valor_os' e serve para a tela mostrar
  -- quanto o cliente pagou. Nao entra mais no calculo da base.
  v_cobrado := coalesce(nullif(v_os.valor_final, 0), v_itens - v_os.desconto);
  IF v_cobrado < 0 THEN v_cobrado := 0; END IF;

  -- Base da comissao = soma dos servicos. Pecas nao entram e o desconto do cabecalho
  -- nao reduz a base: ele e uma concessao da loja, nao do tecnico.
  v_base := coalesce(v_servicos, 0);
  IF v_base < 0 THEN v_base := 0; END IF;

  -- Imposto: ISS configurado, somente com nota emitida. Sem nota nao ha imposto.
  IF v_os.nfe THEN
    SELECT coalesce(c.nfse_aliquota, 0) INTO v_aliquota
      FROM public.nfe_config c
     WHERE c.organization_id = v_os.organization_id
     LIMIT 1;
    v_aliquota := coalesce(v_aliquota, 0);
  END IF;

  -- O imposto sai antes da divisao, entao cada lado absorve metade do ISS.
  v_imposto := CASE WHEN v_aliquota > 0 THEN round(v_base * v_aliquota / 100, 2) ELSE 0 END;
  v_saldo := greatest(round(v_base - v_imposto - v_custo, 2), 0);
  v_loja := round(v_saldo / 2, 2);
  v_bruta := round(v_saldo - v_loja, 2);

  -- Sem taxa sobre OS sem nota: a parte do tecnico nao sofre mais nenhum
  -- desconto, com ou sem nota.
  v_comissao := v_bruta;
  v_taxa := 0;

  v_calculada := v_comissao;

  -- Ajuste manual (admin): o valor informado substitui a comissão calculada. A loja
  -- absorve a diferença (saldo continua igual a loja + comissão).
  IF v_override IS NOT NULL THEN
    v_comissao := round(v_override, 2);
    v_loja := round(v_saldo - v_comissao, 2);
    v_bruta := v_comissao;
    v_taxa := 0;
  END IF;

  RETURN jsonb_build_object(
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
    'ajuste_ativo', (v_override IS NOT NULL),
    'aliquota', round(v_aliquota, 2),
    'taxa_percentual', 0,
    'nfe_emitida', v_os.nfe,
    'rate', 50);
END $function$;
