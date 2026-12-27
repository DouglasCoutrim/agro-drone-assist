-- Cancelamento de assinatura ao fim do período pago.
-- cancel_at_period_end: empresa pediu cancelamento; mantém o acesso até next_due_date e não é mais cobrada.
-- canceled_at: momento em que o cancelamento foi solicitado (exibição/auditoria).
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS canceled_at timestamp with time zone;

COMMENT ON COLUMN public.organizations.cancel_at_period_end IS
  'TRUE quando a empresa pediu cancelamento e o acesso termina no fim do período pago (next_due_date).';
COMMENT ON COLUMN public.organizations.canceled_at IS
  'Data/hora em que o cancelamento da assinatura foi solicitado.';

-- Recria o gatilho de proteção dos campos de assinatura incluindo os novos campos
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
      or new.canceled_at is distinct from old.canceled_at then
      raise exception 'Somente administradores da plataforma podem alterar dados de assinatura da empresa.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;

-- Conceder cortesia também desfaz um cancelamento agendado (o admin está reativando a empresa).
CREATE OR REPLACE FUNCTION public.conceder_cortesia(_org uuid, _plan_slug text, _ate date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_plan public.subscription_plans%rowtype;
  v_caller uuid := auth.uid();
begin
  if v_caller is null or not public.is_platform_admin(v_caller) then
    raise exception 'Acesso negado';
  end if;

  if _ate is null or _ate < current_date then
    raise exception 'A data final da cortesia deve ser hoje ou uma data futura';
  end if;

  select * into v_plan
  from public.subscription_plans
  where slug = _plan_slug
    and active = true;

  if not found then
    raise exception 'Plano de cortesia não encontrado ou inativo';
  end if;

  if v_plan.cobravel then
    raise exception 'O plano informado é cobrável e não pode ser usado como cortesia';
  end if;

  update public.organizations
  set plan_id = v_plan.id,
      plan = v_plan.slug,
      monthly_fee = 0,
      max_users = v_plan.max_users,
      max_os_per_month = v_plan.max_os_per_month,
      cortesia_ate = _ate,
      cortesia_concedida_por = v_caller,
      cortesia_concedida_em = now(),
      cancel_at_period_end = false,
      canceled_at = null,
      updated_at = now()
  where id = _org;

  if not found then
    raise exception 'Organização não encontrada';
  end if;

  insert into public.admin_audit_log
    (action, organization_id, performed_by, target_id, details)
  values
    ('courtesy_granted', _org, v_caller, _org,
     jsonb_build_object('plan_slug', v_plan.slug, 'cortesia_ate', _ate));
end;
$function$;
