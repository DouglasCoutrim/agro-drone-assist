// Bloqueia tenants com faturas vencidas há mais de N dias (default 5),
// trial vencido e cancelamento ao fim do período pago.
// Agendamento versionado: migration 20261228130000_rotina_bloqueio_pg_cron.sql
// (pg_cron + pg_net chamando esta função com o segredo do Vault).
// Cron exige segredo dedicado (OVERDUE_CRON_SECRET, guardado no Vault como
// livreos_webhook_secret) ou, por compatibilidade, o WEBHOOK_SECRET dos
// webhooks de pagamento. Sem nenhum dos dois, exige platform admin.
// Mantém verify_jwt=true no config.toml para as chamadas agendadas.
// Idempotente: update condicional ao status lido e auditoria só quando uma
// linha muda — rodar duas vezes não duplica bloqueio nem auditoria.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import {
  deveBloquearPorInadimplencia,
  deveBloquearTrialVencido,
  deveEfetivarCancelamento,
  segredoCronAutorizado,
  type OrgBloqueio,
} from '../_shared/overdue-tenants.ts';

const corsHeadersRestricted = { 'Access-Control-Allow-Origin': 'https://iynljexyjhbkfxsurddn.supabase.co' };

interface FaturaVencida {
  organization_id: string;
  vencimento: string;
  valor: number;
  competencia: string | null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeadersRestricted });

  // Verificar JWT para função protegida
  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeadersRestricted });
  }

  // Segredo dedicado do cron autoriza sozinho; WEBHOOK_SECRET continua
  // aceito por compatibilidade (não trocar: é o dos webhooks de pagamento).
  const provided = req.headers.get('x-webhook-secret') || '';
  const autorizacao = segredoCronAutorizado(
    provided,
    Deno.env.get('OVERDUE_CRON_SECRET'),
    Deno.env.get('WEBHOOK_SECRET'),
  );
  if (autorizacao === 'recusado') {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: corsHeadersRestricted });
  }

  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    // Sem nenhum segredo configurado, a ausência nunca pode liberar usuários
    // comuns ou JWTs forjados: exige platform admin. Com segredo válido, a
    // chamada agendada já foi autorizada acima.
    if (autorizacao === 'sem-segredo') {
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
    const agora = new Date();
    const hoje = agora.toISOString().slice(0, 10);
    const cutoff = new Date(agora.getTime() - graceDays * 86400000).toISOString().slice(0, 10);
    const orgColumns = 'id, status, is_vip, cortesia_ate, trial_ends_at, cancel_at_period_end, next_due_date';
    let blocked = 0;
    const falhas: string[] = [];

    // Update condicional: só muda se o status continua o lido. Retorna true
    // apenas quando uma linha mudou (segunda execução vira no-op auditável).
    const aplicarMudanca = async (
      orgId: string,
      statusAtual: string,
      patch: Record<string, unknown>,
      audit: { action: string; details: Record<string, unknown> },
    ): Promise<boolean> => {
      const { data, error } = await admin
        .from('organizations')
        .update(patch)
        .eq('id', orgId)
        .eq('status', statusAtual)
        .select('id');
      if (error) throw new Error(`falha ao atualizar empresa ${orgId}: ${error.message}`);
      if (!data || data.length === 0) return false;
      const { error: auditError } = await admin.from('admin_audit_log').insert({
        action: audit.action,
        organization_id: orgId,
        target_id: orgId,
        details: audit.details,
        created_at: new Date().toISOString(),
      });
      if (auditError) falhas.push(`auditoria ${audit.action} da empresa ${orgId}: ${auditError.message}`);
      return true;
    };

    // Só faturas com cobrança/link no Asaas podem levar a bloqueio: fatura sem meio de pagamento
    // (ex.: falha ao gerar cobrança) não é pagável pelo cliente e é cancelada pelas rotinas.
    const { data: overdue, error: overdueError } = await admin
      .from('tenant_invoices')
      .select('organization_id, vencimento, valor, competencia')
      .in('status', ['pendente', 'vencido'])
      .or('asaas_charge_id.not.is.null,payment_url.not.is.null')
      .lte('vencimento', cutoff);
    if (overdueError) throw new Error(`falha ao ler faturas vencidas: ${overdueError.message}`);

    const faturas = (overdue ?? []) as FaturaVencida[];
    const orgIds = Array.from(new Set(faturas.map((i) => i.organization_id)));

    for (const orgId of orgIds) {
      const { data: org, error: orgError } = await admin
        .from('organizations').select(orgColumns).eq('id', orgId).maybeSingle();
      if (orgError) throw new Error(`falha ao ler empresa ${orgId}: ${orgError.message}`);
      if (!org) continue;
      const orgBloqueio = org as OrgBloqueio & { id: string };

      // Não bloqueia quem já pagou a competência: evita que uma cobrança duplicada
      // em aberto (antiga, sem uso) suspenda um cliente adimplente.
      const competenciasEmAberto = Array.from(new Set(
        faturas
          .filter((i) => i.organization_id === orgId && i.competencia)
          .map((i) => String(i.competencia)),
      ));
      let competenciasPagas = new Set<string>();
      if (competenciasEmAberto.length > 0) {
        const { data: pagas, error: pagasError } = await admin
          .from('tenant_invoices')
          .select('competencia')
          .eq('organization_id', orgId)
          .eq('status', 'pago')
          .in('competencia', competenciasEmAberto);
        if (pagasError) throw new Error(`falha ao ler faturas pagas da empresa ${orgId}: ${pagasError.message}`);
        competenciasPagas = new Set((pagas ?? []).map((p: { competencia: string }) => String(p.competencia)));
      }
      if (!deveBloquearPorInadimplencia(orgBloqueio, competenciasEmAberto, competenciasPagas, hoje)) continue;

      const mudou = await aplicarMudanca(orgId, String(orgBloqueio.status), {
        status: 'blocked',
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Mensalidade em atraso há mais de 5 dias',
      }, {
        action: 'tenant_blocked',
        details: { reason: 'Mensalidade em atraso há mais de 5 dias', grace_days: graceDays },
      });
      if (mudou) blocked++;
    }

    const { data: trials, error: trialsError } = await admin
      .from('organizations')
      .select(orgColumns)
      .eq('status', 'trial')
      .lt('trial_ends_at', agora.toISOString());
    if (trialsError) throw new Error(`falha ao ler trials vencidos: ${trialsError.message}`);

    for (const t of (trials ?? []) as (OrgBloqueio & { id: string })[]) {
      if (!deveBloquearTrialVencido(t, agora, hoje)) continue;
      const mudou = await aplicarMudanca(t.id, 'trial', {
        status: 'blocked',
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Período de teste expirado. Escolha um plano para continuar.',
      }, { action: 'trial_expired_blocked', details: { reason: 'Trial expirado' } });
      if (mudou) blocked++;
    }

    // Cancelamento agendado cujo período pago terminou: suspende a empresa de vez.
    const { data: cancelamentos, error: cancelError } = await admin
      .from('organizations')
      .select(orgColumns)
      .eq('cancel_at_period_end', true)
      .neq('status', 'canceled')
      .lt('next_due_date', hoje);
    if (cancelError) throw new Error(`falha ao ler cancelamentos vencidos: ${cancelError.message}`);

    for (const c of (cancelamentos ?? []) as (OrgBloqueio & { id: string })[]) {
      if (!deveEfetivarCancelamento(c, hoje)) continue;
      const mudou = await aplicarMudanca(c.id, String(c.status), {
        status: 'canceled',
        subscription_status: 'canceled',
        cancel_at_period_end: false,
        blocked_at: new Date().toISOString(),
        blocked_reason: 'Assinatura cancelada ao fim do período pago. Escolha um plano para reativar o acesso.',
      }, {
        action: 'subscription_canceled_effective',
        details: { next_due_date: c.next_due_date },
      });
      if (mudou) blocked++;
    }

    return new Response(JSON.stringify({ ok: falhas.length === 0, blocked, checked: orgIds.length, falhas }), {
      headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' },
      status: falhas.length === 0 ? 200 : 500,
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'erro inesperado';
    return new Response(JSON.stringify({ ok: false, error: message }), {
      headers: { ...corsHeadersRestricted, 'Content-Type': 'application/json' }, status: 500,
    });
  }
});
