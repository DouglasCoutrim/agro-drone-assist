-- Gate de recursos por plano (risco nº 4 da auditoria da landing).
--
-- Matriz aplicada (plan-catalog.ts / docs/commits/matriz-publica-planos-2027.md):
-- - Essencial (bronze): OS, clientes, estoque, orçamentos, financeiro básico,
--   relatórios básicos. Sem contas a receber/pagar, cobranças, anexos,
--   checklists e tags.
-- - Profissional (prata): + financeiro completo, contas a receber/pagar,
--   cobranças, relatórios financeiros, anexos, checklists e tags.
-- - Escala (ouro): + relatórios avançados e suporte prioritário.
-- - Notas fiscais: módulo separado em qualquer plano (R$ 79,90/mês, até 100
--   documentos emitidos ou recebidos/mês). Não entra em subscription_plans.features:
--   libera por organizations.fiscal_module_active, ativado pela plataforma
--   quando o módulo é contratado.
--
-- Grandfathering: empresas que já existem recebem plan_features_snapshot com
-- todos os recursos que hoje usam de fato (o gate não existia) e quem já emite
-- nota (configuração fiscal habilitada ou documento no histórico) nasce com o
-- módulo fiscal ativo. Empresa nova nasce com snapshot nulo e segue a matriz.
-- Troca de plano explícita limpa o snapshot nas telas/funções de troca.
--
-- Idempotente: rodar de novo reafirma a matriz e só preenche snapshot/módulo
-- de quem ainda não tem (nunca revoga grandfathering já gravado).

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS plan_features_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS fiscal_module_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fiscal_module_activated_at timestamptz;

-- Entitlements da matriz nos planos públicos. whatsapp_templates/mercado_livre
-- (prata/ouro) e rotas/whitelabel/api_rest (ouro) são legado já gravado e
-- permanecem para não retirar entitlement configurado pela administração.
UPDATE public.subscription_plans
SET features = '["os","clientes","estoque","orcamentos","financeiro_basico","relatorios_basicos"]'::jsonb,
    updated_at = now()
WHERE slug = 'bronze';

UPDATE public.subscription_plans
SET features = '["os","clientes","estoque","orcamentos","financeiro_basico","relatorios_basicos","financeiro","contas_receber","contas_pagar","cobrancas_asaas","relatorios_financeiros","anexos","checklists","tags","whatsapp_templates","mercado_livre"]'::jsonb,
    updated_at = now()
WHERE slug = 'prata';

UPDATE public.subscription_plans
SET features = '["os","clientes","estoque","orcamentos","financeiro_basico","relatorios_basicos","financeiro","contas_receber","contas_pagar","cobrancas_asaas","relatorios_financeiros","anexos","checklists","tags","whatsapp_templates","mercado_livre","relatorios_avancados","suporte_prioritario","rotas","whitelabel","api_rest"]'::jsonb,
    updated_at = now()
WHERE slug = 'ouro';

-- Cortesia continua com todos os recursos, inclusive fiscais.
UPDATE public.subscription_plans
SET features = '["os","clientes","estoque","orcamentos","financeiro_basico","relatorios_basicos","financeiro","contas_receber","contas_pagar","cobrancas_asaas","relatorios_financeiros","anexos","checklists","tags","whatsapp_templates","mercado_livre","relatorios_avancados","suporte_prioritario","rotas","whitelabel","api_rest","fiscal_nfe","fiscal_nfse","fiscal_recepcao"]'::jsonb,
    updated_at = now()
WHERE slug = 'cortesia';

-- Grandfathering das empresas existentes: snapshot com tudo que já usam.
UPDATE public.organizations
SET plan_features_snapshot = '["os","clientes","estoque","orcamentos","financeiro_basico","relatorios_basicos","financeiro","contas_receber","contas_pagar","cobrancas_asaas","relatorios_financeiros","anexos","checklists","tags","whatsapp_templates","mercado_livre","relatorios_avancados","suporte_prioritario","rotas","whitelabel","api_rest","fiscal_nfe","fiscal_nfse","fiscal_recepcao"]'::jsonb
WHERE plan_features_snapshot IS NULL;

-- Quem já emite/recebe nota mantém o módulo ativo (sem cobrança retroativa
-- automática: a ativação comercial continua sendo decisão da plataforma).
UPDATE public.organizations o
SET fiscal_module_active = true,
    fiscal_module_activated_at = COALESCE(o.fiscal_module_activated_at, now())
WHERE o.fiscal_module_active = false
  AND (
    EXISTS (
      SELECT 1 FROM public.nfe_config c
      WHERE c.organization_id = o.id
        AND (c.habilitado = true OR c.nfse_habilitado = true)
    )
    OR EXISTS (
      SELECT 1 FROM public.nota_fiscal_emitida n
      WHERE n.organization_id = o.id
    )
    OR EXISTS (
      SELECT 1 FROM public.notas_recebidas r
      WHERE r.organization_id = o.id
    )
  );

-- Tenant não pode se autoativar módulo fiscal nem editar o snapshot:
-- os campos novos entram na proteção de billing (platform admin/service role).
CREATE OR REPLACE FUNCTION public.protect_org_billing_fields()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if auth.role() = 'authenticated' and not public.is_platform_admin(auth.uid()) then
    if new.owner_id is distinct from old.owner_id
      or new.slug is distinct from old.slug
      or new.active is distinct from old.active
      or new.plan is distinct from old.plan
      or new.plan_id is distinct from old.plan_id
      or new.status is distinct from old.status
      or new.subscription_status is distinct from old.subscription_status
      or new.trial_ends_at is distinct from old.trial_ends_at
      or new.next_due_date is distinct from old.next_due_date
      or new.monthly_fee is distinct from old.monthly_fee
      or new.blocked_at is distinct from old.blocked_at
      or new.blocked_reason is distinct from old.blocked_reason
      or new.max_users is distinct from old.max_users
      or new.max_os_per_month is distinct from old.max_os_per_month
      or new.billing_cycle is distinct from old.billing_cycle
      or new.cycle_discount is distinct from old.cycle_discount
      or new.is_vip is distinct from old.is_vip
      or new.expires_at is distinct from old.expires_at
      or new.cortesia_ate is distinct from old.cortesia_ate
      or new.cortesia_concedida_por is distinct from old.cortesia_concedida_por
      or new.cortesia_concedida_em is distinct from old.cortesia_concedida_em
      or new.cancel_at_period_end is distinct from old.cancel_at_period_end
      or new.canceled_at is distinct from old.canceled_at
      or new.asaas_subscription_id is distinct from old.asaas_subscription_id
      or new.asaas_subscription_status is distinct from old.asaas_subscription_status
      or new.asaas_subscription_billing_type is distinct from old.asaas_subscription_billing_type
      or new.plan_features_snapshot is distinct from old.plan_features_snapshot
      or new.fiscal_module_active is distinct from old.fiscal_module_active
      or new.fiscal_module_activated_at is distinct from old.fiscal_module_activated_at then
      raise exception 'Somente administradores da plataforma podem alterar dados de assinatura da empresa.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
