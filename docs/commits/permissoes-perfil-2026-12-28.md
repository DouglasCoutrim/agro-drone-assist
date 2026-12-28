# Permissões por perfil de verdade (risco 5 da auditoria) — 2026-12-28

## Modelo vigente (confirmado no código)
Papel (`admin`/`tecnico`/`consulta` em `user_roles`) + árvore de telas
bloqueadas por usuário (`user_permissions.rotas_bloqueadas`, tela Equipe).
As colunas legadas `acesso_*` não decidem navegação — só o Copiloto as usa
(`_shared/actions.ts`). Ressuscitar as flags quebraria o técnico que o
administrador liberou na árvore (ex.: Financeiro marcado com
`acesso_financeiro=false`, comportamento travado em teste).

## O furo
`canAccessHref` ignorava os papéis do item do menu: consulta não via
Financeiro no menu, mas entrava digitando a URL. `requiredPermission` era
prop morta nas rotas.

## Correção
- `canAccessHref` exige papel aceito pelo item + href não bloqueado; admin
  sempre passa. Menu e ProtectedRoute usam a mesma regra.
- ProtectedRoute mostra tela "Sem permissão para esta tela" em pt-BR, sem
  loop, orientando pedir ao administrador. Prop `requiredPermission` removida.
- Rotas sensíveis sem `requiredRole` ganharam o papel mínimo do menu
  (PDV, compras, demonstrações, meu estoque, NFS-e, painel do técnico).
- Servidor: `_shared/user-access.ts` aplica papel + tela bloqueada + status
  da empresa (bloqueada/cancelada/trial vencido) nas Edge Functions
  sensíveis: cobranças, emissão NF-e/NFS-e/devoluções, sincronização de
  recebidas, upload de anexos e criação de usuário. Consulta e cancelamento
  de nota já emitida continuam livres. Erro de banco falha fechado.

## Fora deste PR (documentado, não fingido)
- Rotina agendada versionada (pg_cron) para `check-overdue-tenants`: o gate
  de servidor acima cobre as funções sensíveis mesmo sem cron, mas o
  bloqueio visual de trial/inadimplência continua dependendo da rotina.
- RLS por papel nas tabelas financeiras: continua sendo a última linha;
  apertar policy é mudança ampla que exige homologação própria.
- Flags `acesso_*` do Copiloto seguem como estão (legado funcional).
- Teste excluído `protected-route.test.jsx` (bun:test, mocka o modelo
  antigo) não foi reintegrado; a cobertura nova está em
  `permissionTree.test.ts` e `user-access.test.ts`.

## Impacto em quem já usa
Quem perde acesso é só quem já não via a tela no menu (consulta em
Financeiro/Vendas/PDV/Cobranças/fiscal/configurações) ou teve a tela
bloqueada pelo administrador. Admin e Master intactos.
