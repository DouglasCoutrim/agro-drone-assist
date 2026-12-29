# UX: ilusão do trabalho, validação na hora e mostrar aos poucos

Data: 2026-12-29. Só front, sem migration, Edge Function, regra de negócio, preço ou permissão.

## Base compartilhada

- `src/lib/ux-feedback.ts`: validadores puros com mensagens claras em pt-BR, progresso real limitado e etapas de trabalho.
- `src/components/ui/ux-feedback.tsx`: `FieldError`, `WorkProgress` e `ProgressiveSection`, na identidade visual atual.

## Ilusão do trabalho honesta

- Importação CSV mostra ler, conferir e salvar, com registros salvos de verdade em lotes.
- Importação XML mostra ler XML, conferir fornecedor/produtos, cadastrar nota e dar entrada nos itens, com contagem real de itens.
- PDV mostra salvar venda e depois enviar NF-e ou gerar recibo.
- Cadastro de empresa mostra conferir dados, criar empresa/usuário e preparar onboarding.
- Nenhuma espera artificial foi criada.

## Validação na hora

- Clientes: nome, telefone, e-mail, CPF/CNPJ, CEP, IBGE e inscrição estadual.
- Financeiro: descrição, valor e data.
- Estoque: código, categoria, descrição, quantidades, valores, NCM e CFOP quando emite nota.
- Orçamentos: cliente, equipamento, validade e desconto.
- Cadastro de empresa: empresa, documento, responsável, e-mail, celular, endereço e senha.
- Importar XML: chave de acesso com contador de 44 números.
- PDV: falta para fechar o total em dinheiro aparece junto ao valor recebido.

## Mostrar aos poucos

- Cliente: endereço e dados fiscais recolhidos até serem necessários, abrindo automaticamente quando já há dados.
- Estoque: dados fiscais recolhidos, abrindo quando o item emite nota.
- Financeiro: observações recolhidas.
- Orçamento: vendedor e observações recolhidos.
- Campo obrigatório e ação principal não ficam escondidos.
