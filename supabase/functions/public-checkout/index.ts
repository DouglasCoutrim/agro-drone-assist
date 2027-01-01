// Checkout público de assinatura (link compartilhável para pagar a mensalidade).
//
// Ações:
//  - create  → requer JWT de administrador da organização; cria a sessão de checkout e devolve o link.
//  - info    → público; autenticado pelo token do link; mostra plano, ciclo, valor e pagamento existente.
//  - update  → público; autenticado pelo token; troca plano/ciclo/add-on de sessão ainda sem cobrança (onboarding).
//  - charge  → público; cria (ou reaproveita) cliente e cobrança no Asaas e devolve PIX/boleto.
//  - status  → público; usado pelo polling da página até o pagamento ser confirmado.
//
// O token do link nunca é gravado em texto puro: a tabela guarda apenas o SHA-256.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { loadPlatformAsaasConfig } from '../_shared/platform-asaas.ts';
import { cancelarFaturasEmAberto } from '../_shared/platform-invoices.ts';
import {
  cancelPlatformSubscription,
  createPlatformSubscription,
  findSubscriptionPayment,
} from '../_shared/asaas-subscription.ts';
import {
  formatoTokenCheckoutValido,
  gerarTokenCheckout,
  hashTokenCheckout,
  hashesParaBuscaCheckout,
} from '../_shared/checkout-token.ts';
import { validarAtualizacaoSessaoCheckout } from '../_shared/checkout-session-update.ts';
import {
  CLAIM_LEASE_MS,
  cobrancaSubstituivel,
  marcadorClaim,
  podeClaimSessaoCheckout,
  referenciaAssinaturaCheckout,
  type SessaoClaim,
} from '../_shared/checkout-idempotency.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const PLANOS_VALIDOS = ['mei', 'bronze', 'prata', 'ouro'];
const CICLOS: Record<string, { meses: number; desconto: number; rotulo: string }> = {
  mensal: { meses: 1, desconto: 0, rotulo: 'mensal' },
  semestral: { meses: 6, desconto: 0.10, rotulo: 'semestral' },
  anual: { meses: 12, desconto: 0.20, rotulo: 'anual' },
};
const DIAS_VALIDADE_LINK = 7;
const DIAS_VENCIMENTO = 3;

// Rate limit simples por isolate (protege o link público contra varredura de token).
const tentativas = new Map<string, { n: number; inicio: number }>();
function dentroDoLimite(chave: string, max = 30, janela = 60000): boolean {
  const agora = Date.now();
  const atual = tentativas.get(chave);
  if (!atual || agora - atual.inicio > janela) {
    tentativas.set(chave, { n: 1, inicio: agora });
    return true;
  }
  atual.n += 1;
  return atual.n <= max;
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });
}

function calcularValor(monthlyPrice: number, ciclo: string): number {
  const cfg = CICLOS[ciclo] || CICLOS.mensal;
  return Number((Number(monthlyPrice) * cfg.meses * (1 - cfg.desconto)).toFixed(2));
}

function vencimentoPrevisto(): string {
  const d = new Date();
  d.setDate(d.getDate() + DIAS_VENCIMENTO);
  return d.toISOString().slice(0, 10);
}

function competenciaAtual(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function apenasDigitos(valor: unknown): string {
  return String(valor ?? '').replace(/\D/g, '');
}

type Pagador = { nome: string; cpfCnpj: string; email: string; telefone: string };

function normalizarPagador(body: any): Pagador {
  return {
    nome: String(body?.nome ?? '').trim(),
    cpfCnpj: apenasDigitos(body?.cpfCnpj),
    email: String(body?.email ?? '').trim().toLowerCase(),
    telefone: apenasDigitos(body?.telefone),
  };
}

function validarPagador(p: Pagador): string | null {
  if (p.nome.length < 3) return 'Informe o nome completo de quem está pagando.';
  if (![11, 14].includes(p.cpfCnpj.length)) return 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) return 'Informe um e-mail válido para receber o comprovante.';
  if (p.telefone && p.telefone.length < 10) return 'Telefone incompleto: informe DDD + número.';
  return null;
}

async function buscarPlano(admin: any, slug: string) {
  // Plano desativado no painel administrativo deixa de ser vendável (inclusive links já emitidos).
  const { data } = await admin
    .from('subscription_plans')
    .select('id, slug, name, monthly_price, max_users, max_os_per_month')
    .eq('slug', slug)
    .eq('active', true)
    .maybeSingle();
  return data;
}

type OrgCobranca = { id?: string; documento?: string | null; asaas_customer_id?: string | null };

async function garantirCliente(base: string, chave: string, pagador: Pagador, org: OrgCobranca) {
  const headers = { 'access_token': chave, 'Content-Type': 'application/json' };
  const organizationId = org.id ?? '';

  // Reaproveita o cliente já vinculado à empresa quando quem paga é a própria empresa
  // (mesmo CPF/CNPJ do cadastro ou empresa sem documento).
  const documentoOrg = apenasDigitos(org.documento);
  if (org.asaas_customer_id && (!documentoOrg || documentoOrg === pagador.cpfCnpj)) {
    return { id: org.asaas_customer_id };
  }

  const busca = await fetch(`${base}/customers?cpfCnpj=${pagador.cpfCnpj}`, { headers })
    .then((r) => r.json())
    .catch(() => null);
  const existente = busca?.data?.[0];
  if (existente?.id) return existente;

  return await fetch(`${base}/customers`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: pagador.nome,
      email: pagador.email || undefined,
      mobilePhone: pagador.telefone || undefined,
      cpfCnpj: pagador.cpfCnpj,
      externalReference: `org:${organizationId}`,
    }),
  }).then((r) => r.json()).catch(() => null);
}

async function detalhesCobranca(base: string, chave: string, chargeId: string) {
  const headers = { 'access_token': chave };
  const [pgto, pix] = await Promise.all([
    fetch(`${base}/payments/${chargeId}`, { headers }).then((r) => r.json()).catch(() => null),
    fetch(`${base}/payments/${chargeId}/pixQrCode`, { headers }).then((r) => r.json()).catch(() => null),
  ]);
  if (!pgto?.id) return null;
  return {
    id: pgto.id,
    status: pgto.status ?? null,
    valor: pgto.value ?? null,
    vencimento: pgto.dueDate ?? null,
    invoice_url: pgto.invoiceUrl ?? null,
    bank_slip_url: pgto.bankSlipUrl ?? null,
    barcode: pgto.identificationField ?? null,
    pix_payload: pix?.payload ?? null,
    pix_qr_image: pix?.encodedImage ?? null,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );

  try {
    const body = await req.json().catch(() => ({}));

    if (body?.action === 'create') return await criarSessao(req, admin, body);

    if (['info', 'charge', 'status', 'update'].includes(body?.action)) {
      const ip = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'desconhecido';
      if (!dentroDoLimite(`checkout_${ip}`)) {
        return json({ error: 'Muitas tentativas. Aguarde um minuto e tente novamente.' }, 429);
      }
      return await acoesPublicas(admin, body);
    }

    return json({ error: 'Ação inválida' }, 400);
  } catch (e: any) {
    console.error('[public-checkout] erro inesperado', e);
    return json({ error: 'Não foi possível processar a solicitação.' }, 500);
  }
});

async function criarSessao(req: Request, admin: any, body: any) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Não autenticado' }, 401);

  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
  );
  const { data: claimsData, error: claimsError } = await userClient.auth.getClaims(authHeader.slice(7));
  const userId = claimsData?.claims?.sub as string | undefined;
  if (claimsError || !userId) return json({ error: 'Sessão inválida' }, 401);

  const { plan_slug, cycle } = body;
  if (!PLANOS_VALIDOS.includes(plan_slug)) return json({ error: 'Plano inválido' }, 400);
  if (!CICLOS[cycle]) return json({ error: 'Ciclo inválido' }, 400);

  const { data: profile } = await admin
    .from('profiles').select('organization_id').eq('id', userId).maybeSingle();
  if (!profile?.organization_id) return json({ error: 'Usuário sem organização' }, 400);

  const { data: papel } = await admin
    .from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').maybeSingle();
  if (!papel) return json({ error: 'Apenas administradores podem gerar o link de pagamento' }, 403);

  const plano = await buscarPlano(admin, plan_slug);
  if (!plano) return json({ error: 'Plano não encontrado' }, 404);

  const token = gerarTokenCheckout();
  const expiresAt = new Date(Date.now() + DIAS_VALIDADE_LINK * 86400000).toISOString();

  const { error: insertError } = await admin.from('checkout_sessions').insert({
    organization_id: profile.organization_id,
    plan_slug,
    billing_cycle: cycle,
    token_hash: await hashTokenCheckout(token),
    status: 'created',
    expires_at: expiresAt,
  });
  if (insertError) throw insertError;

  const origem = req.headers.get('origin') || Deno.env.get('APP_PUBLIC_URL') || 'https://livreos.net';

  return json({
    ok: true,
    token,
    url: new URL(`/checkout/${token}`, origem).href,
    expires_at: expiresAt,
    plano: {
      slug: plano.slug,
      nome: plano.name,
      mensal: plano.monthly_price,
      max_users: plano.max_users,
      max_os_per_month: plano.max_os_per_month,
    },
    ciclo: cycle,
    valor: calcularValor(plano.monthly_price, cycle),
  });
}

async function acoesPublicas(admin: any, body: any) {
  const token = body?.token;
  // Aceita o formato atual (hex 64) e o legado do cadastro (base64url 43),
  // para links já emitidos continuarem funcionando (ver _shared/checkout-token.ts).
  if (!formatoTokenCheckoutValido(token)) {
    return json({ error: 'Link de pagamento inválido' }, 400);
  }

  const { data: sessao } = await admin
    .from('checkout_sessions').select('*').in('token_hash', await hashesParaBuscaCheckout(token)).maybeSingle();
  if (!sessao) return json({ error: 'Link de pagamento inválido ou já removido' }, 404);

  if (sessao.status === 'cancelled') return json({ error: 'Este link de pagamento foi cancelado.' }, 410);

  if (sessao.status !== 'paid' && new Date(sessao.expires_at).getTime() < Date.now()) {
    if (sessao.status !== 'expired') {
      await admin.from('checkout_sessions').update({ status: 'expired' }).eq('id', sessao.id);
    }
    return json({ error: 'Este link expirou. Solicite um novo link para a sua empresa.' }, 410);
  }

  if (body.action === 'info') return await infoSessao(admin, sessao);
  if (body.action === 'charge') return await gerarCobranca(admin, sessao, body);
  if (body.action === 'update') return await atualizarSessao(admin, sessao, body);
  return await statusSessao(admin, sessao);
}

// Onboarding: persiste a troca de plano/ciclo/add-on na sessão ainda sem
// cobrança, para o checkout cobrar exatamente o que foi escolhido na tela.
// Empresa ainda em trial acompanha a escolha (testa o plano que escolheu);
// empresa já pagante só muda de plano após pagamento confirmado (webhook).
async function atualizarSessao(
  admin: ReturnType<typeof createClient>,
  sessao: { id: string; organization_id?: string | null; status?: string | null; asaas_charge_id?: string | null },
  body: Record<string, unknown>,
) {
  const resultado = validarAtualizacaoSessaoCheckout(sessao, body ?? {});
  if (!resultado.ok) return json({ error: resultado.erro }, resultado.status);

  const plano = await buscarPlano(admin, resultado.atualizacao.plan_slug);
  if (!plano) return json({ error: 'Plano indisponível. Fale com o suporte.' }, 409);

  const { error } = await admin
    .from('checkout_sessions')
    .update(resultado.atualizacao)
    .eq('id', sessao.id)
    .eq('status', 'created')
    .is('asaas_charge_id', null);
  if (error) throw error;

  if (sessao.organization_id) {
    const { data: org } = await admin
      .from('organizations')
      .select('status, subscription_status')
      .eq('id', sessao.organization_id)
      .maybeSingle();
    if (org?.status === 'trial' || org?.subscription_status === 'trial') {
      const { error: orgError } = await admin
        .from('organizations')
        .update({
          plan: resultado.atualizacao.plan_slug,
          plan_id: plano.id ?? null,
          monthly_fee: plano.monthly_price,
          max_users: plano.max_users,
          max_os_per_month: plano.max_os_per_month,
          billing_cycle: resultado.atualizacao.billing_cycle,
          plan_features_snapshot: null,
        })
        .eq('id', sessao.organization_id);
      if (orgError) throw orgError;
    }
  }

  return json({
    ok: true,
    plano: resultado.atualizacao.plan_slug,
    ciclo: resultado.atualizacao.billing_cycle,
    add_notas_fiscais: resultado.atualizacao.add_notas_fiscais,
    valor: calcularValor(plano.monthly_price, resultado.atualizacao.billing_cycle),
  });
}

async function infoSessao(admin: any, sessao: any) {
  const plano = await buscarPlano(admin, sessao.plan_slug);
  if (!plano) return json({ error: 'Plano indisponível. Fale com o suporte.' }, 409);

  const { data: org } = await admin
    .from('organizations')
    .select('name, owner_id, telefone, celular, documento, email_contato, asaas_customer_id')
    .eq('id', sessao.organization_id)
    .maybeSingle();
  const { data: cfg } = await admin
    .from('empresa_config').select('cnpj, telefone').eq('organization_id', sessao.organization_id).maybeSingle();
  const { data: dono } = await admin
    .from('profiles').select('email, nome').eq('id', org?.owner_id).maybeSingle();

  const asaas = await loadPlatformAsaasConfig(admin);
  const pagamento = sessao.asaas_charge_id && asaas
    ? await detalhesCobranca(asaas.base, asaas.chave, sessao.asaas_charge_id)
    : null;

  return json({
    ok: true,
    status: sessao.status,
    empresa: org?.name ?? null,
    plano: {
      slug: plano.slug,
      nome: plano.name,
      mensal: plano.monthly_price,
      max_users: plano.max_users,
      max_os_per_month: plano.max_os_per_month,
    },
    ciclo: sessao.billing_cycle,
    add_notas_fiscais: Boolean(sessao.add_notas_fiscais),
    valor: calcularValor(plano.monthly_price, sessao.billing_cycle),
    vencimento: vencimentoPrevisto(),
    expira_em: sessao.expires_at,
    sugestao: {
      nome: org?.name ?? dono?.nome ?? '',
      cpfCnpj: cfg?.cnpj ?? org?.documento ?? '',
      email: dono?.email ?? org?.email_contato ?? '',
      telefone: org?.celular ?? cfg?.telefone ?? org?.telefone ?? '',
    },
    pagamento,
  });
}

async function statusSessao(admin: any, sessao: any) {
  let faturaStatus: string | null = null;
  let pagoEm: string | null = null;
  if (sessao.invoice_id) {
    const { data: fatura } = await admin
      .from('tenant_invoices').select('status, pago_em').eq('id', sessao.invoice_id).maybeSingle();
    faturaStatus = fatura?.status ?? null;
    pagoEm = fatura?.pago_em ?? null;
  }
  return json({
    ok: true,
    status: sessao.status,
    pago_em: sessao.completed_at ?? pagoEm,
    fatura_status: faturaStatus,
  });
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Claim atômico da sessão para gerar cobrança (idempotência): o update
 * condicional só passa para uma requisição; as concorrentes reaproveitam
 * a cobrança gerada ou recebem 409. O marcador em `last_error` identifica
 * o dono do claim e o lease (updated_at) permite retomar se o processo
 * morrer no meio. Ver _shared/checkout-idempotency.ts.
 */
async function claimSessaoParaCobranca(
  admin: ReturnType<typeof createClient>,
  sessao: SessaoClaim & { id: string },
  cobrancaAntigaSubstituivel: boolean,
): Promise<string | null> {
  if (!podeClaimSessaoCheckout(sessao, { cobrancaAntigaSubstituivel })) return null;

  const claim = marcadorClaim(crypto.randomUUID());
  const leaseLimite = new Date(Date.now() - CLAIM_LEASE_MS).toISOString();
  let query = admin
    .from('checkout_sessions')
    .update({ status: 'awaiting_payment', last_error: claim })
    .eq('id', sessao.id);

  if (!sessao.asaas_charge_id && (sessao.status === 'created' || sessao.status === 'failed')) {
    query = query.in('status', ['created', 'failed']).is('asaas_charge_id', null);
  } else if (!sessao.asaas_charge_id) {
    // Claim expirado de processo que morreu gerando a cobrança.
    query = query.eq('status', 'awaiting_payment').is('asaas_charge_id', null).lt('updated_at', leaseLimite);
  } else {
    // Substituição de cobrança estornada/contestada/removida: só assume se
    // a cobrança antiga continua sendo a mesma e não há claim vigente.
    query = query
      .in('status', ['awaiting_payment', 'failed'])
      .eq('asaas_charge_id', sessao.asaas_charge_id)
      .or(`last_error.is.null,last_error.not.like.claim:*,updated_at.lt.${leaseLimite}`);
  }

  const { data, error } = await query.select('id').maybeSingle();
  if (error) throw error;
  return data?.id ? claim : null;
}

/** Recupera assinatura já criada para esta sessão (retry após falha no meio). */
async function recuperarAssinaturaDaSessao(
  asaas: { base: string; chave: string },
  referencia: string,
): Promise<{ id: string } | null> {
  const body: { data?: unknown } | null = await fetch(
    `${asaas.base}/subscriptions?externalReference=${encodeURIComponent(referencia)}&limit=10`,
    { headers: { access_token: asaas.chave } },
  ).then((r) => r.json()).catch(() => null);
  const lista = Array.isArray(body?.data) ? body.data : [];
  const encontrada = lista.find(
    (a): a is { id: string; externalReference: string; status?: string } =>
      typeof a === 'object' && a !== null
      && (a as { externalReference?: unknown }).externalReference === referencia
      && (a as { status?: unknown }).status !== 'INACTIVE'
      && typeof (a as { id?: unknown }).id === 'string',
  );
  return encontrada ? { id: encontrada.id } : null;
}

async function gerarCobranca(admin: any, sessao: any, body: any) {
  if (sessao.status === 'paid') return json({ ok: true, status: 'paid', pagamento: null });

  const asaas = await loadPlatformAsaasConfig(admin);
  if (!asaas) {
    console.error('[public-checkout] credencial Asaas da plataforma ausente');
    return json({ error: 'Pagamento indisponível no momento. Fale com o suporte.' }, 503);
  }

  let antigaSubstituivel = false;
  if (sessao.asaas_charge_id) {
    const existente = await detalhesCobranca(asaas.base, asaas.chave, sessao.asaas_charge_id);
    if (!existente) {
      // Não deu para confirmar a cobrança existente: gerar outra aqui é o
      // caminho para cobrança em dobro. Pede retry.
      return json({ error: 'Não foi possível confirmar a cobrança existente. Tente novamente em instantes.' }, 503);
    }
    if (!cobrancaSubstituivel(existente.status)) {
      return json({
        ok: true,
        status: sessao.status,
        valor: existente.valor,
        vencimento: existente.vencimento,
        pagamento: existente,
      });
    }
    antigaSubstituivel = true;
  }

  const pagador = normalizarPagador(body);
  const erroPagador = validarPagador(pagador);
  if (erroPagador) return json({ error: erroPagador }, 400);

  const plano = await buscarPlano(admin, sessao.plan_slug);
  if (!plano) return json({ error: 'Plano indisponível. Fale com o suporte.' }, 409);

  const valor = calcularValor(plano.monthly_price, sessao.billing_cycle);
  const vencimento = vencimentoPrevisto();
  const competencia = competenciaAtual();

  // Idempotência: só uma requisição gera a cobrança desta sessão.
  const claim = await claimSessaoParaCobranca(admin, sessao, antigaSubstituivel);
  if (!claim) {
    // Concorrente gerando (ou já gerou): aguarda um pouco e devolve a
    // cobrança existente em vez de criar outra.
    for (let i = 0; i < 8; i++) {
      await sleep(500);
      const { data: atual } = await admin
        .from('checkout_sessions').select('*').eq('id', sessao.id).maybeSingle();
      if (atual?.status === 'paid') return json({ ok: true, status: 'paid', pagamento: null });
      if (atual?.asaas_charge_id && atual.asaas_charge_id !== sessao.asaas_charge_id) {
        const pagamento = await detalhesCobranca(asaas.base, asaas.chave, atual.asaas_charge_id);
        if (pagamento && !cobrancaSubstituivel(pagamento.status)) {
          return json({ ok: true, status: atual.status, valor: pagamento.valor, vencimento: pagamento.vencimento, pagamento });
        }
      }
      if (atual?.status === 'failed') break;
    }
    return json({ error: 'A cobrança deste link está sendo gerada. Aguarde alguns segundos e tente novamente.' }, 409);
  }

  const falharClaim = async (detalhe: string) => {
    await admin.from('checkout_sessions')
      .update({ status: 'failed', last_error: detalhe })
      .eq('id', sessao.id)
      .eq('last_error', claim);
  };

  try {
    const { data: org } = await admin
      .from('organizations')
      .select('id, documento, asaas_customer_id, asaas_subscription_id')
      .eq('id', sessao.organization_id)
      .maybeSingle();

    const cliente = await garantirCliente(asaas.base, asaas.chave, pagador, org ?? { id: sessao.organization_id });
    if (!cliente?.id) {
      const detalhe = cliente?.errors?.[0]?.description;
      console.error('[public-checkout] falha ao criar cliente Asaas', detalhe);
      await falharClaim(detalhe || 'Falha ao criar o cliente de cobrança');
      return json({ error: detalhe || 'Não foi possível gerar a cobrança. Confira os dados informados.' }, 400);
    }

    // Cancela cobranças em aberto da mesma competência antes de emitir a nova
    // (exceto a fatura desta sessão, que será reaproveitada).
    await cancelarFaturasEmAberto(admin, asaas, sessao.organization_id, competencia, {
      exceptId: sessao.invoice_id ?? undefined,
      motivo: 'Substituída por nova cobrança do link de pagamento.',
    });

    // Assinatura recorrente no Asaas (UNDEFINED: quem paga escolhe cartão, PIX ou boleto na página).
    // externalReference único por sessão: retry após falha no meio recupera
    // a assinatura já criada em vez de criar uma segunda.
    const referencia = referenciaAssinaturaCheckout(sessao.organization_id, competencia, sessao.id);
    let assinatura = await recuperarAssinaturaDaSessao(asaas, referencia);
    if (!assinatura?.id) {
      assinatura = await createPlatformSubscription(asaas, {
        customer: cliente.id,
        billingType: 'UNDEFINED',
        cycle: sessao.billing_cycle,
        value: valor,
        nextDueDate: vencimento,
        description: `Assinatura ${plano.name} - plano ${sessao.billing_cycle}`,
        externalReference: referencia,
      });
    }

    if (!assinatura.id) {
      const detalhe = assinatura.error;
      console.error('[public-checkout] falha ao criar assinatura Asaas', detalhe);
      await falharClaim(detalhe || 'Falha ao criar a assinatura');
      return json({ error: detalhe || 'Não foi possível gerar a cobrança. Tente novamente.' }, 400);
    }

    const cobranca = await findSubscriptionPayment(asaas, assinatura.id);
    if (!cobranca?.id) {
      await cancelPlatformSubscription(asaas, assinatura.id);
      const detalhe = 'Não foi possível obter a primeira cobrança da assinatura. Tente novamente.';
      console.error('[public-checkout] primeira cobrança não encontrada para', assinatura.id);
      await falharClaim(detalhe);
      return json({ error: detalhe }, 502);
    }

    // Substitui a assinatura anterior da empresa (se houver) para não cobrar
    // em dobro. Se não der para remover a anterior, desfaz a nova e falha:
    // seguir com duas assinaturas ativas cobraria o cliente duas vezes.
    const assinaturaAnterior = org?.asaas_subscription_id ? String(org.asaas_subscription_id) : null;
    if (assinaturaAnterior && assinaturaAnterior !== assinatura.id) {
      const rem = await cancelPlatformSubscription(asaas, assinaturaAnterior);
      if (!rem.ok) {
        const desfaz = await cancelPlatformSubscription(asaas, assinatura.id);
        const detalhe = desfaz.ok
          ? 'Não foi possível substituir a assinatura anterior. Tente novamente em instantes.'
          : `Assinaturas duplicadas no Asaas (${assinaturaAnterior} e ${assinatura.id}); suporte precisa remover uma.`;
        console.error('[public-checkout] assinatura anterior não removida', assinaturaAnterior, rem.status, detalhe);
        await falharClaim(detalhe);
        return json({ error: 'Não foi possível gerar a cobrança sem duplicar a assinatura. Fale com o suporte.' }, 502);
      }
      await admin.from('organizations').update({
        asaas_subscription_id: null,
        asaas_subscription_status: null,
      }).eq('id', sessao.organization_id).eq('asaas_subscription_id', assinaturaAnterior);
    }

    const faturaPayload = {
      competencia,
      valor,
      vencimento,
      status: 'pendente',
      asaas_charge_id: cobranca.id,
      asaas_subscription_id: assinatura.id,
      payment_url: cobranca.invoiceUrl ?? null,
      bank_slip_url: cobranca.bankSlipUrl ?? null,
      barcode: cobranca.identificationField ?? null,
      billing_cycle: sessao.billing_cycle,
      plan_slug: sessao.plan_slug,
      asaas_environment: asaas.ambiente,
      failure_reason: null,
      pago_em: null,
    };

    // A sessão tem no máximo uma fatura (índice único em checkout_session_id): reaproveita a linha
    // quando já existe (ex.: tentativa anterior com a cobrança removida/estornada).
    const { data: faturaExistente, error: faturaExistenteError } = await admin
      .from('tenant_invoices')
      .select('id')
      .eq('checkout_session_id', sessao.id)
      .maybeSingle();
    if (faturaExistenteError) throw faturaExistenteError;

    let faturaId: string;
    if (faturaExistente?.id) {
      const { error: updateFaturaError } = await admin
        .from('tenant_invoices')
        .update(faturaPayload)
        .eq('id', faturaExistente.id);
      if (updateFaturaError) throw updateFaturaError;
      faturaId = faturaExistente.id;
    } else {
      const { data: fatura, error: faturaError } = await admin.from('tenant_invoices').insert({
        organization_id: sessao.organization_id,
        checkout_session_id: sessao.id,
        ...faturaPayload,
      }).select('id').single();
      if (faturaError) throw faturaError;
      faturaId = fatura.id;
    }

    const { data: sessaoAtualizada, error: sessaoError } = await admin.from('checkout_sessions').update({
      status: 'awaiting_payment',
      invoice_id: faturaId,
      asaas_customer_id: cliente.id,
      asaas_charge_id: cobranca.id,
      last_error: null,
    }).eq('id', sessao.id).eq('last_error', claim).select('id').maybeSingle();
    if (sessaoError) throw sessaoError;
    if (!sessaoAtualizada?.id) {
      // Claim perdido (lease expirou e outra requisição assumiu): a outra
      // cobrança é a válida; esta assinatura não pode ficar cobrando.
      await cancelPlatformSubscription(asaas, assinatura.id);
      return json({ error: 'A cobrança deste link já foi gerada. Atualize a página.' }, 409);
    }

    // Vincula o cliente Asaas à empresa (quando ainda não houver vínculo)
    await admin.from('organizations').update({
      asaas_customer_id: cliente.id,
      asaas_customer_synced_at: new Date().toISOString(),
      asaas_customer_error: null,
    }).eq('id', sessao.organization_id).is('asaas_customer_id', null);

    // Forma de pagamento do link público (quem paga escolhe cartão/PIX/boleto na página do Asaas).
    await admin.from('organizations')
      .update({ asaas_subscription_billing_type: 'UNDEFINED' })
      .eq('id', sessao.organization_id);

    const pagamento = await detalhesCobranca(asaas.base, asaas.chave, cobranca.id);

    return json({
      ok: true,
      status: 'awaiting_payment',
      valor,
      vencimento,
      pagamento: pagamento ?? {
        id: cobranca.id,
        status: cobranca.status ?? null,
        valor,
        vencimento,
        invoice_url: cobranca.invoiceUrl ?? null,
        bank_slip_url: cobranca.bankSlipUrl ?? null,
        barcode: cobranca.identificationField ?? null,
        pix_payload: null,
        pix_qr_image: null,
      },
    });
  } catch (e) {
    // Libera o claim para retry imediato; a assinatura já criada no Asaas é
    // recuperada pelo externalReference da sessão na próxima tentativa.
    await falharClaim('Falha ao gerar a cobrança. Tente novamente.').catch(() => null);
    throw e;
  }
}
