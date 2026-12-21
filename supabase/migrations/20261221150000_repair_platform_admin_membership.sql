-- Repara o provisionamento do administrador da plataforma quando a conta
-- foi criada depois das migrations originais de seed.
-- A operação é idempotente e não altera senhas nem usuários comuns.
INSERT INTO public.platform_admins (user_id)
SELECT id
FROM auth.users
WHERE lower(email) IN (
  'douglascoutrim@outlook.com',
  'douglascoutrim@livreos.com'
)
ON CONFLICT (user_id) DO NOTHING;
