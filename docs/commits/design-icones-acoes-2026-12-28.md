# Ícones de ação padronizados — 2026-12-28

Pedido do Douglas, com print de referência: nem todos os conjuntos de ações
estavam com os mesmos ícones (olho para ver, lápis para editar, lixeira
vermelha para excluir). Ícone intuitivo ajuda; diferença entre telas, não.

## Inconsistências achadas

- Editar ora era `Edit`, ora `Pencil`; cancelar ora `Ban`, ora `XCircle`,
  ora lixeira; WhatsApp ora `Send`, ora `MessageCircle`.
- Tamanhos de 12px a 20px e alvos de 28px a 40px para a mesma ação.
- Lixeira nem sempre vermelha; ações só com ícone sem `aria-label`/`title`
  em Contas, Cobranças e Orçamentos.
- `RecordList` escondia as ações atrás de menu "⋯" na tabela e "Mais ações"
  no cartão, em vez do conjunto visível do print.
- Notas Fiscais com ícone de download duplicado no mesmo botão.

## Padrão criado

- `src/lib/action-icons.ts`: mapa único ação → ícone, cor, rótulo e
  sensibilidade. Ver = olho, editar = lápis, excluir = lixeira vermelha,
  cancelar = proibido vermelho, WhatsApp/enviar/receber = verde.
- `src/components/ui/action-icon-button.tsx`: `ActionIconButton` e
  `ActionIconGroup` com ícone de 18px, alvo de 40px, espaçamento único,
  tooltip e `aria-label` sempre presentes; `showLabel` para ícone + texto
  onde há espaço. Ações sensíveis mantêm texto e confirmação existentes.
- `RecordRowAction.kind`: a lista resolve ícone e cor pelo mapa.
  `RecordList` mostra o conjunto de ícones direto na linha e no cartão;
  só acima de 5 ações o excedente vai para "Mais ações".

## Telas migradas

Clientes, Estoque e Serviços (via `kind`), Orçamentos, Contas a Pagar,
Contas a Receber, Cobranças, Equipe, e botões com texto de Vendas,
Financeiro, Notas Fiscais e Ordens de Serviço uniformizados em ícone,
tamanho e cor.

## Ficou para depois

Conjuntos manuais restantes fora das listas principais (técnico, patrimônio,
pedidos de compra, configuração de OS) migrar para `ActionIconButton` aos
poucos; validação visual em aparelho real.
