-- ============================================================================
-- APROVAÇÃO — Copiloto operador (Lote 1): pendentes + idempotência
-- Mesmo conteúdo de drizzle/migrations/0037_copiloto_pendentes_idempotencia.sql
-- para colar no SQL Editor do Supabase. NÃO aplicar sem aprovação de Douglas.
--
-- ORDEM DE DEPLOY: 1) esta migration; 2) Edge Functions livreos-agent,
-- ai-agent-confirm, ai-agent-action, ai-agent-config; 3) merge do front.
--
-- ANTES de criar o índice único, confira duplicados ativos com a mesma chave
-- (não deve haver: as chaves antigas eram aleatórias):
--   select organization_id, user_id, idempotency_key, count(*)
--     from public.ai_agent_pending_actions
--    where status in ('awaiting_confirmation','confirmed','executing','executed')
--    group by 1,2,3 having count(*) > 1;
-- ============================================================================

create table if not exists public.ai_agent_pending_actions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null,
  action_name text not null,
  payload jsonb not null default '{}'::jsonb,
  payload_hash text not null,
  preview jsonb not null default '{}'::jsonb,
  risk_level text not null default 'normal',
  status text not null default 'awaiting_confirmation',
  idempotency_key text not null,
  expires_at timestamptz not null,
  confirmed_at timestamptz,
  executed_at timestamptz,
  cancelled_at timestamptz,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ai_agent_pending_actions enable row level security;

revoke all on public.ai_agent_pending_actions from anon, authenticated;
grant all on public.ai_agent_pending_actions to service_role;

create unique index if not exists ai_agent_pending_actions_idempotencia_ativa
  on public.ai_agent_pending_actions (organization_id, user_id, idempotency_key)
  where status in ('awaiting_confirmation', 'confirmed', 'executing', 'executed');

create index if not exists ai_agent_pending_actions_org_status_idx
  on public.ai_agent_pending_actions (organization_id, status, created_at desc);
