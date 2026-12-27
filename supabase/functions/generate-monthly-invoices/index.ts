import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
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

    const asaas = configAsaas();

    // Permite gerar para uma única empresa (botão do painel); sem filtro, gera para todas.
    const body = await req.json().catch(() => ({}));
    const targetOrgId = typeof body?.organization_id === 'string' && body.organization_id ? body.organization_id : null;

    // Fetch active orgs with monthly_fee > 0
    let orgsQuery = admin
      .from('organizations')
      .select('id, name, monthly_fee, owner_id, asaas_customer_id')
      .gt('monthly_fee', 0)
      .not('status', 'in', '("blocked","canceled")')
      .order('created_at', { ascending: true });
    if (targetOrgId) orgsQuery = orgsQuery.eq('id', targetOrgId);
    const { data: orgs } = await orgsQuery;

    let created = 0, skipped = 0, failed = 0;
    const errors: string[] = [];
    const results: any[] = [];

    for (const org of orgs || []) {
      // skip if invoice already exists for this competencia
      const { data: existing } = await admin
        .from('tenant_invoices')
        .select('id')
        .eq('organization_id', org.id)
        .eq('competencia', competencia)
        .maybeSingle();
      if (existing) { skipped++; continue; }

      // get owner profile for email/cpfcnpj
      const { data: profile } = await admin
        .from('profiles').select('email, nome').eq('id', org.owner_id).maybeSingle();

      let asaasChargeId: string | null = null;
      let paymentUrl: string | null = null;
      let bankSlipUrl: string | null = null;
      let barcode: string | null = null;
      let chargeError: string | null = null;

      if (!asaas) {
        chargeError = 'Asaas não configurado (segredo da plataforma ausente).';
      } else if (!org.asaas_customer_id && !profile?.email) {
        chargeError = 'Responsável pela empresa sem e-mail cadastrado.';
      } else {
        try {
          // 1. Reaproveita o cliente já vinculado à empresa; senão busca/cria no Asaas
          let customerId: string | null = org.asaas_customer_id || null;
          let customerResolved = false;

          if (!customerId) {
            const findRes = await fetch(`${asaas.base}/customers?email=${encodeURIComponent(profile!.email)}`, {
              headers: { access_token: asaas.chave },
            });
            const findJson = await findRes.json().catch(() => null);
            customerId = findJson?.data?.[0]?.id || null;
            customerResolved = !!customerId;

            if (!customerId) {
              const createRes = await fetch(`${asaas.base}/customers`, {
                method: 'POST',
                headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: org.name, email: profile!.email }),
              });
              const createdCustomer = await createRes.json().catch(() => null);
              customerId = createdCustomer?.id || null;
              customerResolved = !!customerId;
              if (!customerId) {
                throw new Error(createdCustomer?.errors?.[0]?.description || 'Falha ao criar o cliente no Asaas');
              }
            }
          }

          // Vincula o cliente à empresa para os próximos ciclos e para o painel
          if (customerResolved && customerId && !org.asaas_customer_id) {
            await admin.from('organizations').update({
              asaas_customer_id: customerId,
              asaas_customer_synced_at: new Date().toISOString(),
              asaas_customer_error: null,
            }).eq('id', org.id).is('asaas_customer_id', null);
          }

          // 2. Create the monthly charge
          const payRes = await fetch(`${asaas.base}/payments`, {
            method: 'POST',
            headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              customer: customerId, billingType: 'UNDEFINED',
              value: Number(org.monthly_fee), dueDate: vencimentoStr,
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

      const { error: insErr } = await admin.from('tenant_invoices').insert({
        organization_id: org.id, competencia, valor: org.monthly_fee,
        vencimento: vencimentoStr, status: 'pendente',
        asaas_charge_id: asaasChargeId, payment_url: paymentUrl,
        bank_slip_url: bankSlipUrl, barcode,
        billing_cycle: 'mensal',
        asaas_environment: asaas?.ambiente ?? null,
        failure_reason: chargeError,
      });
      if (!insErr) {
        created++;
        results.push({ organization_id: org.id, org: org.name, paymentUrl, chargeCreated: !!asaasChargeId });
      } else {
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
