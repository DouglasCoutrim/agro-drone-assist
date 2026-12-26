import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { ALLOWED_ORIGIN } from '../_shared/cors.ts';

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

    const { data: org } = await admin
      .from('organizations')
      .select('id, status, subscription_status, plan, plan_id')
      .eq('id', profile.organization_id)
      .maybeSingle();
    if (!org) return json({ error: 'Organização não encontrada' }, 404);

    if (org.status === 'canceled') return json({ error: 'Assinatura já cancelada' }, 400);

    // Cancela a assinatura: mantém o acesso até o fim do período pago
    const { error: updateError } = await admin
      .from('organizations')
      .update({
        status: 'canceled',
        subscription_status: 'canceled',
        blocked_at: null,
        blocked_reason: null,
      })
      .eq('id', profile.organization_id);

    if (updateError) throw updateError;

    // Log de auditoria
    await admin.from('admin_audit_log').insert({
      action: 'subscription_canceled',
      organization_id: profile.organization_id,
      target_id: profile.organization_id,
      performed_by: userId,
      details: { previous_plan: org.plan, previous_status: org.subscription_status },
      created_at: new Date().toISOString(),
    });

    return json({ ok: true, message: 'Assinatura cancelada com sucesso' });
  } catch (e: any) {
    console.error('[cancel-subscription] erro', e);
    return json({ error: e?.message || 'Erro interno' }, 500);
  }
});
