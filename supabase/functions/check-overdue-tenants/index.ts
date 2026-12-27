// Bloqueia tenants com faturas vencidas há mais de N dias (default 5)
// Cron exige webhook secret; sem secret, exige usuário validado e platform admin.
// Mantém verify_jwt=true no config.toml para as chamadas agendadas.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';

const corsHeadersRestricted = { 'Access-Control-Allow-Origin': 'https://iynljexyjhbkfxsurddn.supabase.co' };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeadersRestricted });

  // Verificar JWT para função protegida
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeadersRestricted });
  }

  // Verificar webhook secret para autorização adicional
  const secret = Deno.env.get('WEBHOOK_SECRET');
  const provided = req.headers.get('x-webhook-secret') || '';
  if (secret && provided !== secret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeadersRestricted });
  }

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    // A ausência do secret nunca pode liberar usuários comuns ou JWTs forjados.
    // Com secret configurado, a chamada agendada já foi autorizada acima.
    if (!secret) {
      const userClient = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_ANON_KEY')!,
        { global: { headers: { Authorization: authHeader } } },
      );
      const { data: { user }, error: authError } = await userClient.auth.getUser(authHeader.slice(7));
      if (authError || !user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeadersRestricted });
      }
      const { data: platformAdmin, error: roleError } = await admin
        .from('platform_admins').select('user_id').eq('user_id', user.id).maybeSingle();
      if (roleError || !platformAdmin) {
        return new Response(JSON.stringify({ error: 'Apenas administradores da plataforma podem executar esta ação.' }), { status: 403, headers: corsHeadersRestricted });
      }
    }
    const graceDays = 5;
    const cutoff = new Date(Date.now() - graceDays * 86400000).toISOString().slice(0, 10);

    // Só faturas com cobrança/link no Asaas podem levar a bloqueio: fatura sem meio de pagamento
    // (ex.: falha ao gerar cobrança) não é pagável pelo cliente e é cancelada pelas rotinas.
    const { data: overdue } = await admin
      .from('tenant_invoices')
      .select('organization_id, vencimento, valor, competencia')
      .in('status', ['pendente', 'vencido'])
      .or('asaas_charge_id.not.is.null,payment_url.not.is.null')
      .lte('vencimento', cutoff);

    const orgIds = Array.from(new Set((overdue || []).map((i: any) => i.organization_id)));
    let blocked = 0;

    for (const orgId of orgIds) {
      const { data: org } = await admin.from('organizations').select('id, status').eq('id', orgId).maybeSingle();
      if (!org || org.status === 'blocked' || org.status === 'canceled') continue;

      // Não bloqueia quem já pagou a competência: evita que uma cobrança duplicada
      // em aberto (antiga, sem uso) suspenda um cliente adimplente.
      const competenciasEmAberto = Array.from(new Set(
        (overdue || [])
          .filter((i: any) => i.organization_id === orgId && i.competencia)
          .map((i: any) => String(i.competencia)),
      ));
      if (competenciasEmAberto.length > 0) {
        const { data: pagas } = await admin
          .from('tenant_invoices')
          .select('competencia')
          .eq('organization_id', orgId)
          .eq('status', 'pago')
          .in('competencia', competenciasEmAberto);
        const competenciasPagas = new Set((pagas || []).map((p: any) => String(p.competencia)));
        if (competenciasEmAberto.every((c) => competenciasPagas.has(c))) continue;
      }

      await admin.from('organizations').update({
        status: 'blocked',
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Mensalidade em atraso há mais de 5 dias',
      }).eq('id', orgId);
      blocked++;

      // Log de auditoria (Prompt 1.7)
      await admin.from('admin_audit_log').insert({
        action: 'tenant_blocked',
        organization_id: orgId,
        target_id: orgId,
        details: { reason: 'Mensalidade em atraso há mais de 5 dias', grace_days: graceDays },
        created_at: new Date().toISOString(),
      });
    }

    const { data: expiredTrials } = await admin
      .from('organizations')
      .select('id')
      .eq('status', 'trial')
      .lt('trial_ends_at', new Date().toISOString());

    for (const t of expiredTrials || []) {
      await admin.from('organizations').update({
        status: 'blocked',
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Período de teste expirado. Escolha um plano para continuar.',
      }).eq('id', t.id);
      blocked++;

      await admin.from('admin_audit_log').insert({
        action: 'trial_expired_blocked',
        organization_id: t.id,
        target_id: t.id,
        details: { reason: 'Trial expirado' },
        created_at: new Date().toISOString(),
      });
    }

    // Cancelamento agendado cujo período pago terminou: suspende a empresa de vez.
    const hoje = new Date().toISOString().slice(0, 10);
    const { data: cancelamentosVencidos } = await admin
      .from('organizations')
      .select('id, next_due_date')
      .eq('cancel_at_period_end', true)
      .neq('status', 'canceled')
      .lt('next_due_date', hoje);

    for (const c of cancelamentosVencidos || []) {
      await admin.from('organizations').update({
        status: 'canceled',
        subscription_status: 'canceled',
        cancel_at_period_end: false,
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Assinatura cancelada ao fim do período pago. Escolha um plano para reativar o acesso.',
      }).eq('id', c.id);
      blocked++;

      await admin.from('admin_audit_log').insert({
        action: 'subscription_canceled_effective',
        organization_id: c.id,
        target_id: c.id,
        details: { next_due_date: c.next_due_date },
        created_at: new Date().toISOString(),
      });
    }

    return new Response(JSON.stringify({ ok: true, blocked, checked: orgIds.length }), {
      headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ ok: false, error: e?.message }), {
      headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' }, status: 500,
    });
  }
});
