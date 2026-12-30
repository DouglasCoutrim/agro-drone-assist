-- ============================================================================
-- 0037 - Copiloto operador (Lote 1): pendentes versionadas + idempotência
--
-- A tabela ai_agent_pending_actions existia só em produção, criada fora do
-- versionamento. Esta migration a registra (create if not exists, sem tocar
-- nos dados) e cria o índice único parcial que garante a idempotência
-- derivada do Copiloto: mesma empresa + usuário + chave (ação + payload +
-- dia) só tem UMA pendente ativa/executada. Pedir duas vezes, retry ou
-- duplo toque reaproveita a pendente em vez de executar a mutação de novo.
--
-- ORDEM DE DEPLOY (obrigatória):
--   1. Aplicar esta migration em produção.
--   2. Deploy das Edge Functions livreos-agent, ai-agent-confirm,
--      ai-agent-action e ai-agent-config (compartilham _shared).
--   3. Merge do front (desambiguação e mensagens novas).
-- Sem o índice, o código novo ainda deduplica pela busca prévia, mas a
-- corrida entre dois pedidos simultâneos só fecha com o índice.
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

-- Uma única pendente viva/executada por chave derivada. Cancelada, expirada
-- ou falha libera a chave para um novo pedido igual.
create unique index if not exists ai_agent_pending_actions_idempotencia_ativa
  on public.ai_agent_pending_actions (organization_id, user_id, idempotency_key)
  where status in ('awaiting_confirmation', 'confirmed', 'executing', 'executed');

create index if not exists ai_agent_pending_actions_org_status_idx
  on public.ai_agent_pending_actions (organization_id, status, created_at desc);
