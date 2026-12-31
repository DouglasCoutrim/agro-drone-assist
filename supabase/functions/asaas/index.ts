import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { loadPlatformAsaasConfig } from "../_shared/platform-asaas.ts";
import { verificarAcessoUsuario } from "../_shared/user-access.ts";
import {
  ErroOperacaoIdempotente, concluirOperacaoIdempotente, falharOperacaoIdempotente,
  iniciarOperacaoIdempotente, mensagemErroOperacao, referenciaExternaIdempotente,
  registrarRecursoOperacaoIdempotente,
} from "../_shared/idempotencia-operacao.ts";

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Sessão expirada. Entre novamente.' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const token = authHeader.replace('Bearer ', '');
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims(token);

  if (claimsError || !claimsData?.claims) {
    return new Response(JSON.stringify({ error: 'Sessão expirada. Entre novamente.' }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const userId = claimsData.claims.sub as string;

  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);
  const { data: roleData } = await serviceClient
    .from('user_roles').select('role').eq('user_id', userId).in('role', ['admin', 'tecnico']).limit(1).maybeSingle();

  const { data: platformAdmin } = await serviceClient
    .from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();

  const userRole = roleData?.role;
  const isPlatformAdmin = !!platformAdmin;
  if (!isPlatformAdmin && (!userRole || !['admin', 'tecnico'].includes(userRole))) {
    return new Response(JSON.stringify({ error: 'Você não tem permissão para esta ação.' }), {
      status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  // Resolve a chave da ORGANIZAÇÃO (nunca a chave global da plataforma).
  const { data: profile } = await serviceClient
    .from('profiles').select('organization_id').eq('id', userId).maybeSingle();
  const orgId = profile?.organization_id || null;

  let asaasKey = '';
  let asaasEnv = '';
  if (orgId) {
    const { data: cfg } = await serviceClient
      .from('empresa_config')
      .select('gateway_clientes, gateway_clientes_credentials')
      .eq('organization_id', orgId)
      .maybeSingle();
    let creds: any = cfg?.gateway_clientes_credentials || {};
    if (cfg?.gateway_clientes === 'asaas') {
      const { data: credRow } = await serviceClient
        .from('empresa_gateway_credenciais')
        .select('chave_json')
        .eq('organization_id', orgId)
        .eq('gateway_tipo', 'asaas')
        .maybeSingle();
      const stored = credRow?.chave_json as any;
      if (stored?.api_key) creds = stored;
    }
    if (cfg?.gateway_clientes === 'asaas' && creds?.api_key) {
      asaasKey = creds.api_key;
      asaasEnv = creds.asaas_environment === 'sandbox' ? 'sandbox' : 'producao';
    }
  }

  // Fallback apenas para platform admins (operação global da plataforma).
  if (!asaasKey && isPlatformAdmin) {
    const platformAsaas = await loadPlatformAsaasConfig(serviceClient);
    if (platformAsaas) {
      asaasKey = platformAsaas.chave;
      asaasEnv = platformAsaas.ambiente;
    }
  }

  if (!asaasKey) {
    return new Response(JSON.stringify({ error: 'Gateway Asaas não configurado para esta organização' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const baseUrl = asaasEnv === 'sandbox'
    ? 'https://api-sandbox.asaas.com/v3'
    : 'https://api.asaas.com/v3';

  const asaasHeaders = {
    'Content-Type': 'application/json',
    'access_token': asaasKey,
  };

  // Garante que operações de escrita estejam escopadas à organização do chamador.
  const requireOrg = () => {
    if (!orgId) {
      return new Response(JSON.stringify({ error: 'Sem organização associada' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    return null;
  };

  const url = new URL(req.url);

  // Parse body once if present (invoke always sends JSON POST)
  let body: any = {};
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    try { body = await req.json(); } catch { body = {}; }
  }

  // Accept action/params from body OR query string (backward compat)
  const action = body.action || url.searchParams.get('action');
  const getParam = (k: string) => body[k] ?? url.searchParams.get(k);

  // Escrita de cobrança do tenant exige empresa ativa (bloqueada/cancelada/
  // trial vencido não opera). Leitura e platform admin seguem livres, e o
  // checkout de regularização é outra função (create-subscription-checkout).
  const ACOES_ESCRITA = ['create_customer', 'create_payment', 'delete_payment'];
  if (!isPlatformAdmin && orgId && ACOES_ESCRITA.includes(action)) {
    const acesso = await verificarAcessoUsuario(serviceClient, userId, orgId, {
      allowedRoles: ['admin', 'tecnico'], href: '/cobrancas',
    });
    if (!acesso.allowed) {
      return new Response(JSON.stringify({ error: acesso.message }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }

  try {
    if (action === 'create_customer') {
      const orgGuard = requireOrg();
      if (orgGuard) return orgGuard;
      const cleanCpfCnpj = body.cpfCnpj ? body.cpfCnpj.replace(/[.\-/\s]/g, '') : undefined;
      const customerData = {
        name: body.name,
        email: body.email || undefined,
        mobilePhone: body.phone || undefined,
        cpfCnpj: cleanCpfCnpj,
        postalCode: body.postalCode || undefined,
        address: body.address || undefined,
        addressNumber: body.addressNumber || undefined,
        province: body.province || undefined,
        externalReference: body.externalReference || undefined,
      };

      const res = await fetch(`${baseUrl}/customers`, {
        method: 'POST',
        headers: asaasHeaders,
        body: JSON.stringify(customerData),
      });
      const data = await res.json();

      if (!res.ok && data.errors) {
        const cpfError = data.errors.find((e: any) =>
          e.description?.toLowerCase().includes('cpfcnpj') ||
          e.description?.toLowerCase().includes('já existe') ||
          e.description?.toLowerCase().includes('already') ||
          e.code === 'invalid_cpfCnpj_duplicate'
        );

        if (cpfError && cleanCpfCnpj) {
          const searchRes = await fetch(
            `${baseUrl}/customers?cpfCnpj=${cleanCpfCnpj}`,
            { headers: asaasHeaders }
          );
          const searchData = await searchRes.json();

          if (searchData.data && searchData.data.length > 0) {
            return new Response(JSON.stringify(searchData.data[0]), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
              status: 200,
            });
          }
        }
      }

      return new Response(JSON.stringify(data), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        status: res.status,
      });
    }

    if (action === 'list_customers') {
      const search = getParam('search') || '';
      const res = await fetch(`${baseUrl}/customers?name=${encodeURIComponent(search)}&limit=50`, { headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'create_payment') {
      const orgGuard = requireOrg();
      if (orgGuard) return orgGuard;
      const conteudo = {
        customer: body.customer,
        billingType: body.billingType,
        value: Number(body.value),
        dueDate: body.dueDate,
        description: body.description || null,
        externalReference: body.externalReference || null,
      };
      let claim;
      try {
        claim = await iniciarOperacaoIdempotente(serviceClient, {
          organizationId: orgId!,
          userId,
          operacao: 'criar_cobranca_asaas',
          chave: body.chave_idempotencia,
          conteudo,
        });
      } catch (e) {
        if (e instanceof ErroOperacaoIdempotente && e.jaExecutado) {
          return new Response(JSON.stringify({
            ...(e.resultado || {}), ja_executado: true, processando: !!e.processando,
            error: e.processando ? e.message : undefined,
          }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: e.processando ? 409 : 200 });
        }
        throw e;
      }
      const alvo = typeof body.externalReference === 'string' && /^[0-9a-f-]{36}$/i.test(body.externalReference)
        ? body.externalReference : null;
      const referencia = referenciaExternaIdempotente('cobranca-asaas', claim.hashConteudo, alvo);
      let data: any = null;
      if (claim.retomada) {
        const busca = await fetch(`${baseUrl}/payments?externalReference=${encodeURIComponent(referencia)}&limit=1`, {
          headers: asaasHeaders,
        });
        const encontrada = await busca.json().catch(() => ({}));
        data = encontrada?.data?.[0] || null;
      }
      if (!data) {
        const res = await fetch(`${baseUrl}/payments`, {
          method: 'POST',
          headers: asaasHeaders,
          body: JSON.stringify({
            customer: body.customer,
            billingType: body.billingType,
            value: body.value,
            dueDate: body.dueDate,
            description: body.description || undefined,
            externalReference: referencia,
          }),
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok || data.errors || !data.id) {
          if (res.status >= 400 && res.status < 500 && res.status !== 429) {
            await falharOperacaoIdempotente(serviceClient, claim, 'asaas_recusou_cobranca');
            return new Response(JSON.stringify({ error: 'O Asaas recusou esta cobrança. Confira cliente, valor e vencimento.' }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400,
            });
          }
          return new Response(JSON.stringify({
            error: 'Não foi possível confirmar a cobrança no Asaas. Aguarde e tente novamente; a mesma tentativa não será duplicada.',
            processando: true,
          }), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 503 });
        }
      }
      const resultado = {
        id: data.id,
        customer: data.customer,
        billingType: data.billingType,
        value: data.value,
        dueDate: data.dueDate,
        status: data.status,
        invoiceUrl: data.invoiceUrl,
        bankSlipUrl: data.bankSlipUrl,
        description: data.description,
        externalReference: data.externalReference,
      };
      await registrarRecursoOperacaoIdempotente(serviceClient, claim, 'cobranca_asaas', data.id, resultado);
      await concluirOperacaoIdempotente(serviceClient, claim, 'cobranca_asaas', data.id, resultado);
      return new Response(JSON.stringify(resultado), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200 });
    }

    if (action === 'list_payments') {
      const status = getParam('status') || '';
      const offset = getParam('offset') || '0';
      const limit = getParam('limit') || '50';
      let fetchUrl = `${baseUrl}/payments?offset=${offset}&limit=${limit}`;
      if (status) fetchUrl += `&status=${status}`;
      const res = await fetch(fetchUrl, { headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'get_payment') {
      const paymentId = getParam('id');
      if (!paymentId) return new Response(JSON.stringify({ error: 'Informe a cobrança.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const res = await fetch(`${baseUrl}/payments/${paymentId}`, { headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'pix_qrcode') {
      const paymentId = getParam('id');
      if (!paymentId) return new Response(JSON.stringify({ error: 'Informe a cobrança.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const res = await fetch(`${baseUrl}/payments/${paymentId}/pixQrCode`, { headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'delete_payment') {
      const paymentId = getParam('id');
      if (!paymentId) return new Response(JSON.stringify({ error: 'Informe a cobrança.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const res = await fetch(`${baseUrl}/payments/${paymentId}`, { method: 'DELETE', headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: res.status });
    }

    if (action === 'payment_link') {
      const paymentId = getParam('id');
      if (!paymentId) return new Response(JSON.stringify({ error: 'Informe a cobrança.' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      const res = await fetch(`${baseUrl}/payments/${paymentId}/identificationField`, { headers: asaasHeaders });
      const data = await res.json();
      return new Response(JSON.stringify(data), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Ação não reconhecida.' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('[asaas] erro inesperado', error);
    const status = error instanceof ErroOperacaoIdempotente ? error.status : 500;
    return new Response(JSON.stringify({
      error: mensagemErroOperacao(error, 'Não foi possível concluir a ação. Confira o resultado antes de repetir.'),
    }), {
      status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
