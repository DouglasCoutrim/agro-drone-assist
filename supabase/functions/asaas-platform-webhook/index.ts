// Webhook do Asaas Master — recebe confirmação de pagamento das mensalidades dos tenants
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { loadPlatformAsaasConfig, loadPlatformAsaasWebhookSecret } from '../_shared/platform-asaas.ts';
import { cancelarFaturasEmAberto } from '../_shared/platform-invoices.ts';
import { addCycleMonths, competenciaOf, cycleDiscount, normalizeCycle, ymd } from '../_shared/subscription-cycle.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://iynljexyjhbkfxsurddn.supabase.co',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PLANOS_PUBLICOS = ['bronze', 'prata', 'ouro'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const webhookSecret = await loadPlatformAsaasWebhookSecret(admin);
  if (!webhookSecret) {
    console.error('[asaas-platform-webhook] segredo de autenticação do webhook não configurado');
    return new Response(JSON.stringify({ error: 'Webhook não configurado' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 503,
    });
  }

  const provided = (req.headers.get('x-webhook-secret') || req.headers.get('asaas-access-token') || '').trim();
  if (provided !== webhookSecret.secret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 401,
    });
  }

  try {
    const payload = await req.json();
    const event = payload?.event;
    const payment = payload?.payment;
    if (!payment) return new Response('no payment', { headers: corsHeaders });

    const webhookEventId = String(payload?.id || `${event}:${payment.id}:${payment.status || ''}`);
    const { data: registeredEvent, error: eventError } = await admin.from('payment_webhook_events').insert({
      event_id: webhookEventId,
      event_type: event || 'unknown',
      asaas_payment_id: payment.id || null,
      payload_hash: webhookEventId,
      status: 'processing',
    }).select('id').maybeSingle();
    let eventRowId: string | null = registeredEvent?.id ?? null;
    if (eventError?.code === '23505') {
      // Evento repetido: só é ignorado se já foi processado. Retentativas de um evento que
      // falhou/ficou preso em "processing" são reprocessadas (a fatura já paga é tratada abaixo).
      const { data: existing } = await admin
        .from('payment_webhook_events')
        .select('id, status')
        .eq('event_id', webhookEventId)
        .maybeSingle();
      if (!existing || existing.status === 'processed') {
        return new Response(JSON.stringify({ ok: true, idempotent: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      eventRowId = existing.id;
      await admin.from('payment_webhook_events').update({ status: 'processing', error_message: null }).eq('id', existing.id);
    }
    if (eventError && eventError.code !== '23505') throw eventError;

    const asaas = await loadPlatformAsaasConfig(admin);

    // Localiza a fatura da plataforma: pela cobrança Asaas, pelo id da fatura (create-subscription-checkout),
    // por `tenant:<org>:<competencia>` (link público / rotina mensal) ou pela assinatura recorrente.
    const { data: invoiceRows } = await admin
      .from('tenant_invoices')
      .select('*')
      .eq('asaas_charge_id', payment.id)
      .limit(1);
    let invoice = invoiceRows?.[0] ?? null;

    const externalReference = typeof payment.externalReference === 'string' ? payment.externalReference.trim() : '';
    if (!invoice && UUID_RE.test(externalReference)) {
      const { data } = await admin.from('tenant_invoices').select('*').eq('id', externalReference).maybeSingle();
      invoice = data;
    }
    if (!invoice && externalReference.startsWith('tenant:')) {
      const [, orgId, competencia] = externalReference.split(':');
      if (orgId && competencia) {
        const { data } = await admin
          .from('tenant_invoices')
          .select('*')
          .eq('organization_id', orgId)
          .eq('competencia', competencia)
          .order('created_at', { ascending: false })
          .limit(1);
        invoice = data?.[0] ?? null;
      }
    }

    // Cobranças geradas pela assinatura recorrente vêm com `payment.subscription`.
    const subscriptionId = typeof payment.subscription === 'string' && payment.subscription.trim()
      ? payment.subscription.trim()
      : null;
    const dueDateYmd = typeof payment.dueDate === 'string' ? payment.dueDate.slice(0, 10) : '';
    const competenciaDoPagamento = /^\d{4}-\d{2}/.test(dueDateYmd)
      ? dueDateYmd.slice(0, 7)
      : competenciaOf(new Date());

    let subscriptionOrg: any = null;
    if (subscriptionId) {
      const { data: orgSub } = await admin
        .from('organizations')
        .select('id, plan, billing_cycle, name, status, cancel_at_period_end')
        .eq('asaas_subscription_id', subscriptionId)
        .maybeSingle();
      subscriptionOrg = orgSub ?? null;

      if (!invoice && subscriptionOrg?.id) {
        const { data: existentes } = await admin
          .from('tenant_invoices')
          .select('*')
          .eq('organization_id', subscriptionOrg.id)
          .eq('competencia', competenciaDoPagamento)
          .order('created_at', { ascending: false })
          .limit(1);
        invoice = existentes?.[0] ?? null;
      }
      if (!invoice) {
        const { data: porAssinatura } = await admin
          .from('tenant_invoices')
          .select('*')
          .eq('asaas_subscription_id', subscriptionId)
          .eq('competencia', competenciaDoPagamento)
          .order('created_at', { ascending: false })
          .limit(1);
        invoice = porAssinatura?.[0] ?? null;
      }

      // Renovação gerada pelo Asaas antes de existir fatura local: cria a fatura da competência.
      // Empresas canceladas (ou com cancelamento agendado) não geram mais faturas locais.
      if (!invoice && subscriptionOrg?.id && subscriptionOrg.status !== 'canceled' && !subscriptionOrg.cancel_at_period_end) {
        const planSlugSub = PLANOS_PUBLICOS.includes(String(subscriptionOrg.plan)) ? String(subscriptionOrg.plan) : null;
        const { data: criada } = await admin.from('tenant_invoices').insert({
          organization_id: subscriptionOrg.id,
          competencia: competenciaDoPagamento,
          valor: Number(payment.value) || 0,
          vencimento: dueDateYmd || new Date().toISOString().slice(0, 10),
          status: 'pendente',
          billing_cycle: normalizeCycle(subscriptionOrg.billing_cycle),
          plan_slug: planSlugSub,
          asaas_environment: asaas?.ambiente ?? null,
          asaas_charge_id: payment.id,
          asaas_subscription_id: subscriptionId,
          payment_url: payment.invoiceUrl ?? null,
          bank_slip_url: payment.bankSlipUrl ?? null,
          barcode: payment.identificationField ?? null,
        }).select('*').maybeSingle();
        invoice = criada ?? null;
      }
    }

    if (!invoice) {
      // Eventos que só informam criação/vencimento de cobrança não precisam de fatura local.
      if (event === 'PAYMENT_CREATED' || event === 'PAYMENT_UPDATED' || event === 'PAYMENT_OVERDUE') {
        await admin.from('payment_webhook_events').update({ status: 'processed', processed_at: new Date().toISOString() }).eq('id', eventRowId);
        return new Response(JSON.stringify({ ok: true, ignored: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      await admin.from('payment_webhook_events').update({ status: 'failed', error_message: 'invoice not found' }).eq('id', eventRowId);
      return new Response('invoice not found', { headers: corsHeaders });
    }

    if (event === 'PAYMENT_CONFIRMED' || event === 'PAYMENT_RECEIVED') {
      if (invoice.status === 'pago') {
        await admin.from('payment_webhook_events').update({ status: 'processed', processed_at: new Date().toISOString() }).eq('id', eventRowId);
        return new Response(JSON.stringify({ ok: true, idempotent: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      // Sessão de checkout ligada à fatura (link público/cadastro ou create-subscription-checkout).
      const { data: sessaoRows } = await admin
        .from('checkout_sessions')
        .select('id, plan_slug, billing_cycle, status')
        .eq('invoice_id', invoice.id)
        .limit(1);
      let sessao = sessaoRows?.[0] ?? null;
      if (!sessao && invoice.checkout_session_id) {
        const { data } = await admin
          .from('checkout_sessions')
          .select('id, plan_slug, billing_cycle, status')
          .eq('id', invoice.checkout_session_id)
          .maybeSingle();
        sessao = data;
      }

      const { data: organization } = await admin
        .from('organizations')
        .select('plan, billing_cycle, next_due_date')
        .eq('id', invoice.organization_id)
        .maybeSingle();

      // Plano e ciclo comprados: a fatura manda; depois a sessão; depois o que a empresa já tem.
      const planSlug = String(invoice.plan_slug || sessao?.plan_slug || organization?.plan || '').toLowerCase();
      const cycle = normalizeCycle(sessao?.billing_cycle || invoice.billing_cycle || organization?.billing_cycle);
      const pagoEm = new Date().toISOString();

      await admin.from('tenant_invoices').update({
        status: 'pago',
        pago_em: pagoEm,
        asaas_charge_id: payment.id,
        asaas_subscription_id: subscriptionId || invoice.asaas_subscription_id || null,
        last_webhook_event: webhookEventId,
      }).eq('id', invoice.id);

      if (sessao) {
        await admin.from('checkout_sessions').update({
          status: 'paid',
          completed_at: pagoEm,
          asaas_charge_id: payment.id,
          last_error: null,
        }).eq('id', sessao.id);
      }
      if (invoice.checkout_session_id && invoice.checkout_session_id !== sessao?.id) {
        await admin.from('checkout_sessions').update({
          status: 'paid',
          completed_at: pagoEm,
          asaas_charge_id: payment.id,
          last_error: null,
        }).eq('id', invoice.checkout_session_id);
      }

      // Ativa a assinatura: libera o acesso, aplica o plano/ciclo comprados e avança o vencimento.
      // Em renovação antecipada (período atual ainda vigente) o próximo vencimento parte dele.
      const hojeYmd = ymd(new Date());
      const baseNext = organization?.next_due_date && String(organization.next_due_date).slice(0, 10) > hojeYmd
        ? new Date(`${String(organization.next_due_date).slice(0, 10)}T12:00:00Z`)
        : new Date();
      const orgUpdate: Record<string, unknown> = {
        status: 'active',
        subscription_status: 'active',
        blocked_at: null,
        blocked_reason: null,
        cancel_at_period_end: false,
        canceled_at: null,
        billing_cycle: cycle,
        cycle_discount: cycleDiscount(cycle),
        next_due_date: addCycleMonths(baseNext, cycle),
      };
      if (subscriptionId) {
        orgUpdate.asaas_subscription_id = subscriptionId;
        orgUpdate.asaas_subscription_status = 'ACTIVE';
      }

      if (PLANOS_PUBLICOS.includes(planSlug)) {
        const { data: plano } = await admin
          .from('subscription_plans')
          .select('id, monthly_price, max_users, max_os_per_month')
          .eq('slug', planSlug)
          .maybeSingle();
        orgUpdate.plan = planSlug;
        if (plano) {
          orgUpdate.plan_id = plano.id;
          orgUpdate.monthly_fee = plano.monthly_price;
          orgUpdate.max_users = plano.max_users;
          orgUpdate.max_os_per_month = plano.max_os_per_month;
        }
      }

      await admin.from('organizations').update(orgUpdate).eq('id', invoice.organization_id);

      // Se sobrou outra fatura em aberto da mesma competência (ex.: cobrança anterior),
      // cancela no Asaas e localmente para não bloquear o cliente que acabou de pagar.
      await cancelarFaturasEmAberto(admin, asaas, invoice.organization_id, invoice.competencia, {
        exceptId: invoice.id,
        motivo: 'Substituída pela fatura paga da mesma competência.',
      });
    } else if (event === 'PAYMENT_CREATED' || event === 'PAYMENT_UPDATED') {
      // Cobrança criada/atualizada no Asaas (primeira do checkout ou renovação da assinatura):
      // mantém os links e o vínculo da fatura em dia. Não muda status nem ativa plano.
      if (invoice.status !== 'pago' && invoice.status !== 'cancelado') {
        await admin.from('tenant_invoices').update({
          asaas_charge_id: payment.id,
          asaas_subscription_id: subscriptionId || invoice.asaas_subscription_id || null,
          payment_url: payment.invoiceUrl ?? invoice.payment_url ?? null,
          bank_slip_url: payment.bankSlipUrl ?? invoice.bank_slip_url ?? null,
          barcode: payment.identificationField ?? invoice.barcode ?? null,
          last_webhook_event: webhookEventId,
        }).eq('id', invoice.id);
      }
    } else if (event === 'PAYMENT_OVERDUE') {
      await admin.from('tenant_invoices').update({
        status: 'vencido',
        last_webhook_event: webhookEventId,
      }).eq('id', invoice.id);
    }

    await admin.from('payment_webhook_events').update({ status: 'processed', processed_at: new Date().toISOString() }).eq('id', eventRowId);

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    console.error('[asaas-platform-webhook] erro ao processar evento', e);
    return new Response(JSON.stringify({ ok: false, error: e?.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500,
    });
  }
});
