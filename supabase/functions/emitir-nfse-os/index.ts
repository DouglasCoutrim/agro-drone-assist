import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { z } from 'npm:zod@3';
import {
  absoluteUrl, focusErrorMessage, focusRequest, focusToken, mapStatus, onlyDigits,
  dataEmissaoBrasil, withFocusToken, rotaNfse, padraoNotaNfse,
} from '../_shared/focus-nfe.ts';

const Body = z.object({
  action: z.enum(['validar', 'emitir', 'consultar']).default('emitir'),
  os_id: z.string().uuid().optional(),
  nf_id: z.string().uuid().optional(),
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

/** Data de competência (AAAA-MM-DD) no fuso de Brasília. */
function dataHojeBrasil(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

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
    const { action, os_id, nf_id, servico: override } = parsed.data;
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

    const problemas = validar(config, os, srv);
    if (action === 'validar') return json({ success: problemas.length === 0, problemas, servico: srv });
    if (problemas.length) return json({ error: 'Dados incompletos para emissão', problemas }, 422);

    const { data: existente } = await admin.from('nota_fiscal_emitida').select('id,status')
      .eq('os_id', os_id).eq('tipo', 'nfse').in('status', ['processando', 'autorizado']).maybeSingle();
    if (existente) return json({ error: existente.status === 'autorizado' ? 'Esta OS já possui NFS-e autorizada' : 'Já existe uma NFS-e em processamento para esta OS', nf_id: existente.id }, 409);

    // A NFS-e Nacional exige série e número da DPS; a numeração é reservada no servidor.
    const { data: reservaData, error: reservaErr } = await admin.rpc('reservar_numero_dps', { _org: orgId });
    const reserva = Array.isArray(reservaData) ? reservaData[0] : reservaData;
    const numeroDps = Number(reserva?.numero_dps);
    if (reservaErr || !Number.isFinite(numeroDps) || numeroDps < 1) {
      console.error('[emitir-nfse-os] Falha ao reservar número da DPS', { organization_id: orgId, erro: reservaErr?.message });
      return json({ error: 'Não foi possível reservar o número da DPS.' }, 500);
    }
    const serieDps = Number(reserva?.serie_dps || config?.nfse_serie_dps || 1);

    const cli = os.clientes;
    const referencia = `${orgId.slice(0, 8)}-nfse-${os.numero}-${Date.now()}`;
    const payload = buildPayloadNacional(config, os, srv, serieDps, numeroDps);
    const valorIss = Number((srv.valor_servicos * srv.aliquota / 100).toFixed(2));

    const { data: nf, error: nfErr } = await admin.from('nota_fiscal_emitida').insert({
      organization_id: orgId, tipo: 'nfse', nfse_padrao: 'nacional', ambiente: config.ambiente, referencia,
      cliente_id: os.cliente_id, cliente_nome: cli.nome, cliente_cpf_cnpj: cli.cpf_cnpj, cliente_email: cli.email,
      valor_total: srv.valor_servicos, valor_impostos: valorIss, valor_liquido: srv.valor_servicos - (srv.iss_retido ? valorIss : 0),
      status: 'processando', os_id, provider: 'focusnfe', provider_id: referencia, payload_envio: payload, emitida_por: userId,
    }).select().single();
    if (nfErr) throw nfErr;
    await admin.from('nota_fiscal_itens').insert({ nf_id: nf.id, descricao: srv.discriminacao.slice(0, 500), quantidade: 1, valor_unitario: srv.valor_servicos, valor_total: srv.valor_servicos });

    const envio = await focusRequest(config, 'POST', `/v2/nfsen?ref=${encodeURIComponent(referencia)}`, payload);
    if (!envio.ok) {
      const motivo = focusErrorMessage(envio.data);
      await admin.from('nota_fiscal_emitida').update({ status: 'rejeitado', motivo_rejeicao: motivo, payload_retorno: envio.data }).eq('id', nf.id);
      await admin.from('nota_fiscal_eventos').insert({ nf_id: nf.id, tipo_evento: 'rejeicao', descricao: motivo, dados_evento: envio.data });
      return json({ error: motivo, nf_id: nf.id }, 422);
    }

    let atual = nf;
    for (let i = 0; i < 6; i++) {
      await new Promise((r) => setTimeout(r, 2500));
      const c = await focusRequest(config, 'GET', `/v2/nfsen/${encodeURIComponent(referencia)}`);
      atual = await applyResult(admin, config, atual, c.data);
      if (atual.status !== 'processando') break;
    }
    if (atual.status === 'rejeitado') return json({ error: atual.motivo_rejeicao || 'NFS-e rejeitada pelo Emissor Nacional', nf: atual }, 422);
    return json({ success: true, nf: atual });
  } catch (e: any) {
    console.error('[emitir-nfse-os] erro inesperado', e);
    return json({ error: e?.message || 'Erro interno' }, 500);
  }
});

/** Tradução do código local de tributação do ISSQN para a tabela da NFS-e Nacional (tribISSQN). */
function tributacaoIss(codigo: unknown): number {
  switch (String(codigo || '1')) {
    case '2': return 2; // Imunidade
    case '3': return 3; // Exportação de serviço
    case '4': return 4; // Não incidência
    default: return 1;  // Operação tributável
  }
}

function validar(config: any, os: any, srv: any): string[] {
  const p: string[] = [];
  if (!config) return ['Configure os dados fiscais da empresa em Fiscal → Configuração.'];
  if (!config.nfse_habilitado) p.push('A emissão de NFS-e está desativada nas configurações fiscais.');
  if (!focusToken(config)) p.push('Token da Focus NFe não informado para o ambiente selecionado.');
  if (onlyDigits(config.cnpj).length !== 14) p.push('CNPJ do prestador inválido.');
  if (onlyDigits(config.codigo_municipio).length !== 7) p.push('Código IBGE do município do prestador não informado.');
  const cTribNac = onlyDigits(srv.codigo_tributacao_nacional);
  if (cTribNac.length !== 6) p.push('Código de tributação nacional (cTribNac) deve ter 6 dígitos. Informe em Fiscal → Configuração.');
  const classTrib = onlyDigits(config.nfse_ibs_cbs_class_trib || '000001');
  if (classTrib.length !== 6) p.push('Classificação tributária IBS/CBS deve ter 6 dígitos.');
  const cst = onlyDigits(config.nfse_ibs_cbs_cst || '000');
  if (cst.length !== 3) p.push('CST IBS/CBS deve ter 3 dígitos.');
  const itemLista = onlyDigits(srv.item_lista_servico);
  const nbs = onlyDigits(config.nfse_codigo_nbs || '');
  if (itemLista === '0716' && nbs && nbs !== '119011000') {
    p.push('Correlação fiscal inválida: o item LC 116 07.16 exige o NBS agrícola 1.1901.10.00 (119011000).');
  }
  if (nbs === '119011000' && itemLista && itemLista !== '0716') {
    p.push('Correlação fiscal inválida: o NBS agrícola 1.1901.10.00 deve ser usado com o item LC 116 07.16.');
  }
  if (srv.valor_servicos <= 0) p.push('Valor dos serviços deve ser maior que zero.');
  const descricao = String(srv.discriminacao || '').trim();
  if (!descricao) p.push('Discriminação do serviço não informada.');
  else if (descricao.length > 1000) p.push('Discriminação do serviço deve ter até 1000 caracteres (limite da NFS-e Nacional).');
  const cli = os.clientes;
  if (!cli) { p.push('A OS precisa ter um cliente cadastrado.'); return p; }
  if (![11, 14].includes(onlyDigits(cli.cpf_cnpj).length)) p.push('CPF/CNPJ do tomador inválido.');
  if (!String(cli.nome || '').trim()) p.push('Tomador sem nome/razão social.');
  return p;
}

/**
 * Payload da NFS-e Nacional (DPS) conforme o contrato /v2/nfsen da Focus NFe.
 * Endereço do tomador, NBS e indicador de operação são opcionais no ambiente nacional;
 * a alíquota do ISS é calculada pelo município (não vai no payload).
 */
function buildPayloadNacional(config: any, os: any, srv: any, serieDps: number, numeroDps: number) {
  const cli = os.clientes;
  const doc = onlyDigits(cli.cpf_cnpj);
  const municipio = onlyDigits(config.codigo_municipio);
  const cnpj = onlyDigits(config.cnpj);
  const simples = config.regime_tributario === 1 || config.regime_tributario === 2;
  const opSimpNac = config.mei ? '2' : simples ? '3' : '1';
  const cTribMun = onlyDigits(srv.codigo_tributario_municipio);
  const nbs = onlyDigits(config.nfse_codigo_nbs || '');
  const indop = onlyDigits(config.nfse_codigo_indop || '');
  const cliMunicipio = onlyDigits(cli.codigo_municipio);
  const cliCep = onlyDigits(cli.cep);
  const cliTelefone = onlyDigits(cli.telefone);
  return {
    serie_dps: serieDps,
    numero_dps: numeroDps,
    data_emissao: dataEmissaoBrasil(),
    data_competencia: dataHojeBrasil(),
    emitente_dps: 1,
    codigo_municipio_emissora: Number(municipio),
    cnpj_prestador: cnpj,
    ...(onlyDigits(config.inscricao_municipal) ? { inscricao_municipal_prestador: onlyDigits(config.inscricao_municipal) } : {}),
    codigo_opcao_simples_nacional: opSimpNac,
    regime_especial_tributacao: String(config.nfse_regime_especial_tributacao ?? '0'),
    ...(doc.length === 14 ? { cnpj_tomador: doc } : { cpf_tomador: doc }),
    razao_social_tomador: cli.nome,
    ...(cli.email ? { email_tomador: cli.email } : {}),
    ...(cliTelefone ? { telefone_tomador: cliTelefone } : {}),
    ...(cli.endereco ? { logradouro_tomador: cli.endereco } : {}),
    ...(cli.numero ? { numero_tomador: String(cli.numero) } : {}),
    ...(cli.complemento ? { complemento_tomador: cli.complemento } : {}),
    ...(cli.bairro ? { bairro_tomador: cli.bairro } : {}),
    ...(cliMunicipio.length === 7 ? { codigo_municipio_tomador: cliMunicipio } : {}),
    ...(cliCep.length === 8 ? { cep_tomador: cliCep } : {}),
    codigo_municipio_prestacao: municipio,
    codigo_tributacao_nacional_iss: onlyDigits(srv.codigo_tributacao_nacional),
    ...(cTribMun.length === 3 ? { codigo_tributacao_municipal_iss: cTribMun } : {}),
    descricao_servico: String(srv.discriminacao).trim().slice(0, 1000),
    valor_servico: srv.valor_servicos,
    tributacao_iss: tributacaoIss(config.nfse_natureza_operacao),
    tipo_retencao_iss: srv.iss_retido ? 2 : 1,
    ...(nbs ? { codigo_nbs: nbs } : {}),
    ...(indop ? { codigo_indicador_operacao: indop } : {}),
    ibs_cbs_classificacao_tributaria: onlyDigits(config.nfse_ibs_cbs_class_trib || '000001'),
    ibs_cbs_situacao_tributaria: onlyDigits(config.nfse_ibs_cbs_cst || '000'),
    finalidade_emissao: 0,
    ...(config.informacoes_complementares ? { informacoes_complementares: String(config.informacoes_complementares).slice(0, 2000) } : {}),
  };
}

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
