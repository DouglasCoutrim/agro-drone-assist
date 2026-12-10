# TODO — Painel Master e vendas autônomas do LivreOS

## Entrega 1 — Normalização comercial

- [x] Usar os planos Bronze, Prata e Ouro, com slugs `bronze`, `prata` e `ouro`, na landing, cadastro e fluxo de cadastro/checkout revisado.
- [x] Manter trial de 7 dias sem cartão; tenant permanece em trial até contratação e é bloqueado quando o trial expirar.
- [x] Impedir que o cadastro use slugs inexistentes ou divergentes do banco.
- [ ] Centralizar a leitura dos planos ativos e seus limites/preços nas telas comerciais.

## Entrega 2 — Recebíveis no painel Master

- [x] Permitir visualizar faturas de tenants por status, competência, vencimento e organização.
- [x] Exibir totais de pendentes, vencidas e pagas e permitir abrir a cobrança no Asaas.
- [ ] Mostrar no detalhe do tenant a situação financeira e o histórico de cobranças.
- [ ] Usar Edge Functions para operações financeiras administrativas; não expor credenciais nem decidir transições financeiras apenas no React.

## Entrega 3 — Bloqueio e desbloqueio seguro

- [x] Bloqueio manual deve exigir confirmação e registrar motivo, autor e data na trilha administrativa.
- [ ] Diferenciar bloqueio manual, inadimplência, trial expirado e cancelamento.
- [ ] Desbloqueio manual deve exigir confirmação e motivo, com exceção explícita do Master quando houver fatura vencida.
- [x] Confirmação de pagamento deve desbloquear automaticamente o tenant de forma idempotente.
- [x] Manter carência de 5 dias após o vencimento antes do bloqueio automático.

## Entrega 4 — Checkout e ativação automática

- [x] Manter Asaas com Pix, boleto e cartão conforme disponibilidade do provedor.
- [x] Corrigir o ciclo semestral/anual no webhook para atualizar a próxima cobrança pelo período correto.
- [x] Garantir que confirmação repetida de webhook não duplique ativações.
- [ ] Validar primeiro em sandbox, sem cobrança real.

## Entrega 5 — Site público de conversão

- [x] Posicionar o LivreOS como ERP modular e genérico para múltiplos nichos.
- [ ] Reescrever a landing com benefícios, módulos por plano, FAQ, confiança e CTA de trial.
- [ ] Manter `/landing` como página comercial e avaliar redirecionamento de `/` após validação.
- [ ] Garantir que landing e cadastro exibam os mesmos planos, preços e slugs do Master.

## Entrega 6 — Validação e entrega

- [x] Executar testes existentes e build após a frente de recebimento agrupado: TypeScript, build e 12 arquivos/97 testes Vitest passaram; permanece apenas o aviso preexistente de chunks grandes.
- [ ] Revisar mudanças com foco em RLS, Edge Functions, idempotência e regressões.
- [x] Criar commit específico da funcionalidade de recebimento agrupado, sem incluir `0001-cortesia-piloto.patch`.
- [x] Fazer push para `origin/main` após a validação final.

## Entrega 8 — Recebimento agrupado de múltiplas OS

- [x] Ao receber duas ou mais OS do mesmo cliente, criar uma única conta a receber consolidada, mantendo receita individual por OS no Financeiro.
- [x] Preservar vínculos, valores, ordem da cascata e saldos por OS em `contas_receber_os`, incluindo OS que recebem valor zero na primeira parcela.
- [x] Permitir baixa futura da conta agrupada com distribuição sequencial nas OS e novos lançamentos individualizados no Financeiro.
- [x] Garantir idempotência do lote e compatibilidade: uma OS continua usando o RPC individual; contas avulsas e contas individuais antigas continuam disponíveis.
- [ ] Aplicar `supabase/APROVACAO_recebimento_agrupado_os.sql` no Supabase e executar o teste manual de recebimento total, parcial e baixa futura.

## Entrega 7 — Auditoria de segurança Hostinger
- [x] Atualizar dependências diretas e transitivas sem usar `npm audit fix --force`.
- [x] Eliminar vulnerabilidades altas e críticas; validar TypeScript, build e testes unitários.
- [x] Separar Vitest de Playwright e dos arquivos legados escritos para Bun.
- [x] Revisar secrets, service role, autenticação e CORS das Edge Functions.
- [x] Documentar evidências e riscos residuais em `RELATORIO_AUDITORIA_SEGURANCA.md`.
- [ ] Reexecutar o scanner da Hostinger depois do push e separar ocorrências de `devDependencies`.
- [ ] Manter `drizzle-kit` atualizado ou planejar a migração da ferramenta quando houver uma versão sem a cadeia antiga de `esbuild`.
- [ ] Configurar/rotacionar secrets no projeto Supabase e validar `verify_jwt` no ambiente de produção.
- [ ] Migrar ou executar com Bun os testes legados excluídos do gate Vitest.
- [ ] Conferir no GitHub Security > Dependabot alerts os 49 alertas reportados após o push; obter pacote e range de cada um antes de qualquer `--force`.

- [ ] Aplicar e validar no Supabase a migration `0036_cancelamento_recebimento_os.sql`/`supabase/APROVACAO_cancelamento_recebimento_os.sql`.
- [ ] Testar em homologação: recebimento total, parcial, lote agrupado, baixa agrupada, estorno pela conta e estorno pelo Financeiro.

- [ ] Validar em homologação uma devolução real com a bomba DJI Agras T40 e conferir o payload/valor total retornado pela Focus NFe.
- [ ] Para notas antigas importadas antes desta correção, conferir `notas_compra_itens.valor_total`; se o total original não estiver preservado no banco, reimportar o XML antes de emitir a devolução.
