import { createClient } from 'npm:@supabase/supabase-js@2';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { loadPlatformAsaasConfig } from '../_shared/platform-asaas.ts';
import { ensurePlatformCustomer } from '../_shared/asaas-customer.ts';
import { cancelarFaturasEmAberto } from '../_shared/platform-invoices.ts';
import {
  cancelPlatformSubscription,
  createPlatformSubscription,
  findSubscriptionPayment,
  normalizeBillingType,
} from '../_shared/asaas-subscription.ts';
import { amountForCycle, competenciaOf, ymd } from '../_shared/subscription-cycle.ts';
import { podeReaproveitarFaturaAssinatura } from '../_shared/checkout-idempotency.ts';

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

    const { plan_slug, cycle, billing_type } = await req.json();
    if (!['mei', 'bronze', 'prata', 'ouro'].includes(plan_slug)) return json({ error: 'Plano inválido' }, 400);
    if (!VALID_CYCLES.includes(cycle)) return json({ error: 'Ciclo inválido' }, 400);

    // 'credit_card' → assinatura no cartão (Asaas cobra os próximos ciclos automaticamente)
    // 'pix_boleto' (ou vazio) → assinatura UNDEFINED (o cliente escolhe PIX ou boleto na página do Asaas)
    const billingType = normalizeBillingType(billing_type);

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

    // Idempotência: retry/duplo clique com o mesmo plano/ciclo devolve a
    // cobrança em aberto já gerada, sem criar outra assinatura.
    const { data: faturasAbertas, error: abertasError } = await admin
      .from('tenant_invoices')
      .select('id, status, plan_slug, billing_cycle, asaas_charge_id, asaas_subscription_id, payment_url, bank_slip_url, barcode')
      .eq('organization_id', profile.organization_id)
      .eq('competencia', competencia)
      .in('status', ['pendente', 'vencido'])
      .order('created_at', { ascending: false });
    if (abertasError) throw abertasError;
    const existente = (faturasAbertas || []).find((f) =>
      podeReaproveitarFaturaAssinatura(f, plan_slug, cycle));
    if (existente) {
      let pixExistente: { payload?: string; encodedImage?: string } = {};
      if (billingType !== 'CREDIT_CARD') {
        pixExistente = await fetch(`${asaas.base}/payments/${existente.asaas_charge_id}/pixQrCode`, {
          headers: { 'access_token': asaas.chave },
        }).then((r) => r.json()).catch(() => ({}));
      }
      return json({
        invoice_id: existente.id,
        charge_id: existente.asaas_charge_id,
        subscription_id: existente.asaas_subscription_id,
        billing_type: billingType,
        invoice_url: existente.payment_url,
        bank_slip_url: existente.bank_slip_url,
        barcode: existente.barcode,
        pix_payload: pixExistente?.payload ?? null,
        pix_qr_image: pixExistente?.encodedImage ?? null,
        idempotent: true,
      });
    }

    // 2) Cancela cobranças avulsas em aberto da mesma competência (evita duas faturas e bloqueio indevido depois)
    await cancelarFaturasEmAberto(admin, asaas, profile.organization_id, competencia, {
      motivo: 'Substituída por nova assinatura do plano.',
    });

    const { data: orgAtual } = await admin
      .from('organizations')
      .select('asaas_subscription_id')
      .eq('id', profile.organization_id)
      .maybeSingle();
    const assinaturaAnterior = orgAtual?.asaas_subscription_id ? String(orgAtual.asaas_subscription_id) : null;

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

    // 4) Cria a ASSINATURA recorrente no Asaas — ela gera a primeira cobrança e as dos próximos ciclos
    const assinatura = await createPlatformSubscription(asaas, {
      customer: customer.id,
      billingType: billingType,
      cycle,
      value: valor,
      nextDueDate: vencISO,
      description: `Assinatura ${plan.name} - ${cycle}`,
      externalReference: invoice.id,
    });

    if (!assinatura.id) {
      const detalhe = assinatura.error || 'Falha ao criar a assinatura no Asaas';
      await admin.from('tenant_invoices').update({ status: 'cancelado', failure_reason: detalhe }).eq('id', invoice.id);
      console.error('[create-subscription-checkout] falha ao criar assinatura Asaas', detalhe);
      return json({ error: detalhe }, 400);
    }

    // 5) Primeira cobrança da assinatura (PIX/boleto ou página do cartão)
    const charge = await findSubscriptionPayment(asaas, assinatura.id);
    if (!charge?.id) {
      // Sem a primeira cobrança a fatura não teria link: remove a assinatura para não deixar cobrança órfã.
      await cancelPlatformSubscription(asaas, assinatura.id);
      const detalhe = 'Não foi possível obter a primeira cobrança da assinatura. Tente novamente.';
      await admin.from('tenant_invoices').update({ status: 'cancelado', failure_reason: detalhe }).eq('id', invoice.id);
      console.error('[create-subscription-checkout] primeira cobrança não encontrada para', assinatura.id);
      return json({ error: detalhe }, 502);
    }

    // 6) Substitui a assinatura anterior da empresa (se houver) — evita cobrança em dobro
    if (assinaturaAnterior && assinaturaAnterior !== assinatura.id) {
      const rem = await cancelPlatformSubscription(asaas, assinaturaAnterior);
      if (!rem.ok) {
        // Duas assinaturas ativas cobrariam em dobro: desfaz a nova e falha.
        const desfaz = await cancelPlatformSubscription(asaas, assinatura.id);
        const detalhe = desfaz.ok
          ? 'Não foi possível substituir a assinatura anterior. Tente novamente em instantes.'
          : `Assinaturas duplicadas no Asaas (${assinaturaAnterior} e ${assinatura.id}); suporte precisa remover uma.`;
        console.error('[create-subscription-checkout] assinatura anterior não removida', assinaturaAnterior, rem.status, detalhe);
        await admin.from('tenant_invoices')
          .update({ status: 'cancelado', failure_reason: detalhe }).eq('id', invoice.id);
        return json({ error: 'Não foi possível gerar a cobrança sem duplicar a assinatura. Fale com o suporte.' }, 502);
      } else {
        await admin.from('organizations').update({
          asaas_subscription_id: null,
          asaas_subscription_status: null,
        }).eq('id', profile.organization_id).eq('asaas_subscription_id', assinaturaAnterior);
      }
    }

    // Guarda a forma de pagamento escolhida para a recriação em caso de reativação.
    await admin.from('organizations')
      .update({ asaas_subscription_billing_type: billingType })
      .eq('id', profile.organization_id);

    // PIX QR só faz sentido quando a cobrança aceita PIX (assinatura no cartão não tem PIX).
    let pixQr: any = {};
    if (billingType !== 'CREDIT_CARD') {
      try {
        pixQr = await fetch(`${asaas.base}/payments/${charge.id}/pixQrCode`, {
          headers: { 'access_token': asaas.chave },
        }).then(r => r.json());
      } catch (_) { /* PIX é opcional: a cobrança já existe */ }
    }

    const { error: updateInvoiceError } = await admin.from('tenant_invoices').update({
      asaas_charge_id: charge.id,
      asaas_subscription_id: assinatura.id,
      payment_url: charge.invoiceUrl,
      bank_slip_url: charge.bankSlipUrl ?? null,
      barcode: charge.identificationField ?? null,
      failure_reason: null,
    }).eq('id', invoice.id);
    if (updateInvoiceError) {
      // Sem vínculo local, retry criaria outra assinatura: desfaz e falha.
      await cancelPlatformSubscription(asaas, assinatura.id);
      await admin.from('tenant_invoices')
        .update({ status: 'cancelado', failure_reason: 'Falha ao vincular a cobrança à fatura.' })
        .eq('id', invoice.id);
      throw updateInvoiceError;
    }

    return json({
      invoice_id: invoice.id,
      charge_id: charge.id,
      subscription_id: assinatura.id,
      billing_type: billingType,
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
