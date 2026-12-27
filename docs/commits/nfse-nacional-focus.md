# NFS-e Nacional (Emissor Nacional / DPS) via Focus NFe `/v2/nfsen`

## Resumo

A emissão de NFS-e do sistema passou a usar **exclusivamente o Emissor Nacional** (Portal Nacional
de NFS-e, DPS) pela rota `/v2/nfsen` da Focus NFe. A rota municipal (`/v2/nfse`) continua existindo
apenas como **legado**, para consultar, cancelar e receber webhook de notas antigas já emitidas
pela prefeitura.

O contrato da Focus foi confirmado direto na documentação oficial (página `nfse-nacional`,
OpenAPI `nfse_nacional.yaml` e lista completa de campos em `campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html`):

| Operação | Método e rota | Observações |
| --- | --- | --- |
| Emitir DPS/NFSe | `POST /v2/nfsen?ref={referencia}` | Payload achatado (snake_case) do DPS; resposta 202 assíncrona |
| Consultar | `GET /v2/nfsen/{referencia}` | `processando` / `autorizado` / `erro_autorizacao` / `cancelado` |
| Cancelar | `DELETE /v2/nfsen/{referencia}` | Corpo opcional `{ justificativa }`; resposta `{ status: "cancelado" }` |
| Webhook | evento `nfsen` em `POST /v2/hooks` | Corpo só traz a referência; o handler reconsulta a Focus |

Campos do payload nacional enviados (`emitir-nfse-os`):

- DPS: `serie_dps`, `numero_dps`, `data_emissao`, `data_competencia`, `emitente_dps` (1 = prestador),
  `finalidade_emissao` (0 = NFS-e regular).
- Prestador: `codigo_municipio_emissora` (IBGE 7), `cnpj_prestador`, `inscricao_municipal_prestador`
  (opcional), `codigo_opcao_simples_nacional` (`1` não optante, `2` MEI, `3` ME/EPP),
  `regime_especial_tributacao` (`0`–`6`, `9`).
- Tomador: `cnpj_tomador`/`cpf_tomador`, `razao_social_tomador`, `email_tomador`,
  `telefone_tomador`, `logradouro_tomador`, `numero_tomador`, `complemento_tomador`,
  `bairro_tomador`, `codigo_municipio_tomador`, `cep_tomador` (endereço opcional no padrão nacional).
- Serviço: `codigo_municipio_prestacao` (IBGE 7), `codigo_tributacao_nacional_iss` (**cTribNac, 6
  dígitos, obrigatório**), `codigo_tributacao_municipal_iss` (cTribMun, 3 dígitos, opcional),
  `descricao_servico` (≤ 1000), `valor_servico`, `tributacao_iss` (1 tributável, 2 imunidade,
  3 exportação, 4 não incidência), `tipo_retencao_iss` (1 não retido, 2 retido pelo tomador),
  `codigo_nbs`, `codigo_indicador_operacao`,
  `ibs_cbs_classificacao_tributaria` (6, obrigatório), `ibs_cbs_situacao_tributaria` (3, obrigatório),
  `informacoes_complementares` (≤ 2000).

Resposta de autorização usada para preencher a nota: `numero`, `codigo_verificacao` (→ `chave_acesso`),
`caminho_xml_nota_fiscal` (→ `xml_url`), `url_danfse` (→ `pdf_url`), `data_emissao`.
Erro: `status: "erro_autorizacao"` com `erros: [{ codigo, mensagem }]`.

## Decisões

1. **NFS-e Nacional para novas notas.** O select “Onde emitir a NFS-e” saiu da configuração; o
   formulário grava sempre `nfse_padrao = 'nacional'`. Todas as configurações existentes foram
   migradas para `nacional`.
2. **A rota é decidida pela própria nota.** Nova coluna `nota_fiscal_emitida.nfse_padrao`
   (`'nacional' | 'municipal'`, backfill `'municipal'` para o histórico). Consulta, cancelamento e
   webhook usam `rotaNfse(padraoNotaNfse(nf, config))` — notas antigas continuam funcionando na
   rota municipal mesmo depois da migração da configuração.
3. **Numeração da DPS reservada no servidor.** `nfe_config` ganhou `nfse_serie_dps` e
   `nfse_proximo_numero_dps`; a RPC `public.reservar_numero_dps(_org)` (SECURITY DEFINER, EXECUTE
   só para `service_role`) incrementa e devolve `serie_dps`/`numero_dps` de forma atômica. A reserva
   pode deixar lacuna quando a Focus rejeita a DPS de forma síncrona — o ambiente nacional aceita
   numeração não contínua.
4. **Tributação do ISSQN na semântica nacional.** `nfse_natureza_operacao` passou a usar os códigos
   do DPS nacional (1 operação tributável, 2 imunidade, 3 exportação, 4 não incidência). Os valores
   antigos do padrão municipal foram remapeados no banco: `4` (imune) → `2`, `3` (isenção) → `4`,
   `2`/`5`/`6` → `1`; o backend ainda traduz qualquer valor legado via `tributacaoIss()`.
5. **Alíquota do ISS não vai no payload nacional.** O município calcula; `nfse_aliquota` fica
   apenas para a estimativa local (valor de impostos exibido/gravado na nota).
6. **cTribNac é configurável e obrigatório.** Novo campo `nfse_codigo_tributacao_nacional`
   (6 dígitos). Sem ele a emissão é bloqueada com mensagem clara (inclusive no salvamento da
   configuração quando a NFS-e está habilitada). O preset agrícola continua aplicando
   `07.16 + NBS 1.1901.10.00`, mas não inventa o cTribNac — o contador precisa confirmar.
7. **cTribMun opcional e só com 3 dígitos.** O campo legado `nfse_codigo_tributario_municipio`
   passou a ser o cTribMun (3 dígitos). Valores com outro tamanho (ex.: `1401`) são ignorados no
   envio em vez de derrubar a nota.
8. **Endereço do tomador deixou de ser obrigatório.** No padrão nacional os campos de endereço do
   tomador são opcionais; continuam sendo enviados quando existem. CPF/CNPJ e nome do tomador
   continuam obrigatórios.
9. **Diagnóstico da Focus.** Passa a exigir a habilitação `nfsen` do ambiente configurado
   (`habilita_nfsen_producao` / `habilita_nfsen_homologacao`) e registra os webhooks `nfe`, `nfse`
   (legado) e `nfsen`.

## Banco (aplicado via SQL)

> Sem arquivo em `supabase/migrations/` (aplicado direto no projeto conectado).

```sql
alter table public.nfe_config
  add column if not exists nfse_codigo_tributacao_nacional text,
  add column if not exists nfse_regime_especial_tributacao text not null default '0',
  add column if not exists nfse_serie_dps integer not null default 1,
  add column if not exists nfse_proximo_numero_dps integer not null default 1;

alter table public.nfe_config alter column nfse_padrao set default 'nacional';
update public.nfe_config set nfse_padrao = 'nacional' where nfse_padrao is distinct from 'nacional';

update public.nfe_config
   set nfse_natureza_operacao = case nfse_natureza_operacao
     when '4' then '2' when '3' then '4' else '1' end
 where nfse_natureza_operacao not in ('1');

alter table public.nota_fiscal_emitida add column if not exists nfse_padrao text;
update public.nota_fiscal_emitida set nfse_padrao = 'municipal'
 where tipo = 'nfse' and nfse_padrao is null;

alter table public.nota_fiscal_emitida
  add constraint nota_fiscal_emitida_nfse_padrao_check
  check (nfse_padrao is null or nfse_padrao in ('municipal','nacional'));
alter table public.nfe_config
  add constraint nfe_config_nfse_regime_especial_check
  check (nfse_regime_especial_tributacao in ('0','1','2','3','4','5','6','9'));

create or replace function public.reservar_numero_dps(_org uuid)
returns table(serie_dps integer, numero_dps integer)
language plpgsql security definer set search_path = public as $$
begin
  return query
  update public.nfe_config c
     set nfse_proximo_numero_dps = c.nfse_proximo_numero_dps + 1
   where c.organization_id = _org
  returning c.nfse_serie_dps, c.nfse_proximo_numero_dps - 1;
end $$;
revoke all on function public.reservar_numero_dps(uuid) from public, anon, authenticated;
grant execute on function public.reservar_numero_dps(uuid) to service_role;

-- view public.nfe_config_publica recriada (security_invoker = true, mesmos grants)
-- acrescentando ao final: nfse_codigo_tributacao_nacional, nfse_regime_especial_tributacao,
-- nfse_serie_dps, nfse_proximo_numero_dps
```

Estado após a migração: 2 configurações existentes, ambas `nfse_padrao = 'nacional'`,
`nfse_codigo_tributacao_nacional = null` (precisa ser preenchido pelo contador antes de emitir).
4 NFS-e históricas ficaram com `nfse_padrao = 'municipal'`.

## Código alterado

- `supabase/functions/_shared/focus-nfe.ts` — helpers `rotaNfse(padrao)` e
  `padraoNotaNfse(nf, config)`.
- `supabase/functions/_shared/nfse-nacional.ts` (novo) — regras puras da NFS-e Nacional
  (`buildPayloadNacional`, `validarNfseNacional`, `tributacaoIss`, `dataHojeBrasil`), sem APIs do
  Deno, para poderem ser importadas pelos testes.
- `supabase/functions/emitir-nfse-os/index.ts` — emissão sempre em `POST /v2/nfsen` com
  `buildPayloadNacional`, reserva da DPS via RPC, `nfse_padrao: 'nacional'` na nota, polling em
  `GET /v2/nfsen/{ref}`; `consultar` usa a rota da nota; `validar` com regras nacionais
  (cTribNac 6 dígitos, IBS/CBS 6/3, discriminação ≤ 1000, tomador com CPF/CNPJ e nome; IM e endereço
  do tomador opcionais; cTribMun só se tiver 3 dígitos).
- `supabase/functions/cancelar-nota-fiscal/index.ts` — `DELETE /v2/{rota}/{ref}` pela rota da nota.
- `supabase/functions/focus-webhook/index.ts` — reconsulta pela rota da nota (`ehNfse`), patch de
  autorização para NFS-e nacional/municipal com os mesmos campos de resposta.
- `supabase/functions/emitir-nfe-venda/index.ts` — diagnóstico: hook `nfsen` e checagem de
  `habilita_nfsen_producao` / `habilita_nfsen_homologacao` conforme o ambiente.
- `src/components/fiscal/NfeConfigCard.tsx` — novos campos (cTribNac, Série da DPS, Regime especial,
  Tributação do ISSQN 1–4), aviso fixo do Emissor Nacional (sem select de prefeitura), alíquota como
  estimativa local, `nfse_padrao` sempre `nacional`, validação de cTribNac ao habilitar NFS-e,
  discriminação com limite de 1000 caracteres.
- `src/pages/NovaNfse.tsx` — campo cTribNac editável, cTribMun 3 dígitos, textos do Emissor Nacional
  e da correlação agrícola, limite de 1000 caracteres na discriminação.
- `src/integrations/supabase/types.ts` — novas colunas de `nfe_config`/`nota_fiscal_emitida` e RPC
  `reservar_numero_dps`.

## Verificação

- `run_type_checks` nos arquivos alterados: sem erros (o projeto continua com 42 erros de tipo
  pré-existentes fora do escopo).
- `run_build`: passou.
- `e2e-tests/nfse-nacional.spec.ts` (novo) — 16 testes de regressão das funções puras: payload do
  DPS (opção do Simples/MEI, tomador PF/PJ, endereço opcional, cTribMun só com 3 dígitos,
  tributação do ISSQN 1–4, retenção, limite de 1000 caracteres, ausência de alíquota),
  validação (cTribNac, correlação 07.16 × NBS, tomador) e rota por nota (`/v2/nfsen` × `/v2/nfse`).
  A execução reportou **16 passed, 0 failed**, mas o runner não conseguiu confirmar o encerramento
  dos processos (problema de infraestrutura no ambiente, não de teste) e a rodada ficou **não
  verificada**; as demais rodadas foram bloqueadas pela limpeza pendente.
- **Não executado:** chamadas reais à Focus (sandbox sem roteador de saída para a API da Focus a
  partir das Edge Functions). O contrato foi extraído da própria documentação oficial da Focus via
  `pg_net`.

## Roteiro manual de homologação (Focus homologação)

1. Em **Fiscal → Configuração**, preencher `cTribNac` (6 dígitos, confirmar com o contador), revisar
   NBS (`1.1901.10.00` para 07.16), INDOP, classificação/CST IBS-CBS, série da DPS (1) e salvar.
2. Clicar em **Testar conexão e diagnosticar**: deve aparecer “Emissão de NFS-e Nacional
   (homologação) liberada na Focus” e “Aviso automático de NFS-e Nacional ativado” (evento `nfsen`).
3. Em **Nova NFS-e**, escolher uma OS com cliente com CPF/CNPJ e emitir. Conferir em `nota_fiscal_emitida`:
   `status`, `payload_envio` (campos `serie_dps`, `numero_dps`, `codigo_tributacao_nacional_iss`…),
   `payload_retorno` e, se autorizada, `numero`, `chave_acesso`, `xml_url`, `pdf_url`.
4. Reconsultar a nota em **Notas Fiscais** (ação “Atualizar status”) — deve usar `/v2/nfsen`.
5. Cancelar a nota autorizada (justificativa ≥ 15 caracteres) e confirmar `status = 'cancelado'`.
6. Repetir com uma NFS-e antiga (se existir) para confirmar que consulta/cancelamento seguem em
   `/v2/nfse`.
7. Testar o webhook: aguardar o aviso automático da Focus e conferir `nota_fiscal_eventos`.
