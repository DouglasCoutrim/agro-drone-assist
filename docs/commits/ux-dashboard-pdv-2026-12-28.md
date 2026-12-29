# UX: Dashboard operacional, PDV de balcão e configurações em abas (2026-12-28)

Escopo B do redesenho da auditoria visual. Só front, sem migration, Edge Function,
regra de negócio, preço ou permissão novos.

- Dashboard: bloco "Requer atenção" primeiro (OS em atraso, contas a receber e a
  pagar vencendo hoje ou vencidas, estoque baixo), com estado "Tudo em dia" quando
  não há nada; gráfico de faturamento depois dos indicadores. Um único botão
  primário (Nova OS); Nova venda virou secundário. Instrução de reorganizar blocos
  curta e em linguagem simples. Cartões recentes sem altura vazia excessiva.
  A ordem salva pelo usuário no PainelOrdenavel continua valendo.
- PDV: grade de itens frequentes (mais vendidos nas vendas recentes; sem vendas,
  produtos do estoque) com um toque para adicionar; passos 1 Itens, 2 Pagamento,
  3 Documento visíveis; "Limpar venda" com confirmação; documento explicado
  (nota fiscal com valor fiscal e cliente cadastrado x recibo sem nota fiscal);
  botão primário conforme o contexto e atalho F2 existente exibido.
- Configurações em abas: Meu perfil, Avisos, Segurança, Equipe e Segmentos.
- Empresa em abas: Dados, Termos, Comissão, Nota fiscal, Pagamentos e Copiloto,
  sem perder campo nem validação. Ajuda em linguagem simples nos campos fiscais
  mais confusos (cTribNac, LC 116, cTribMun, NBS, INDOP, IBS/CBS, CNAE, IBGE,
  natureza da operação, série, ambiente e regime tributário).
- Helpers puros em `src/lib/ux-dashboard-pdv.ts` com testes.

Ficou para depois: reemitir nota rejeitada a partir da lista (sem suporte no
backend), validação em aparelho real e teste de usabilidade com usuários.
