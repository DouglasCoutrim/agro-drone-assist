-- ============================================================================
-- APROVAÇÃO — Copiloto operador (Lote 2): bucket privado de arquivos de relatório
-- Mesmo conteúdo de drizzle/migrations/0038_copiloto_arquivos_relatorio.sql
-- para colar no SQL Editor do Supabase. NÃO aplicar sem aprovação de Douglas.
--
-- PDF/CSV gerados pelo Copiloto ficam em bucket PRIVADO, caminho
-- {organization_id}/{user_id}/{uuid}.pdf|csv, entregues por URL assinada de
-- 15 minutos gerada pela Edge Function com service_role. Sem policy para
-- anon/authenticated: ninguém lista, lê ou escreve direto pela Data API;
-- quem tiver o link assinado baixa até expirar. Objetos com mais de 24 horas
-- são removidos na próxima geração do mesmo usuário (limpeza oportunista no
-- executor), então o bucket não vira arquivo permanente de relatórios.
--
-- ORDEM DE DEPLOY (obrigatória):
--   1. Aplicar esta migration em produção (cria o bucket).
--   2. Deploy da Edge Function livreos-agent (compartilha _shared).
--   3. Merge do front (cartão de arquivo no chat).
-- Sem o bucket, pedir PDF/CSV no chat responde erro em português e nenhum
-- arquivo é prometido; relatório em texto continua funcionando.
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'copiloto-arquivos',
  'copiloto-arquivos',
  false,
  5242880,
  array['application/pdf', 'text/csv']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880,
      allowed_mime_types = array['application/pdf', 'text/csv'];
