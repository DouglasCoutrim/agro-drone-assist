// Registro manual de NFS-e emitida pelo usuário no Portal Nacional
// (Plano MEI, fluxo assistido). O LivreOS não emite esta nota: grava o
// número/chave declarados com status próprio `registrada_manual`, fora da
// franquia do módulo fiscal e fora do cancelamento via Focus.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from '../_shared/cors.ts';
import { verificarGatePlano } from '../_shared/plan-gate.ts';
import { verificarAcessoUsuario } from '../_shared/user-access.ts';
import { z } from 'npm:zod@3';

const Body = z.object({
  os_id: z.string().uuid(),
  numero: z.string().max(20).optional(),
  chave_acesso: z.string().max(80).optional(),
});

const STATUS_FECHADOS = new Set(['pronto_retirada', 'concluida', 'entregue', 'finalizada']);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function normalizarChave(chave: string): string {
  return chave.replace(/[\s.-]/g, '').replace(/^NFS/i, '').toUpperCase();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Não autenticado' }, 401);
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: claims } = await userClient.auth.getClaims(authHeader.replace('Bearer ', ''));
    const userId = claims?.claims?.sub as string | undefined;
    if (!userId) return json({ error: 'Não autenticado' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: profile } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    const orgId = profile?.organization_id;
    if (!orgId) return json({ error: 'Usuário sem empresa vinculada' }, 400);

    const acesso = await verificarAcessoUsuario(admin, userId, orgId, {
      allowedRoles: ['admin', 'tecnico'],
      href: '/ordens-servico',
    });
    if (!acesso.allowed) return json({ error: acesso.message }, 403);
    const gate = await verificarGatePlano(admin, orgId, 'nfse_assistida');
    if (!gate.allowed) return json({ error: gate.message }, 403);

    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: 'Requisição inválida' }, 400);
    const numero = (parsed.data.numero ?? '').trim();
    const chave = normalizarChave(parsed.data.chave_acesso ?? '');
    if (!numero && !chave) {
      return json({ error: 'Informe o número ou a chave da NFS-e emitida no Portal Nacional.' }, 422);
    }
    if (numero && (!/^\d+$/.test(numero) || numero.length > 13)) {
      return json({ error: 'Confira o número da NFS-e: use só os dígitos do número da nota.' }, 422);
    }
    if (chave && chave.length !== 50) {
      return json({ error: 'Confira a chave da NFS-e: a chave nacional completa tem 50 posições.' }, 422);
    }
    if (numero && chave) {
      const numeroNaChave = chave.slice(23, 36).replace(/^0+/, '') || '0';
      if (numeroNaChave !== (numero.replace(/^0+/, '') || '0')) {
        return json({ error: 'O número informado não bate com o número dentro da chave.' }, 422);
      }
    }

    const { data: os } = await admin
      .from('ordens_servico')
      .select('*, itens_os(*), clientes!ordens_servico_cliente_id_fkey(*)')
      .eq('id', parsed.data.os_id)
      .eq('organization_id', orgId)
      .maybeSingle();
    if (!os) return json({ error: 'Ordem de serviço não encontrada' }, 404);
    if (!STATUS_FECHADOS.has(String(os.status))) {
      return json({ error: 'Só é possível registrar a NFS-e de uma OS concluída.' }, 422);
    }

    const referencia = `manual-nfse-${os.id}`;
    const { data: existente } = await admin
      .from('nota_fiscal_emitida')
      .select('id, status, provider, referencia')
      .eq('os_id', os.id)
      .eq('tipo', 'nfse')
      .in('status', ['processando', 'autorizado', 'registrada_manual'])
      .maybeSingle();
    if (existente && existente.referencia !== referencia) {
      return json({ error: 'Esta OS já possui NFS-e emitida ou em processamento.' }, 409);
    }
    if (chave) {
      const { data: chaveEmOutra } = await admin
        .from('nota_fiscal_emitida')
        .select('id')
        .eq('organization_id', orgId)
        .eq('chave_acesso', chave)
        .neq('referencia', referencia)
        .maybeSingle();
      if (chaveEmOutra) {
        return json({ error: 'Esta chave já está registrada em outra nota da empresa.' }, 409);
      }
    }

    const servicos = (os.itens_os || []).filter((i: any) => i.tipo === 'servico');
    const valorServicos = servicos.reduce((s: number, i: any) => s + Number(i.valor_total || 0), 0);
    const valor = Number((valorServicos || Number(os.valor_final || os.valor_orcamento || 0)).toFixed(2));
    const cli = os.clientes ?? {};
    const discriminacao = (
      servicos.map((i: any) => `${i.descricao} (${i.quantidade}x)`).join('; ') ||
      os.solucao ||
      `Serviços da OS ${os.numero}`
    ).slice(0, 500);

    const registro = {
      organization_id: orgId,
      tipo: 'nfse',
      nfse_padrao: 'nacional',
      ambiente: 'producao',
      referencia,
      cliente_id: os.cliente_id,
      cliente_nome: cli.nome ?? null,
      cliente_cpf_cnpj: cli.cpf_cnpj ?? null,
      cliente_email: cli.email ?? null,
      numero: numero || null,
      chave_acesso: chave || null,
      valor_total: valor,
      valor_impostos: 0,
      valor_liquido: valor,
      status: 'registrada_manual',
      os_id: os.id,
      provider: 'portal_nacional_manual',
      provider_id: referencia,
      payload_envio: null,
      payload_retorno: null,
      emitida_por: userId,
      emitida_em: new Date().toISOString(),
    };

    let nf: any;
    if (existente) {
      const { data, error } = await admin
        .from('nota_fiscal_emitida')
        .update(registro)
        .eq('id', existente.id)
        .select()
        .single();
      if (error) throw error;
      nf = data;
    } else {
      const { data, error } = await admin
        .from('nota_fiscal_emitida')
        .insert(registro)
        .select()
        .single();
      if (error) throw error;
      nf = data;
      await admin.from('nota_fiscal_itens').insert({
        nf_id: nf.id,
        descricao: discriminacao,
        quantidade: 1,
        valor_unitario: valor,
        valor_total: valor,
      });
    }
    await admin.from('nota_fiscal_eventos').insert({
      nf_id: nf.id,
      tipo_evento: existente ? 'correcao_manual' : 'registro_manual',
      descricao: 'NFS-e emitida pelo usuário no Portal Nacional e registrada no LivreOS',
      dados_evento: { numero: numero || null, chave_final: chave ? chave.slice(-4) : null },
    });
    await admin
      .from('ordens_servico')
      .update({ nfe_emitida: true, nfse_numero: numero || null, nfse_chave: chave || null })
      .eq('id', os.id)
      .eq('organization_id', orgId);

    return json({ success: true, nf });
  } catch (e: any) {
    console.error('[registrar-nfse-manual] erro inesperado', e);
    return json({ error: 'Não foi possível registrar a nota nesta OS. Tente novamente.' }, 500);
  }
});
