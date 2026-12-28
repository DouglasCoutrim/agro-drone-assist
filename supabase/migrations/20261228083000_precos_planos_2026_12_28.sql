-- Nova tabela de preços dos planos públicos (decisão de Douglas em 2026-12-28).
--
-- Essencial (bronze)     R$ 49,90/mês · 2 pessoas  · 30 OS/mês
-- Profissional (prata)   R$ 99,90/mês · 5 pessoas  · 100 OS/mês
-- Escala (ouro)          R$ 199,90/mês · 50 pessoas · 2.000 OS/mês (limite técnico)
-- Módulo de notas fiscais (add-on, fora do catálogo): R$ 79,90/mês por CNPJ,
-- constante em src/lib/plan-catalog.ts (NOTAS_FISCAIS_MODULE).
--
-- yearly_price = monthly_price x 12 x 0,8 (desconto anual de 20%, mesma regra
-- de BILLING_CYCLES/computePlanPrice e de _shared/subscription-cycle.ts).
--
-- O QUE ESTA MIGRATION NÃO FAZ, de propósito:
-- - Não altera organizations.monthly_fee nem os limites snapshot das empresas
--   existentes: cliente atual mantém o preço que contratou. A nova tabela vale
--   para cadastro/checkout novos e para troca de plano explícita.
-- - Não altera features (permissões/entitlements), active, visivel_publicamente
--   nem cobravel dos planos.
-- - Não altera assinaturas recorrentes já criadas no Asaas (o valor lá só muda
--   por ação explícita: troca de plano, sync do painel ou reativação, que usa
--   o snapshot monthly_fee da empresa).
--
-- Idempotente: rodar de novo apenas reafirma os mesmos valores.

UPDATE public.subscription_plans
SET name = 'Essencial',
    monthly_price = 49.90,
    yearly_price = 479.04,
    max_users = 2,
    max_os_per_month = 30
WHERE slug = 'bronze';

UPDATE public.subscription_plans
SET name = 'Profissional',
    monthly_price = 99.90,
    yearly_price = 959.04,
    max_users = 5,
    max_os_per_month = 100
WHERE slug = 'prata';

UPDATE public.subscription_plans
SET name = 'Escala',
    monthly_price = 199.90,
    yearly_price = 1919.04,
    max_users = 50,
    max_os_per_month = 2000
WHERE slug = 'ouro';

-- Verificação: os três planos públicos precisam existir com a tabela nova.
-- Se algum slug faltar, a migration falha em vez de congelar preço parcial.
DO $$
DECLARE
  divergentes integer;
BEGIN
  SELECT count(*) INTO divergentes
  FROM (VALUES
    ('bronze', 49.90::numeric, 479.04::numeric, 2, 30),
    ('prata', 99.90::numeric, 959.04::numeric, 5, 100),
    ('ouro', 199.90::numeric, 1919.04::numeric, 50, 2000)
  ) AS esperado(slug, monthly_price, yearly_price, max_users, max_os_per_month)
  LEFT JOIN public.subscription_plans p ON p.slug = esperado.slug
  WHERE p.id IS NULL
     OR p.monthly_price IS DISTINCT FROM esperado.monthly_price
     OR p.yearly_price IS DISTINCT FROM esperado.yearly_price
     OR p.max_users IS DISTINCT FROM esperado.max_users
     OR p.max_os_per_month IS DISTINCT FROM esperado.max_os_per_month;

  IF divergentes > 0 THEN
    RAISE EXCEPTION 'Tabela de preços não congelada: % plano(s) público(s) ausente(s) ou divergente(s)', divergentes;
  END IF;
END $$;
