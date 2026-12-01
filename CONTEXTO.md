
## 17. Sessão 2026-12-01 — NF-e recebidas da Focus NFe não apareciam

**Diagnóstico.** A documentação oficial da Focus informa que `GET /v2/nfes_recebidas` exige o CNPJ recebedor, devolve até 100 registros por chamada e fornece `X-Max-Version` para o cursor incremental. A implementação antiga só lia `notas_recebidas` no fluxo de listagem; a Focus só era chamada pelo botão separado "Atualizar da SEFAZ". Além disso, a primeira chamada sempre enviava `versao=0`, o cursor podia avançar sem haver notas persistidas e o front usava a coluna inexistente `chave` em vez de `chave_acesso` ao vincular uma nota importada.

**Correções aplicadas.**

- `supabase/functions/nfes-recebidas/index.ts`: a ação `listar` agora sincroniza com a Focus antes de consultar o banco local; a busca inicial omite `versao` e as seguintes usam o cursor salvo; quando o cursor antigo existe mas a organização não tem notas salvas, a carga inicial é refeita; o cursor usa também o cabeçalho oficial `X-Max-Version`; o retorno inclui a quantidade de notas novas.
- `supabase/functions/_shared/focus-nfe.ts`: `focusRequest` passou a devolver `X-Total-Count` e `X-Max-Version` de forma estruturada.
- `src/pages/ImportarXmlNfe.tsx`: a tela carrega automaticamente ao ser aberta, corrige o vínculo/reimportação para `chave_acesso` e não exibe "Ciência registrada" para o valor oficial `nulo`.

**Limitação operacional importante.** O endpoint da Focus só retornará notas se o CNPJ estiver autorizado/configurado para recepção de NF-e/MDe no ambiente de produção da Focus. Homologação não representa notas reais. O repositório possui `.github/workflows/deploy-functions.yml`, que publica as Edge Functions no Supabase externo após o push para `main`; o ambiente local não possui Deno nem credenciais para executar esse deploy diretamente.

**Verificado.** `npx tsc --noEmit` aprovado. `npm run build` aprovado, com apenas o aviso preexistente de chunks maiores que 500 kB. Não foi possível executar a Edge Function contra a Focus neste sandbox sem o token da empresa; o teste real depende do workflow de deploy e da configuração do CNPJ/token.
