// Webhook do Asaas Master — recebe confirmação de pagamento das mensalidades dos tenants.
//
// Garantias (ver _shared/platform-webhook-decision.ts):
//  - evento duplicado já processado é no-op; evento que falhou é
//    reprocessado na retentativa, com claim para entregas concorrentes;
//  - pagamento/estorno sem fatura localizada responde 503 (o Asaas
//    retenta) e fica registrado como failed — nunca some com 200;
//  - erro de banco em qualquer update responde 500, nunca sucesso;
//  - estorno/chargeback cancela a fatura e bloqueia a empresa se era ela
//    que sustentava o período;
//  - PAYMENT_OVERDUE atrasado não marca fatura paga nem bloqueia quem
//    já quitou a competência / está com período vigente.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { loadPlatformAsaasConfig, loadPlatformAsaasWebhookSecret } from '../_shared/platform-asaas.ts';
import { cancelarFaturasEmAberto } from '../_shared/platform-invoices.ts';
import { addCycleMonths, competenciaOf, cycleDiscount, monthlyPriceFromCycleAmount, normalizeCycle, ymd } from '../_shared/subscription-cycle.ts';
import {
  categoriaEventoWebhook,
  decisaoPagamentoJaRegistrado,
  deveBloquearPorEstorno,
  deveMarcarVencida,
  exigirLinhasAfetadas,
  exigirSemErro,
  pagamentoEstornado,
  respostaFaturaNaoLocalizada,
} from '../_shared/platform-webhook-decision.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://iynljexyjhbkfxsurddn.supabase.co',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const PLANOS_PUBLICOS = ['mei', 'bronze', 'prata', 'ouro'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAIM_EVENTO_MS = 5 * 60 * 1000;

function responder(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });
}

function novoClaimEvento(): string {
  return `claim:${new Date().toISOString()}:${crypto.randomUUID()}`;
}

function claimEventoVigente(errorMessage: unknown, createdAt: unknown): boolean {
  const texto = typeof errorMessage === 'string' ? errorMessage : '';
  const inicio = texto.startsWith('claim:') ? new Date(texto.slice(6, texto.lastIndexOf(':'))).getTime() : 0;
  const referencia = inicio || (createdAt ? new Date(String(createdAt)).getTime() : 0);
  return Boolean(referencia) && Date.now() - referencia < CLAIM_EVENTO_MS;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const webhookSecret = await loadPlatformAsaasWebhookSecret(admin);
  if (!webhookSecret) {
    console.error('[asaas-platform-webhook] segredo de autenticação do webhook não configurado');
    return responder({ error: 'Webhook não configurado' }, 503);
  }

  const provided = (req.headers.get('x-webhook-secret') || req.headers.get('asaas-access-token') || '').trim();
  if (provided !== webhookSecret.secret) {
    return responder({ error: 'Unauthorized' }, 401);
  }

  let eventRowId: string | null = null;
  let claimEvento: string | null = null;

  const marcarProcessado = async () => {
    if (!eventRowId) return;
    exigirLinhasAfetadas(
      await admin.from('payment_webhook_events')
        .update({ status: 'processed', processed_at: new Date().toISOString(), error_message: null })
        .eq('id', eventRowId)
        .eq('error_message', claimEvento)
        .select('id'),
      'marcar evento do webhook como processado',
    );
  };

  try {
    const payload = await req.json();
    const event = payload?.event;
    const payment = payload?.payment;
    if (!payment) return new Response('no payment', { headers: corsHeaders });

    const webhookEventId = String(payload?.id || `${event}:${payment.id}:${payment.status || ''}`);
    claimEvento = novoClaimEvento();
    const { data: registeredEvent, error: eventError } = await admin.from('payment_webhook_events').insert({
      event_id: webhookEventId,
      event_type: event || 'unknown',
      asaas_payment_id: payment.id || null,
      payload_hash: webhookEventId,
      status: 'processing',
      error_message: claimEvento,
    }).select('id').maybeSingle();
    eventRowId = registeredEvent?.id ?? null;

    if (eventError?.code === '23505') {
      // Evento repetido: processado é no-op; em processamento por outra
      // entrega, pede retentativa; falhado ou preso, assume com claim.
      const existente = exigirSemErro(
        await admin.from('payment_webhook_events')
          .select('id, status, error_message, created_at')
          .eq('event_id', webhookEventId)
          .maybeSingle(),
        'consultar evento repetido do webhook',
      ).data;
      if (!existente || existente.status === 'processed') {
        return responder({ ok: true, idempotent: true });
      }
      if (existente.status === 'processing' && claimEventoVigente(existente.error_message, existente.created_at)) {
        return responder({ ok: false, error: 'Evento em processamento' }, 503);
      }
      let claimQuery = admin.from('payment_webhook_events')
        .update({ status: 'processing', error_message: claimEvento })
        .eq('id', existente.id)
        .eq('status', existente.status);
      claimQuery = existente.error_message
        ? claimQuery.eq('error_message', existente.error_message)
        : claimQuery.is('error_message', null);
      const assumido = exigirSemErro(await claimQuery.select('id').maybeSingle(), 'assumir evento do webhook');
      if (!assumido.data?.id) {
        return responder({ ok: false, error: 'Evento em processamento' }, 503);
      }
      eventRowId = existente.id;
    } else if (eventError) {
      throw eventError;
    }

    const asaas = await loadPlatformAsaasConfig(admin);
    const categoria = categoriaEventoWebhook(event);

    // Localiza a fatura da plataforma: pela cobrança Asaas, pelo id da fatura (create-subscription-checkout),
    // por `tenant:<org>:<competencia>` (link público / rotina mensal) ou pela assinatura recorrente.
    let invoice = exigirSemErro(
      await admin.from('tenant_invoices').select('*').eq('asaas_charge_id', payment.id).limit(1),
      'localizar fatura pela cobrança',
    ).data?.[0] ?? null;

    const externalReference = typeof payment.externalReference === 'string' ? payment.externalReference.trim() : '';
    if (!invoice && UUID_RE.test(externalReference)) {
      invoice = exigirSemErro(
        await admin.from('tenant_invoices').select('*').eq('id', externalReference).maybeSingle(),
        'localizar fatura pela referência',
      ).data;
    }
    if (!invoice && externalReference.startsWith('tenant:')) {
      const [, orgId, competencia] = externalReference.split(':');
      if (orgId && competencia) {
        invoice = exigirSemErro(
          await admin.from('tenant_invoices').select('*')
            .eq('organization_id', orgId)
            .eq('competencia', competencia)
            .order('created_at', { ascending: false })
            .limit(1),
          'localizar fatura pela competência',
        ).data?.[0] ?? null;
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
      subscriptionOrg = exigirSemErro(
        await admin.from('organizations')
          .select('id, plan, billing_cycle, name, status, cancel_at_period_end')
          .eq('asaas_subscription_id', subscriptionId)
          .maybeSingle(),
        'localizar empresa pela assinatura',
      ).data ?? null;

      if (!invoice && subscriptionOrg?.id) {
        invoice = exigirSemErro(
          await admin.from('tenant_invoices').select('*')
            .eq('organization_id', subscriptionOrg.id)
            .eq('competencia', competenciaDoPagamento)
            .order('created_at', { ascending: false })
            .limit(1),
          'localizar fatura da renovação',
        ).data?.[0] ?? null;
      }
      if (!invoice) {
        invoice = exigirSemErro(
          await admin.from('tenant_invoices').select('*')
            .eq('asaas_subscription_id', subscriptionId)
            .eq('competencia', competenciaDoPagamento)
            .order('created_at', { ascending: false })
            .limit(1),
          'localizar fatura pela assinatura',
        ).data?.[0] ?? null;
      }

      // Renovação gerada pelo Asaas antes de existir fatura local: cria a fatura da competência.
      // Empresas canceladas (ou com cancelamento agendado) não geram mais faturas locais.
      if (!invoice && subscriptionOrg?.id && subscriptionOrg.status !== 'canceled' && !subscriptionOrg.cancel_at_period_end) {
        const planSlugSub = PLANOS_PUBLICOS.includes(String(subscriptionOrg.plan)) ? String(subscriptionOrg.plan) : null;
        invoice = exigirSemErro(
          await admin.from('tenant_invoices').insert({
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
          }).select('*').maybeSingle(),
          'criar fatura da renovação',
        ).data ?? null;
      }
    }

    if (!invoice) {
      const resposta = respostaFaturaNaoLocalizada(event);
      if (resposta.registrarFalha) {
        // Pagamento/estorno sem fatura: registra a falha e responde 503
        // para o Asaas retentar — com 200 o pagamento sumiria.
        exigirLinhasAfetadas(
          await admin.from('payment_webhook_events')
            .update({ status: 'failed', error_message: 'invoice not found' })
            .eq('id', eventRowId)
            .eq('error_message', claimEvento)
            .select('id'),
          'registrar fatura não localizada',
        );
        console.error('[asaas-platform-webhook] fatura não localizada para evento de dinheiro', event, payment.id);
        return responder({ ok: false, error: 'invoice not found' }, resposta.statusHttp);
      }
      await marcarProcessado();
      return responder({ ok: true, ignored: true });
    }

    if (categoria === 'pagamento') {
      // Evento de pagamento atrasado de cobrança já estornada não reativa.
      if (pagamentoEstornado(payment.status) && invoice.status === 'cancelado') {
        await marcarProcessado();
        return responder({ ok: true, ignored: true });
      }

      // Sessão de checkout ligada à fatura (link público/cadastro ou create-subscription-checkout).
      let sessao = exigirSemErro(
        await admin.from('checkout_sessions')
          .select('id, plan_slug, billing_cycle, status')
          .eq('invoice_id', invoice.id)
          .limit(1),
        'localizar sessão de checkout',
      ).data?.[0] ?? null;
      if (!sessao && invoice.checkout_session_id) {
        sessao = exigirSemErro(
          await admin.from('checkout_sessions')
            .select('id, plan_slug, billing_cycle, status')
            .eq('id', invoice.checkout_session_id)
            .maybeSingle(),
          'localizar sessão de checkout da fatura',
        ).data;
      }

      const organization = exigirSemErro(
        await admin.from('organizations')
          .select('plan, billing_cycle, next_due_date, status, subscription_status')
          .eq('id', invoice.organization_id)
          .maybeSingle(),
        'localizar empresa da fatura',
      ).data;

      if (decisaoPagamentoJaRegistrado(invoice, webhookEventId, organization) === 'ignorar') {
        // Duplicado (CONFIRMED + RECEIVED ou retentativa já aplicada):
        // não avança vencimento de novo; só limpa faturas em aberto.
        await cancelarFaturasEmAberto(admin, asaas, invoice.organization_id, invoice.competencia, {
          exceptId: invoice.id,
          motivo: 'Substituída pela fatura paga da mesma competência.',
        });
        await marcarProcessado();
        return responder({ ok: true, idempotent: true });
      }

      // Plano e ciclo comprados: a fatura manda; depois a sessão; depois o que a empresa já tem.
      const planSlug = String(invoice.plan_slug || sessao?.plan_slug || organization?.plan || '').toLowerCase();
      const cycle = normalizeCycle(sessao?.billing_cycle || invoice.billing_cycle || organization?.billing_cycle);
      const pagoEm = invoice.status === 'pago' && invoice.pago_em
        ? String(invoice.pago_em)
        : new Date().toISOString();

      exigirLinhasAfetadas(
        await admin.from('tenant_invoices').update({
          status: 'pago',
          pago_em: pagoEm,
          asaas_charge_id: payment.id,
          asaas_subscription_id: subscriptionId || invoice.asaas_subscription_id || null,
          failure_reason: null,
          last_webhook_event: webhookEventId,
        }).eq('id', invoice.id).select('id'),
        'marcar fatura como paga',
      );

      const sessaoIds = Array.from(new Set(
        [sessao?.id, invoice.checkout_session_id].filter(Boolean),
      ));
      for (const sessaoId of sessaoIds) {
        exigirLinhasAfetadas(
          await admin.from('checkout_sessions').update({
            status: 'paid',
            completed_at: pagoEm,
            asaas_charge_id: payment.id,
            last_error: null,
          }).eq('id', sessaoId).select('id'),
          'marcar sessão de checkout como paga',
        );
      }

      // Ativa a assinatura: libera o acesso, aplica o plano/ciclo comprados e avança o vencimento.
      // Em renovação antecipada (período atual ainda vigente) o próximo vencimento parte dele.
      const pagoYmd = ymd(new Date(pagoEm));
      const baseNext = organization?.next_due_date && String(organization.next_due_date).slice(0, 10) > pagoYmd
        ? new Date(`${String(organization.next_due_date).slice(0, 10)}T12:00:00Z`)
        : new Date(pagoEm);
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
        const plano = exigirSemErro(
          await admin.from('subscription_plans')
            .select('id, monthly_price, max_users, max_os_per_month')
            .eq('slug', planSlug)
            .maybeSingle(),
          'localizar plano comprado',
        ).data;
        orgUpdate.plan = planSlug;
        // Pagamento de plano diferente encerra o grandfathering de recursos:
        // renovação do mesmo plano preserva o snapshot de quem já usava.
        if (String(organization?.plan || '').toLowerCase() !== planSlug) {
          orgUpdate.plan_features_snapshot = null;
        }
        if (plano) {
          orgUpdate.plan_id = plano.id;
          // A fatura paga manda no snapshot: mudança de preço no catálogo não
          // altera silenciosamente a mensalidade de quem já era cliente.
          const precoDaFatura = monthlyPriceFromCycleAmount(Number(invoice.valor), cycle);
          orgUpdate.monthly_fee = precoDaFatura > 0 ? precoDaFatura : plano.monthly_price;
          orgUpdate.max_users = plano.max_users;
          orgUpdate.max_os_per_month = plano.max_os_per_month;
        }
      }

      exigirLinhasAfetadas(
        await admin.from('organizations').update(orgUpdate).eq('id', invoice.organization_id).select('id'),
        'ativar empresa após pagamento',
      );

      // Se sobrou outra fatura em aberto da mesma competência (ex.: cobrança anterior),
      // cancela no Asaas e localmente para não bloquear o cliente que acabou de pagar.
      await cancelarFaturasEmAberto(admin, asaas, invoice.organization_id, invoice.competencia, {
        exceptId: invoice.id,
        motivo: 'Substituída pela fatura paga da mesma competência.',
      });
    } else if (categoria === 'estorno') {
      const motivo = event === 'PAYMENT_REFUNDED'
        ? 'Pagamento estornado no Asaas.'
        : 'Pagamento contestado (chargeback) no Asaas.';

      const outraPaga = exigirSemErro(
        await admin.from('tenant_invoices')
          .select('id')
          .eq('organization_id', invoice.organization_id)
          .eq('status', 'pago')
          .neq('id', invoice.id)
          .gte('competencia', invoice.competencia)
          .limit(1),
        'verificar outra fatura paga vigente',
      ).data?.[0] ?? null;

      exigirLinhasAfetadas(
        await admin.from('tenant_invoices').update({
          status: 'cancelado',
          failure_reason: motivo,
          last_webhook_event: webhookEventId,
        }).eq('id', invoice.id).select('id'),
        'cancelar fatura estornada',
      );

      const sessaoIds = Array.from(new Set(
        [invoice.checkout_session_id].filter(Boolean),
      ));
      if (sessaoIds.length === 0) {
        const sessao = exigirSemErro(
          await admin.from('checkout_sessions').select('id').eq('invoice_id', invoice.id).limit(1),
          'localizar sessão da fatura estornada',
        ).data?.[0] ?? null;
        if (sessao?.id) sessaoIds.push(sessao.id);
      }
      for (const sessaoId of sessaoIds) {
        exigirLinhasAfetadas(
          await admin.from('checkout_sessions').update({
            status: 'failed',
            completed_at: null,
            last_error: motivo,
          }).eq('id', sessaoId).select('id'),
          'reabrir sessão de checkout estornada',
        );
      }

      if (deveBloquearPorEstorno(invoice, { outraFaturaPagaVigente: Boolean(outraPaga) })) {
        const organization = exigirSemErro(
          await admin.from('organizations')
            .select('status, is_vip')
            .eq('id', invoice.organization_id)
            .maybeSingle(),
          'localizar empresa do estorno',
        ).data;
        if (organization && organization.status !== 'canceled' && !organization.is_vip) {
          exigirLinhasAfetadas(
            await admin.from('organizations').update({
              status: 'blocked',
              subscription_status: 'past_due',
              blocked_at: new Date().toISOString(),
              blocked_reason: `${motivo} Regularize a assinatura para reativar o acesso.`,
              next_due_date: ymd(new Date()),
            }).eq('id', invoice.organization_id).select('id'),
            'bloquear empresa após estorno',
          );
        }
      }
    } else if (event === 'PAYMENT_CREATED' || event === 'PAYMENT_UPDATED' || event === 'PAYMENT_RESTORED') {
      // Cobrança criada/atualizada no Asaas (primeira do checkout ou renovação da assinatura):
      // mantém os links e o vínculo da fatura em dia. Não muda status nem ativa plano.
      if (invoice.status !== 'pago' && invoice.status !== 'cancelado') {
        exigirLinhasAfetadas(
          await admin.from('tenant_invoices').update({
            asaas_charge_id: payment.id,
            asaas_subscription_id: subscriptionId || invoice.asaas_subscription_id || null,
            payment_url: payment.invoiceUrl ?? invoice.payment_url ?? null,
            bank_slip_url: payment.bankSlipUrl ?? invoice.bank_slip_url ?? null,
            barcode: payment.identificationField ?? invoice.barcode ?? null,
            last_webhook_event: webhookEventId,
          }).eq('id', invoice.id).select('id'),
          'atualizar vínculos da fatura',
        );
      }
    } else if (event === 'PAYMENT_DELETED') {
      if (invoice.status === 'pendente' || invoice.status === 'vencido') {
        exigirLinhasAfetadas(
          await admin.from('tenant_invoices').update({
            status: 'cancelado',
            failure_reason: 'Cobrança removida no Asaas.',
            last_webhook_event: webhookEventId,
          }).eq('id', invoice.id).select('id'),
          'cancelar fatura de cobrança removida',
        );
      }
    } else if (categoria === 'vencimento') {
      const competenciaPaga = exigirSemErro(
        await admin.from('tenant_invoices')
          .select('id')
          .eq('organization_id', invoice.organization_id)
          .eq('competencia', invoice.competencia)
          .eq('status', 'pago')
          .neq('id', invoice.id)
          .limit(1),
        'verificar competência já paga',
      ).data?.[0] ?? null;
      const organization = exigirSemErro(
        await admin.from('organizations')
          .select('status, subscription_status, next_due_date')
          .eq('id', invoice.organization_id)
          .maybeSingle(),
        'localizar empresa do vencimento',
      ).data;

      if (deveMarcarVencida(invoice, { competenciaJaPaga: Boolean(competenciaPaga), org: organization })) {
        // Update condicional: se a fatura foi paga entre a leitura e a
        // escrita, nenhuma linha muda e o evento vira no-op seguro.
        exigirSemErro(
          await admin.from('tenant_invoices').update({
            status: 'vencido',
            last_webhook_event: webhookEventId,
          }).eq('id', invoice.id).eq('status', 'pendente').select('id'),
          'marcar fatura como vencida',
        );
      }
    }
    // Evento desconhecido: registrado e ignorado, sem efeito colateral.

    await marcarProcessado();
    return responder({ ok: true });
  } catch (e: any) {
    console.error('[asaas-platform-webhook] erro ao processar evento', e);
    if (eventRowId && claimEvento) {
      // Registra a falha para a retentativa reprocessar; se nem isso der,
      // o claim expira e a próxima entrega assume o evento.
      const { error: falhaError } = await admin.from('payment_webhook_events')
        .update({ status: 'failed', error_message: String(e?.message || e).slice(0, 500) })
        .eq('id', eventRowId)
        .eq('error_message', claimEvento);
      if (falhaError) console.error('[asaas-platform-webhook] falha ao registrar erro do evento', falhaError);
    }
    return responder({ ok: false, error: e?.message }, 500);
  }
});
