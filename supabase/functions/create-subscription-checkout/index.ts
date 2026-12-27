import { createClient } from 'npm:@supabase/supabase-js@2';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** Mesma convenção de `public-checkout`: chaves sandbox do Asaas começam com `$aact_hmlg`. */
function configAsaas(): { chave: string; base: string; ambiente: string } | null {
  const chave = (Deno.env.get('PLATFORM_ASAAS_API_KEY') || Deno.env.get('ASAAS_API_KEY') || '').trim();
  if (!chave) return null;
  const ambiente = chave.startsWith('$aact_hmlg') ? 'sandbox' : 'producao';
  const base = ambiente === 'sandbox' ? 'https://api-sandbox.asaas.com/v3' : 'https://api.asaas.com/v3';
  return { chave, base, ambiente };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );
    const token = authHeader.replace('Bearer ', '');
    const { data: claims } = await supabase.auth.getClaims(token);
    if (!claims?.claims) return json({ error: 'Unauthorized' }, 401);
    const userId = claims.claims.sub as string;

    const { plan_slug, cycle } = await req.json();
    if (!['bronze', 'prata', 'ouro'].includes(plan_slug)) return json({ error: 'Plano inválido' }, 400);
    if (!['mensal', 'semestral', 'anual'].includes(cycle)) return json({ error: 'Ciclo inválido' }, 400);

    // Admin client para escrita e leitura sem RLS issues
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const asaas = configAsaas();
    if (!asaas) return json({ error: 'Asaas não configurado' }, 500);

    const { data: profile } = await admin.from('profiles').select('organization_id, email, nome').eq('id', userId).maybeSingle();
    if (!profile?.organization_id) return json({ error: 'Sem organização' }, 400);

    const { data: adminRole } = await admin.from('user_roles').select('role')
      .eq('user_id', userId).eq('role', 'admin').maybeSingle();
    if (!adminRole) return json({ error: 'Apenas administradores podem alterar a assinatura' }, 403);

    const { data: plan } = await admin.from('subscription_plans').select('*').eq('slug', plan_slug).maybeSingle();
    if (!plan) return json({ error: 'Plano não encontrado' }, 404);
    if (!plan.active) return json({ error: 'Este plano está temporariamente indisponível.' }, 409);

    const months = cycle === 'mensal' ? 1 : cycle === 'semestral' ? 6 : 12;
    const discount = cycle === 'mensal' ? 0 : cycle === 'semestral' ? 0.10 : 0.20;
    const valor = Number((plan.monthly_price * months * (1 - discount)).toFixed(2));

    const vencimento = new Date();
    vencimento.setDate(vencimento.getDate() + 3);
    const vencISO = vencimento.toISOString().slice(0, 10);
    const competencia = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    // 1) Criar invoice local
    const { data: invoice, error: invErr } = await admin
      .from('tenant_invoices')
      .insert({
        organization_id: profile.organization_id,
        valor,
        vencimento: vencISO,
        competencia,
        status: 'pendente',
        billing_cycle: cycle,
        asaas_environment: asaas.ambiente,
      })
      .select()
      .single();
    if (invErr) throw invErr;

    // 2) Asaas — buscar ou criar customer
    let customerId: string | null = null;
    const custSearch = await fetch(`${asaas.base}/customers?email=${encodeURIComponent(profile.email)}`, {
      headers: { 'access_token': asaas.chave },
    }).then(r => r.json()).catch(() => null);
    if (custSearch?.data?.[0]?.id) {
      customerId = custSearch.data[0].id;
    } else {
      const newCust = await fetch(`${asaas.base}/customers`, {
        method: 'POST',
        headers: { 'access_token': asaas.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: profile.nome || profile.email, email: profile.email }),
      }).then(r => r.json()).catch(() => null);
      customerId = newCust?.id ?? null;
    }

    if (!customerId) {
      const detalhe = 'Não foi possível cadastrar o cliente no Asaas';
      await admin.from('tenant_invoices').update({ failure_reason: detalhe }).eq('id', invoice.id);
      console.error('[create-subscription-checkout] falha ao criar cliente Asaas', custSearch?.errors?.[0]?.description);
      return json({ error: 'Não foi possível gerar a cobrança. Tente novamente.' }, 502);
    }

    // Vincula o cliente Asaas à empresa (quando ainda não houver vínculo)
    await admin.from('organizations').update({
      asaas_customer_id: customerId,
      asaas_customer_synced_at: new Date().toISOString(),
      asaas_customer_error: null,
    }).eq('id', profile.organization_id).is('asaas_customer_id', null);

    // 3) Criar charge
    const charge = await fetch(`${asaas.base}/payments`, {
      method: 'POST',
      headers: { 'access_token': asaas.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: customerId,
        billingType: 'UNDEFINED',
        value: valor,
        dueDate: vencISO,
        description: `Assinatura ${plan.name} - ${cycle}`,
        externalReference: invoice.id,
      }),
    }).then(r => r.json()).catch(() => null);

    if (charge?.errors || !charge?.id) {
      const detalhe = charge?.errors?.[0]?.description || 'Falha ao criar a cobrança no Asaas';
      await admin.from('tenant_invoices').update({ failure_reason: detalhe }).eq('id', invoice.id);
      console.error('[create-subscription-checkout] falha ao criar cobrança Asaas', detalhe);
      return json({ error: detalhe }, 400);
    }

    // Buscar PIX QR
    let pixQr: any = {};
    try {
      pixQr = await fetch(`${asaas.base}/payments/${charge.id}/pixQrCode`, {
        headers: { 'access_token': asaas.chave },
      }).then(r => r.json());
    } catch (_) { /* PIX é opcional: a cobrança já existe */ }

    await admin.from('tenant_invoices').update({
      asaas_charge_id: charge.id,
      payment_url: charge.invoiceUrl,
      bank_slip_url: charge.bankSlipUrl ?? null,
      barcode: charge.identificationField ?? null,
      failure_reason: null,
    }).eq('id', invoice.id);

    // Atualizar ciclo escolhido na org
    await admin.from('organizations').update({
      billing_cycle: cycle,
      cycle_discount: discount,
    }).eq('id', profile.organization_id);

    return json({
      invoice_id: invoice.id,
      charge_id: charge.id,
      invoice_url: charge.invoiceUrl,
      bank_slip_url: charge.bankSlipUrl,
      barcode: charge.identificationField,
      pix_payload: pixQr.payload,
      pix_qr_image: pixQr.encodedImage,
    });
  } catch (e: any) {
    console.error('[create-subscription-checkout] erro inesperado', e);
    return json({ error: e?.message || 'Erro interno' }, 500);
  }
});

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });
}
