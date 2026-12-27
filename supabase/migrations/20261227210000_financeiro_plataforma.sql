-- Financeiro da plataforma: parâmetros de custo da Focus NFe (plano Start: R$119,90/mês,
-- 3 CNPJs, 100 documentos por CNPJ, R$39,90 por CNPJ adicional, R$0,11 por documento adicional)
-- e faturas reais lançadas mês a mês.

CREATE TABLE IF NOT EXISTS public.platform_cost_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  focus_base_fee numeric(12,2) NOT NULL DEFAULT 119.90,
  focus_included_cnpjs integer NOT NULL DEFAULT 3,
  focus_included_docs_per_cnpj integer NOT NULL DEFAULT 100,
  focus_extra_cnpj_fee numeric(12,2) NOT NULL DEFAULT 39.90,
  focus_extra_doc_fee numeric(12,4) NOT NULL DEFAULT 0.11,
  focus_payer_organization_id uuid REFERENCES public.organizations(id) ON DELETE SET NULL,
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

INSERT INTO public.platform_cost_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_focus_bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competencia text NOT NULL UNIQUE,
  valor numeric(12,2) NOT NULL CHECK (valor >= 0),
  observacao text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.platform_cost_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.platform_focus_bills TO authenticated;
GRANT ALL ON TABLE public.platform_cost_settings TO service_role;
GRANT ALL ON TABLE public.platform_focus_bills TO service_role;

ALTER TABLE public.platform_cost_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_focus_bills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins manage platform_cost_settings" ON public.platform_cost_settings;
CREATE POLICY "Platform admins manage platform_cost_settings" ON public.platform_cost_settings
  FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

DROP POLICY IF EXISTS "Platform admins manage platform_focus_bills" ON public.platform_focus_bills;
CREATE POLICY "Platform admins manage platform_focus_bills" ON public.platform_focus_bills
  FOR ALL TO authenticated
  USING (public.is_platform_admin(auth.uid()))
  WITH CHECK (public.is_platform_admin(auth.uid()));

-- Contagem de documentos fiscais por empresa na competência (emitidos autorizados/cancelados +
-- recebidos), para o painel financeiro da plataforma. Só platform admin executa.
CREATE OR REPLACE FUNCTION public.platform_finance_overview(p_competencia text)
RETURNS TABLE (
  organization_id uuid,
  name text,
  plan text,
  status text,
  subscription_status text,
  is_vip boolean,
  cancel_at_period_end boolean,
  monthly_fee numeric,
  billing_cycle text,
  fiscal_habilitado boolean,
  docs_emitidos bigint,
  docs_recebidos bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
begin
  if auth.uid() is null or not public.is_platform_admin(auth.uid()) then
    raise exception 'Acesso negado';
  end if;

  return query
  select o.id,
         o.name,
         o.plan,
         o.status,
         o.subscription_status,
         o.is_vip,
         o.cancel_at_period_end,
         o.monthly_fee,
         o.billing_cycle,
         coalesce(nc.habilitado, false) as fiscal_habilitado,
         coalesce(em.qtd, 0) as docs_emitidos,
         coalesce(rec.qtd, 0) as docs_recebidos
  from public.organizations o
  left join public.nfe_config nc on nc.organization_id = o.id
  left join (
    select n.organization_id, count(*)::bigint as qtd
    from public.nota_fiscal_emitida n
    where n.status in ('autorizado', 'cancelado')
      and to_char(n.emitida_em at time zone 'America/Sao_Paulo', 'YYYY-MM') = p_competencia
    group by n.organization_id
  ) em on em.organization_id = o.id
  left join (
    select r.organization_id, count(*)::bigint as qtd
    from public.notas_recebidas r
    where to_char(coalesce(r.recebido_em, r.data_emissao) at time zone 'America/Sao_Paulo', 'YYYY-MM') = p_competencia
    group by r.organization_id
  ) rec on rec.organization_id = o.id
  order by o.name;
end;
$function$;

GRANT EXECUTE ON FUNCTION public.platform_finance_overview(text) TO authenticated;
