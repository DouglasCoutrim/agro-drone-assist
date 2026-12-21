-- Plano sem cobrança para pilotos, parceiros e demonstrações.
-- Os limites -1 representam ilimitado e os recursos são configuráveis pela administração.
INSERT INTO public.subscription_plans (
  name, slug, monthly_price, yearly_price, billing_cycle,
  max_users, max_os_per_month, features, active
)
VALUES (
  'Cortesia', 'cortesia', 0, 0, 'monthly', -1, -1,
  '["os","clientes","estoque","orcamentos","financeiro","cobrancas_asaas","whatsapp_templates","whitelabel","api_rest","suporte_prioritario","fiscal_nfe","fiscal_nfse","fiscal_recepcao"]'::jsonb,
  true
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  monthly_price = EXCLUDED.monthly_price,
  yearly_price = EXCLUDED.yearly_price,
  max_users = EXCLUDED.max_users,
  max_os_per_month = EXCLUDED.max_os_per_month,
  features = EXCLUDED.features,
  active = true,
  updated_at = now();

-- Corrige organizações que receberam o nome exibido do plano em vez do slug.
-- Também sincroniza os limites denormalizados usados por rotinas antigas.
UPDATE public.organizations o
SET
  plan = p.slug,
  plan_id = p.id,
  monthly_fee = CASE WHEN p.slug = 'cortesia' THEN 0 ELSE p.monthly_price END,
  max_users = p.max_users,
  max_os_per_month = p.max_os_per_month
FROM public.subscription_plans p
WHERE o.plan_id = p.id
   OR lower(o.plan) = lower(p.name)
   OR lower(o.plan) = lower(p.slug);

-- O limite de OS não pode depender somente do botão da interface.
-- A trigger protege inserções feitas pela API, integrações e clientes alternativos.
CREATE OR REPLACE FUNCTION public.enforce_monthly_os_plan_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit integer;
  v_vip boolean;
  v_used integer;
BEGIN
  SELECT o.is_vip, COALESCE(p.max_os_per_month, o.max_os_per_month, 30)
    INTO v_vip, v_limit
  FROM public.organizations o
  LEFT JOIN public.subscription_plans p ON p.id = o.plan_id
  WHERE o.id = NEW.organization_id;

  IF COALESCE(v_vip, false) OR v_limit IS NULL OR v_limit = -1 THEN
    RETURN NEW;
  END IF;

  SELECT count(*)::integer INTO v_used
  FROM public.ordens_servico os
  WHERE os.organization_id = NEW.organization_id
    AND os.created_at >= date_trunc('month', now())
    AND os.created_at < date_trunc('month', now()) + interval '1 month';

  IF v_used >= v_limit THEN
    RAISE EXCEPTION 'Limite de OS do plano atingido para este mês';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_monthly_os_plan_limit ON public.ordens_servico;
CREATE TRIGGER trg_enforce_monthly_os_plan_limit
  BEFORE INSERT ON public.ordens_servico
  FOR EACH ROW EXECUTE FUNCTION public.enforce_monthly_os_plan_limit();
