import { createClient } from 'npm:@supabase/supabase-js@2';
import { validateChargeReferences } from '../_shared/payment-order-scope.ts';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { verificarGatePlano } from '../_shared/plan-gate.ts';
import { verificarAcessoUsuario } from '../_shared/user-access.ts';
import {
  ErroOperacaoIdempotente, concluirOperacaoIdempotente, falharOperacaoIdempotente,
  iniciarOperacaoIdempotente, mensagemErroOperacao, referenciaExternaIdempotente,
  registrarRecursoOperacaoIdempotente, type ClaimOperacao,
} from '../_shared/idempotencia-operacao.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const corsHeadersRestricted = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Sessão expirada. Entre novamente.' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace('Bearer ', '');
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) return json({ error: 'Sessão expirada. Entre novamente.' }, 401);
    const userId = claims.claims.sub as string;

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // A3: Role check - apenas admin/técnico podem gerar cobrança.
    // O claim "role" do JWT é o role do Postgres (sempre "authenticated"),
    // não o papel de app (admin/tecnico/consulta) — que só existe na tabela
    // user_roles. Checar contra o JWT sempre bloqueava todo mundo.
    const { data: roleRows } = await admin
      .from('user_roles').select('role').eq('user_id', userId).in('role', ['admin', 'tecnico']);
    if (!roleRows?.length) {
      return json({ error: 'Você não tem permissão para gerar cobrança.' }, 403);
    }

    const { cliente_id, valor, descricao, ordem_servico_id, orcamento_id, chave_idempotencia } = await req.json();
    if (!valor || valor <= 0) return json({ error: 'Valor inválido' }, 400);

    const { data: profile } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    if (!profile?.organization_id) return json({ error: 'Sem organização' }, 400);

    if (!await validateChargeReferences(admin, profile.organization_id, { ordem_servico_id, orcamento_id })) {
      return json({ error: 'OS ou orçamento não pertence à sua organização' }, 400);
    }

    const acesso = await verificarAcessoUsuario(admin, userId, profile.organization_id, { allowedRoles: ['admin', 'tecnico'], href: '/cobrancas' });
    if (!acesso.allowed) return json({ error: acesso.message }, 403);

    // Gate de plano no servidor (mesma regra do front): cobranças a partir do
    // Profissional; VIP/cortesia ativa e grandfathering nunca são barrados.
    const gate = await verificarGatePlano(admin, profile.organization_id, 'cobrancas_asaas');
    if (!gate.allowed) {
      return json({ error: gate.message }, 403);
    }

    // A3: Validar que o cliente_id pertence à organização do usuário
    if (cliente_id) {
      const { data: cliente } = await admin.from('clientes').select('organization_id').eq('id', cliente_id).maybeSingle();
      if (!cliente || cliente.organization_id !== profile.organization_id) {
        return json({ error: 'Cliente não pertence à sua organização' }, 400);
      }
    }

    const { data: cfg } = await admin
      .from('empresa_config')
      .select('gateway_clientes, gateway_clientes_credentials')
      .eq('organization_id', profile.organization_id)
      .maybeSingle();

    if (!cfg || !cfg.gateway_clientes || cfg.gateway_clientes === 'none') {
      return json({ error: 'Gateway não configurado. Vá em Configurações → Recebimento.' }, 400);
    }

    // Asaas/Mercado Pago ficam na tabela admin-only; PIX manual continua em empresa_config.
    let gatewayCreds = (cfg.gateway_clientes_credentials as any) || {};
    if (cfg.gateway_clientes === 'asaas' || cfg.gateway_clientes === 'mercadopago') {
      const { data: credRow } = await admin
        .from('empresa_gateway_credenciais')
        .select('chave_json')
        .eq('organization_id', profile.organization_id)
        .eq('gateway_tipo', cfg.gateway_clientes)
        .maybeSingle();
      const stored = credRow?.chave_json as any;
      if (stored && typeof stored === 'object' && Object.keys(stored).length > 0) gatewayCreds = stored;
    }

    const conteudo = {
      cliente_id: cliente_id || null,
      valor: Number(valor),
      descricao: descricao || 'Pagamento',
      ordem_servico_id: ordem_servico_id || null,
      orcamento_id: orcamento_id || null,
      gateway: cfg.gateway_clientes,
    };
    let claim: ClaimOperacao;
    try {
      claim = await iniciarOperacaoIdempotente(admin, {
        organizationId: profile.organization_id,
        userId,
        operacao: 'criar_cobranca_cliente',
        chave: chave_idempotencia,
        conteudo,
      });
    } catch (e) {
      if (e instanceof ErroOperacaoIdempotente && e.jaExecutado) {
        return json({ ...(e.resultado || {}), ja_executado: true, processando: !!e.processando, error: e.processando ? e.message : undefined }, e.processando ? 409 : 200);
      }
      throw e;
    }
    const referencia = referenciaExternaIdempotente(
      'cobranca-cliente', claim.hashConteudo, ordem_servico_id || orcamento_id || null,
    );

    // PIX Manual: não faz chamadas externas
    if (cfg.gateway_clientes === 'pix_manual') {
      const c = gatewayCreds;
      if (!c.pix_key_value) {
        await falharOperacaoIdempotente(admin, claim, 'pix_nao_configurado');
        return json({ error: 'Chave PIX não configurada. Confira em Configurações → Recebimento.' }, 400);
      }
      const resultado = {
        pix_manual: true,
        pix_key_type: c.pix_key_type,
        pix_key_value: c.pix_key_value,
        pix_receiver_name: c.pix_receiver_name,
        valor,
        descricao: descricao || 'Pagamento',
      };
      await concluirOperacaoIdempotente(admin, claim, 'cobranca_pix_manual', referencia, resultado);
      return json(resultado);
    }

    let cliente: any = null;
    if (cliente_id) {
      const { data } = await admin.from('clientes').select('*').eq('id', cliente_id).maybeSingle();
      cliente = data;
    }

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + 3);
    const dueISO = dueDate.toISOString().slice(0, 10);

    if (cfg.gateway_clientes === 'asaas') {
      const credsAsaas = gatewayCreds;
      const apiKey = credsAsaas.api_key;
      const asaasBase = credsAsaas.asaas_environment === 'sandbox'
        ? 'https://api-sandbox.asaas.com/v3'
        : 'https://api.asaas.com/v3';
      if (!apiKey) {
        await falharOperacaoIdempotente(admin, claim, 'asaas_nao_configurado');
        return json({ error: 'Cobrança Asaas não configurada. Confira em Configurações → Recebimento.' }, 400);
      }

      let custId: string | null = null;
      if (cliente?.email) {
        const found = await fetch(`${asaasBase}/customers?email=${encodeURIComponent(cliente.email)}`, {
          headers: { 'access_token': apiKey },
        }).then(r => r.json());
        custId = found?.data?.[0]?.id || null;
      }
      if (!custId) {
        const cust = await fetch(`${asaasBase}/customers`, {
          method: 'POST',
          headers: { 'access_token': apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: cliente?.nome || 'Cliente',
            email: cliente?.email,
            mobilePhone: cliente?.telefone,
            cpfCnpj: cliente?.cpf_cnpj,
          }),
        }).then(r => r.json());
        custId = cust.id;
      }

      let charge: any = null;
      if (claim.retomada) {
        const busca = await fetch(`${asaasBase}/payments?externalReference=${encodeURIComponent(referencia)}&limit=1`, {
          headers: { 'access_token': apiKey },
        });
        const encontrada = await busca.json().catch(() => ({}));
        charge = encontrada?.data?.[0] || null;
      }
      if (!charge) {
        const resposta = await fetch(`${asaasBase}/payments`, {
          method: 'POST',
          headers: { 'access_token': apiKey, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customer: custId,
            billingType: 'UNDEFINED',
            value: valor,
            dueDate: dueISO,
            description: descricao || 'Pagamento',
            externalReference: referencia,
          }),
        });
        charge = await resposta.json().catch(() => ({}));
        if (!resposta.ok || charge.errors || !charge.id) {
          if (resposta.status >= 400 && resposta.status < 500 && resposta.status !== 429) {
            await falharOperacaoIdempotente(admin, claim, 'asaas_recusou_cobranca');
            return json({ error: 'O Asaas recusou esta cobrança. Confira os dados do cliente e o valor.' }, 400);
          }
          return json({ error: 'Não foi possível confirmar a cobrança no Asaas. Aguarde e tente novamente; a mesma tentativa não será duplicada.', processando: true }, 503);
        }
      }

      let pix: any = {};
      try {
        pix = await fetch(`${asaasBase}/payments/${charge.id}/pixQrCode`, {
          headers: { 'access_token': apiKey },
        }).then(r => r.json());
      } catch (_) { /* QR Code Pix é opcional: segue só com o link de pagamento */ }

      const resultado = {
        id: charge.id,
        payment_url: charge.invoiceUrl,
        bank_slip_url: charge.bankSlipUrl,
        pix_payload: pix.payload,
        pix_qr_image: pix.encodedImage,
      };
      await registrarRecursoOperacaoIdempotente(admin, claim, 'cobranca_asaas', charge.id, resultado);
      await concluirOperacaoIdempotente(admin, claim, 'cobranca_asaas', charge.id, resultado);
      return json(resultado);
    }

    if (cfg.gateway_clientes === 'mercadopago') {
      const accessToken = gatewayCreds?.token;
      if (!accessToken) {
        await falharOperacaoIdempotente(admin, claim, 'mercadopago_nao_configurado');
        return json({ error: 'Mercado Pago não configurado. Confira em Configurações → Recebimento.' }, 400);
      }

      let pref: any = null;
      if (claim.retomada) {
        const busca = await fetch(`https://api.mercadopago.com/checkout/preferences/search?external_reference=${encodeURIComponent(referencia)}`, {
          headers: { 'Authorization': `Bearer ${accessToken}` },
        });
        const encontrada = await busca.json().catch(() => ({}));
        pref = encontrada?.elements?.[0] || encontrada?.results?.[0] || null;
      }
      if (!pref) {
        const resposta = await fetch('https://api.mercadopago.com/checkout/preferences', {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: [{ title: descricao || 'Pagamento', quantity: 1, unit_price: Number(valor), currency_id: 'BRL' }],
            payer: cliente?.email ? { email: cliente.email } : undefined,
            external_reference: referencia,
          }),
        });
        pref = await resposta.json().catch(() => ({}));
        if (!resposta.ok || pref.error || !pref.id) {
          if (resposta.status >= 400 && resposta.status < 500 && resposta.status !== 429) {
            await falharOperacaoIdempotente(admin, claim, 'mercadopago_recusou_cobranca');
            return json({ error: 'O Mercado Pago recusou esta cobrança. Confira os dados e tente novamente.' }, 400);
          }
          return json({ error: 'Não foi possível confirmar a cobrança no Mercado Pago. Aguarde e tente novamente; a mesma tentativa não será duplicada.', processando: true }, 503);
        }
      }
      const resultado = {
        id: pref.id,
        payment_url: pref.init_point,
        sandbox_url: pref.sandbox_init_point,
      };
      await registrarRecursoOperacaoIdempotente(admin, claim, 'cobranca_mercadopago', pref.id, resultado);
      await concluirOperacaoIdempotente(admin, claim, 'cobranca_mercadopago', pref.id, resultado);
      return json(resultado);
    }

    await falharOperacaoIdempotente(admin, claim, 'gateway_desconhecido');
    return json({ error: 'Forma de recebimento não reconhecida. Confira em Configurações → Recebimento.' }, 400);
  } catch (e: any) {
    console.error('[create-customer-charge] erro inesperado', e);
    const status = e instanceof ErroOperacaoIdempotente ? e.status : 500;
    return json({ error: mensagemErroOperacao(e, 'Não foi possível gerar a cobrança. Confira o resultado antes de repetir.') }, status);
  }
});

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' },
    status,
  });
}
