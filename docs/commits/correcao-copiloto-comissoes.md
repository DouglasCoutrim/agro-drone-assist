# Correção do Copiloto: comissões do período zeradas e resposta em JSON cru

## Sintoma reportado

Pergunta ao LivreOS Copiloto: “preciso saber o valor que o Técnico Douglas tem para receber até
o final de dezembro”. Resposta exibida:

```json
{"tipo":"consulta","entidade":"comissoes","dados":{"tecnicos":[
  {"nome":"Douglas Coutrim","os_count":0,"comissao_os":0,"vendas_count":0,
   "comissao_bruta":0,"comissao_vendas":0,"comissao_liquida":0,
   "impostos_retidos":0,"comissao_pendente":1260}, ...],
 "periodo_fim":null,"total_bruto":0,"total_liquido":0,"periodo_inicio":null,
 "total_impostos":0,"total_pendente":2960}}
```

Valores do período zerados (`os_count: 0`, `comissao_bruta: 0`, `periodo: null`) convivendo com
`comissao_pendente: 1260` — e a resposta aparecia como JSON bruto em vez de texto.

## Causas

1. **`execCalcularComissoes` passava `null` explícito** em `_period_start`/`_period_end`.
   Em PostgreSQL, um `NULL` explícito **não** aciona o `DEFAULT` da função; com o período nulo,
   `data_referencia >= NULL` é falso e todas as comissões `CONCLUIDA` saíam da soma. As linhas
   `ABERTA` não dependem do período (`or c.situacao = 'ABERTA'`), por isso só
   `comissao_pendente` vinha preenchido — resultado internamente contraditório.
2. **A RPC `get_org_commissions_report` confiava no default** para valores nulos, então qualquer
   chamador que enviasse `null` (Copiloto, integrações) zerava o relatório.
3. **A classificação de intenção não informava a data atual** ao modelo, que por isso não
   preenchia `data_inicio`/`data_fim` em pedidos como “até o final de dezembro”.
4. **`formatQueryAnswer` não conhecia o formato de comissões** (`result.dados`) e devolvia
   `JSON.stringify(result)`.

## Correções

- **Banco (aplicado via SQL):** `public.get_org_commissions_report` agora faz
  `coalesce(_period_start, início do mês corrente)` e `coalesce(_period_end, fim do mês corrente)`
  (fuso `business_tz()`), devolvendo as datas efetivas em `periodo_inicio`/`periodo_fim`.
  Assinatura, `SECURITY DEFINER`, `search_path` e permissões mantidos.
- **`supabase/functions/_shared/actions.ts` (`execCalcularComissoes`):** só envia
  `_period_start`/`_period_end` quando as datas existem; valida o formato `AAAA-MM-DD`.
- **`supabase/functions/livreos-agent/index.ts`:**
  - prompt de classificação inclui a data de hoje (America/Sao_Paulo) e regra para converter
    períodos citados (“em dezembro”, “até o final de dezembro”, “este mês”) em `data_inicio`/
    `data_fim` (`AAAA-MM-DD`); sem período citado, deixa o mês corrente;
  - `formatQueryAnswer` formata comissões por técnico em texto pt-BR (concluído no período com
    contagem de OS/vendas, impostos retidos, em aberto a receber e totais).

## Valores conferidos no banco (dezembro/2026, org `e31fe856`)

| Técnico | Concluído no período | OS | Em aberto |
| --- | --- | --- | --- |
| Douglas Coutrim | R$ 1.983,00 | 9 | R$ 1.260,00 |
| Técnico (perfil sem nome) | R$ 0,00 | 0 | R$ 1.700,00 |

Antes da correção, Douglas vinha com R$ 0,00 no período (só o pendente aparecia).

## Verificação

- `pg_get_functiondef` confirmou a função atualizada; consulta SQL equivalente com o mês corrente
  reproduziu os totais acima.
- `run_type_checks` nos arquivos de src alterados no turno: sem erros novos.
- Não executado: conversa real no Copiloto contra a OpenRouter/Focus (depende da chave da
  empresa). Roteiro: perguntar “valor que o Técnico Douglas tem para receber até o final de
  dezembro” e conferir a resposta em texto com período 01/12/2026–31/12/2026 e os valores acima.
