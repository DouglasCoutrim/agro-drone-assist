# Desbagunçar telas — plano 1 (2026-12-29)

Uma ação principal por tela, duplicação fora, efeito do padrão, ErrorBoundary de rota e ponto de integração de monitoramento desligado por padrão. Só front.

- Dashboard: Nova OS primária; período só no cabeçalho; KPI Clientes Ativos saiu.
- OS: Nova OS primária; busca e título duplicados fora.
- Clientes: Novo Cliente primário; ficou KPI Sem CPF/CNPJ clicável.
- Estoque: Novo Item primário; busca única; KPIs Estoque Baixo e Valor em Estoque.
- Vendas: Nova Venda primária em qualquer aba; KPIs Vendas do Mês e Pendentes.
- PDV: Finalizar com recibo primária fixa; PIX já selecionado.
- Financeiro: Nova Transação primária; KPIs Receita, Lucro e A Receber.
- Orçamentos: Novo Orçamento primário; KPI Pendentes; validade padrão 30 dias já existia.
- Notas Fiscais: Emitir NF-e de venda primária, Nova NFS-e secundária.
- Relatórios: Exportar PDF primário; KPIs OS Abertas, Faturamento e Despesas; período padrão mês já existia.
- Padrões: Dashboard últimos 30 dias, PDV PIX, previsão da OS em 3 dias, prioridade média e diagnóstico 48h já existiam, Financeiro receita e data de hoje já existiam.
- ErrorBoundary cobre todas as rotas, reseta ao trocar de rota, tela amigável com Tentar de novo, Voltar e Recarregar. Monitoramento em `src/lib/error-monitoring.ts`, desligado por padrão, sem chave e sem dado pessoal.
