-- Assinatura recorrente no Asaas (recurso "Assinaturas": POST /subscriptions).
-- Cada empresa passa a ter uma assinatura no Asaas; as cobranças de cada ciclo são geradas por ele.
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS asaas_subscription_id text,
  ADD COLUMN IF NOT EXISTS asaas_subscription_status text,
  ADD COLUMN IF NOT EXISTS asaas_subscription_billing_type text;

ALTER TABLE public.tenant_invoices
  ADD COLUMN IF NOT EXISTS asaas_subscription_id text;

CREATE INDEX IF NOT EXISTS idx_organizations_asaas_subscription
  ON public.organizations (asaas_subscription_id);
CREATE INDEX IF NOT EXISTS idx_tenant_invoices_asaas_subscription
  ON public.tenant_invoices (asaas_subscription_id);

-- Recria o gatilho de proteção incluindo os campos da assinatura recorrente
-- (somente platform admin e service role podem alterá-los; o tenant não).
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
      or new.asaas_subscription_billing_type is distinct from old.asaas_subscription_billing_type then
      raise exception 'Somente administradores da plataforma podem alterar dados de assinatura da empresa.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
