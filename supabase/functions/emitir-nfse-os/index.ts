import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { verificarGateFiscal } from '../_shared/plan-gate.ts';
import { verificarAcessoUsuario } from '../_shared/user-access.ts';
import { z } from 'npm:zod@3';
import {
  absoluteUrl, focusErrorMessage, focusRequest, focusToken, mapStatus,
  withFocusToken, rotaNfse, padraoNotaNfse,
} from '../_shared/focus-nfe.ts';
import { buildPayloadNacional, validarNfseNacional } from '../_shared/nfse-nacional.ts';
import {
  ErroOperacaoIdempotente, concluirOperacaoIdempotente, falharOperacaoIdempotente,
  iniciarOperacaoIdempotente, mensagemErroOperacao, registrarRecursoOperacaoIdempotente,
  type ClaimOperacao,
} from '../_shared/idempotencia-operacao.ts';

const Body = z.object({
  action: z.enum(['validar', 'emitir', 'consultar']).default('emitir'),
  os_id: z.string().uuid().optional(),
  nf_id: z.string().uuid().optional(),
  chave_idempotencia: z.string().max(160).optional(),
  servico: z.object({
    discriminacao: z.string().max(2000).optional(),
    valor_servicos: z.number().nonnegative().optional(),
    aliquota: z.number().min(0).max(100).optional(),
    iss_retido: z.boolean().optional(),
    item_lista_servico: z.string().max(10).optional(),
    codigo_tributario_municipio: z.string().max(30).optional(),
    codigo_tributacao_nacional: z.string().max(10).optional(),
  }).optional(),
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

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
    const { data: roles } = await admin.from('user_roles').select('role').eq('user_id', userId).in('role', ['admin', 'tecnico']);
    if (!roles?.length) return json({ error: 'Sem permissão para emitir notas fiscais' }, 403);
    const { data: profile } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    const orgId = profile?.organization_id;
    if (!orgId) return json({ error: 'Usuário sem empresa vinculada' }, 400);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'Requisição inválida', detalhes: parsed.error.flatten().fieldErrors }, 400);
    const { action, os_id, nf_id, servico: override, chave_idempotencia } = parsed.data;

    // Gate do módulo fiscal na emissão; validar/consultar seguem livres.
    if (action === 'emitir') {
      const acesso = await verificarAcessoUsuario(admin, userId, orgId, { allowedRoles: ['admin', 'tecnico'], href: '/fiscal/nfse' });
      if (!acesso.allowed) return json({ error: acesso.message }, 403);
      const gate = await verificarGateFiscal(admin, orgId, 'fiscal_nfse');
      if (!gate.allowed) return json({ error: gate.message }, 403);
    }
    const { data: configRaw } = await admin.from('nfe_config').select('*').eq('organization_id', orgId).maybeSingle();
    const config = await withFocusToken(admin, configRaw);

    if (action === 'consultar') {
      if (!nf_id || !config) return json({ error: 'Nota ou configuração não encontrada' }, 400);
      const { data: nf } = await admin.from('nota_fiscal_emitida').select('*').eq('id', nf_id).eq('organization_id', orgId).maybeSingle();
      if (!nf) return json({ error: 'Nota não encontrada' }, 404);
      const cfg = await withFocusToken(admin, { ...config, ambiente: nf.ambiente });
      const rota = rotaNfse(padraoNotaNfse(nf, config));
      const r = await focusRequest(cfg, 'GET', `/v2/${rota}/${encodeURIComponent(nf.referencia)}`);
      return json({ success: true, nf: await applyResult(admin, cfg, nf, r.data) });
    }

    if (!os_id) return json({ error: 'os_id é obrigatório' }, 400);
    const { data: os } = await admin.from('ordens_servico')
      .select('*, itens_os(*), clientes!ordens_servico_cliente_id_fkey(*)')
      .eq('id', os_id).eq('organization_id', orgId).maybeSingle();
    if (!os) return json({ error: 'Ordem de serviço não encontrada' }, 404);

    const servicos = (os.itens_os || []).filter((i: any) => i.tipo === 'servico');
    const valorItens = servicos.reduce((s: number, i: any) => s + Number(i.valor_total || 0), 0);
    const srv = {
      valor_servicos: Number((override?.valor_servicos ?? (valorItens || Number(os.valor_final || 0))).toFixed(2)),
      discriminacao: override?.discriminacao || config?.nfse_discriminacao_padrao ||
        (servicos.map((i: any) => `${i.descricao} (${i.quantidade}x)`).join('; ') || `Serviços da OS ${os.numero}`),
      aliquota: override?.aliquota ?? Number(config?.nfse_aliquota || 0),
      iss_retido: override?.iss_retido ?? !!config?.nfse_iss_retido,
      item_lista_servico: override?.item_lista_servico || config?.nfse_item_lista_servico || '',
      codigo_tributario_municipio: override?.codigo_tributario_municipio || config?.nfse_codigo_tributario_municipio || '',
      codigo_tributacao_nacional: override?.codigo_tributacao_nacional || config?.nfse_codigo_tributacao_nacional || '',
    };

    const problemas = validarNfseNacional(config, os, srv);
    if (config && !focusToken(config)) problemas.unshift('Token da Focus NFe não informado para o ambiente selecionado.');
    if (action === 'validar') return json({ success: problemas.length === 0, problemas, servico: srv });
    if (problemas.length) return json({ error: 'Dados incompletos para emissão', problemas }, 422);

    const { data: existente } = await admin.from('nota_fiscal_emitida').select('*')
      .eq('organization_id', orgId).eq('os_id', os_id).eq('tipo', 'nfse').in('status', ['processando', 'autorizado'])
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (existente) {
      return json({
        success: existente.status === 'autorizado', ja_executado: true,
        processando: existente.status === 'processando',
        error: existente.status === 'processando' ? 'Já existe uma NFS-e em processamento para esta OS. Aguarde e confira o resultado.' : undefined,
        nf: existente, nf_id: existente.id,
      }, existente.status === 'processando' ? 409 : 200);
    }

    // Claim antes da DPS: quem perde a corrida não queima número.
    let claim: ClaimOperacao;
    try {
      claim = await iniciarOperacaoIdempotente(admin, {
        organizationId: orgId, userId, operacao: 'emitir_nfse_os',
        chave: chave_idempotencia || '', conteudo: { os_id, servico: srv },
      });
    } catch (e) {
      if (e instanceof ErroOperacaoIdempotente && e.jaExecutado) {
        return json({ ...(e.resultado || {}), ja_executado: true, processando: !!e.processando, error: e.processando ? e.message : undefined }, e.processando ? 409 : 200);
      }
      throw e;
    }
    const referencia = `livreos-nfse-${claim.hashConteudo.slice(0, 32)}`;
    const cli = os.clientes;
    const valorIss = Number((srv.valor_servicos * srv.aliquota / 100).toFixed(2));

    let nf: any = null;
    if (claim.retomada && claim.recursoIdAnterior) {
      const { data: anterior } = await admin.from('nota_fiscal_emitida').select('*')
        .eq('id', claim.recursoIdAnterior).eq('organization_id', orgId).maybeSingle();
      if (anterior && anterior.status !== 'rejeitado') {
        const consulta = await focusRequest(config, 'GET', `/v2/nfsen/${encodeURIComponent(anterior.referencia)}`);
        if (consulta.status !== 404) {
          const atualizada = await applyResult(admin, config, anterior, consulta.data);
          if (atualizada.status === 'rejeitado') {
            await falharOperacaoIdempotente(admin, claim, 'nfse_rejeitada');
            return json({ error: atualizada.motivo_rejeicao || 'NFS-e rejeitada pelo Emissor Nacional', nf: atualizada }, 422);
          }
          const resultado = { success: true, nf: atualizada, nf_id: atualizada.id };
          await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', atualizada.id, resultado);
          return json({ ...resultado, ja_executado: true, processando: atualizada.status === 'processando' });
        }
        nf = anterior;
      }
    }
    if (!nf) {
      // Reaproveita a DPS já reservada numa tentativa interrompida.
      let numeroDps = Number((claim.resultadoAnterior as any)?.numero_dps);
      let serieDps = Number((claim.resultadoAnterior as any)?.serie_dps || config?.nfse_serie_dps || 1);
      if (!Number.isFinite(numeroDps) || numeroDps < 1) {
        const { data: reservaData, error: reservaErr } = await admin.rpc('reservar_numero_dps', { _org: orgId });
        const reserva = Array.isArray(reservaData) ? reservaData[0] : reservaData;
        numeroDps = Number(reserva?.numero_dps);
        if (reservaErr || !Number.isFinite(numeroDps) || numeroDps < 1) {
          await falharOperacaoIdempotente(admin, claim, 'falha_reservar_dps');
          console.error('[emitir-nfse-os] Falha ao reservar número da DPS', { organization_id: orgId, erro: reservaErr?.message });
          return json({ error: 'Não foi possível reservar o número da DPS.' }, 500);
        }
        serieDps = Number(reserva?.serie_dps || config?.nfse_serie_dps || 1);
        await registrarRecursoOperacaoIdempotente(admin, claim, 'nota_fiscal', null, { numero_dps: numeroDps, serie_dps: serieDps, referencia });
      }
      const payload = buildPayloadNacional(config, os, srv, serieDps, numeroDps);
      const { data: nova, error: nfErr } = await admin.from('nota_fiscal_emitida').insert({
        organization_id: orgId, tipo: 'nfse', nfse_padrao: 'nacional', ambiente: config.ambiente, referencia,
        cliente_id: os.cliente_id, cliente_nome: cli.nome, cliente_cpf_cnpj: cli.cpf_cnpj, cliente_email: cli.email,
        valor_total: srv.valor_servicos, valor_impostos: valorIss, valor_liquido: srv.valor_servicos - (srv.iss_retido ? valorIss : 0),
        status: 'processando', os_id, provider: 'focusnfe', provider_id: referencia, payload_envio: payload, emitida_por: userId,
      }).select().single();
      if (nfErr) {
        if (nfErr.code === '23505') {
          const { data: ativa } = await admin.from('nota_fiscal_emitida').select('*')
            .eq('organization_id', orgId).eq('os_id', os_id).eq('tipo', 'nfse').in('status', ['processando', 'autorizado'])
            .order('created_at', { ascending: false }).limit(1).maybeSingle();
          if (ativa) {
            const resultado = { success: ativa.status === 'autorizado', nf: ativa, nf_id: ativa.id };
            await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', ativa.id, resultado);
            return json({ ...resultado, ja_executado: true, processando: ativa.status === 'processando', error: ativa.status === 'processando' ? 'Já existe uma NFS-e em processamento para esta OS. Aguarde e confira o resultado.' : undefined }, ativa.status === 'processando' ? 409 : 200);
          }
        }
        throw nfErr;
      }
      nf = nova;
      await registrarRecursoOperacaoIdempotente(admin, claim, 'nota_fiscal', nf.id, { nf_id: nf.id, referencia, numero_dps: numeroDps, serie_dps: serieDps });
      const { error: itensErr } = await admin.from('nota_fiscal_itens').insert({ nf_id: nf.id, descricao: srv.discriminacao.slice(0, 500), quantidade: 1, valor_unitario: srv.valor_servicos, valor_total: srv.valor_servicos });
      if (itensErr) {
        await admin.from('nota_fiscal_emitida').delete().eq('id', nf.id).eq('status', 'processando');
        await falharOperacaoIdempotente(admin, claim, 'falha_registrar_itens_nfse');
        throw new Error('Não foi possível registrar o serviço da nota. Tente novamente.');
      }
    }
    const payload = nf.payload_envio;

    const envio = await focusRequest(config, 'POST', `/v2/nfsen?ref=${encodeURIComponent(nf.referencia)}`, payload);
    if (!envio.ok) {
      if (envio.status >= 400 && envio.status < 500 && envio.status !== 429) {
        const motivo = focusErrorMessage(envio.data);
        await admin.from('nota_fiscal_emitida').update({ status: 'rejeitado', motivo_rejeicao: motivo, payload_retorno: envio.data }).eq('id', nf.id);
        await admin.from('nota_fiscal_eventos').insert({ nf_id: nf.id, tipo_evento: 'rejeicao', descricao: motivo, dados_evento: envio.data });
        await falharOperacaoIdempotente(admin, claim, 'focus_recusou_nfse');
        return json({ error: motivo, nf_id: nf.id }, 422);
      }
      return json({ error: 'Não foi possível confirmar o envio à Focus. A nota ficou em processamento; confira o resultado antes de repetir.', nf, nf_id: nf.id, processando: true }, 503);
    }

    let atual = nf;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const c = await focusRequest(config, 'GET', `/v2/nfsen/${encodeURIComponent(nf.referencia)}`);
      atual = await applyResult(admin, config, atual, c.data);
      if (atual.status !== 'processando') break;
    }
    if (atual.status === 'rejeitado') {
      await falharOperacaoIdempotente(admin, claim, 'nfse_rejeitada');
      return json({ error: atual.motivo_rejeicao || 'NFS-e rejeitada pelo Emissor Nacional', nf: atual }, 422);
    }
    const resultado = { success: true, nf: atual, nf_id: atual.id };
    await concluirOperacaoIdempotente(admin, claim, 'nota_fiscal', atual.id, resultado);
    return json(resultado);
  } catch (e: any) {
    console.error('[emitir-nfse-os] erro inesperado', e);
    const status = e instanceof ErroOperacaoIdempotente ? e.status : 500;
    return json({ error: mensagemErroOperacao(e, 'Não foi possível emitir a NFS-e. Confira a situação da nota antes de repetir.') }, status);
  }
});

async function applyResult(admin: any, config: any, nf: any, data: any) {
  const status = mapStatus(data?.status);
  const patch: Record<string, unknown> = { status, payload_retorno: data };
  if (status === 'autorizado') {
    Object.assign(patch, {
      numero: data.numero ? String(data.numero) : nf.numero,
      chave_acesso: data.codigo_verificacao || nf.chave_acesso,
      xml_url: absoluteUrl(config, data.caminho_xml_nota_fiscal),
      pdf_url: data.url_danfse || data.url || absoluteUrl(config, data.caminho_pdf_nota_fiscal),
      emitida_em: new Date().toISOString(), motivo_rejeicao: null,
    });
  } else if (status === 'rejeitado') patch.motivo_rejeicao = focusErrorMessage(data);
  const { data: updated } = await admin.from('nota_fiscal_emitida').update(patch).eq('id', nf.id).select().single();
  if (status !== nf.status && status !== 'processando') {
    await admin.from('nota_fiscal_eventos').insert({
      nf_id: nf.id, tipo_evento: status === 'autorizado' ? 'autorizacao' : status,
      descricao: status === 'autorizado' ? 'NFS-e autorizada pelo Emissor Nacional' : (patch.motivo_rejeicao as string), dados_evento: data,
    });
    if (status === 'autorizado' && nf.os_id) {
      await admin.from('ordens_servico').update({ nfe_emitida: true, nfse_numero: patch.numero }).eq('id', nf.os_id);
    }
  }
  return updated || { ...nf, ...patch };
}
