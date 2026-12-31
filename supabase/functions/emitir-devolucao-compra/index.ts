// Emite NF-e de devolução de compra (finalidade 4) referenciando a nota de entrada.
// O estoque só sai depois que a SEFAZ autoriza (aqui na consulta ou no aviso da Focus).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { verificarGateFiscal } from '../_shared/plan-gate.ts';
import { verificarAcessoUsuario } from '../_shared/user-access.ts';
import { z } from 'npm:zod@3';
import { absoluteUrl, dataEmissaoBrasil, focusErrorMessage, focusRequest, focusToken, mapStatus, onlyDigits, withFocusToken } from '../_shared/focus-nfe.ts';
import { baixarEstoqueDevolucao } from '../_shared/devolucao-estoque.ts';
import {
  ErroOperacaoIdempotente, concluirOperacaoIdempotente, falharOperacaoIdempotente,
  iniciarOperacaoIdempotente, mensagemErroOperacao, registrarRecursoOperacaoIdempotente,
  type ClaimOperacao,
} from '../_shared/idempotencia-operacao.ts';

const Body = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('emitir'),
    nota_compra_id: z.string().uuid(),
    itens: z.array(z.object({ nota_compra_item_id: z.string().uuid(), quantidade: z.number().positive() })).min(1).max(200),
    motivo: z.string().max(500).optional(),
    chave_idempotencia: z.string().max(160).optional(),
  }),
  z.object({ action: z.literal('consultar'), nf_id: z.string().uuid() }),
]);

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const valorUnitarioOriginal = (item: any) => {
  const quantidadeOriginal = Number(item.quantidade) || 0;
  const valorTotalOriginal = Number(item.valor_total) || 0;
  const valorUnitarioArmazenado = Number(item.valor_unitario) || 0;
  // valor_total é o valor fiscal da linha importado do vProd da NF-e.
  // O fallback mantém compatibilidade com itens antigos sem esse valor.
  return quantidadeOriginal > 0 && valorTotalOriginal > 0
    ? valorTotalOriginal / quantidadeOriginal
    : valorUnitarioArmazenado;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Não autenticado' }, 401);
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authHeader } } });
    const { data: claims } = await userClient.auth.getClaims(authHeader.replace('Bearer ', ''));
    const userId = claims?.claims?.sub as string | undefined;
    if (!userId) return json({ error: 'Não autenticado' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin');
    if (!roles?.length) return json({ error: 'Apenas administradores podem emitir devolução de compra.' }, 403);
    const { data: profile } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    const orgId = profile?.organization_id;
    if (!orgId) return json({ error: 'Usuário sem empresa vinculada' }, 400);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'Requisição inválida', detalhes: parsed.error.flatten().fieldErrors }, 400);

    // Gate do módulo fiscal na emissão da devolução; consultar segue livre.
    if (parsed.data.action === 'emitir') {
      const acesso = await verificarAcessoUsuario(admin, userId, orgId, { allowedRoles: ['admin'], href: '/fiscal/nfe/devolucao-compra' });
      if (!acesso.allowed) return json({ error: acesso.message }, 403);
      const gate = await verificarGateFiscal(admin, orgId, 'fiscal_nfe');
      if (!gate.allowed) return json({ error: gate.message }, 403);
    }


    const { data: configRaw } = await admin.from('nfe_config').select('*').eq('organization_id', orgId).maybeSingle();
    const config = await withFocusToken(admin, configRaw);
    if (!config || !focusToken(config)) return json({ error: 'Configure a NF-e (token da Focus) antes de emitir a devolução.' }, 400);

    if (parsed.data.action === 'consultar') {
      const { data: nf } = await admin.from('nota_fiscal_emitida').select('*').eq('id', parsed.data.nf_id).eq('organization_id', orgId).maybeSingle();
      if (!nf) return json({ error: 'Nota não encontrada' }, 404);
      const cfg = await withFocusToken(admin, { ...config, ambiente: nf.ambiente });
      const r = await focusRequest(cfg, 'GET', `/v2/nfe/${encodeURIComponent(nf.referencia)}`);
      const status = mapStatus(r.data?.status);
      const patch: Record<string, unknown> = { status, payload_retorno: r.data };
      if (status === 'autorizado') Object.assign(patch, {
        numero: r.data.numero ? String(r.data.numero) : nf.numero, serie: r.data.serie ? String(r.data.serie) : nf.serie,
        chave_acesso: r.data.chave_nfe ? String(r.data.chave_nfe).replace(/^NFe/, '') : nf.chave_acesso,
        protocolo: r.data.protocolo || null, xml_url: absoluteUrl(cfg, r.data.caminho_xml_nota_fiscal),
        pdf_url: absoluteUrl(cfg, r.data.caminho_danfe), emitida_em: new Date().toISOString(), motivo_rejeicao: null,
      });
      else if (status === 'rejeitado' || status === 'denegado') patch.motivo_rejeicao = focusErrorMessage(r.data);
      const { data: updated } = await admin.from('nota_fiscal_emitida').update(patch).eq('id', nf.id).select().single();
      if (status === 'autorizado') await baixarEstoqueDevolucao(admin, nf.id, userId);
      return json({ success: true, nf: updated });
    }

    const { nota_compra_id, itens, motivo, chave_idempotencia } = parsed.data;
    const { data: nc } = await admin.from('notas_compra').select('*, notas_compra_itens(*)').eq('id', nota_compra_id).eq('organization_id', orgId).maybeSingle();
    if (!nc) return json({ error: 'Nota de compra não encontrada' }, 404);
    if (!nc.chave_acesso || onlyDigits(nc.chave_acesso).length !== 44) return json({ error: 'A nota de compra não tem chave de acesso para referenciar.' }, 422);
    if (!nc.fornecedor_id) return json({ error: 'A nota de compra não está vinculada a um fornecedor cadastrado.' }, 422);
    const { data: forn } = await admin.from('fornecedores').select('*').eq('id', nc.fornecedor_id).eq('organization_id', orgId).maybeSingle();
    if (!forn) return json({ error: 'Fornecedor não encontrado' }, 404);

    const problemas: string[] = [];
    const docForn = onlyDigits(forn.cpf_cnpj);
    if (![11, 14].includes(docForn.length)) problemas.push('CPF/CNPJ do fornecedor inválido.');
    if (!forn.endereco || !forn.bairro || !forn.cidade || !forn.estado) problemas.push('Endereço do fornecedor incompleto.');
    if (onlyDigits(forn.cep).length !== 8) problemas.push('CEP do fornecedor inválido.');
    if (!config.uf) problemas.push('UF da empresa não configurada.');

    const interestadual = String(forn.estado || '').toUpperCase() !== String(config.uf || '').toUpperCase();
    const tipoRegra = interestadual ? 'devolucao_compra_interestadual' : 'devolucao_compra_estadual';
    const { data: regra } = await admin.from('fiscal_regras').select('*').eq('organization_id', orgId).eq('tipo_operacao', tipoRegra).maybeSingle();
    if (!regra) problemas.push('Regra fiscal de devolução não cadastrada.');
    else if (regra.status !== 'aprovado') problemas.push(`A regra fiscal de devolução (CFOP ${regra.cfop}) ainda aguarda validação do contador.`);

    const { data: devsAnteriores } = await admin.from('devolucoes_compra')
      .select('itens, estoque_baixado, nota_fiscal_emitida!inner(status)')
      .eq('organization_id', orgId).eq('nota_compra_id', nota_compra_id);
    const comprometido = new Map<string, number>();
    for (const d of devsAnteriores || []) {
      if ((d as any).nota_fiscal_emitida?.status !== 'autorizado' || (d as any).estoque_baixado) continue;
      for (const it of ((d as any).itens || [])) {
        comprometido.set(it.nota_compra_item_id, (comprometido.get(it.nota_compra_item_id) || 0) + Number(it.quantidade || 0));
      }
    }
    const mapa = new Map((nc.notas_compra_itens || []).map((i: any) => [i.id, i]));
    const linhas = itens.map((sel) => {
      const it: any = mapa.get(sel.nota_compra_item_id);
      if (!it) { problemas.push('Item não pertence a esta nota de compra.'); return null; }
      const saldo = Number(it.quantidade) - Number(it.quantidade_devolvida || 0) - (comprometido.get(it.id) || 0);
      if (sel.quantidade > saldo + 1e-9) problemas.push(`${it.descricao}: quantidade maior que o saldo disponível (${saldo}).`);
      if (onlyDigits(it.ncm).length !== 8) problemas.push(`${it.descricao}: NCM com 8 dígitos é obrigatório.`);
      const valorUnitario = valorUnitarioOriginal(it);
      if (valorUnitario <= 0) problemas.push(`${it.descricao}: valor original de compra inválido.`);
      return { it, quantidade: sel.quantidade, valorUnitario };
    }).filter(Boolean) as { it: any; quantidade: number; valorUnitario: number }[];
    if (problemas.length) return json({ error: 'Não é possível emitir a devolução', problemas }, 422);

    const pend = (devsAnteriores || []).filter((d: any) => d.nota_fiscal_emitida?.status === 'processando');
    if (pend.length) return json({ error: 'Já existe uma devolução em processamento para esta nota. Aguarde e confira o resultado.', processando: true }, 409);

    const simples = config.regime_tributario === 1 || config.regime_tributario === 2;
    const items = linhas.map(({ it, quantidade, valorUnitario }, idx) => ({
      numero_item: idx + 1, codigo_produto: it.codigo_fornecedor || `ITEM${idx + 1}`, descricao: it.descricao,
      codigo_ncm: onlyDigits(it.ncm), cfop: regra!.cfop, unidade_comercial: it.unidade || 'UN', unidade_tributavel: it.unidade || 'UN',
      quantidade_comercial: quantidade, quantidade_tributavel: quantidade,
      valor_unitario_comercial: Number(valorUnitario.toFixed(10)), valor_unitario_tributavel: Number(valorUnitario.toFixed(10)),
      valor_bruto: Number((quantidade * valorUnitario).toFixed(2)), inclui_no_total: 1,
      codigo_barras_comercial: 'SEM GTIN', codigo_barras_tributavel: 'SEM GTIN', icms_origem: 0,
      icms_situacao_tributaria: simples ? (regra!.csosn_padrao || '900') : (regra!.cst_padrao || '90'),
      pis_situacao_tributaria: simples ? '49' : '99', cofins_situacao_tributaria: simples ? '49' : '99',
    }));
    const total = Number(items.reduce((s, i) => s + i.valor_bruto, 0).toFixed(2));

    const payload = {
      natureza_operacao: 'Devolução de compra', data_emissao: dataEmissaoBrasil(), tipo_documento: 1, finalidade_emissao: 4,
      local_destino: interestadual ? 2 : 1, consumidor_final: 0, presenca_comprador: 9, serie: config.serie || 1,
      notas_referenciadas: [{ chave_nfe: onlyDigits(nc.chave_acesso) }],
      cnpj_emitente: onlyDigits(config.cnpj), nome_emitente: config.razao_social || undefined,
      inscricao_estadual_emitente: onlyDigits(config.inscricao_estadual), logradouro_emitente: config.logradouro,
      numero_emitente: config.numero, bairro_emitente: config.bairro, municipio_emitente: config.municipio,
      uf_emitente: config.uf, cep_emitente: onlyDigits(config.cep), regime_tributario_emitente: config.regime_tributario,
      nome_destinatario: config.ambiente === 'homologacao' ? 'NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL' : forn.nome,
      ...(docForn.length === 14 ? { cnpj_destinatario: docForn } : { cpf_destinatario: docForn }),
      indicador_inscricao_estadual_destinatario: forn.inscricao_estadual ? 1 : 9,
      ...(forn.inscricao_estadual ? { inscricao_estadual_destinatario: onlyDigits(forn.inscricao_estadual) } : {}),
      logradouro_destinatario: forn.endereco, numero_destinatario: forn.numero || 'S/N', bairro_destinatario: forn.bairro,
      municipio_destinatario: forn.cidade, uf_destinatario: String(forn.estado).toUpperCase(), cep_destinatario: onlyDigits(forn.cep),
      pais_destinatario: 'Brasil', modalidade_frete: 9,
      formas_pagamento: [{ forma_pagamento: '90', valor_pagamento: 0 }],
      informacoes_adicionais_contribuinte: [`Devolução referente à NF-e ${nc.numero}, chave ${onlyDigits(nc.chave_acesso)}.`, motivo].filter(Boolean).join(' '),
      items,
    };

    let claim: ClaimOperacao;
    try {
      claim = await iniciarOperacaoIdempotente(admin, {
        organizationId: orgId, userId, operacao: 'emitir_devolucao_compra',
        chave: chave_idempotencia || '', conteudo: { nota_compra_id, itens, motivo: motivo || null },
      });
    } catch (e) {
      if (e instanceof ErroOperacaoIdempotente && e.jaExecutado) {
        return json({ ...(e.resultado || {}), ja_executado: true, processando: !!e.processando, error: e.processando ? e.message : undefined }, e.processando ? 409 : 200);
      }
      throw e;
    }
    const referencia = `livreos-devcompra-${claim.hashConteudo.slice(0, 32)}`;

    let nf: any = null;
    if (claim.retomada && claim.recursoIdAnterior) {
      const { data: anterior } = await admin.from('nota_fiscal_emitida').select('*')
        .eq('id', claim.recursoIdAnterior).eq('organization_id', orgId).maybeSingle();
      if (anterior && anterior.status !== 'rejeitado' && anterior.status !== 'denegado') {
        const consulta = await focusRequest(config, 'GET', `/v2/nfe/${encodeURIComponent(anterior.referencia)}`);
        if (consulta.status !== 404) {
          const resultado = { success: true, nf_id: anterior.id, status: anterior.status };
          await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', anterior.id, resultado);
          return json({ ...resultado, ja_executado: true, processando: anterior.status === 'processando' });
        }
        nf = anterior;
      }
    }
    if (!nf) {
      const { data: nova, error: nfErr } = await admin.from('nota_fiscal_emitida').insert({
        organization_id: orgId, tipo: 'nfe', ambiente: config.ambiente, referencia,
        cliente_nome: forn.nome, cliente_cpf_cnpj: docForn, valor_total: total, valor_liquido: total,
        status: 'processando', provider: 'focusnfe', provider_id: referencia, payload_envio: payload, emitida_por: userId,
        tipo_operacao: 'devolucao_compra', nota_compra_id,
      }).select().single();
      if (nfErr) {
        if (nfErr.code === '23505') {
          const { data: ativa } = await admin.from('nota_fiscal_emitida').select('*')
            .eq('organization_id', orgId).eq('tipo_operacao', 'devolucao_compra').eq('nota_compra_id', nota_compra_id)
            .eq('status', 'processando').order('created_at', { ascending: false }).limit(1).maybeSingle();
          if (ativa) {
            const resultado = { success: true, nf_id: ativa.id, status: 'processando' };
            await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', ativa.id, resultado);
            return json({ ...resultado, ja_executado: true, processando: true, error: 'Já existe uma devolução em processamento para esta nota. Aguarde e confira o resultado.' }, 409);
          }
        }
        throw nfErr;
      }
      nf = nova;
      await registrarRecursoOperacaoIdempotente(admin, claim, 'nota_fiscal', nf.id, { nf_id: nf.id, referencia });
      const { error: devErr } = await admin.from('devolucoes_compra').insert({
        organization_id: orgId, nota_compra_id, nf_id: nf.id, valor_total: total, usuario_id: userId,
        motivo: motivo || null, chave_nfe_referenciada: onlyDigits(nc.chave_acesso),
        itens: linhas.map(({ it, quantidade, valorUnitario }) => ({ nota_compra_item_id: it.id, item_estoque_id: it.item_estoque_id, quantidade, valor_unitario: Number(valorUnitario.toFixed(10)) })),
      });
      if (devErr) {
        await admin.from('nota_fiscal_emitida').delete().eq('id', nf.id).eq('status', 'processando');
        await falharOperacaoIdempotente(admin, claim, 'falha_registrar_devolucao_compra');
        throw new Error('Não foi possível registrar a devolução. Tente novamente.');
      }
    }

    const r = await focusRequest(config, 'POST', `/v2/nfe?ref=${encodeURIComponent(nf.referencia)}`, nf.payload_envio || payload);
    if (!r.ok && r.status !== 202) {
      if (r.status >= 400 && r.status < 500 && r.status !== 429) {
        await admin.from('nota_fiscal_emitida').update({ status: 'rejeitado', motivo_rejeicao: focusErrorMessage(r.data), payload_retorno: r.data }).eq('id', nf.id);
        await falharOperacaoIdempotente(admin, claim, 'focus_recusou_devolucao_compra');
        return json({ error: focusErrorMessage(r.data), nf_id: nf.id }, 400);
      }
      return json({ error: 'Não foi possível confirmar o envio à Focus. A devolução ficou em processamento; confira o resultado antes de repetir.', nf_id: nf.id, processando: true }, 503);
    }
    const resultado = { success: true, nf_id: nf.id, status: 'processando' };
    await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', nf.id, resultado);
    return json(resultado);
  } catch (e: any) {
    console.error('emitir-devolucao-compra', e);
    const status = e instanceof ErroOperacaoIdempotente ? e.status : 500;
    return json({ error: mensagemErroOperacao(e, 'Não foi possível emitir a devolução. Confira a situação da nota antes de repetir.') }, status);
  }
});
