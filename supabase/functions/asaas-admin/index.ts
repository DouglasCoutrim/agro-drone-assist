// Integração da conta Asaas da plataforma com o painel administrativo.
// Todas as ações exigem um platform_admin autenticado. O vínculo tenant ↔ cliente Asaas
// fica em `organizations.asaas_customer_id`; cobranças continuam espelhadas em `tenant_invoices`.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import {
  asaasBaseUrl,
  asaasEnvironmentFor,
  asaasKeyHint,
  encryptPlatformSecret,
  loadPlatformAsaasConfig,
  loadPlatformAsaasWebhookSecret,
  type PlatformAsaasConfig,
} from '../_shared/platform-asaas.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

type AsaasConfig = PlatformAsaasConfig;

interface AsaasResult {
  ok: boolean;
  status: number;
  body: any;
  networkError: boolean;
}

async function asaasFetch(
  asaas: AsaasConfig,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<AsaasResult> {
  let res: Response;
  try {
    res = await fetch(`${asaas.base}${path}`, {
      method: init.method || 'GET',
      headers: { access_token: asaas.chave, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch (e) {
    console.error('[asaas-admin] falha de rede com o Asaas', path, e);
    return { ok: false, status: 0, body: null, networkError: true };
  }
  let body: any = null;
  try { body = await res.json(); } catch { body = null; }
  return { ok: res.ok, status: res.status, body, networkError: false };
}

function asaasError(res: AsaasResult): string {
  if (res.networkError) return 'Sem conexão com o Asaas. Tente novamente.';
  const desc = res.body?.errors?.[0]?.description;
  if (typeof desc === 'string' && desc.trim()) return desc.trim();
  if (res.status === 401 || res.status === 403) {
    return 'Credencial do Asaas recusada. Atualize a chave de API em Configurações da plataforma.';
  }
  return `Falha na comunicação com o Asaas (HTTP ${res.status}).`;
}

function onlyDigits(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\D/g, '') : '';
}

function validEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const email = value.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function validCpfCnpj(value: unknown): string | null {
  const digits = onlyDigits(value);
  return digits.length === 11 || digits.length === 14 ? digits : null;
}

function gerarTokenWebhook(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

interface OrgCustomerSource {
  id: string;
  name: string;
  email: string | null;
  cpfCnpj: string | null;
  phone: string | null;
  mobilePhone: string | null;
  address: string | null;
  addressNumber: string | null;
  complement: string | null;
  province: string | null;
  postalCode: string | null;
  asaasCustomerId: string | null;
}

async function loadOrgForCustomer(admin: any, orgId: string): Promise<OrgCustomerSource | null> {
  const { data: org } = await admin
    .from('organizations')
    .select('id, name, telefone, celular, email_contato, documento, cep, endereco, numero, complemento, bairro, cidade, owner_id, asaas_customer_id')
    .eq('id', orgId)
    .maybeSingle();
  if (!org) return null;

  const [{ data: profile }, { data: cfg }] = await Promise.all([
    admin.from('profiles').select('email, nome, telefone').eq('id', org.owner_id).maybeSingle(),
    admin.from('empresa_config').select('cnpj, telefone').eq('organization_id', org.id).maybeSingle(),
  ]);

  const cepDigits = onlyDigits(org.cep);
  const texto = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

  return {
    id: org.id,
    name: String(org.name || profile?.nome || '').trim(),
    email: validEmail(org.email_contato) ?? validEmail(profile?.email),
    cpfCnpj: validCpfCnpj(org.documento) ?? validCpfCnpj(cfg?.cnpj),
    phone: onlyDigits(org.telefone || cfg?.telefone) || null,
    mobilePhone: onlyDigits(org.celular) || onlyDigits(profile?.telefone) || null,
    address: texto(org.endereco),
    addressNumber: texto(org.numero),
    complement: texto(org.complemento),
    province: texto(org.bairro),
    postalCode: cepDigits.length === 8 ? cepDigits : null,
    asaasCustomerId: org.asaas_customer_id ? String(org.asaas_customer_id) : null,
  };
}

function customerPayload(src: OrgCustomerSource) {
  const payload: Record<string, unknown> = {
    name: src.name,
    externalReference: `org:${src.id}`,
  };
  if (src.email) payload.email = src.email;
  if (src.cpfCnpj) payload.cpfCnpj = src.cpfCnpj;
  if (src.mobilePhone) payload.mobilePhone = src.mobilePhone;
  if (src.phone) payload.phone = src.phone;
  if (src.address) payload.address = src.address;
  if (src.addressNumber) payload.addressNumber = src.addressNumber;
  if (src.complement) payload.complement = src.complement;
  if (src.province) payload.province = src.province;
  if (src.postalCode) payload.postalCode = src.postalCode;
  return payload;
}

interface EnsureResult {
  status: 'created' | 'linked' | 'updated' | 'failed';
  customer_id?: string;
  error?: string;
}

/**
 * Garante que a empresa exista como cliente na conta Asaas da plataforma:
 * atualiza o cliente já vinculado, reaproveita por CPF/CNPJ ou e-mail, ou cria um novo.
 */
async function ensureCustomer(admin: any, asaas: AsaasConfig, orgId: string): Promise<EnsureResult> {
  const src = await loadOrgForCustomer(admin, orgId);
  if (!src) return { status: 'failed', error: 'Empresa não encontrada.' };
  if (!src.name) return { status: 'failed', error: 'Empresa sem nome cadastrado.' };
  const payload = customerPayload(src);

  const persist = async (customerId: string, error: string | null = null) => {
    await admin.from('organizations').update({
      asaas_customer_id: customerId,
      asaas_customer_synced_at: new Date().toISOString(),
      asaas_customer_error: error,
    }).eq('id', orgId);
  };

  let customerId = src.asaasCustomerId;

  if (customerId) {
    const existing = await asaasFetch(asaas, `/customers/${encodeURIComponent(customerId)}`);
    if (existing.ok) {
      const updated = await asaasFetch(asaas, `/customers/${encodeURIComponent(customerId)}`, { method: 'POST', body: payload });
      if (updated.ok) {
        await persist(customerId);
        return { status: 'updated', customer_id: customerId };
      }
      const msg = asaasError(updated);
      await admin.from('organizations').update({ asaas_customer_error: msg }).eq('id', orgId);
      return { status: 'failed', customer_id: customerId, error: msg };
    }
    if (!existing.networkError && existing.status !== 404) {
      const msg = asaasError(existing);
      await admin.from('organizations').update({ asaas_customer_error: msg }).eq('id', orgId);
      return { status: 'failed', customer_id: customerId, error: msg };
    }
    // Cliente não existe mais no Asaas (ou rede caiu): esquece o vínculo antigo e segue para busca/criação.
    customerId = null;
  }

  // Evita duplicar cliente em reexecuções: procura por CPF/CNPJ e depois por e-mail.
  let foundId: string | null = null;
  if (src.cpfCnpj) {
    const byDoc = await asaasFetch(asaas, `/customers?cpfCnpj=${src.cpfCnpj}&limit=1`);
    if (byDoc.ok && Array.isArray(byDoc.body?.data) && byDoc.body.data[0]?.id) {
      foundId = String(byDoc.body.data[0].id);
    }
  }
  if (!foundId && src.email) {
    const byEmail = await asaasFetch(asaas, `/customers?email=${encodeURIComponent(src.email)}&limit=1`);
    if (byEmail.ok && Array.isArray(byEmail.body?.data) && byEmail.body.data[0]?.id) {
      foundId = String(byEmail.body.data[0].id);
    }
  }
  if (foundId) {
    await persist(foundId);
    return { status: 'linked', customer_id: foundId };
  }

  const created = await asaasFetch(asaas, '/customers', { method: 'POST', body: payload });
  if (!created.ok || !created.body?.id) {
    const msg = asaasError(created);
    await admin.from('organizations').update({ asaas_customer_error: msg }).eq('id', orgId);
    return { status: 'failed', error: msg };
  }
  const newId = String(created.body.id);
  await persist(newId);
  return { status: 'created', customer_id: newId };
}

/** Status de cobrança no Asaas → status local da fatura. */
const PAYMENT_STATUS: Record<string, string> = {
  PENDING: 'pendente',
  AWAITING_RISK_ANALYSIS: 'pendente',
  OVERDUE: 'vencido',
  RECEIVED: 'pago',
  CONFIRMED: 'pago',
  RECEIVED_IN_CASH: 'pago',
  DUNNING_RECEIVED: 'pago',
  REFUNDED: 'cancelado',
  REFUND_IN_PROGRESS: 'cancelado',
  REFUND_REQUESTED: 'cancelado',
};

interface SyncInvoicesResult {
  ok: boolean;
  checked?: number;
  updated?: number;
  unmatched?: number;
  error?: string;
}

/**
 * Traz do Asaas o estado atual das cobranças e espelha nas faturas locais
 * (status, links, código de barras e data de pagamento). Não cria cobranças.
 */
async function syncInvoices(admin: any, asaas: AsaasConfig): Promise<SyncInvoicesResult> {
  const list = await asaasFetch(asaas, '/payments?limit=100&offset=0');
  if (!list.ok) return { ok: false, error: asaasError(list) };
  const payments: any[] = Array.isArray(list.body?.data) ? list.body.data : [];

  const { data: invoices } = await admin
    .from('tenant_invoices')
    .select('id, organization_id, competencia, status, payment_url, bank_slip_url, barcode, payment_method, pago_em, failure_reason, asaas_charge_id');

  const byCharge = new Map<string, any>();
  const byRef = new Map<string, any>();
  for (const inv of invoices || []) {
    if (inv.asaas_charge_id) byCharge.set(String(inv.asaas_charge_id), inv);
    byRef.set(`${inv.organization_id}:${inv.competencia}`, inv);
  }

  let updated = 0;
  let unmatched = 0;

  for (const payment of payments) {
    if (!payment?.id) continue;
    let invoice = byCharge.get(String(payment.id));
    if (!invoice && typeof payment.externalReference === 'string' && payment.externalReference.startsWith('tenant:')) {
      const [, orgId, competencia] = payment.externalReference.split(':');
      if (orgId && competencia) invoice = byRef.get(`${orgId}:${competencia}`);
    }
    if (!invoice) { unmatched++; continue; }

    const patch: Record<string, unknown> = {};
    const mapped = PAYMENT_STATUS[String(payment.status || '')];
    if (mapped && mapped !== invoice.status) patch.status = mapped;
    if (payment.invoiceUrl && payment.invoiceUrl !== invoice.payment_url) patch.payment_url = payment.invoiceUrl;
    if (payment.bankSlipUrl && payment.bankSlipUrl !== invoice.bank_slip_url) patch.bank_slip_url = payment.bankSlipUrl;
    if (payment.identificationField && payment.identificationField !== invoice.barcode) patch.barcode = payment.identificationField;
    if (payment.billingType && payment.billingType !== invoice.payment_method) patch.payment_method = payment.billingType;
    if (!invoice.asaas_charge_id) patch.asaas_charge_id = String(payment.id);

    if (mapped === 'pago') {
      if (!invoice.pago_em) {
        const date = payment.paymentDate || payment.clientPaymentDate || payment.confirmedDate;
        patch.pago_em = date ? `${date}T12:00:00Z` : new Date().toISOString();
      }
      if (invoice.failure_reason) patch.failure_reason = null;
    }

    if (Object.keys(patch).length === 0) continue;
    const { error } = await admin.from('tenant_invoices').update(patch).eq('id', invoice.id);
    if (error) {
      console.error('[asaas-admin] falha ao atualizar fatura local', invoice.id, error);
      continue;
    }
    Object.assign(invoice, patch);
    updated++;
  }

  return { ok: true, checked: payments.length, updated, unmatched };
}

interface CancelResult {
  ok: boolean;
  status?: number;
  error?: string;
  already?: boolean;
  invoice?: { id: string; organization_id: string; competencia: string; valor: number; asaas_charge_id: string };
}

async function cancelInvoice(admin: any, asaas: AsaasConfig, invoiceId: string): Promise<CancelResult> {
  const { data: invoice } = await admin
    .from('tenant_invoices')
    .select('id, organization_id, competencia, valor, status, asaas_charge_id')
    .eq('id', invoiceId)
    .maybeSingle();
  if (!invoice) return { ok: false, status: 404, error: 'Fatura não encontrada.' };
  if (!invoice.asaas_charge_id) return { ok: false, status: 400, error: 'Esta fatura não tem cobrança vinculada no Asaas.' };
  if (invoice.status === 'cancelado') return { ok: true, already: true };
  if (invoice.status === 'pago') return { ok: false, status: 400, error: 'Fatura já paga não pode ser cancelada.' };

  const res = await asaasFetch(asaas, `/payments/${encodeURIComponent(invoice.asaas_charge_id)}`, { method: 'DELETE' });
  if (!res.ok) return { ok: false, status: 400, error: asaasError(res) };

  const { error } = await admin.from('tenant_invoices').update({ status: 'cancelado' }).eq('id', invoice.id);
  if (error) {
    console.error('[asaas-admin] cobrança removida no Asaas, mas a fatura local não foi atualizada', invoice.id, error);
    return { ok: false, status: 500, error: 'Cobrança removida no Asaas, mas a fatura local não foi atualizada.' };
  }
  return { ok: true, invoice };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  try {
    const authHeader = req.headers.get('Authorization');
    const token = authHeader?.replace(/^Bearer\s+/i, '') || '';
    if (!token) return json({ ok: false, error: 'Não autorizado' }, 401);

    const anon = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
    const { data: userData, error: userError } = await anon.auth.getUser(token);
    if (userError || !userData?.user) return json({ ok: false, error: 'Sessão inválida' }, 401);

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const { data: platformAdmin } = await admin
      .from('platform_admins').select('user_id').eq('user_id', userData.user.id).maybeSingle();
    if (!platformAdmin) {
      return json({ ok: false, error: 'Apenas administradores da plataforma podem executar esta ação.' }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const action = typeof body?.action === 'string' ? body.action : '';
    const asaas = await loadPlatformAsaasConfig(admin);

    if (action === 'status') {
      const webhookSecret = await loadPlatformAsaasWebhookSecret(admin);
      const webhookMeta = {
        webhook_configured: !!webhookSecret,
        webhook_source: webhookSecret?.source ?? null,
        webhook_token_hint: webhookSecret?.hint ?? null,
        webhook_token_updated_at: webhookSecret?.updatedAt ?? null,
      };
      if (!asaas) return json({ ok: true, configured: false, ...webhookMeta });
      const metadata = {
        source: asaas.source,
        key_hint: asaas.keyHint,
        updated_at: asaas.updatedAt,
        ambiente: asaas.ambiente,
        ...webhookMeta,
      };
      const account = await asaasFetch(asaas, '/myAccount');
      if (!account.ok) {
        return json({ ok: true, configured: true, connected: false, ...metadata, error: asaasError(account) });
      }
      return json({
        ok: true,
        configured: true,
        connected: true,
        ...metadata,
        conta: {
          name: account.body?.name ?? null,
          email: account.body?.email ?? account.body?.loginEmail ?? null,
          walletId: account.body?.walletId ?? null,
        },
      });
    }

    if (action === 'generate-webhook-token') {
      const webhookToken = gerarTokenWebhook();
      const hint = asaasKeyHint(webhookToken);
      const now = new Date().toISOString();
      let encrypted: string;
      try {
        encrypted = await encryptPlatformSecret(webhookToken);
      } catch (encryptError) {
        console.error('[asaas-admin] falha ao criptografar o token do webhook', encryptError);
        return json({ ok: false, error: 'Não foi possível proteger o token do webhook no servidor. Tente novamente.' }, 500);
      }

      const { error: saveWebhookError } = await admin.from('platform_asaas_credentials').upsert({
        id: 1,
        encrypted_webhook_token: encrypted,
        webhook_token_hint: hint,
        webhook_token_updated_at: now,
        updated_by: userData.user.id,
      }, { onConflict: 'id' });

      if (saveWebhookError) {
        console.error('[asaas-admin] falha ao salvar o token do webhook no banco', saveWebhookError);
        return json({ ok: false, error: 'Não foi possível salvar o token do webhook. Tente novamente.' }, 500);
      }

      await admin.from('admin_audit_log').insert({
        action: 'platform_asaas_webhook_token_rotated',
        organization_id: null,
        target_id: null,
        performed_by: userData.user.id,
        details: { token_hint: hint },
      });

      return json({
        ok: true,
        webhook_configured: true,
        webhook_source: 'database',
        webhook_token_hint: hint,
        webhook_token_updated_at: now,
        webhook_token: webhookToken,
      });
    }

    if (action === 'save-credentials') {
      const apiKey = typeof body?.api_key === 'string' ? body.api_key.trim() : '';
      if (apiKey.length < 20) {
        return json({ ok: false, error: 'Informe uma chave de API válida do Asaas.' }, 400);
      }
      if (/\s/.test(apiKey)) {
        return json({ ok: false, error: 'A chave de API não pode conter espaços.' }, 400);
      }

      const ambiente = asaasEnvironmentFor(apiKey);
      const base = asaasBaseUrl(ambiente);
      let validationRes: Response;
      try {
        validationRes = await fetch(`${base}/myAccount`, {
          headers: { access_token: apiKey, 'Content-Type': 'application/json' },
        });
      } catch (validationError) {
        console.error('[asaas-admin] falha de rede ao validar a nova chave do Asaas', validationError);
        return json({ ok: false, error: 'Sem conexão com o Asaas. Tente novamente.' }, 502);
      }

      let accountBody: any = null;
      try { accountBody = await validationRes.json(); } catch { accountBody = null; }
      if (!validationRes.ok) {
        if (validationRes.status === 401 || validationRes.status === 403) {
          return json({ ok: false, error: 'A chave de API foi recusada pelo Asaas. Confira se ela pertence à conta correta.' }, 400);
        }
        const desc = accountBody?.errors?.[0]?.description;
        return json({
          ok: false,
          error: typeof desc === 'string' && desc.trim()
            ? desc.trim()
            : `Falha ao validar a chave no Asaas (HTTP ${validationRes.status}).`,
        }, 400);
      }

      const now = new Date().toISOString();
      const hint = asaasKeyHint(apiKey);
      const accountName = accountBody?.name ?? null;
      const accountEmail = accountBody?.email ?? accountBody?.loginEmail ?? null;

      let encrypted: string;
      try {
        encrypted = await encryptPlatformSecret(apiKey);
      } catch (encryptError) {
        console.error('[asaas-admin] falha ao criptografar a chave do Asaas', encryptError);
        return json({ ok: false, error: 'Não foi possível proteger a credencial no servidor. Tente novamente.' }, 500);
      }

      const { error: saveError } = await admin.from('platform_asaas_credentials').upsert({
        id: 1,
        encrypted_api_key: encrypted,
        key_hint: hint,
        ambiente,
        account_name: accountName,
        account_email: accountEmail,
        last_tested_at: now,
        last_error: null,
        updated_at: now,
        updated_by: userData.user.id,
      }, { onConflict: 'id' });

      if (saveError) {
        console.error('[asaas-admin] falha ao salvar a credencial do Asaas no banco', saveError);
        return json({ ok: false, error: 'Não foi possível salvar a credencial com segurança. Tente novamente.' }, 500);
      }

      await admin.from('admin_audit_log').insert({
        action: 'platform_asaas_credentials_saved',
        organization_id: null,
        target_id: null,
        performed_by: userData.user.id,
        details: { ambiente, key_hint: hint },
      });

      const webhookSecret = await loadPlatformAsaasWebhookSecret(admin);
      return json({
        ok: true,
        configured: true,
        connected: true,
        source: 'database',
        key_hint: hint,
        updated_at: now,
        ambiente,
        conta: { name: accountName, email: accountEmail },
        webhook_configured: !!webhookSecret,
        webhook_source: webhookSecret?.source ?? null,
        webhook_token_hint: webhookSecret?.hint ?? null,
        webhook_token_updated_at: webhookSecret?.updatedAt ?? null,
      });
    }

    if (!asaas) {
      return json({ ok: false, error: 'Asaas não configurado: informe a chave de API em Configurações da plataforma.' }, 500);
    }

    if (action === 'create-customer') {
      const orgId = typeof body?.organization_id === 'string' ? body.organization_id : '';
      if (!orgId) return json({ ok: false, error: 'Informe a empresa.' }, 400);
      const result = await ensureCustomer(admin, asaas, orgId);
      await admin.from('admin_audit_log').insert({
        action: 'asaas_customer_synced',
        organization_id: orgId,
        target_id: result.customer_id ?? orgId,
        performed_by: userData.user.id,
        details: { status: result.status, customer_id: result.customer_id ?? null, error: result.error ?? null },
      });
      if (result.status === 'failed') return json({ ok: false, error: result.error || 'Falha ao sincronizar o cliente no Asaas.' });
      return json({ ok: true, ...result });
    }

    if (action === 'sync-customers') {
      const { data: orgs } = await admin
        .from('organizations')
        .select('id')
        .order('created_at', { ascending: true })
        .limit(60);
      const counts = { total: (orgs || []).length, created: 0, linked: 0, updated: 0, failed: 0 };
      const errors: { organization: string; error: string }[] = [];
      for (const org of orgs || []) {
        const result = await ensureCustomer(admin, asaas, org.id);
        if (result.status === 'created') counts.created++;
        else if (result.status === 'linked') counts.linked++;
        else if (result.status === 'updated') counts.updated++;
        else {
          counts.failed++;
          errors.push({ organization: org.id, error: result.error || 'Falha ao sincronizar.' });
        }
      }
      await admin.from('admin_audit_log').insert({
        action: 'asaas_customers_synced',
        organization_id: null,
        target_id: null,
        performed_by: userData.user.id,
        details: { ...counts },
      });
      return json({ ok: true, ...counts, errors });
    }

    if (action === 'sync-invoices') {
      const result = await syncInvoices(admin, asaas);
      if (!result.ok) return json({ ok: false, error: result.error }, 502);
      if ((result.updated || 0) > 0) {
        await admin.from('admin_audit_log').insert({
          action: 'asaas_invoices_synced',
          organization_id: null,
          target_id: null,
          performed_by: userData.user.id,
          details: { checked: result.checked, updated: result.updated },
        });
      }
      return json(result);
    }

    if (action === 'cancel-invoice') {
      const invoiceId = typeof body?.invoice_id === 'string' ? body.invoice_id : '';
      if (!invoiceId) return json({ ok: false, error: 'Informe a fatura.' }, 400);
      const result = await cancelInvoice(admin, asaas, invoiceId);
      if (!result.ok) return json({ ok: false, error: result.error }, result.status || 400);
      if (!result.already && result.invoice) {
        await admin.from('admin_audit_log').insert({
          action: 'asaas_invoice_canceled',
          organization_id: result.invoice.organization_id,
          target_id: result.invoice.id,
          performed_by: userData.user.id,
          details: {
            charge_id: result.invoice.asaas_charge_id,
            competencia: result.invoice.competencia,
            valor: result.invoice.valor,
          },
        });
      }
      return json({ ok: true, already: result.already === true });
    }

    return json({ ok: false, error: 'Ação inválida.' }, 400);
  } catch (e: any) {
    console.error('[asaas-admin] erro inesperado', e);
    return json({ ok: false, error: e?.message || 'Erro interno' }, 500);
  }
});
