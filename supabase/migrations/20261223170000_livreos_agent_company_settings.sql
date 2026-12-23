-- LivreOS Copiloto: uma configuração de IA por empresa, com segredo mantido apenas no backend.
CREATE TABLE IF NOT EXISTS public.ai_agent_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'openrouter' CHECK (provider = 'openrouter'),
  encrypted_api_key text NOT NULL,
  key_hint text NOT NULL DEFAULT 'não configurada',
  model text NOT NULL DEFAULT 'openrouter/free',
  enabled boolean NOT NULL DEFAULT true,
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_agent_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  model text,
  status text NOT NULL CHECK (status IN ('success', 'error', 'blocked')),
  input_tokens integer,
  output_tokens integer,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_agent_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_audit ENABLE ROW LEVEL SECURITY;

-- O navegador nunca lê a chave criptografada; somente as Edge Functions usam service_role.
DROP POLICY IF EXISTS "AI settings are managed by edge functions" ON public.ai_agent_settings;
DROP POLICY IF EXISTS "AI audit is private to edge functions" ON public.ai_agent_audit;

CREATE OR REPLACE FUNCTION public.touch_ai_agent_settings()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_touch_ai_agent_settings ON public.ai_agent_settings;
CREATE TRIGGER trg_touch_ai_agent_settings
  BEFORE UPDATE ON public.ai_agent_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_ai_agent_settings();

REVOKE ALL ON public.ai_agent_settings FROM anon, authenticated;
REVOKE ALL ON public.ai_agent_audit FROM anon, authenticated;
GRANT ALL ON public.ai_agent_settings TO service_role;
GRANT ALL ON public.ai_agent_audit TO service_role;
