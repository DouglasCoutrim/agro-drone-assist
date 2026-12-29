# UX mobile: barra inferior e cartões acionáveis (2026-12-28)

## O que mudou

- Barra inferior do celular evoluiu para **Início, OS, Vender, Clientes e Mais**, respeitando papel, telas bloqueadas e gate de plano. Quem não pode vender não vê a aba. O restante da navegação e as ações de adicionar ficam no **Mais**. Item ativo com indicador superior, `aria-current` e alvos de pelo menos 56px, com área segura inferior.
- `RecordList` ganhou `mobileCard` e `mobilePrimaryAction` opcionais. Com cartão, o celular não renderiza a tabela larga; a primeira ação da linha vira botão principal e as demais ficam em **Mais ações**, preservando confirmações. Desktop mantém a tabela.
- **Ordens de Serviço** em cartões no celular: número, cliente, valor, status, pago/parcial, atraso, prioridade alta, equipamento, prazo pela regra única `calcularPrazoOS`, próximo passo e entrada. Ação fixa **Nova OS** acima da barra inferior, à esquerda, sem cobrir o Copiloto recolhido à direita.
- **Clientes** em cartões no celular: nome, cidade/UF, telefone e CPF/CNPJ mascarados, endereço e botão de ligar. Ação fixa **Novo cliente** no mesmo padrão.
- Ícone do menu de ações da tabela corrigido de spinner para reticências.

## Verificação

Gate local completo: typecheck 0 erros, lint 0 erros e 993 warnings legados, testes e build aprovados. Deploy é só front.

## Ficou para depois

- Cartões mobile nas demais listas, Dashboard reordenado, PDV com itens frequentes, Configurações em abas e Relatórios separados.
- Validação em aparelho real e teste com usuários pouco técnicos.
