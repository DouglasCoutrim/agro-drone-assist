import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { gerarTokenCheckout, hashTokenCheckout } from '../_shared/checkout-token.ts';
import { Compensation } from '../_shared/compensation.ts';
import { normalizarCep, normalizarDocumento, normalizarEmail, normalizarEnum, normalizarTelefoneBR, normalizarTexto, parseBooleanoTolerante } from '../_shared/postel.ts';

const corsHeadersRestricted = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VALID_PLAN_SLUGS = ['mei', 'bronze', 'prata', 'ouro'];
const VALID_BILLING_CYCLES = ['mensal', 'semestral', 'anual'];

const json = (body: Record<string, unknown>, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' },
  });

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
const text = (value: unknown, max = 120) => clean(value).slice(0, max);

function isValidCpf(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(digits[i]) * (10 - i);
  let check = 11 - (sum % 11);
  if (check >= 10) check = 0;
  if (parseInt(digits[9]) !== check) return false;
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(digits[i]) * (11 - i);
  check = 11 - (sum % 11);
  if (check >= 10) check = 0;
  return parseInt(digits[10]) === check;
}

function isValidCnpj(digits: string): boolean {
  if (digits.length !== 14 || /^(\d)\1+$/.test(digits)) return false;
  const weights1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const weights2 = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += parseInt(digits[i]) * weights1[i];
  let check = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  if (parseInt(digits[12]) !== check) return false;
  sum = 0;
  for (let i = 0; i < 13; i++) sum += parseInt(digits[i]) * weights2[i];
  check = sum % 11 < 2 ? 0 : 11 - (sum % 11);
  return parseInt(digits[13]) === check;
}

function formatDocumento(digits: string): string {
  if (digits.length === 11) {
    return digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
  }
  return digits.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
}

function formatPhoneDigits(digits: string): string {
  if (digits.length === 11) return digits.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  if (digits.length === 10) return digits.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  return digits;
}

// Rate limit store (in-memory, use Redis/Upstash in production)
const rateLimitStore = new Map<string, { count: number; firstRequest: number }>();
const RATE_LIMIT_WINDOW = 60000; // 1 minuto
const RATE_LIMIT_MAX = 5; // max 5 tentativas por janela

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = rateLimitStore.get(key);
  if (!entry || now - entry.firstRequest > RATE_LIMIT_WINDOW) {
    rateLimitStore.set(key, { count: 1, firstRequest: now });
    return true;
  }
  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) return false;
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeadersRestricted });

  try {
    const body = await req.json();
    const email = normalizarEmail(body.email).slice(0, 180);
    const password = typeof body.password === 'string' ? body.password : '';
    const nome = normalizarTexto(body.nome).slice(0, 120);
    const empresa = normalizarTexto(body.empresa).slice(0, 160);
    const documento = normalizarDocumento(body.cnpj ?? body.documento);
    const celular = normalizarTelefoneBR(body.celular);
    const telefone = normalizarTelefoneBR(body.telefone);
    const cep = normalizarCep(body.cep);
    const endereco = text(body.endereco, 160);
    const numero = text(body.numero, 20);
    const complemento = text(body.complemento, 80);
    const bairro = text(body.bairro, 80);
    const cidade = text(body.cidade, 80);
    const marketingOptIn = parseBooleanoTolerante(body.marketing_opt_in);
    const plan_slug = body.plan_slug;
    const cycle = body.cycle;
    const add_notas_fiscais = body.add_notas_fiscais;
    const captchaToken = body.captchaToken;

    const billingCycle = normalizarEnum(cycle, VALID_BILLING_CYCLES, 'mensal', { monthly: 'mensal', semestral: 'semestral', semiannual: 'semestral', anual: 'anual', annual: 'anual', yearly: 'anual' });
    const addNotasFiscais = parseBooleanoTolerante(add_notas_fiscais);

    if (!email || !password || !nome || !empresa) {
      return json({ ok: false, error: 'Dados obrigatórios ausentes.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ ok: false, error: 'E-mail inválido.' });
    }
    if (password.length < 8) {
      return json({ ok: false, error: 'A senha deve ter ao menos 8 caracteres.' });
    }
    if (!(documento.length === 11 ? isValidCpf(documento) : documento.length === 14 && isValidCnpj(documento))) {
      return json({ ok: false, error: 'Informe um CPF ou CNPJ válido.' });
    }
    if (celular.length < 10 || celular.length > 11) {
      return json({ ok: false, error: 'Informe um celular válido com DDD.' });
    }
    if (telefone && (telefone.length < 10 || telefone.length > 11)) {
      return json({ ok: false, error: 'Informe um telefone fixo válido com DDD.' });
    }
    if (cep.length !== 8) {
      return json({ ok: false, error: 'Informe um CEP válido (8 dígitos).' });
    }
    if (!endereco || !numero || !bairro || !cidade) {
      return json({ ok: false, error: 'Preencha o endereço completo (rua, número, bairro e cidade).' });
    }

    const requestedSlug = normalizarEnum(plan_slug, VALID_PLAN_SLUGS, 'bronze', {
      mei: 'mei', essencial: 'bronze', profissional: 'prata', escala: 'ouro',
    });
    if (requestedSlug === 'mei' && addNotasFiscais) {
      return json({ ok: false, error: 'O Plano MEI não inclui o módulo de emissão integrada de notas fiscais. Ele inclui apoio à NFS-e pelo Portal Nacional.' }, 400);
    }

    // Rate limiting por IP e email
    const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown';
    if (!checkRateLimit(`signup_ip_${ip}`)) {
      return json({ ok: false, error: 'Muitas tentativas. Tente novamente em 1 minuto.' }, 429);
    }
    if (!checkRateLimit(`signup_email_${email}`)) {
      return json({ ok: false, error: 'Muitas tentativas para este email. Tente novamente em 1 minuto.' }, 429);
    }

    // CAPTCHA validation (Cloudflare Turnstile or hCaptcha)
    const captchaSecret = Deno.env.get('CAPTCHA_SECRET');
    if (captchaSecret) {
      if (typeof captchaToken !== 'string' || !captchaToken.trim()) {
        return json({ ok: false, error: 'Confirme o CAPTCHA para continuar.' }, 400);
      }
      try {
        const verifyUrl = `https://challenges.cloudflare.com/turnstile/v0/siteverify`;
        const verifyRes = await fetch(verifyUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ secret: captchaSecret, response: captchaToken }),
        });
        const verifyData = await verifyRes.json();
        if (!verifyData.success) {
          return json({ ok: false, error: 'CAPTCHA inválido. Tente novamente.' }, 400);
        }
      } catch (e) {
        console.error('[signup-tenant] falha ao validar CAPTCHA', e);
        return json({ ok: false, error: 'Não foi possível validar o CAPTCHA agora. Tente novamente.' }, 503);
      }
    }

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const telefonePrincipal = celular || telefone;

    // 2. Get plan
    const isTrial = false;
    const lookupSlug = requestedSlug;

    const { data: planRow, error: planErr } = await admin
      .from('subscription_plans').select('*').eq('slug', lookupSlug).maybeSingle();
    if (planErr) throw planErr;

    // Fallback espelha a tabela vigente (2026-12-28) por slug, caso o catálogo
    // não responda: exibido na landing/cadastro = gravado no snapshot da empresa.
    const FALLBACK_PLANS: Record<string, { id: null; monthly_price: number; max_users: number; max_os_per_month: number }> = {
      mei: { id: null, monthly_price: 49.90, max_users: 1, max_os_per_month: 50 },
      bronze: { id: null, monthly_price: 49.90, max_users: 2, max_os_per_month: 30 },
      prata: { id: null, monthly_price: 99.90, max_users: 5, max_os_per_month: 100 },
      ouro: { id: null, monthly_price: 199.90, max_users: 50, max_os_per_month: 2000 },
    };
    const plan = planRow ?? FALLBACK_PLANS[lookupSlug] ?? FALLBACK_PLANS.bronze;
    const orgPlan = isTrial ? 'trial' : requestedSlug;
    const monthlyFee = isTrial ? 0 : (plan.monthly_price ?? 0);

    // Rollback: qualquer falha depois de criar o usuário desfaz, em ordem
    // inversa, só o que esta tentativa criou — nova tentativa com o mesmo
    // e-mail não fica travada por usuário/organização órfãos.
    const comp = new Compensation();
    let org: { id: string };
    let checkoutToken = '';
    try {
    // 1. Create user (email_confirm: false para enviar email de confirmação)
    const { data: created, error: userErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: { nome, celular: telefonePrincipal, empresa },
    });
    if (userErr || !created.user) throw userErr || new Error('Falha ao criar usuário');
    const userId = created.user.id;
    comp.registrar('apagar usuário criado', async () => {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    });

    // 3. Create organization (com dados completos de contato/endereço para marketing e cobrança)
    const orgSlug = empresa.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) + '-' + Math.random().toString(36).slice(2, 6);
    const { data: orgData, error: orgErr } = await admin
      .from('organizations').insert({
        owner_id: userId, name: empresa, slug: orgSlug,
        telefone: telefone || null, celular: celular || null,
        email_contato: email, documento,
        cep, endereco, numero, complemento: complemento || null, bairro, cidade,
        marketing_opt_in: marketingOptIn,
        marketing_opt_in_at: marketingOptIn ? new Date().toISOString() : null,
        plan: orgPlan,
        plan_id: isTrial ? null : plan.id ?? null,
        status: 'trial', subscription_status: 'trial',
        trial_ends_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        billing_cycle: billingCycle,
        monthly_fee: monthlyFee, max_users: plan.max_users ?? 3, max_os_per_month: plan.max_os_per_month ?? 100,
      }).select().single();
    if (orgErr || !orgData) throw orgErr || new Error('Falha ao criar organização');
    org = orgData;
    comp.registrar('apagar organização criada', async () => {
      const { error } = await admin.from('organizations').delete().eq('id', org.id);
      if (error) throw error;
    });

    // Sessão pública: somente o hash do token é armazenado no banco.
    // Formato unificado com o public-checkout (ver _shared/checkout-token.ts).
    checkoutToken = gerarTokenCheckout();
    const { error: checkoutError } = await admin.from('checkout_sessions').insert({
      organization_id: org.id,
      plan_slug: isTrial ? 'bronze' : requestedSlug,
      billing_cycle: billingCycle,
      add_notas_fiscais: addNotasFiscais,
      token_hash: await hashTokenCheckout(checkoutToken),
      status: 'created',
      expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
    if (checkoutError) throw checkoutError;
    comp.registrar('apagar sessão de checkout', async () => {
      const { error } = await admin.from('checkout_sessions').delete().eq('organization_id', org.id);
      if (error) throw error;
    });

    // 4. Profile
    const { error: profileErr } = await admin.from('profiles').upsert(
      { id: userId, email, nome, telefone: telefonePrincipal || null, organization_id: org.id },
      { onConflict: 'id' }
    );
    if (profileErr) throw profileErr;
    comp.registrar('apagar perfil criado', async () => {
      const { error } = await admin.from('profiles').delete().eq('id', userId);
      if (error) throw error;
    });

    const { data: savedProfile, error: savedProfileErr } = await admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle();
    if (savedProfileErr) throw savedProfileErr;
    if (!savedProfile?.organization_id) {
      const { error: fixErr } = await admin.from('profiles').update({ organization_id: org.id }).eq('id', userId);
      if (fixErr) throw fixErr;
    }

    // 5. Role admin
    await admin.from('user_roles').delete().eq('user_id', userId);
    const { error: roleErr } = await admin.from('user_roles').insert({ user_id: userId, role: 'admin' });
    if (roleErr) throw roleErr;
    comp.registrar('apagar papel criado', async () => {
      const { error } = await admin.from('user_roles').delete().eq('user_id', userId);
      if (error) throw error;
    });

    // 6. user_permissions
    const { error: permErr } = await admin.from('user_permissions').upsert(
      { user_id: userId, acesso_os: true, acesso_estoque: true, acesso_financeiro: true },
      { onConflict: 'user_id' }
    );
    if (permErr) throw permErr;
    comp.registrar('apagar permissões criadas', async () => {
      const { error } = await admin.from('user_permissions').delete().eq('user_id', userId);
      if (error) throw error;
    });

    // 7. empresa_config
    const enderecoCompleto = [
      `${endereco}, ${numero}`,
      complemento ? complemento : null,
      bairro,
      `${cidade} - CEP ${cep.replace(/(\d{5})(\d{3})/, '$1-$2')}`,
    ].filter(Boolean).join(', ');
    const { error: cfgErr } = await admin.from('empresa_config').insert({
      owner_id: userId, organization_id: org.id, nome_empresa: empresa,
      cnpj: formatDocumento(documento), telefone: formatPhoneDigits(telefonePrincipal),
      endereco: enderecoCompleto, responsavel: nome,
    });
    if (cfgErr) throw cfgErr;
    comp.registrar('apagar empresa_config criada', async () => {
      const { error } = await admin.from('empresa_config').delete().eq('organization_id', org.id);
      if (error) throw error;
    });

    } catch (signupErr) {
      const falhas = await comp.desfazer();
      if (falhas.length > 0) {
        console.error('[signup-tenant] rollback incompleto', falhas);
        throw new Error(
          `${signupErr instanceof Error ? signupErr.message : 'Falha no cadastro'} (rollback incompleto: ${falhas.join(', ')})`,
        );
      }
      throw signupErr;
    }

    return json({
      ok: true, organization_id: org.id, plan: orgPlan, cycle: billingCycle,
      add_notas_fiscais: addNotasFiscais, emailConfirmed: false,
      checkout_token: checkoutToken,
    });
  } catch (e: any) {
    console.error('[signup-tenant] erro', e);
    return json({ ok: false, error: e?.message || 'Erro inesperado' });
  }
});
