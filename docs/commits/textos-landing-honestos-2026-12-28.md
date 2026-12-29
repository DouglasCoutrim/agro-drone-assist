# Textos da landing honestos — 2026-12-28

Regra: tudo que a landing oferece tem que funcionar. Onde o recurso não existe,
o texto foi ajustado em vez de implementar às pressas.

- "Ative sob demanda" virou "Cresça sem trocar de sistema": subir de plano e
  contratar o módulo fiscal são os caminhos reais de crescimento.
- Selo "Mais escolhido" virou "Recomendado" (sem base de dados de vendas).
- Suporte prioritário do Escala saiu da oferta: não há fila de prioridade nos
  chamados. Suporte aparece como incluído nos três planos.
- Tags/etiquetas de registro saíram do Profissional, da comparação e do
  glossário: não há tela/ação de tags em OS/clientes. A chave `tags` da matriz
  de recursos foi mantida para não exigir migration.
- Agenda/rotas, propostas comerciais, pedidos de venda e integrações saíram
  da tabela e do glossário; nota de rodapé deixa claro que recursos futuros
  não fazem parte dos planos e que WhatsApp oficial/marca própria, quando
  oferecidos, são contratados separadamente.
- "Relatórios avançados" do Escala virou "financeiros e operacionais", que é
  o que a tela entrega; contas a pagar aparecem como incluídas (já existem).
- Segmentos: prestadores falam de orçamentos (não propostas/agenda) e agro
  de compras (não pedidos de venda).
- Glossário ganhou Pedidos de compra e Comissões, que existem no sistema.

Atenção no deploy: a landing lê `site_config` do banco com fallback do
código. Se houver linhas salvas com os textos antigos, elas vencem o padrão
novo e precisam ser atualizadas no painel Admin → Site.
