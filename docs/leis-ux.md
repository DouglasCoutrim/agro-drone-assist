# Leis de UX no LivreOS — auditoria de 2026-12-29

Lista enviada por Douglas. Estado por lei, com evidência no código.
"Já existia" é trabalho dos PRs anteriores; "aplicado agora" é o PR
`feat/leis-ux`; "não cabe" é decisão consciente, não esquecimento.

| # | Lei | Estado | Evidência / o que mudou |
|---|-----|--------|--------------------------|
| 1 | Fitts | Aplicado agora | O token `ds.touchTarget` já pedia 44px, mas botão, campo, select, aba, fechar de diálogo e ação de linha estavam em 40px (menu em 36px). Primitivos alinhados em 44px; PDV ganhou barra fixa no celular com total + finalizar ao alcance do polegar, acima da navegação inferior. |
| 2 | Hick | Já existia + ajuste | Menu em 8 áreas com acordeão, atalhos do balcão em 4, abas do celular em 4 + Mais, uma ação principal por tela (PR #38). Agora: no onboarding, "pular" virou ação quieta e a ação desejada é a única em destaque. |
| 3 | Jakob | Já existia | Menu lateral + barra inferior, busca com Ctrl+K, ícones de ação padronizados (ver=olho, editar=lápis, excluir=lixeira vermelha), abas e diálogos no padrão de mercado. Nada novo: inventar padrão próprio aqui só atrapalharia. |
| 4 | Miller | Já existia | Menu unificado por assunto (PR #39), KPIs enxutos (PR #38), formulários em seções/abas, onboarding em etapas curtas. Maior grupo do menu tem 7 itens. |
| 5 | Tesler | Já existia | Complexidade no sistema: máscaras e validação na hora, efeito do padrão (PIX, prazo, período), XML vira estoque, teto de desconto calculado, comissão calculada. A etapa "dados" do onboarding, que só mostrava campo desabilitado, saiu. |
| 6 | Postel | Já existia | PR #31. Não refeito. |
| 7 | Weber | Aplicado agora | Mudança perceptível: passo concluído do PDV ganha ✓ e cor própria, total e troco são anunciados (`aria-live`) e tabulares; progresso do onboarding mostra etapa e percentual. |
| 8 | Doherty | Já existia | Regra do 0,1s, skeleton, interface otimista e ilusão do trabalho (PRs #32/#35), botão que responde com spinner e trava clique repetido. |
| 9 | Von Restorff | Já existia + ajuste | Uma ação principal por tela, item ativo do menu com barra verde, plano recomendado em destaque. Agora o destaque do onboarding aponta para configurar e, no fim, para cadastrar o primeiro cliente — não para pular. |
| 10 | Estética-usabilidade | Já existia | Identidade única, design system, contraste corrigido (PR #41), motion curto e funcional (PR #40). Sem enfeite novo: beleza aqui é consistência, não animação. |
| 11 | Pico-fim | Aplicado agora | Fim do onboarding virou próximo passo concreto ("Cadastrar primeiro cliente") com saída quieta para o painel. O pico já existia: Oficina ao Vivo, tour e confirmações com desfazer. |
| 12 | Posição serial | Já existia + ajuste | Primeiro item de cada área é o mais usado (Dashboard, OS, Nova Venda, Notas, Produtos, Financeiro); ação primária é a última do rodapé de diálogo e do PDV. Agora o progresso do onboarding nomeia etapa atual e próxima. |
| 13 | Gradiente de meta | Aplicado agora | Onboarding ganhou "Etapa X de 4", barra de progresso e próxima etapa (`src/lib/onboarding-progress.ts`, com teste). PDV já tinha os 3 passos; agora o passo concluído é marcado. |
| 14 | Pareto | Já existia + ajuste | Esforço nas telas de balcão: atalhos Nova OS/Nova venda/Clientes/Financeiro, abas do celular, itens frequentes no PDV. Agora finalizar venda no celular não exige rolar a tela. |
| 15 | Occam | Aplicado agora | Etapa "dados" do onboarding removida (só conferência sem decisão). Antes: duplicação de título/busca/KPI fora no PR #38. Nada de função removida. |
| 16 | Proximidade | Já existia | Rótulo junto do campo, ações de linha agrupadas (`ActionIconGroup`), seções de formulário com título, total junto do botão de finalizar no PDV. |
| 17 | Semelhança | Já existia + ajuste | Mesma ação, mesmo ícone/cor/tamanho (`action-icons.ts`); agora também o mesmo alvo de 44px em botão, campo, aba e menu. |
| 18 | Região comum | Já existia | Cartões com borda e sombra próprios, faixa do `PageHeader` separada do conteúdo, abas nas telas extensas (PR #39), diálogo com cabeçalho/rodapé delimitados. |
| 19 | Continuidade | Já existia | Linha do tempo da OS, pipeline de status, passos do PDV em sequência, menu com linha-guia do grupo aberto, transição de rota sem remontar a tela. |
| 20 | Fechamento | Já existia | Cartões e diálogos fechados visualmente, badge de status completo, esqueleto no formato do conteúdo final. Não cabe forçar forma incompleta em ERP de balcão. |

## Regras que ficam

- Alvo de toque mínimo de 44px (`min-h-11`) em botão, campo, aba, item de
  menu e ação de linha. Botão `sm` (40px) é só para ação secundária densa
  em tabela no computador, nunca ação principal nem alvo único no celular.
- Fluxo com mais de 2 etapas mostra progresso: etapa atual, total e próxima.
- Fim de fluxo aponta o próximo passo concreto em destaque; sair/pular é
  ação quieta.
- Etapa sem decisão não existe: se a tela só mostra dado desabilitado, ela
  vira resumo dentro da etapa seguinte ou sai.
