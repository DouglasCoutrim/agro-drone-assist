# Atomicidade de fluxos — 2026-12-28

Lote da auditoria da landing: fluxos que faziam várias escritas em chamadas
separadas, ignorando erros intermediários e deixando estado parcial.

## O que era parcial e como ficou

- **Orçamento → OS**: insert da OS, insert dos itens e update do orçamento
  eram 3 chamadas, com erros dos itens/status ignorados (OS sem itens e
  reconversão possíveis). Agora é a RPC transacional
  `converter_orcamento_em_os`, com `for update` no orçamento, recusa de
  reconversão/combinado e guarda de org/papel.
- **Conta avulsa**: receita no financeiro e baixa da conta eram 2 chamadas.
  Agora é a RPC transacional `registrar_recebimento_conta_avulsa`, com a
  conta travada (`for update`) contra clique simultâneo e guardas de
  org/papel, conta cancelada, ligada a OS ou agrupada.
- **Salvar OS (criar/editar)**: OS, itens e checklist em chamadas separadas;
  erro de comissão era engolido. Agora há compensação com snapshot: OS nova
  é apagada se itens/checklist falharem; edição restaura dados, itens e
  checklist anteriores. Falha de comissão vira aviso visível.
- **Cotações de compra**: gerar/mudar/salvar/cancelar/excluir ignoravam
  erros e podiam deixar cotação órfã ou status dessincronizado. Agora cada
  fluxo checa erros e compensa (apaga cotação sem itens, reverte status/
  edição, revincula itens).
- **Signup de empresa**: usuário, organização, sessão de checkout, perfil,
  papel, permissões e `empresa_config` sem rollback — falha no meio travava
  novo cadastro com o mesmo e-mail. Agora o plano é lido antes de criar o
  usuário e qualquer falha desfaz, em ordem inversa, só o que a tentativa
  criou, incluindo o usuário Auth.

## Segurança

RPCs `SECURITY DEFINER` com guarda interna de organização/papel (padrão das
RPCs financeiras), `search_path` fixo, EXECUTE revogado de `public`/`anon` e
concedido a `authenticated`/`service_role`. Nenhuma policy foi alterada.

## Resíduos conhecidos

- Recebimento avulso repetido sequencialmente (não simultâneo) continua
  sendo um segundo recebimento legítimo; não há chave de idempotência
  porque parcial é caso real. O front já bloqueia durante o envio.
- Usuário órfão criado antes deste rollback continua exigindo limpeza manual
  no painel; o rollback só desfaz o que a própria tentativa criou.
- Edição de OS restaura snapshot via compensação, não transação: uma queda
  do navegador no meio da compensação pode deixar parcial, mas o erro
  reporta o que ficou pendente.

## Deploy

1. Migration `20261228120000_atomicidade_fluxos.sql`
2. Edge Function `signup-tenant`
3. Front

Sem a migration, conversão de orçamento e recebimento avulso falham com
erro visível (RPC inexistente), sem gravar parcial.
