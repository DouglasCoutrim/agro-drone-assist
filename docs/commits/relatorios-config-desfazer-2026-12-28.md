# Relatórios, configurações da empresa e Desfazer da auditoria — 2026-12-28

Correções dos itens visíveis da auditoria da landing (`auditoria-landing-livreos.md`, itens 13, 25, 31 e campos descartados em Empresa):

- **Relatórios**: a query de OS filtrava `created_at >= agora`, zerando as estatísticas. Agora o período selecionado vale de verdade (início do período até o fim do dia de hoje), todas as consultas filtram por `organization_id`, lançamentos financeiros estornados (`estornado_em`) ficam fora de receita/despesa/categoria e erros de consulta são reportados em vez de virar relatório vazio. Exportação CSV adicionada (separador `;`, BOM para Excel), mantendo o PDF por impressão.
- **Empresa**: taxa de bancada, prazo de diagnóstico e garantia eram descartados ao salvar e nunca recarregados. Migration `20261228110000_empresa_config_operacional.sql` cria as três colunas de texto em `empresa_config`; a tela valida (taxa numérica ≥ 0), persiste, recarrega e exibe os valores.
- **Auditoria**: o botão Desfazer chamava `reverter_alteracao` com `audit_id`, mas a RPC espera `_audit_id`. Parâmetro corrigido e erro agora aparece como "Não foi possível desfazer a alteração: …", sem fingir sucesso.

Helpers puros e testes em `src/lib/relatorios.ts` / `src/lib/relatorios.test.ts`.

Deploy: migration primeiro, front depois (sem a migration, salvar a tela Empresa falha nas colunas novas). Nenhuma Edge Function alterada.
