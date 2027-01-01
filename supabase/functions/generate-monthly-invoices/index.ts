import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { loadPlatformAsaasConfig } from '../_shared/platform-asaas.ts';
import { ensurePlatformCustomer } from '../_shared/asaas-customer.ts';
import { amountForCycle, normalizeCycle } from '../_shared/subscription-cycle.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    // Verify caller is platform admin
    const authHeader = req.headers.get('Authorization');
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader || '' } } }
    );
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return new Response(JSON.stringify({ ok: false, error: 'Não autorizado' }), { headers: corsHeaders, status: 401 });

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: pa } = await admin.from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (!pa) return new Response(JSON.stringify({ ok: false, error: 'Apenas Super Admin' }), { headers: corsHeaders, status: 403 });

    const today = new Date();
    const competencia = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const vencimento = new Date(today.getFullYear(), today.getMonth(), 10);
    if (vencimento < today) vencimento.setMonth(vencimento.getMonth() + 1);
    const vencimentoStr = vencimento.toISOString().slice(0, 10);

    const asaas = await loadPlatformAsaasConfig(admin);

    // Permite gerar para uma única empresa (botão do painel); sem filtro, gera para todas.
    const body = await req.json().catch(() => ({}));
    const targetOrgId = typeof body?.organization_id === 'string' && body.organization_id ? body.organization_id : null;

    // Fetch active orgs with monthly_fee > 0
    let orgsQuery = admin
      .from('organizations')
      .select('id, name, monthly_fee, owner_id, asaas_customer_id, status, trial_ends_at, billing_cycle, next_due_date, plan')
      .gt('monthly_fee', 0)
      .not('status', 'in', '("blocked","canceled")')
      .eq('cancel_at_period_end', false)
      // Empresas com assinatura recorrente no Asaas são cobradas por ele (não gerar cobrança avulsa).
      .is('asaas_subscription_id', null)
      .order('created_at', { ascending: true });
    if (targetOrgId) orgsQuery = orgsQuery.eq('id', targetOrgId);
    const { data: orgs } = await orgsQuery;

    let created = 0, skipped = 0, failed = 0;
    const errors: string[] = [];
    const results: any[] = [];

    for (const org of orgs || []) {
      // Empresa em teste grátis ainda dentro do prazo não é cobrada.
      if (org.status === 'trial' && org.trial_ends_at && new Date(org.trial_ends_at).getTime() > Date.now()) {
        skipped++;
        continue;
      }

      // Período já pago (próximo vencimento) posterior ao vencimento desta fatura: nada a gerar.
      if (org.next_due_date && String(org.next_due_date).slice(0, 10) > vencimentoStr) {
        skipped++;
        continue;
      }

      // skip if invoice already exists for this competencia (faturas canceladas não contam: permitem nova tentativa)
      const { data: existing } = await admin
        .from('tenant_invoices')
        .select('id')
        .eq('organization_id', org.id)
        .eq('competencia', competencia)
        .in('status', ['pendente', 'vencido', 'pago'])
        .limit(1);
      if (existing && existing.length > 0) { skipped++; continue; }

      const cycle = normalizeCycle(org.billing_cycle);
      const valor = amountForCycle(Number(org.monthly_fee), cycle);
      const planSlug = ['mei', 'bronze', 'prata', 'ouro'].includes(String(org.plan)) ? String(org.plan) : null;

      let asaasChargeId: string | null = null;
      let paymentUrl: string | null = null;
      let bankSlipUrl: string | null = null;
      let barcode: string | null = null;
      let chargeError: string | null = null;

      if (!asaas) {
        chargeError = 'Asaas não configurado. Informe a chave de API em Configurações da plataforma.';
      } else {
        try {
          // 1. Reaproveita o cliente vinculado à empresa; senão busca (CPF/CNPJ, e-mail) ou cria com o cadastro completo
          const customer = await ensurePlatformCustomer(admin, asaas, org.id);
          if (!customer.id) throw new Error(customer.error || 'Falha ao criar o cliente no Asaas');

          // 2. Create the monthly charge
          const payRes = await fetch(`${asaas.base}/payments`, {
            method: 'POST',
            headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customer: customer.id, billingType: 'UNDEFINED',
              value: valor, dueDate: vencimentoStr,
              description: `Mensalidade ${competencia} - ${org.name}`,
              externalReference: `tenant:${org.id}:${competencia}`,
            }),
          });
          const pay = await payRes.json().catch(() => null);
          if (!pay?.id) {
            throw new Error(pay?.errors?.[0]?.description || 'Falha ao criar a cobrança no Asaas');
          }
          asaasChargeId = pay.id;
          paymentUrl = pay.invoiceUrl || pay.bankSlipUrl || null;
          bankSlipUrl = pay.bankSlipUrl || null;
          barcode = pay.identificationField || null;
        } catch (e) {
          chargeError = e instanceof Error ? e.message : 'Falha ao gerar a cobrança no Asaas';
          console.error('[generate-monthly-invoices] erro no Asaas para a empresa', org.id, e);
        }
      }

      if (chargeError) {
        failed++;
        errors.push(`${org.name}: ${chargeError}`);
      }

      // Sem cobrança no Asaas a fatura nasce cancelada: não gera link de pagamento e não bloqueia o cliente.
      const { error: insErr } = await admin.from('tenant_invoices').insert({
        organization_id: org.id, competencia, valor,
        vencimento: vencimentoStr, status: chargeError ? 'cancelado' : 'pendente',
        asaas_charge_id: asaasChargeId, payment_url: paymentUrl,
        bank_slip_url: bankSlipUrl, barcode,
        billing_cycle: cycle,
        plan_slug: planSlug,
        asaas_environment: asaas?.ambiente ?? null,
        failure_reason: chargeError,
      });
      if (!insErr) {
        if (!chargeError) {
          created++;
          results.push({ organization_id: org.id, org: org.name, paymentUrl, chargeCreated: !!asaasChargeId });
        }
      } else if ((insErr as { code?: string }).code === '23505') {
        // Corrida com outra execução: a fatura da competência já existe
        // (índice único). Desfaz a cobrança criada agora para não duplicar.
        skipped++;
        if (asaas && asaasChargeId) {
          await fetch(`${asaas.base}/payments/${asaasChargeId}`, {
            method: 'DELETE',
            headers: { access_token: asaas.chave },
          }).catch((e) => console.error('[generate-monthly-invoices] falha ao desfazer cobrança duplicada', org.id, e));
        }
      } else {
        failed++;
        errors.push(`${org.name}: falha ao gravar a fatura (${insErr.message})`);
        console.error('[generate-monthly-invoices] falha ao inserir fatura', org.id, insErr);
      }
    }

    return new Response(JSON.stringify({ ok: true, created, skipped, failed, errors, results }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    console.error('[generate-monthly-invoices] erro inesperado', e);
    return new Response(JSON.stringify({ ok: false, error: e?.message }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500,
    });
  }
});
