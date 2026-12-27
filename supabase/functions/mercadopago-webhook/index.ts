// Webhook do Mercado Pago para cobranças emitidas pelas oficinas.
// Escuta payment.updated; quando status === 'approved' marca a fatura como paga.
// A função é publicada com verify_jwt=false; a autenticidade vem da assinatura
// HMAC (MP_WEBHOOK_SECRET) ou do segredo compartilhado (WEBHOOK_SECRET).
// Documentação: https://developer.mercadopago.com.br/docs/arr/payments/webhooks

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://iynljexyjhbkfxsurddn.supabase.co',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

import { createClient } from 'npm:@supabase/supabase-js@2';
import { applyPaidReference } from '../_shared/payment-order-scope.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Valida assinatura HMAC do Mercado Pago quando MP_WEBHOOK_SECRET está configurado
  const mpSecret = Deno.env.get('MP_WEBHOOK_SECRET');
  const sharedSecret = Deno.env.get('WEBHOOK_SECRET');

  if (!mpSecret && !sharedSecret) {
    return json({ error: 'Webhook não configurado' }, 503);
  }

  try {
    if (mpSecret) {
      const signature = req.headers.get('x-signature') || '';
      const requestId = req.headers.get('x-request-id') || '';
      const raw = await req.text();
      let body: any = {};
      try { body = JSON.parse(raw); } catch { /* ignore */ }
      const url = new URL(req.url);
      const type = body?.type || url.searchParams.get('type');
      const rawPaymentId = url.searchParams.get('data.id') ?? body?.data?.id;
      const paymentId = rawPaymentId !== null && rawPaymentId !== undefined ? String(rawPaymentId) : null;

      const signatureParts: Record<string, string> = {};
      for (const part of signature.split(',')) {
        const idx = part.indexOf('=');
        if (idx > 0) signatureParts[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
      }
      const ts = signatureParts.ts;
      const v1 = signatureParts.v1;
      if (!signature || !requestId || !ts || !v1 || !paymentId || !type) {
        return json({ error: 'Assinatura ausente' }, 401);
      }

      const manifest = `id:${paymentId};request-id:${requestId};ts:${ts};`;
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(mpSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
      const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(manifest));
      const expected = Array.from(new Uint8Array(mac)).map(b => b.toString(16).padStart(2, '0')).join('');
      if (expected !== v1) return json({ error: 'Assinatura inválida' }, 401);

      await handlePayment(paymentId, type);
      return json({ received: true });
    }

    if ((req.headers.get('x-webhook-secret') || '') !== sharedSecret) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const body = await req.json().catch(() => ({}));
    const url = new URL(req.url);
    const type = body?.type || url.searchParams.get('type');
    const paymentId = body?.data?.id || url.searchParams.get('data.id');
    await handlePayment(paymentId, type);
    return json({ received: true });
  } catch (e: any) {
    console.error('[mercadopago-webhook] erro ao processar evento', e);
    return json({ error: e?.message ?? 'erro' }, 500);
  }
});

async function handlePayment(paymentId: string | null, type: string | null) {
  if (type !== 'payment' || !paymentId) return;

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  const alvos = new Map<string, string>();
  const { data: credenciais } = await admin
    .from('empresa_gateway_credenciais')
    .select('organization_id, chave_json')
    .eq('gateway_tipo', 'mercadopago');
  for (const row of credenciais ?? []) {
    const token = (row.chave_json as any)?.token;
    if (row.organization_id && typeof token === 'string' && token) alvos.set(row.organization_id, token);
  }
  const { data: cfgs } = await admin
    .from('empresa_config')
    .select('organization_id, gateway_clientes, gateway_clientes_credentials');
  for (const cfg of cfgs ?? []) {
    if (cfg.gateway_clientes !== 'mercadopago' || !cfg.organization_id || alvos.has(cfg.organization_id)) continue;
    const token = (cfg.gateway_clientes_credentials as any)?.token;
    if (typeof token === 'string' && token) alvos.set(cfg.organization_id, token);
  }

  let approved = false;
  let externalRef: string | undefined;
  let organizationId: string | undefined;

  for (const [orgAtual, token] of alvos) {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!r.ok) continue;
    const pay = await r.json();
    if (pay?.status === 'approved') {
      approved = true;
      externalRef = pay.external_reference;
      organizationId = orgAtual;
      break;
    }
  }

  if (approved && externalRef && organizationId) {
    await applyPaidReference(admin, organizationId, externalRef);
  }
}

function json(data: any, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });
}
