# Design: pop-ups e formulários (2026-12-28)

Identidade única nos componentes-base (`dialog`, `alert-dialog`, `sheet`), sem design system novo:
cabeçalho com borda inferior e título 17px em negrito à esquerda, rodapé com borda superior,
Cancelar secundário e ação principal à direita, alvos mínimos de 44px no celular, canto
`rounded-2xl`, sombra e borda nos tokens da fundação visual, botão de fechar maior e em
português ("Fechar"). Larguras/alturas redundantes repetidas em cada pop-up foram removidas;
a base já limita a 90dvh com rolagem interna.

`DialogSection` agrupa formulários longos com título claro (aplicado em Novo/Editar Cliente:
Dados do cliente, Endereço, Dados para nota fiscal). `Label required` mostra asterisco e
"(obrigatório)" para leitor de tela. Confirmações destrutivas já usavam título com o objeto,
consequência e verbo da ação via `useConfirm`; nenhum botão "Sim" foi encontrado.

Ficou para depois: migrar os demais formulários longos para `DialogSection`, erro junto ao
campo fora do `FormMessage` existente e foco inicial explícito onde o Radix não foca o
primeiro campo.
