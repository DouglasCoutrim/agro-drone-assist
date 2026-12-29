# Base do design system (2026-12-28)

Pedido: identidade única entre telas e pop-ups, cabeçalho inconfundível com o conteúdo, sem redundância.

## Inconsistências achadas
- PageHeader existia em 30 de 45 páginas, direto sobre o fundo, confundível com o conteúdo; h1 próprios com 10+ escalas diferentes nas demais.
- Subtítulos repetindo o título (Clientes, Financeiro, Vendas, OS).
- DialogTitle com 5 variações de classe; DialogContent com 12 combinações de altura/rolagem; fechar em inglês ("Close").
- Raios misturados (md/lg/xl/2xl) e ícones de h-3 a h-5 sem escala.

## Padrão criado
- `src/lib/design-tokens.ts`: tipografia, faixa de cabeçalho, cartão, cabeçalho/rodapé de diálogo, ícone e alvo de toque.
- `PageHeader` em faixa própria (fundo, borda, sombra, módulo, título, descrição, ação à direita, ícone opcional). Como 30 páginas já o usam, a identidade muda em todas de uma vez.
- `ui/dialog`: cabeçalho com borda inferior, rodapé com borda superior, título display, fechar em pt-BR. Vale para os 47 arquivos com DialogContent.
- `AppDialog`: diálogo padronizado para código novo, secundária antes e primária por último.

## Aplicado neste lote
PageHeader (todas as páginas que o usam), eyebrow e remoção de subtítulo redundante em Clientes, Financeiro, Vendas e OS, QuickClientModal migrado para AppDialog.

## Migração restante
- Páginas sem PageHeader: Fornecedores, Transportadoras, WorkshopLive, Wiki, AdminMaster e telas públicas (identidade própria).
- Diálogos montados na mão (46 arquivos) migrar para AppDialog aos poucos, começando por OS e Vendas.
- Drawers/sheets, tabelas legadas e formulários longos para os tokens.
- Raios e ícones fora da escala nas telas antigas.
