// Notas fiscais emitidas contra o CNPJ da empresa (Focus NFe – NF-e Recebidas / MDe)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { verificarGateFiscal } from '../_shared/plan-gate.ts';
import { verificarAcessoUsuario } from '../_shared/user-access.ts';
import { z } from 'npm:zod@3';
import { focusBaseUrl, focusErrorMessage, focusRequest, focusToken, onlyDigits, withFocusToken } from '../_shared/focus-nfe.ts';

const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('sincronizar') }),
  z.object({ action: z.literal('listar'), inicio: data, fim: data }),
  z.object({ action: z.literal('buscar_chave'), chave: z.string().regex(/^\d{44}$/) }),
  z.object({ action: z.literal('xml'), chave: z.string().regex(/^\d{44}$/), confirmar_ciencia: z.boolean().optional() }),
]);

const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

// Colunas reais de public.notas_recebidas: a tabela guarda a chave em `chave`,
// o emitente em `documento_emitente`, a situação em `situacao` e a manifestação
// em `manifestacao`. Não existem numero, serie, cnpj_emitente, situacao_sefaz,
// manifestacao_destinatario, tem_xml, importada nem xml_conteudo.
const CAMPOS = 'chave,nome_emitente,documento_emitente,data_emissao,valor_total,situacao,manifestacao,nfe_completa,nota_compra_id';

/** O número da NF-e são os 9 dígitos da chave nas posições 26 a 34 (nNF). */
const numeroDaChave = (chave?: string | null) => {
  const n = String(chave || '').slice(25, 34);
  return /^\d{9}$/.test(n) ? String(Number(n)) : null;
};

/** Formato consumido pela tela: colunas da tabela + numero/importada derivados. */
const paraTela = (n: any) =>
  n && { ...n, numero: numeroDaChave(n.chave), importada: n.nota_compra_id != null };

/** Linha da Focus pronta para gravar (a Focus entrega CNPJ e chave formatados). */
const paraLinha = (n: any, orgId: string) => {
  const chave = onlyDigits(n.chave_nfe);
  if (chave.length !== 44) return null;
  return {
    organization_id: orgId,
    chave,
    nome_emitente: n.nome_emitente || null,
    documento_emitente: onlyDigits(n.documento_emitente || n.cnpj_emitente || '').slice(0, 14) || null,
    valor_total: Number(n.valor_total) || 0,
    data_emissao: n.data_emissao || null,
    situacao: n.situacao || null,
    manifestacao: n.manifestacao_destinatario || null,
    nfe_completa: n.nfe_completa === true || n.nfe_completa === 'true',
    atualizado_em: new Date().toISOString(),
  };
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
    if (!roles?.length) return json({ error: 'Apenas administradores podem buscar notas recebidas.' }, 403);
    const { data: profile } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    const orgId = profile?.organization_id;
    if (!orgId) return json({ error: 'Usuário sem empresa vinculada' }, 400);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'Requisição inválida', detalhes: parsed.error.flatten().fieldErrors }, 400);

    if (parsed.data.action === 'sincronizar' || parsed.data.action === 'buscar_chave') {
      const acesso = await verificarAcessoUsuario(admin, userId, orgId, { allowedRoles: ['admin'], href: '/estoque/importar-xml' });
      if (!acesso.allowed) return json({ error: acesso.message }, 403);
      const gate = await verificarGateFiscal(admin, orgId, 'fiscal_recepcao');
      if (!gate.allowed) return json({ error: gate.message }, 403);
    }

    const { data: configRaw } = await admin.from('nfe_config').select('*').eq('organization_id', orgId).maybeSingle();
    const config = await withFocusToken(admin, configRaw);
    if (!config) return json({ error: 'Configure a NF-e (Fiscal → Configuração NF-e) antes de buscar notas.' }, 400);
    const cnpj = onlyDigits(config.cnpj);
    if (cnpj.length !== 14) return json({ error: 'CNPJ da empresa inválido na configuração fiscal.' }, 400);
    const token = focusToken(config);
    if (!token) return json({ error: 'Token da Focus NFe não configurado.' }, 400);

    // Sincronização incremental a partir da última versão gravada
    const sincronizar = async (): Promise<{ error?: string; novas: number }> => {
      const { data: sinc } = await admin.from('sincronizacao_nfe_recebidas').select('ultima_versao').eq('organization_id', orgId).maybeSingle();
      let versao = Number(sinc?.ultima_versao) || 0;
      const { count: notasSalvas } = await admin.from('notas_recebidas').select('id', { count: 'exact', head: true }).eq('organization_id', orgId);
      // Se uma execução antiga avançou o cursor sem persistir as notas, refaz a carga inicial.
      if (!notasSalvas) versao = 0;
      let novas = 0;
      for (let page = 0; page < 20; page++) {
        const query = new URLSearchParams({ cnpj });
        if (versao > 0) query.set('versao', String(versao));
        const r = await focusRequest(config, 'GET', `/v2/nfes_recebidas?${query.toString()}`);
        if (!r.ok) {
          await admin.from('sincronizacao_nfe_recebidas').upsert({ organization_id: orgId, ultima_versao: versao, ultima_consulta: new Date().toISOString(), status: 'erro', updated_at: new Date().toISOString() }, { onConflict: 'organization_id' });
          return { error: focusErrorMessage(r.data), novas };
        }
        const lista = Array.isArray(r.data) ? r.data : [];
        if (!lista.length) break;
        const rows = lista.map((n: any) => paraLinha(n, orgId)).filter(Boolean);
        if (rows.length) {
          const { error } = await admin.from('notas_recebidas').upsert(rows, { onConflict: 'organization_id,chave' });
          if (error) return { error: error.message, novas };
          novas += rows.length;
        }
        const maior = Math.max(r.headers.maxVersion, ...lista.map((n: any) => Number(n.versao) || 0));
        if (maior <= versao) break;
        versao = maior;
        if (lista.length < 100) break;
      }
      await admin.from('sincronizacao_nfe_recebidas').upsert({ organization_id: orgId, ultima_versao: versao, ultima_consulta: new Date().toISOString(), status: 'sucesso', updated_at: new Date().toISOString() }, { onConflict: 'organization_id' });
      return { novas };
    };

    if (parsed.data.action === 'listar') {
      // A listagem sempre atualiza o cursor antes de ler o banco local.
      const res = await sincronizar();
      if (res.error) return json({ error: res.error }, 400);
      const { inicio, fim } = parsed.data;
      const { data: linhas, error } = await admin.from('notas_recebidas')
        .select(CAMPOS)
        .eq('organization_id', orgId).gte('data_emissao', inicio).lt('data_emissao', `${fim}T23:59:59.999`)
        .order('data_emissao', { ascending: false }).limit(500);
      if (error) return json({ error: error.message }, 400);
      const { data: sinc } = await admin.from('sincronizacao_nfe_recebidas').select('ultima_consulta').eq('organization_id', orgId).maybeSingle();
      return json({ notas: (linhas || []).map(paraTela), novas: res.novas, ultima_sincronizacao: sinc?.ultima_consulta ?? null });
    }

    if (parsed.data.action === 'sincronizar') {
      const res = await sincronizar();
      if (res.error) return json({ error: res.error }, 400);
      return json({ atualizadas: res.novas });
    }

    // Busca por chave: usa o registro salvo ou consulta a Focus e grava a nota recebida
    if (parsed.data.action === 'buscar_chave') {
      const chaveBusca = parsed.data.chave;
      const { data: salva } = await admin.from('notas_recebidas').select(CAMPOS).eq('organization_id', orgId).eq('chave', chaveBusca).maybeSingle();
      if (salva) return json({ nota: paraTela(salva) });
      const r = await focusRequest(config, 'GET', `/v2/nfes_recebidas/${chaveBusca}.json`);
      if (r.status === 404) {
        // A Focus só conhece a nota depois de receber da SEFAZ: sincroniza e procura de novo
        const res = await sincronizar();
        const { data: aposSinc } = await admin.from('notas_recebidas').select(CAMPOS).eq('organization_id', orgId).eq('chave', chaveBusca).maybeSingle();
        if (aposSinc) return json({ nota: paraTela(aposSinc) });
        const homolog = String(config.ambiente || '').toLowerCase().startsWith('homolog') || String(config.ambiente) === '2';
        const motivo = homolog
          ? 'A configuração NF-e está em ambiente de homologação; notas reais só aparecem em produção.'
          : 'A SEFAZ ainda não repassou esta nota à Focus NFe (pode levar algumas horas após a emissão). Confira também se o recebimento de NF-e está ativado para o seu CNPJ no painel da Focus.';
        return json({ error: `Nota não encontrada. ${motivo}${res.error ? ` (Sincronização: ${res.error})` : ''}` }, 404);
      }
      if (!r.ok) return json({ error: focusErrorMessage(r.data) }, 400);
      const n: any = r.data || {};
      const dest = onlyDigits(n.documento_destinatario || n.cnpj_destinatario || '');
      if (dest && dest !== cnpj) return json({ error: 'Esta nota não foi emitida para o CNPJ da sua empresa.' }, 403);
      const row = paraLinha({ ...n, chave_nfe: chaveBusca }, orgId);
      if (!row) return json({ error: 'A Focus devolveu uma chave de acesso inválida para esta nota.' }, 400);
      const { data: gravada, error } = await admin.from('notas_recebidas').upsert(row, { onConflict: 'organization_id,chave' }).select(CAMPOS).single();
      if (error) return json({ error: error.message }, 400);
      return json({ nota: paraTela(gravada) });
    }

    // Baixar XML: só registra ciência se o usuário confirmar
    const { chave, confirmar_ciencia } = parsed.data;
    const { data: registro } = await admin.from('notas_recebidas').select('id').eq('organization_id', orgId).eq('chave', chave).maybeSingle();
    if (!registro) return json({ error: 'Esta nota não consta entre as NF-e recebidas pela sua empresa. Sincronize com a SEFAZ.' }, 403);

    const fetchXml = () => fetch(`${focusBaseUrl(config.ambiente)}/v2/nfes_recebidas/${chave}.xml`, { headers: { Authorization: `Basic ${btoa(`${token}:`)}` } });
    let res = await fetchXml();
    let xml = res.ok ? await res.text() : '';
    if (!xml.includes('<det')) {
      if (!confirmar_ciencia) return json({ precisa_ciencia: true, error: 'A SEFAZ exige registrar Ciência da Operação para liberar o XML completo.' });
      const m = await focusRequest(config, 'POST', `/v2/nfes_recebidas/${chave}/manifesto`, { tipo: 'ciencia' });
      if (!m.ok && m.status !== 422) return json({ error: `Não foi possível registrar a ciência: ${focusErrorMessage(m.data)}` }, 400);
      await admin.from('notas_recebidas').update({ manifestacao: 'ciencia', atualizado_em: new Date().toISOString() }).eq('id', registro.id);
      res = await fetchXml();
      xml = res.ok ? await res.text() : '';
      if (!xml.includes('<det')) return json({ pendente: true, error: 'Ciência registrada. A SEFAZ ainda está liberando o XML completo; tente novamente em alguns minutos.' });
    }
    await admin.from('notas_recebidas').update({ nfe_completa: true, atualizado_em: new Date().toISOString() }).eq('id', registro.id);
    return json({ xml });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
