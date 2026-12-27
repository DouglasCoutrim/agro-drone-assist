import { createClient } from 'npm:@supabase/supabase-js@2';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { loadPlatformAsaasConfig } from '../_shared/platform-asaas.ts';
import { ensurePlatformCustomer } from '../_shared/asaas-customer.ts';
import { cancelarFaturasEmAberto } from '../_shared/platform-invoices.ts';
import { amountForCycle, competenciaOf, ymd } from '../_shared/subscription-cycle.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const VALID_CYCLES = ['mensal', 'semestral', 'anual'];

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
    if (!VALID_CYCLES.includes(cycle)) return json({ error: 'Ciclo inválido' }, 400);

    // Admin client para escrita e leitura sem RLS issues
    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    const asaas = await loadPlatformAsaasConfig(admin);
    if (!asaas) {
      console.error('[create-subscription-checkout] credencial Asaas da plataforma ausente');
      return json({ error: 'Pagamento indisponível no momento. Fale com o suporte.' }, 503);
    }

    const { data: profile } = await admin.from('profiles').select('organization_id, email, nome').eq('id', userId).maybeSingle();
    if (!profile?.organization_id) return json({ error: 'Sem organização' }, 400);

    const { data: adminRole } = await admin.from('user_roles').select('role')
      .eq('user_id', userId).eq('role', 'admin').maybeSingle();
    if (!adminRole) return json({ error: 'Apenas administradores podem alterar a assinatura' }, 403);

    const { data: plan } = await admin.from('subscription_plans').select('*').eq('slug', plan_slug).maybeSingle();
    if (!plan) return json({ error: 'Plano não encontrado' }, 404);
    if (!plan.active) return json({ error: 'Este plano está temporariamente indisponível.' }, 409);

    const valor = amountForCycle(plan.monthly_price, cycle);

    const hoje = new Date();
    const vencimento = new Date(hoje.getTime());
    vencimento.setDate(vencimento.getDate() + 3);
    const vencISO = ymd(vencimento);
    const competencia = competenciaOf(hoje);

    // 1) Cliente da empresa no Asaas (reaproveita vínculo, CPF/CNPJ ou e-mail; cria com o cadastro completo)
    const customer = await ensurePlatformCustomer(admin, asaas, profile.organization_id);
    if (!customer.id) {
      console.error('[create-subscription-checkout] falha ao resolver cliente Asaas', customer.error);
      return json({ error: customer.error || 'Não foi possível gerar a cobrança. Tente novamente.' }, 502);
    }

    // 2) Cancela cobranças em aberto da mesma competência (evita duas faturas e bloqueio indevido depois)
    await cancelarFaturasEmAberto(admin, asaas, profile.organization_id, competencia, {
      motivo: 'Substituída por nova cobrança do plano.',
    });

    // 3) Cria a fatura local já com o plano comprado (o webhook ativa plano e ciclo ao confirmar o pagamento)
    const { data: invoice, error: invErr } = await admin
      .from('tenant_invoices')
      .insert({
        organization_id: profile.organization_id,
        valor,
        vencimento: vencISO,
        competencia,
        status: 'pendente',
        billing_cycle: cycle,
        plan_slug,
        asaas_environment: asaas.ambiente,
      })
      .select()
      .single();
    if (invErr) throw invErr;

    // 4) Cria a cobrança no Asaas
    const charge = await fetch(`${asaas.base}/payments`, {
      method: 'POST',
      headers: { 'access_token': asaas.chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: customer.id,
        billingType: 'UNDEFINED',
        value: valor,
        dueDate: vencISO,
        description: `Assinatura ${plan.name} - ${cycle}`,
        externalReference: invoice.id,
      }),
    }).then(r => r.json()).catch(() => null);

    if (charge?.errors || !charge?.id) {
      const detalhe = charge?.errors?.[0]?.description || 'Falha ao criar a cobrança no Asaas';
      // Sem cobrança no Asaas a fatura não pode ficar pendente (não teria link e bloquearia o cliente depois).
      await admin.from('tenant_invoices').update({ status: 'cancelado', failure_reason: detalhe }).eq('id', invoice.id);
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
