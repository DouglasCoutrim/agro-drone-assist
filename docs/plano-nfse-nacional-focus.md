# Plano — Migrar a emissão de NFS-e para o Emissor Nacional (Focus NFe `/v2/nfsen`)

> **Contexto:** a partir de 2026 a NFS-e passou a ser obrigatória pelo **Portal Nacional de NFS-e**
> (DPS / Emissor Nacional). A emissão pelo webservice da prefeitura (`/v2/nfse`) não deve mais ser
> oferecida para novas notas. A Focus NFe expõe a NFS-e Nacional na rota `/v2/nfsen`
> (https://doc.focusnfe.com.br/reference/nfse-nacional).
>
> **Escopo deste documento:** diagnóstico do código atual + plano de alteração.
>
> **Status:** fases 0–3 e 4.1 (extração do módulo puro + testes) concluídas; relatório em
> `docs/commits/nfse-nacional-focus.md`. Falta a homologação manual na Focus (Fase 4.2) e o
> piloto em produção (Fase 4.3), além das decisões pendentes do §7 (códigos fiscais do contador).

---

## 1. O que já existe no sistema (diagnóstico)

| Peça | Situação atual | Observação |
|---|---|---|
| `nfe_config.nfse_padrao` | Existe (`municipal` \| `nacional`), default `municipal` | `nfe_config_publica` já expõe a coluna |
| `NfeConfigCard.tsx` | Select “Onde emitir a NFS-e” com `Prefeitura (padrão municipal)` e `Gov.br (Emissor Nacional / DPS)` (L348–356) | Default do form: `nfse_padrao: "municipal"` (L62); MEI força `nacional` (L302) |
| `emitir-nfse-os/index.ts` | Usa `POST/GET /v2/nfsen` quando `nfse_padrao === 'nacional'`, senão `/v2/nfse` (L52, L132, L143) | **Mesmo payload** para as duas rotas (L85–121) |
| `focus-nfe.ts` | Cliente genérico (`focusRequest`) + helpers | Não tem helper de rota NFS-e |
| `cancelar-nota-fiscal/index.ts` | `rota = nf.tipo === 'nfse' ? 'nfse' : 'nfe'` (L49) | **Sempre `/v2/nfse`** — quebra para nota nacional |
| `focus-webhook/index.ts` | `tipo = nf.tipo === 'nfse' ? 'nfse' : 'nfe'` (L38) | **Sempre `/v2/nfse`** — quebra para nota nacional |
| `emitir-nfe-venda/index.ts` (diagnóstico) | Registra hooks só para eventos `['nfe','nfse']` (L70); considera NFS-e liberada com `habilita_nfse \|\| habilita_nfsen_*` (L87) | Falta evento/capacidade `nfsen` |
| `nota_fiscal_emitida` | **Não guarda** qual padrão emitiu a nota | `chave_acesso` recebe `codigo_verificacao` da NFS-e (applyResult/webhook) |
| `NovaNfse.tsx` | UI e mensagens orientadas a município (“Código de tributação municipal”, “se a prefeitura aceitar”, L161, L169–170) | Envia `item_lista_servico` + `codigo_tributario_municipio` |
| Validação/payload nacional | Já envia campos da reforma: `codigo_nbs`, `codigo_indicador_operacao`, `ibs_cbs_classificacao_tributaria`, `ibs_cbs_situacao_tributaria`, `codigo_cnae` (L108–117) | Mas o payload continua com estrutura municipal |
| Banco hoje | 2 configs: 2 com NFS-e habilitada — 1 `municipal`, 1 `nacional` (MEI); 4 NFS-e no histórico, 0 autorizadas | Volume pequeno: migração é barata |

### Lacunas que impedem a produção hoje

1. **Payload inadequado para `/v2/nfsen`** — `emitir-nfse-os` monta o payload municipal
   (`natureza_operacao` 1–6, `optante_simples_nacional`, `prestador.inscricao_municipal`,
   `servico.item_lista_servico`, `servico.codigo_tributario_municipio`) e só acrescenta campos
   nacionais. A doc da NFS-e Nacional define o leiaute da **DPS** (código de tributação nacional
   `cTribNac`, município de incidência, tributação do ISSQN, indicador de IM, série/número da DPS,
   IBS/CBS etc.). É preciso confirmar campo a campo na doc antes de codar (ver §2).
2. **Cancelamento e webhook não conhecem a rota nacional** — `cancelar-nota-fiscal` e
   `focus-webhook` fixam `/v2/nfse`, então notas nacionais não são canceladas nem atualizadas.
3. **Consulta usa a configuração atual, não a da nota** — `emitir-nfse-os` (`consultar` e
   `applyResult`) decide a rota por `nfe_config.nfse_padrao`; ao migrar a config para `nacional`,
   consultar/cancelar uma nota municipal antiga passa a bater em `/v2/nfsen` e falha.
4. **UI e textos ainda oferecem a prefeitura** — select com opção “Prefeitura”, validações
   municipais (IM obrigatória, bloqueio 0716 × 1401, “se o município aceitar”) e mensagens
   “rejeitada/autorizada pela prefeitura”.
5. **Diagnóstico não cobre a NFS-e Nacional** — não valida `habilita_nfsen_*`, nem registra o
   aviso automático do evento nacional.
6. **Homologação sem roteiro** — não há checklist de emissão/consulta/cancelamento/webhook no
   ambiente de teste da Focus para confirmar o contrato.

---

## 2. Contrato da Focus NFe — confirmar na doc antes de implementar

O ambiente de desenvolvimento não tem acesso à internet; por isso o primeiro passo é validar estes
pontos em https://doc.focusnfe.com.br/reference/nfse-nacional (ou no teste em homologação):

- **Rotas e verbos**
  - emissão: `POST /v2/nfsen?ref=...` (confirmar que é `nfsen` e não outro slug);
  - consulta: `GET /v2/nfsen/{ref}`;
  - cancelamento: `DELETE /v2/nfsen/{ref}` com `justificativa` ou `POST /v2/nfsen/{ref}/cancelar`?
    Há prazo/limite de justificativa diferente do municipal?
  - existe rota de teste de conexão específica?
- **Payload (DPS)**
  - prestador: `cnpj`, `inscricao_municipal` (e como sinalizar “município não exige IM”),
    `codigo_municipio` (IBGE), regime/`optante_simples_nacional`/`regime_especial_tributacao`;
  - tomador: CPF/CNPJ, razão social, endereço (IBGE, UF, CEP), e-mail, telefone — quais são
    obrigatórios no nacional;
  - serviço: código de tributação nacional (`cTribNac`), item LC 116, código municipal opcional,
    NBS, INDOP, IBS/CBS (classificação e CST), discriminação, valor, alíquota, ISS retido,
    tributação do ISSQN/natureza, município de incidência, competência;
  - DPS: série/número (a Focus numera ou recebe `numero_dps`/`serie_dps`?), data de emissão;
  - informações complementares.
- **Resposta**
  - campos de retorno: `status` (valores), `numero`, `serie`, `chave_acesso`, `codigo_verificacao`,
    `data_emissao`, `url_danfse`/`url`, `caminho_xml_nota_fiscal`, mensagens de erro;
  - tempo típico de processamento (hoje o polling é 6 × 2,5 s).
- **Webhook**
  - nome do evento no `/v2/hooks` (`nfsen`?) e formato do aviso (o webhook atual usa só `ref` e
    reconsulta a Focus).
- **Habilitação**
  - flags do CNPJ na Focus: `habilita_nfsen_homologacao` / `habilita_nfsen_producao`;
  - restrições do ambiente de homologação do Emissor Nacional (produção restrita).

> **Decisão de projeto:** manter `/v2/nfse` apenas como **legado de leitura/cancelamento** para
> notas já emitidas pela prefeitura; toda emissão nova vai para `/v2/nfsen`.

---

## 3. Plano de mudanças por fase

### Fase 0 — Validar contrato e homologar (sem código)
1. Conferir a doc da Focus NFS-e Nacional e preencher a matriz de campos do §2.
2. Testar manualmente na Focus **homologação** com um CNPJ habilitado: emitir DPS, consultar,
   cancelar, receber webhook. Guardar um payload/resposta de referência.
3. Confirmar com o contador os códigos nacionais (cTribNac/NBS/INDOP/IBS-CBS) e se o município
   ainda exige inscrição municipal no nacional.

### Fase 1 — Banco de dados
1. `nfe_config.nfse_padrao`: mudar default para `'nacional'` e migrar as linhas existentes
   (`update nfe_config set nfse_padrao = 'nacional'`), mantendo o valor apenas como legado
   histórico.
2. `nota_fiscal_emitida`: nova coluna `nfse_padrao` (`'nacional' | 'municipal'`), preenchida na
   emissão; backfill `'municipal'` para as NFS-e já existentes. Passa a ser a fonte de verdade
   para consulta/cancelamento/webhook.
3. Novos campos em `nfe_config` **conforme o contrato confirmado**, provavelmente:
   - código de tributação nacional (`cTribNac`) — distinto do código municipal atual;
   - série/número da DPS (se a Focus não numerar sozinha);
   - município de incidência / indicador de IM (se aplicável);
   - defaults fiscais nacionais (NBS, INDOP, IBS/CBS já existem).
4. Atualizar a view `nfe_config_publica` e `src/integrations/supabase/types.ts`.
5. Migração aditiva, sem apagar colunas atuais (compatibilidade com o app em produção).

### Fase 2 — Backend (Edge Functions)
1. **`supabase/functions/_shared/focus-nfe.ts`**
   - `rotaNfse(padrao)` → `'nfsen' | 'nfse'`;
   - helper para o padrão efetivo de uma nota (`nf.nfse_padrao`, com fallback para a config).
2. **`emitir-nfse-os/index.ts`**
   - separar `buildPayloadNacional(config, os, srv)` e `buildPayloadMunicipal(...)` (legado);
   - validação própria do nacional (campos obrigatórios do contrato; remover exigência de IM e as
     regras municipais 0716 × 1401 / “se o município aceitar”);
   - gravar `nfse_padrao` na nota e emitir sempre em `/v2/nfsen`;
   - `consultar`/`applyResult` usam o padrão **da nota**, não o da configuração;
   - mapear a resposta nacional (número, código de verificação/chave, DANFSe, XML, status);
   - trocar mensagens “prefeitura” por “Emissor Nacional” (ou texto neutro).
3. **`cancelar-nota-fiscal/index.ts`**
   - rota por `nf.nfse_padrao` (nacional → `/v2/nfsen`), com payload/verbo do contrato nacional;
   - manter `/v2/nfse` para cancelar notas antigas.
4. **`focus-webhook/index.ts`**
   - rota por `nf.nfse_padrao`;
   - mapear campos de resposta nacionais (como no `emitir-nfse-os`).
5. **`emitir-nfe-venda/index.ts` (diagnóstico)**
   - exigir `habilita_nfsen_producao`/`habilita_nfsen_homologacao` para NFS-e;
   - registrar hook do evento nacional no `/v2/hooks` (nome conforme doc);
   - incluir checagem de conexão/rota nacional.
6. **`nfe-token`** — sem mudança de contrato (valida token pelo teste de conexão).

### Fase 3 — Frontend
1. **`src/components/fiscal/NfeConfigCard.tsx`**
   - representar a NFS-e Nacional como único caminho de emissão (remover ou esconder a opção
     “Prefeitura”);
   - atualizar labels: “Código de tributação nacional (cTribNac)”, “Item LC 116 (correlação)”,
     “Código municipal (opcional)”, textos de ajuda do Emissor Nacional;
   - revisar o preset agrícola (`07.16 + 1.1901.10.00`) e a validação de salvamento;
   - atualizar o aviso do MEI.
2. **`src/pages/NovaNfse.tsx`**
   - remover “Código de tributação municipal” da edição principal (ou marcar como opcional);
   - trocar o alerta “se a prefeitura aceitar”; exibir o padrão “Emissor Nacional”;
   - manter o envio de `item_lista_servico`/`codigo_tributario_municipio` apenas se o contrato
     nacional ainda usar esses campos.
3. **`src/pages/OrdensServico.tsx` / `NotasFiscais.tsx`** — revisar textos que citam prefeitura
   (se aparecerem em status/motivos).
4. **`src/hooks/useVendasData.ts`** — sem mudança de assinatura.

### Fase 4 — Testes e validação
1. Testes unitários (Vitest) para `buildPayloadNacional` e validações (novo módulo em `src/lib/`
   ou teste do contrato de payload).
2. Homologação Focus (roteiro da Fase 0) com a OS de teste:
   - emissão nacional (202 processando → autorizado), conferir número/DANFSe/XML;
   - consulta, cancelamento e webhook;
   - rejeições de campo faltante com mensagem clara.
3. Piloto em produção com 1 organização; depois liberar as demais.
4. `run_type_checks`, `run_build`, `npm test` (e revisar specs e2e se houver fluxo de NFS-e).

### Fase 5 — Limpeza e documentação
1. Depois de confirmado o piloto, retirar o caminho de emissão municipal (mantendo só leitura e
   cancelamento do histórico enquanto houver notas antigas).
2. Relatório em `docs/commits/nfse-nacional-focus.md` e atualização de `AGENTS.md` e
   `CONTEXTO.md`.

---

## 4. Arquivos afetados

- `supabase/functions/_shared/focus-nfe.ts`
- `supabase/functions/emitir-nfse-os/index.ts`
- `supabase/functions/cancelar-nota-fiscal/index.ts`
- `supabase/functions/focus-webhook/index.ts`
- `supabase/functions/emitir-nfe-venda/index.ts` (diagnóstico)
- `src/components/fiscal/NfeConfigCard.tsx`
- `src/pages/NovaNfse.tsx`
- `src/integrations/supabase/types.ts`
- Migração SQL: default/migração de `nfse_padrao`, coluna em `nota_fiscal_emitida`, novos campos
  de `nfe_config`, view `nfe_config_publica`.

---

## 5. Riscos e pontos de atenção

- **Contrato divergente da suposição atual**: o payload atual foi escrito para o leiaute
  municipal; qualquer campo não previsto no `/v2/nfsen` pode gerar rejeição. A Fase 0 é
  obrigatória antes do código.
- **Notas municipais antigas**: sem a coluna `nfse_padrao` na nota, consulta/cancelamento quebram
  após a migração da configuração.
- **Numeração da DPS**: confirmar se a Focus administra série/número ou se o sistema precisa
  enviá-los (hoje `nfe_config.serie` é usado só para NF-e).
- **Homologação do Emissor Nacional** tem restrições próprias (produção restrita); validar que o
  CNPJ de teste está habilitado (`habilita_nfsen_homologacao`).
- **Transição**: municípios que ainda exigem código municipal/inscrição municipal podem continuar
  exigindo esses dados no nacional — manter os campos opcionais quando o contrato permitir.
- **Fora de escopo:** franquia/cobrança por documento fiscal e custo Focus (tratados em
  `platform_cost_settings`).

---

## 6. Critérios de aceite

1. Configuração fiscal não oferece mais emissão “pela prefeitura”; padrão é o Emissor Nacional.
2. Nova NFS-e de OS é enviada a `POST /v2/nfsen`, fica autorizada com número/DANFSe/XML gravados e
   `nota_fiscal_emitida.nfse_padrao = 'nacional'`.
3. Consultar, cancelar e webhook funcionam para notas nacionais **e** para notas municipais
   antigas (rota decidida pela nota).
4. Diagnóstico fiscal confirma habilitação `nfsen` e aviso automático.
5. Mensagens e telas não citam mais emissão pela prefeitura.
6. `run_type_checks`, `run_build` e `npm test` aprovados; homologação e piloto de produção
   validados.

---

## 7. Decisões pendentes do usuário

1. Podemos **desabilitar totalmente** a emissão municipal para novas notas (mantendo consulta e
   cancelamento do histórico), ou existe alguma empresa que ainda precisa emitir pela prefeitura?
2. O CNPJ da empresa já está habilitado para **NFS-e Nacional** na Focus (homologação e produção)?
3. Quais são os códigos fiscais nacionais definidos pelo contador (cTribNac, NBS, INDOP, IBS/CBS)
   para pulverização agrícola com drones?
4. Confirma que o endpoint da doc é `/v2/nfsen` (se a Focus publicar outro slug/versão, ajustar a
   Fase 2 antes de implementar)?
