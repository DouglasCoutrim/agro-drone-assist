-- Matriz comercial: preço cresce junto com equipe, volume e recursos operacionais.
-- O plano Cortesia não é alterado e continua exclusivo da administração.
UPDATE public.subscription_plans
SET monthly_price = 49.90,
    yearly_price = 479.04,
    max_users = 2,
    max_os_per_month = 30
WHERE slug = 'bronze';

UPDATE public.subscription_plans
SET monthly_price = 89.90,
    yearly_price = 863.04,
    max_users = 5,
    max_os_per_month = 100,
    features = '["os","clientes","estoque","orcamentos","financeiro","cobrancas_asaas","mercado_livre","whatsapp_templates"]'::jsonb
WHERE slug = 'prata';

UPDATE public.subscription_plans
SET monthly_price = 149.90,
    yearly_price = 1439.04,
    max_users = 10,
    max_os_per_month = -1,
    features = '["os","clientes","estoque","orcamentos","financeiro","cobrancas_asaas","mercado_livre","whatsapp_templates","rotas","whitelabel","api_rest","suporte_prioritario"]'::jsonb
WHERE slug = 'ouro';

-- Mantém os snapshots antigos das organizações comerciais alinhados ao plano vigente.
UPDATE public.organizations o
SET monthly_fee = p.monthly_price,
    max_users = p.max_users,
    max_os_per_month = p.max_os_per_month
FROM public.subscription_plans p
WHERE o.plan_id = p.id
  AND p.slug IN ('bronze', 'prata', 'ouro');
