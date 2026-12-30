# Tabela de Produtos no celular — 2026-12-29

Branch `fix/tabela-produtos-mobile`, só front.

- Produtos e Peças e Inventário (Estoque): no celular a tabela larga vira
  cartão (`ItemEstoqueMobileCard`) com descrição em destaque, código e
  categoria quietos, estoque, custo/preço e status visíveis, seleção em
  lote e ações de 44px do `RecordList` — mesmo padrão de OS e Clientes.
  No desktop a tabela fica, sem a coluna "Ações" vazia duplicada, com
  código mais largo/quebrável e categoria sem corte.
- `RecordList`: filtros ocupam a largura no celular (o segundo filtro não
  corta), alvos de 44px e tabela desktop com largura mínima — rola com
  indicação em vez de espremer coluna.
- Mesmo padrão aplicado onde cabia: Serviços (cartão mobile), Notas
  Fiscais e Auditoria (cartões no celular, tabela só no desktop) e
  `PremiumTable` (resumo mobile sem espremer, largura mínima no desktop),
  que cobre Financeiro, Vendas, Orçamentos, Contas a Pagar/Receber,
  Fornecedores/Transportadoras e Fechamento do dia.
- Ficaram como estão, de propósito: tabelas de diálogo/prévia fiscal,
  relatório personalizado (colunas livres do usuário), comissão e extrato
  da OS e o painel admin — rolagem lateral ali é do conteúdo, não da
  listagem principal; converter exigiria reescrever a tela.
