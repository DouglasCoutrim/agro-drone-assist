# UX global: menu, Copiloto, Assinatura e buscas (2026-12-28)

Correções rápidas da auditoria visual, escopo global. Só front.

- **Copiloto recolhido:** botão flutuante de 64px para 44px no celular e 48px no
  desktop, acima da barra inferior, e margem de segurança no rodapé do conteúdo
  (`MainLayout`) para ações e colunas de tabela não ficarem sob ele.
- **Menu em acordeão de verdade:** o grupo da rota atual fica sempre aberto e no
  máximo um outro grupo manual; abrir um fecha o outro. Item ativo calculado pelo
  href mais longo que contém a rota (`activeHrefForPathname`), com `aria-current`.
- **Atalhos fixos do balcão** no topo da sidebar e no "Mais" do celular: Nova OS,
  Nova venda, Clientes e Financeiro, filtrados por papel, telas bloqueadas e gate
  de plano (`quickActionsForRoles`).
- **Assinatura encontrável:** item em Configurações no menu e no menu da conta
  (desktop e celular), só para admin, apontando para `/assinatura`.
- **Busca global x filtro local:** global diz "Buscar em todo o sistema"; buscas
  de lista viraram "Filtrar por..." com `aria-label` próprio (OS, Clientes via
  RecordList, Estoque, Financeiro, Contas a Pagar/Receber, Cobranças, Vendas,
  Orçamentos).
