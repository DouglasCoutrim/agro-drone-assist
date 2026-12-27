import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';
import { addCycleMonths, ymd } from '../_shared/subscription-cycle.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Método não permitido' }, 405);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Não autenticado' }, 401);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: claims } = await supabase.auth.getClaims(authHeader.slice(7));
    if (!claims?.claims) return json({ error: 'Sessão inválida' }, 401);
    const userId = claims.claims.sub as string;

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: profile } = await admin
      .from('profiles')
      .select('organization_id')
      .eq('id', userId)
      .maybeSingle();
    if (!profile?.organization_id) return json({ error: 'Usuário sem organização' }, 400);

    const { data: adminRole } = await admin
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .eq('role', 'admin')
      .maybeSingle();
    if (!adminRole) return json({ error: 'Apenas administradores podem cancelar a assinatura' }, 403);

    const body = await req.json().catch(() => ({}));
    const action = body?.action === 'reactivate' ? 'reactivate' : 'cancel';

    const { data: org } = await admin
      .from('organizations')
      .select('id, status, subscription_status, plan, plan_id, next_due_date, billing_cycle, cancel_at_period_end, canceled_at')
      .eq('id', profile.organization_id)
      .maybeSingle();
    if (!org) return json({ error: 'Organização não encontrada' }, 404);

    const agora = new Date();
    const agoraIso = agora.toISOString();
    const hoje = ymd(agora);

    if (action === 'reactivate') {
      if (org.status !== 'active') {
        return json({ error: 'A assinatura não está ativa. Escolha um plano para reativar o acesso.' }, 400);
      }
      if (!org.cancel_at_period_end) {
        return json({ error: 'A assinatura não está marcada para cancelamento.' }, 400);
      }

      const { error: updateError } = await admin
        .from('organizations')
        .update({ cancel_at_period_end: false, canceled_at: null })
        .eq('id', org.id);
      if (updateError) throw updateError;

      await admin.from('admin_audit_log').insert({
        action: 'subscription_reactivated',
        organization_id: org.id,
        target_id: org.id,
        performed_by: userId,
        details: { previous_canceled_at: org.canceled_at, next_due_date: org.next_due_date },
        created_at: agoraIso,
      });

      return json({ ok: true, action: 'reactivated', message: 'Assinatura reativada com sucesso.' });
    }

    // action === 'cancel'
    if (org.status === 'canceled') return json({ error: 'Assinatura já cancelada' }, 400);

    const emTeste =
      org.status === 'trial' ||
      org.subscription_status === 'trial' ||
      org.subscription_status === 'trialing';

    if (!emTeste && org.cancel_at_period_end) {
      return json({
        ok: true,
        action: 'scheduled',
        alreadyScheduled: true,
        ends_at: org.next_due_date,
        message: 'O cancelamento já está agendado para o fim do período pago.',
      });
    }

    const cancelarAgora = async (motivo: string) => {
      const { error } = await admin
        .from('organizations')
        .update({
          status: 'canceled',
          subscription_status: 'canceled',
          cancel_at_period_end: false,
          canceled_at: agoraIso,
          blocked_at: agoraIso,
          blocked_reason: motivo,
        })
        .eq('id', org.id);
      if (error) throw error;

      await admin.from('admin_audit_log').insert({
        action: 'subscription_canceled',
        organization_id: org.id,
        target_id: org.id,
        performed_by: userId,
        details: {
          mode: 'immediate',
          trial: emTeste,
          previous_plan: org.plan,
          previous_status: org.subscription_status,
        },
        created_at: agoraIso,
      });
    };

    if (emTeste) {
      await cancelarAgora('Assinatura cancelada durante o teste grátis.');
      return json({
        ok: true,
        action: 'canceled',
        message: 'Assinatura cancelada. Escolha um plano para voltar a usar o sistema.',
      });
    }

    // Fim do período já pago: mantém o acesso até next_due_date (ou fim do ciclo contratado).
    const endsAt = org.next_due_date || addCycleMonths(agora, org.billing_cycle);

    if (String(endsAt).slice(0, 10) <= hoje) {
      await cancelarAgora('Assinatura cancelada. Escolha um plano para reativar o acesso.');
      return json({
        ok: true,
        action: 'canceled',
        message: 'Assinatura cancelada. Escolha um plano para voltar a usar o sistema.',
      });
    }

    const { error: updateError } = await admin
      .from('organizations')
      .update({
        cancel_at_period_end: true,
        canceled_at: agoraIso,
        next_due_date: endsAt,
      })
      .eq('id', org.id);
    if (updateError) throw updateError;

    await admin.from('admin_audit_log').insert({
      action: 'subscription_canceled',
      organization_id: org.id,
      target_id: org.id,
      performed_by: userId,
      details: {
        mode: 'end_of_period',
        ends_at: endsAt,
        previous_plan: org.plan,
        previous_status: org.subscription_status,
      },
      created_at: agoraIso,
    });

    return json({
      ok: true,
      action: 'scheduled',
      ends_at: endsAt,
      message: `Cancelamento agendado. Você mantém o acesso até o fim do período pago.`,
    });
  } catch (e: any) {
    console.error('[cancel-subscription] erro', e);
    return json({ error: e?.message || 'Erro interno' }, 500);
  }
});
