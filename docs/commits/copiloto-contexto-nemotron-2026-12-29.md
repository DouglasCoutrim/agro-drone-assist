# Copiloto: etapa 0 + 1 com Nemotron fixo (2026-12-29)

Decisão de Douglas: o modelo do OpenRouter é sempre o Nemotron.
Identificador: `nvidia/nemotron-3-ultra-550b-a55b:free` (Nemotron 3 Ultra,
variante gratuita do OpenRouter em dez/2026, contexto de 1M tokens, custo
zero dentro dos limites gratuitos de 20 req/min e 50/dia por conta).
Sem `openrouter/free` e sem modelo digitado: modelo salvo diferente migra
com aviso na configuração e na primeira resposta do chat.

## Etapa 0 — conserto mínimo

- Contrato JSON validado (`parseClassification`): ação conhecida, args
  objeto, confiança 0–1; fora do contrato pede reformulação, nunca mostra
  texto cru do modelo. `response_format: json_object` na chamada.
- Confiança abaixo de 0,6 pede esclarecimento com alternativas em botões.
- `consultar_compras` consulta `pedidos_compra` (antes listava fornecedores).
- Total real via `count: "exact"`; moeda/data/status formatados; plano,
  indicadores, relatório e cliente sem JSON cru.
- Valor obrigatório de verdade (`min: 0.01`) em conta a receber, orçamento
  e serviço; `atualizar_cliente` parcial sem apagar campo omitido.
- Auditoria grava confiança, tokens (`input_tokens`/`output_tokens`, colunas
  que já existiam) e metadados, sem mensagem nem args.
- Código morto removido (`askModel`, `companyReport`, `activeUsers` etc.).

## Etapa 1 — contexto

- Chat envia histórico (últimas 10 mensagens) e contexto da tela (rota +
  registro aberto), sanitizados no servidor. Histórico e registro aberto
  vivem no store global `src/lib/copilot-chat.ts` (sobrevivem a fechar a
  janela e trocar de tela); OS e Clientes publicam o registro do dialog de
  detalhe, com `?os=` como reserva.
- Servidor injeta empresa, segmentos configurados, plano, usuário/papel e
  áreas permitidas; segmento fixo de drones removido do prompt.
- Catálogo só com ações que o usuário pode executar, com descrição,
  obrigatoriedade e enums válidos; enum inválido é rejeitado na validação.
- Consultas com filtros reais: busca, status, categoria, período,
  vencidas, estoque baixo, cliente.

Preservados: chave BYOK criptografada, habilitação explícita, permissão no
servidor, prévia + confirmação e CONFIRMAR nas críticas. Landing não anuncia
o Copiloto. Sem migration nova.

Deploy necessário: Edge Functions `livreos-agent` e `ai-agent-config`
(mais o front). Ordem: funções, depois front.
