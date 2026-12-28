-- Configurações operacionais da empresa exibidas na tela Empresa:
-- taxa de bancada, prazo de diagnóstico e garantia eram descartados ao
-- salvar porque as colunas não existiam. Idempotente.
ALTER TABLE public.empresa_config
  ADD COLUMN IF NOT EXISTS taxa_bancada text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS prazo_diagnostico text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS garantia text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.empresa_config.taxa_bancada IS 'Taxa de bancada/diagnóstico exibida ao cliente (texto, ex.: R$ 50,00).';
COMMENT ON COLUMN public.empresa_config.prazo_diagnostico IS 'Prazo padrão de diagnóstico (texto, ex.: 3 dias úteis).';
COMMENT ON COLUMN public.empresa_config.garantia IS 'Garantia padrão dos serviços (texto, ex.: 90 dias sobre o serviço executado).';
