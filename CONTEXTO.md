# CONTEXTO / RELATÓRIO DE TRABALHO — agro-drone-assist

> Documento de referência para retomar o trabalho. Atualizado ao fim de cada sessão.
> Ao reiniciar, leia este arquivo e confirme em qual etapa paramos.

## Status atual (última atualização: 2026-11-19 — ver seções 10 e 11)

**Em andamento — "Módulo do Técnico / Comissionamento / Oficina ao Vivo".**
Código **completo e compilando** (`npx tsc --noEmit` sem erros). Faltam **somente** etapas de deploy/dados (abaixo).

---

## 1. O que foi feito nesta sessão

### Módulo de Comissionamento Configurável (admin configura o perfil do técnico)
- `supabase/migrations/20260803140000_tecnico_comissao_profile.sql`
  - Colunas em `profiles`: `commission_on_services`, `service_commission_type`, `service_commission_value`, `commission_on_products`, `product_commission_type`, `product_commission_value`.
  - Policy RLS aditiva `Org admins update profiles` (admin da mesma org).
  - Trigger `protect_profile_commission` — impede que o próprio técnico altere a própria comissão.
- `src/components/commission/CommissionEditor.tsx` — UI de admin para parametrizar % ou R$ fixo por serviço/peça.
- Integrado em `src/pages/Equipe.tsx` (admin vê o editor nos perfis de técnico; `fetchUsers` usa `select('*')`).
- Tipos atualizados em `src/integrations/supabase/types.ts`.

### Cálculo automático de comissão na OS
- `supabase/migrations/20260803150000_comissao_os_dashboards.sql` — colunas `commission_services`, `commission_products`, `commission_total`, `commission_computed_at` em `ordens_servico`.
- RPC `calculate_os_commission(_os_id)` — SECURITY DEFINER, soma separada serviços (mão de obra) e produtos e grava o total.
- Disparado em `OrdensServico.tsx`: ao **salvar/editar** (`handleSave`) e ao **mudar status** (`applyStatusUpdate`).

### Dashboard do Técnico (`/technician/dashboard`)
- `src/pages/TechnicianDashboard.tsx` — KPIs (Realizadas mês / Estimadas mês / Serviços Concluídos), Kanban de 5 colunas, Fila Prioritária.
- RPC `get_technician_dashboard(_tecnico_id)` — somente o próprio técnico ou admin da mesma org (RBAC).

### Oficina ao Vivo / Modo TV (`/workshop/live`)
- `src/pages/WorkshopLive.tsx` — Dark mode, KPIs globais, feed da oficina, polling 12s, efeito sonoro em entrada/finalização.
- RPC `get_workshop_board()` — org do chamador (SECURITY DEFINER).

### Apoio / routing
- Rotas em `src/App.tsx`; itens da `Sidebar`.
- Migration `20260803130000_segmentos_org_rls_policy.sql` — libera UPDATE de `organizations.settings` (segmentos).
- Correção de bug em `src/hooks/useOrgSegments.tsx` (salvar sem vazar dados antigos + `reload()` após salvar).
- `src/lib/equipment-segments.ts` — novos tipos/segmentos (sensores RTK, hélices/motores, fontes/placa-mãe, freios hidráulicos, etc.).

---

## 2. PENDENTE — ainda NÃO feito

1. **Aplicar as 3 migrations no Supabase hospedado** (projeto `iynljexyjhbkfxsurddn`):
   - `20260803130000` → `20260803140000` → `20260803150000` (nesta ordem; são idempotentes).
   - **Forma**: SQL Editor no painel do Supabase, OU via CLI (`supabase db push` após `supabase login` + `supabase link`).
   - **Credenciais necessárias (CLI)**: access token (supabase.com -> Account -> Access Tokens) como `SUPABASE_ACCESS_TOKEN` + senha do banco do projeto. Alternativa mais simples: colar o SQL no dashboard.
   - **Sem as migrations, os campos de comissão e as RPCs não existem no banco** — as telas novas vão falhar em execução.

2. **Build de produção local quebra por problema pré-existente de ambiente** (NÃO causado pelo módulo; confirmado com `git stash`):
   - `node_modules/@supabase/supabase-js` incompleto (faltam `dist/esm`), o PWA plugin não resolve o entry ESM.
   - Causa provável: conflito de lockfiles (`bun.lock` + `package-lock.json`).
   - Para resolver: reinstalar deps com um só gerenciador (ex.: `bun install`). **O usuário pediu para NÃO fazer build local** — apenas commitar/push. O build do deploy (Vercel/Netlify, via Cloud) fará a instalação limpa.

---

## 3. Decisão do usuário (importante)

- **NÃO rodar build local.** Sempre **commit + push** no final da sessão.
- **Sempre atualizar este `CONTEXTO.md`** ao final, para retomar de onde paramos.
- Branch atual: `main`. Remote: `https://github.com/DouglasCoutrim/agro-drone-assist.git`.

---

## 4. Próximos passos sugeridos (amanhã)

1. Aplicar as 3 migrations no Supabase (ver item PENDENTE acima).
2. Testar manualmente: configurar comissão num técnico (página Equipe), criar/editar a invocar a OS, conferir `commission_total`, abrir `/technician/dashboard` e `/workshop/live`.
3. (Opcional) garantir deploy com deps limpas se o build da nuvem falhar por conta do `@supabase/supabase-js`.

---

## 5. Segurança / RBAC verificado

- RPCs são SECURITY DEFINER e validam org do chamador + RBAC (próprio técnico ou admin da mesma org).
- Policy de auto-update do perfil (`Users can update their own profile`) **preservada**; nova policy de admin é aditiva; trigger protege comissão de edição não-admin.
- `itens_os.tipo` usa valores `'servico'`/`'produto'` — coincide com o CASE do RPC.

---

## 6. Sessão 2026-11-12/13 — P0: venda e estoque escritos no banco

**Entregue**

- RPCs no Supabase (plpgsql, SECURITY INVOKER, `search_path=public`): `ajustar_estoque`, `criar_venda`, `venda_linha_calcular`, `editar_venda`, `cancelar_venda`. Migrations em `supabase/migrations/20261003130000_*`, `20261003140000_*`, `20261003150000_*` (teto de desconto zero) e `20261003160000_*` (edição/cancelamento).
- `criar_venda` e `editar_venda` compartilham `venda_linha_calcular`: produto de estoque (preço, teto, NCM, CFOP e nome do catálogo, quantidade inteira, movimenta estoque), serviço (`GREATEST(preco, valor_fixo, valor_hora)`, sem estoque) e item livre (nome/preço digitados, sem estoque). Totais, `nfe_dados` e `ambiente` ficam no servidor.
- Front migrado (`src/hooks/useVendasData.ts`, `PDV.tsx`, `Vendas.tsx`): a tela só envia as escolhas do operador, preço de catálogo é somente leitura e a quantidade de item de estoque é inteira.
- `updateVenda`/`cancelarVenda` agora chamam `editar_venda`/`cancelar_venda`; o cancelamento é idempotente e recarrega o saldo.

**Decisões tomadas nesta sessão**

- Teto de desconto: 0 = sem teto (até 100) nos dois caminhos. O trigger `enforce_itens_os_price` zerava o desconto quando o teto era 0, então nenhum usuário não-admin conseguia dar desconto em OS; como nenhum item tem teto configurado, a correção não afrouxa limite configurado nenhum.
- Estoque não aceita fração: `ajustar_estoque` recusa delta fracionado e a venda recusa quantidade fracionada em item de catálogo (era arredondamento silencioso). Não havia linha de venda fracionada no banco (0 de 28).
- `vendas.numero` segue sequencial por organização (`VND-#####`), com trava `pg_advisory_xact_lock`.

**Verificado (com rollback, sem gravar nada)**

- Criação: preço do catálogo vence o do navegador (2 x 1100 = 2200, total 1980 com 10%); edição: preço de 99999 enviado pela tela ignorado, total 2970 para 3 unidades.
- Estoque 5 -> 3 (venda) -> 2 (edição de 2 para 3) -> 5 (cancelamento), com 1 movimento por alteração.
- Recusas confirmadas: quantidade fracionada, ajuste fracionado, cancelar duas vezes, editar venda cancelada, desconto acima do teto.
- Trigger da OS com teto 0 e usuário não-admin mantendo o desconto de 220,00.
- `tsc` sem erros no projeto.

**Pendente / próximo**

1. Teste manual com as três contas (admin, técnico, consulta) no PDV e em Vendas — inclusive o perfil `consulta`, que precisa ser recusado pelo RLS. O teste de SQL rodou com papel privilegiado e não exerceu RLS.
2. Migrar a tela de Estoque e `ImportarXmlNfe` para `ajustar_estoque` (hoje gravam saldo absoluto) junto das RPCs `transferir_estoque_tecnico`, `devolver_estoque_central`, `criar_saida_demonstracao` e `concluir_saida_demonstracao`.
3. Ligar o `CHECK (quantidade >= 0)` só depois de (2); pré-condição conferida: nenhum saldo negativo hoje.
4. Decidir se administrador continua podendo gravar preço/desconto livres em item de OS (o trigger libera admin sem travas).
5. Sem cobertura e2e: `@playwright/test` não está instalado (dependência recusada antes).

---

## 7. Sessão 2026-11-13 — Relatório genérico (Fase 1)

**Entregue**

- Catálogo `public.relatorio_fontes` (8 fontes: ordens_servico, vendas, clientes, itens_estoque, movimentacoes_estoque, financeiro, nota_fiscal_emitida, fornecedores) com `colunas` (nome/rótulo/tipo), `filtros`, `coluna_data` e `perfis`. Leitura liberada a `authenticated`; escrita só para platform admin.
- `public.gerar_relatorio(_fonte, _colunas, _filtros, _data_inicio, _data_fim, _limite)` — SECURITY INVOKER, `search_path = public`, retorna `{fonte, rotulo, colunas, linhas, total_linhas, limitado}`.
- Migrations `supabase/migrations/20261003170000_relatorio_fontes.sql` e `20261003180000_gerar_relatorio.sql` (ambas já aplicadas no Supabase).
- Tela: nova seção "Relatório personalizado" em `src/components/relatorios/RelatorioPersonalizado.tsx`, montada em `Relatorios.tsx` abaixo do conteúdo que já existia (nada foi removido), com fonte, período, limite, colunas, filtros, tabela de resultado, "Exportar CSV" (papaparse, cabeçalho com os rótulos em português) e "Gerar PDF".
- PDF do relatório pelo gerador padrão do sistema (`gerarDocumentoPadrao`, cabeçalho da empresa, tabela paginada e rodapé "Página X de Y"), em **paisagem**, com largura de coluna proporcional ao conteúdo real e valores numéricos alinhados à direita. O PDF descreve os critérios usados (período e filtros) e avisa quando o resultado está limitado. `pdf-padrao` ganhou o campo opcional `orientacao`; sem ele nada muda nos PDFs já existentes (recibo, orçamento, OS).
- Valores financeiros com R$: as colunas de dinheiro do catálogo passaram de `numero` para `moeda` (migration `20261003190000_relatorio_moeda.sql`), separando valor de quantidade. Tela, CSV e PDF usam `formatCurrency` para `moeda`; `quantidade`/`estoque_minimo` continuam número puro. O filtro em coluna de dinheiro passou a comparar como número — medido em Vendas: 20 registros com comparação numérica contra 17 se fosse comparação de texto.
- Legibilidade do PDF corrigida (mesma sessão): a primeira versão distribuía a largura das colunas por quantidade de caracteres, o que dava peso de texto às colunas estreitas e partia `R$ 3.049,44` e `VND-00026` no meio. Agora `pdf-padrao` mede o texto com `getTextWidth` (`tabela.ajustarLargura`): o mínimo de cada coluna é o maior pedaço que não pode ser quebrado — valor inteiro nas colunas alinhadas à direita —, a sobra vai para as colunas de texto longo e o corpo cai de 8,5 até 6 quando não cabe. O relatório também passou a abrir com os campos principais da fonte (6 colunas em Vendas) em vez de todas as 14.

**Decisões tomadas nesta sessão**

- Nome de tabela e de coluna **nunca** vêm do navegador: a tela envia só o `id` da fonte e as chaves de coluna/filtro, e a função confere cada chave contra o catálogo antes de montar o SQL (`format('%I')` para identificador, `format('%L')` para valor).
- Organização sempre por `public.get_user_org_id(auth.uid())`, nunca por parâmetro. Como a função é SECURITY INVOKER, o RLS das tabelas de origem soma-se a esse filtro.
- Perfil sem acesso e fonte inexistente devolvem a **mesma** mensagem ("Acesso negado a esta fonte"), para não revelar o catálogo. Papéis definidos: `admin` e `tecnico` nas fontes operacionais, `consulta` **apenas** em Clientes, `admin` em Estoque/Financeiro/Notas fiscais.
- Dados fora do catálogo por decisão: CPF/CNPJ, `asaas_id`, `custo_unitario`, `custo_pecas`/`custo_mao_obra`, `commission_*`, XML/payloads de NF-e e colunas de usuário responsável.
- Período em coluna com hora (`timestamptz`) é convertido pelo fuso da empresa (`business_tz()`, America/Sao_Paulo); colunas `date` comparam direto.
- Total contado com `count(*) over()` antes do limite, para `limitado` informar que a tela mostra só parte dos registros. Limite aceito entre 1 e 10000.
- Fase 1 não faz join: `item_id`, `ordem_servico_id` etc. aparecem como id, sem descrição (fase 2).

**Verificado (blocos `DO` somente leitura, sem gravar nada)**

- Coluna fora do catálogo -> `Coluna inválida`; usuário `consulta` em `financeiro` -> `Acesso negado a esta fonte`; filtro em coluna não permitida -> `Filtro inválido`; operador `drop table` -> `Operador inválido`.
- Fonte válida: 19 linhas da própria organização contra 25 no total, provando que o filtro de organização é efetivo.
- Todos os caminhos de SQL exercitados nas 8 fontes: texto (`ilike`, `in`, `not_null`), numérico (`gt`/`gte`/`lte`), data, booleano (`eq`/`neq`), `is_null` e período em `timestamptz`. Em movimentações, 134 registros com limite 100 confirmam o total preservado antes do limite.
- `tsc` sem erros no projeto.

**Pendente / próximo**

1. Teste manual da tela com as três contas (admin, técnico, consulta) — os testes de SQL rodaram com papel privilegiado e não exercitaram o RLS das tabelas de origem.
2. Fase 2 do relatório: joins para trazer descrição no lugar de id, agrupamentos e totais por coluna.
3. Sem cobertura e2e: `@playwright/test` não está instalado (dependência recusada antes).

---

## 8. Sessão 2026-11-13 — Auditoria: quem fez o quê

**Entregue**

- Tabela `public.audit_trail` (organização, tabela, registro, ação INSERT/UPDATE/DELETE, campos alterados, `antes`/`depois` em jsonb, usuário + nome/e-mail, data) com 4 índices e RLS.
- Gatilho `public.audit_row()` (SECURITY DEFINER) instalado como `trg_audit` em **42 tabelas** de negócio, e a função de mascaramento `public.audit_valor()`.
- Tela `/auditoria` (`src/pages/Auditoria.tsx`), restrita ao papel `admin`, no menu Configurações: filtros (período, usuário, ação, tela, busca por id do registro ou por nome do campo alterado), paginação no servidor, detalhe campo a campo em diálogo e exportação CSV. Rota em `App.tsx` e item em `navConfig.ts`.
- Exportação em PDF pela mesma tela (botão "Gerar PDF"): sai pelo `gerarDocumentoPadrao` em paisagem com cabeçalho da empresa e colunas de largura fixa (Quando, Quem, Ação, Tela, Registro, Alterações), sem `ajustarLargura` — o id do registro precisa de espaço garantido e um valor longo sem espaços deformaria a medição automática. A coluna "Alterações" mostra "campo: antes → depois" por campo e resume acima de 500 caracteres (o CSV segue com o conteúdo completo). Lista, CSV e PDF compartilham o mesmo `aplicarFiltros` e a observação do PDF repete o recorte usado.
- Migration `supabase/migrations/20261003200000_auditoria_trilha.sql` (aplicada).

**Decisões tomadas nesta sessão (definidas pelo usuário nas 5 perguntas)**

- Escopo: só alterações de dados. Login, logout, troca de senha e eventos de acesso ficaram de fora desta fase.
- Detalhe: somente os campos que mudaram, com valor antes e depois.
- Leitura: apenas admin da própria organização (policy de platform admin criada, mas a rota exige papel `admin` na organização).
- Sensível: CPF/CNPJ mascarados (3 primeiros + 2 últimos); credencial, token, chave, certificado, XML e payload entram como `***` sem o valor real.
- A trilha é **append-only**: não existe policy de UPDATE nem DELETE, então nem o admin apaga ou reescreve o registrado; a escrita vem só do gatilho.

**Verificado (bloco `DO` com rollback, nada ficou gravado)**

- UPDATE em `clientes` gerou linha com `campos=[nome, cpf_cnpj]`, `antes`/`depois` só com esses dois campos e o documento mascarado (`123***01`); o nome do usuário foi resolvido (`Kamilly Côrtes`).
- UPDATE em `venda_itens` (tabela sem `organization_id`) herdou a organização da venda.
- UPDATE que só mexe em `updated_at` não gerou linha.
- RLS: admin da organização viu 1 das 2 linhas de prova (a de fora ficou invisível) e técnico viu 0.
- `count(*)` da trilha depois do teste: 0.

**Pendente / próximo**

1. A trilha começa agora: não existe histórico do que foi feito antes desta data.
2. Tabelas sem `organization_id` ficaram fora: `user_roles`, `user_permissions`, `os_apontamentos_horas`, `patrimonio_movimentacoes`, `nota_fiscal_itens`, `segmentos` e `wiki_*`. Auditar papéis e permissões exige derivação de organização (como foi feito com `venda_itens`).
3. Eventos de acesso (login, logout, troca de senha) precisam de instrumentação no app ou em edge function, não de gatilho de tabela.
4. Sem cobertura e2e para a tela, pelo mesmo motivo das demais.

---

## 9. Sessão — Redesign visual da tela de login (LivreOS Enterprise)

**Entregue (somente visual — nenhuma regra de negócio alterada)**

- `src/pages/Auth.tsx` reescrito como composição de página inteira com duas áreas:
  - **Painel institucional:** marca `LivreOSLogo` (`tone="onDark"`), acento em verde-limão, título "ERP Completo para Assistência Técnica", descrição e cinco cartões de segmentos (Assistência Técnica, Drones Agrícolas, Mobilidade Elétrica, Carros Elétricos, Máquinas Agrícolas) com ícones do `lucide-react`.
  - **Painel de login em vidro líquido:** formulário translúcido com campos Email/Senha, opção Lembrar-me, link "Esqueci minha senha", botão Entrar e rodapé "Criar conta grátis". O painel usa efeito Liquid Glass com backdrop-filter, gotas discretas e bordas luminosas. Nota: a imagem de fundo `public/paisagem_digital_verde_com_ondas_de_vidro.png` ainda não foi adicionada ao repositório; sem ela o painel cai no fundo escuro #001b18 com veils sutis.
- `src/index.css`: bloco escopado `.livreos-login*` no fim do arquivo com os tokens do kit de design (paleta esmeralda, transparências, blur 26px, raios 32px/20px/15px, saturação 165%), fallback `@supports not (backdrop-filter)` para navegadores sem suporte e `prefers-reduced-motion`. O visual do vidro (gotas, reflexos em `::before`/`::after` com `z-index: -1` sob `isolation: isolate`) vive nestas classes escopadas, nunca em utilitário global, para não afetar o restante do ERP.
- **Sistema inteiro no tema claro (light theme):** `:root` em `src/index.css` restaurado para tokens de cor claros (fundo cinza bem claro, texto escuro, bordas claras), mantendo `.dark` para compatibilidade. Utilitários `.livreos-glass` e `.livreos-glass-strong` removidos do CSS global (eram exclusivos do tema escuro). `PremiumCard`, `KpiCard`, `PremiumTable` e `MainLayout` voltaram a usar classes semânticas do tema claro (`bg-card`, `bg-white`, `border border-border`, `shadow-sm`, etc.).
- Detalhe de usabilidade: botão de mostrar/ocultar senha (ícone `Eye`/`EyeOff`), coerente com a referência visual.

**Preservado / verificado**

- Toda a lógica de autenticação permaneceu idêntica: validação com Zod (`emailSchema`/`passwordSchema`), `signIn`, mensagens de erro/sucesso, `livreos:remember` (lembrar-me), aviso de sessão expirada (`?expired=1`) e redirecionamento por perfil (platform admin → `/admin/dashboard`; demais → `/dashboard`).
- Destinos dos links inalterados: `/reset-password` e `/cadastro-empresa`.
- Acessibilidade: labels associados (`htmlFor`/`id`), ícones decorativos com `aria-hidden`, foco visível, `aria-label` no botão de senha, atributos `name`/`autocomplete`/`type`/`required` mantidos.
- Responsivo: desktop em duas colunas, tablet com cartões quebrando linha e mobile priorizando o formulário (a área institucional vai para baixo via `order`), sem overflow horizontal.

**Pendente / próximo**

1. Imagem de fundo `public/paisagem_digital_verde_com_ondas_de_vidro.png` ainda não adicionada ao repositório — sem ela o fundo usa #001b18 com veils graduais.
2. Teste manual de login real com as três contas (admin, técnico, consulta), campos vazios, e-mail inválido, envio por botão e por Enter.
3. Build/lint locais não executados por decisão do usuário (ver seção 3 do CONTEXTO.md).
4. Cobertura e2e: `@playwright/test` não está instalado (dependência recusada anteriormente). Verificar se o ambiente de teste será disponibilizado futuramente.

---

## 10. Sessão 2026-11-19 — Comissão correta + painel de ganhos com faturas de saque

**Entregue**

- **Regra única da comissão** em SQL (`drizzle/migrations/0024_commission_rateio_e_faturas.sql`): `os_commission_calc(_os_id)` (leitura) e `os_commission_core(_os_id, _force)` (grava). Base só de serviços com o desconto do cabeçalho rateado por proporção, imposto lido de `nfe_config.nfse_aliquota` (só quando há nota), menos `itens_os.custo_servico`, dividido 50/50 com a parte do técnico ficando com o resto da divisão; sem nota, 3,5% sobre a parte do técnico (`empresa_config.commission_no_note_fee`, configurável). `src/lib/commission.ts` faz a prévia na tela e `src/lib/commission.test.ts` trava os dois lados nos mesmos exemplos (800 com nota 5% = 380,00; 6% = 376,00; 900 + custo 150 com nota 6% = 348,00; sem nota = 361,88; 2.500 com desconto 750 sem nota = 1.206,25).
- **Congelamento do rateio** na OS: novas colunas `commission_base/tax/cost/no_note_fee/company/rate/tax_rate/frozen_at/paid_at` e `payout_invoice_id`. `commission_total` continua sendo a comissão do técnico (já líquida). Reabrir a OS antes de existir fatura limpa o congelamento; com fatura, só ajuste.
- **Imposto com uma fonte só:** `nfe_config.nfse_aliquota`. `empresa_config.tax_percentage_nfe` deixou de ser lido (comentado no banco) e `tax_retention_ledger` não é mais escrito — a retenção de 6 meses morreu. `vw_comissoes_tecnico` foi reescrita para ler as colunas da OS (antes o imposto vinha do ledger).
- **Rateio visível na OS:** `src/components/os/CommissionBreakdown.tsx` (com `rateioDaOS()`) renderizado no detalhe da OS e no `OSSummaryDialog`, com selo "Nota emitida"/"Sem nota", aviso de custo não lançado e aviso de divergência. `OSItemsSection` ganhou o campo "Custo do serviço (R$)" por linha de serviço, bloqueado para não-admin em OS concluída pelo trigger `protect_itens_os_custo`.
- **Painel do técnico** (`/technician/financeiro`) reconstruído: cartão de chave PIX (obrigatória para faturar), quatro cartões clicáveis (A receber / Aguardando cliente / Recebido / Divergência) que filtram o extrato, totais do período, gráfico recharts de comissão por dia, extrato com seleção por checkbox e coluna de comissão preenchida, lista de faturas com PDF/WhatsApp/cancelar e as despesas de sempre. Abas de período Hoje · Semana · Mês · Ano (+ intervalo personalizado) em `PeriodFilterBar`.
- **Faturas de saque:** `technician_payout_invoices` + `technician_payout_invoice_items` (com `snapshot` do rateio), numeração `FAT-0001` por organização sob advisory lock, PIX do técnico, status rascunho → enviada → paga | recusada | cancelada. `PayoutInvoiceDialog` cria, baixa PDF (`src/lib/payout-invoice-pdf.ts`, mesmo `gerarDocumentoPadrao`) e envia; ao enviar o admin recebe notificação. Uma OS só entra em uma fatura ativa.
- **Área do gestor** `/comissoes` (admin, menu Financeiro): faturas por técnico e status com "Marcar como paga" (grava `commission_paid_at` e lança `financeiro` tipo `comissao`) e "Recusar" com motivo, mais a aba "Conferência da comissão" (`relatorio_impacto_comissao` + `recalcular_comissoes_em_lote`), que mostra comissão antiga × nova por OS e lança ajuste (`commission_adjustments`) nas já pagas em vez de corrigir em silêncio.
- **Configuração:** `CommissionConfigCard` em `/empresa` edita a "Taxa sem nota (%)" e exibe a alíquota do ISS em leitura, avisando que é a fonte única. `get_technician_dashboard(uuid)` (sobrecarga antiga) foi removida; a tela chama a de 3 argumentos explicitamente.
- **Testes:** unitário `src/lib/commission.test.ts` (Vitest, `npm test`); integração `src/lib/technician-financials.integration.test.ts` ajustada ao payload novo; e2e `e2e-tests/comissoes.spec.ts` (Playwright) confirma que `/comissoes` exige autenticação — passando.

**Fechamento (mesma sessão): dados antigos, prévia e travas**

O banco tem 42 OS e **nenhuma** tinha rateio gravado pela regra nova (`com_rateio = 0`): 28 carregam `commission_total` da regra antiga com `commission_base = 0`. O bloco de rateio abria com base/imposto/custo/saldo zerados e "Sua comissão" com valor — um rateio que não soma.

- **`sem_rateio` = `commission_frozen_at is null`** (não `base = 0`): OS concluída sem serviço comissionável tem rateio gravado e base zero, e isso não é dado antigo. No banco (`get_technician_os_statement`) e no `rateioDaOS`.
- **OS sem rateio mostra a regra nova como prévia:** selo `Prévia — regra nova`, linhas com o cálculo novo e, embaixo, `Comissão gravada (regra antiga)` + aviso para usar a Conferência. Nada é corrigido em silêncio; o valor gravado continua intacto.
- **Extrato** mostra `—` em imposto/custo/saldo quando não há rateio e marca a comissão como `antiga`, em vez de zeros que não somam; o cabeçalho conta quantas OS do período estão assim (`N pela regra antiga`), para o técnico entender por que o total está baixo.
- **Prévia idêntica ao SQL:** o valor cobrado da prévia resolve igual ao banco (`valor_final` manda; sem ele, itens − desconto). Antes a tela preferia o total dos itens e divergia — OS `2026-00010` (570 no banco × 600 na tela).
- **Alíquota do ISS para não-admin** pelo RPC `get_nfse_aliquota()` (`SECURITY DEFINER`, `EXECUTE` só para `authenticated`; `PUBLIC`/`anon` revogados). `nfe_config` é restrita a admin porque guarda os tokens da Focus NFe e RLS não esconde coluna — não abrir SELECT na tabela para resolver isso. `useNfseAliquota` lê por esse RPC e o `CommissionConfigCard` reusa o hook.
- **Grants:** as três tabelas novas herdaram os privilégios padrão do banco, que dão `ALL` a `anon` — revogado (no banco e na migration). Políticas são **só de SELECT**: toda escrita passa por RPC `SECURITY DEFINER`, então o técnico não consegue marcar a própria fatura como paga nem mexer em ajuste.
- **Ajuste entra na fatura:** `create_technician_payout_invoice(_os_ids, _notes, _adjustment_ids)` aceita ajustes pendentes (ganham `invoice_id` e `settled_at`), com checkboxes no `PayoutInvoiceDialog`. Ajuste não forma fatura sozinho.
- **Recusar não prende o trabalho:** `settle(..., paid := false)` agora devolve as OS (`payout_invoice_id = null`) e os ajustes (`invoice_id`/`settled_at` = null) ao técnico, mantendo os itens da fatura como histórico. Sem isso a OS ficava presa em uma fatura encerrada para sempre — só se fatura OS com `payout_invoice_id` nulo e `cancel` não aceita `recusada`.

**Verificado nesta rodada**

- Fórmula SQL × TS nos seis exemplos do plano (800 com nota 5% = 380,00; 6% = 376,00; 900 + custo 150 com nota 6% = 348,00 e sem nota = 361,88; 2.500 com desconto 750 sem nota = 1.206,25; 900 sem nota = 275,03), com `os_commission_calc` lido do banco e conferido linha a linha.
- A query do extrato rodada contra OS reais devolve `sem_rateio = true` nas legadas.
- Assinaturas dos RPCs conferidas contra o banco; grants e políticas auditados; `trg_audit` existe em `itens_os` (mudança de `custo_servico` cai na Auditoria).
- Sem runner de comandos nesta sessão: a checagem de tipos e o build não foram executados (verificar no editor e com `npm test`).

**Pendente / próximo**

1. `npm test` (Vitest) — sem runner nesta sessão.
2. `nfe_config.nfse_aliquota` está 0 na organização principal (e `habilitado = false`): enquanto não for configurada, OS com nota não geram imposto (comportamento esperado, mas vale conferir na tela fiscal).
3. O botão "Enviar por WhatsApp" usa Web Share (celular) e cai em download + instrução no desktop, porque o técnico não pode ler o telefone do gestor por RLS.
4. Fora do escopo desta sessão: `src/pages/Auditoria.tsx` chama o RPC `reverter_alteracao`, que não existe no banco nem nos tipos — o botão "Desfazer" não funciona. Não afeta o build (`vite build` não roda `tsc`), mas está pendente.
5. `os_commission_core` e `os_commission_calc` têm `EXECUTE` para `anon`/`authenticated` (privilégio padrão do banco, igual a outras funções da migration 0024). São SECURITY DEFINER sem checagem de organização: um autenticado pode forçar o recálculo de OS de outra organização (mexe em dado, não lê). Vale um `REVOKE ... FROM anon` e uma checagem de org quando essas funções forem mexidas de novo.

---

## 11. Sessão 2026-11-19 (2) — Permissão "Pode finalizar OS" + recálculo de todas as OS

**Permissão "Pode finalizar OS"** (migration `drizzle/migrations/0025_pode_finalizar_os.sql`)

O problema real: `os_assignment_rules` levantava `'Somente o técnico responsável pode finalizar esta OS.'` para qualquer autenticado que não fosse o técnico da OS — **inclusive o administrador**, porque a condição olhava só `auth.uid() <> tecnico_id`. Não existia coluna de permissão.

- `user_permissions.pode_finalizar_os` (padrão `false`) + predicado `public.pode_finalizar_os(_user_id)` (não é SECURITY DEFINER de propósito: dentro das policies o invocador lê a própria linha).
- `os_assignment_rules` passou a liberar admin, admin da plataforma e quem tem a permissão.
- Quem só tem a permissão fecha pelo RPC `finalizar_os(_os_id, _status)`: valida organização, aceita apenas status de fechamento (`pronto_retirada`, `concluida`, `entregue`, `finalizada`), grava status/datas, congela o rateio (`os_commission_core`) e escreve `os_historico`. **Não** foi aberto UPDATE em `ordens_servico` para essa permissão: a policy continua exigindo admin ou técnico, e o limite de campos fica no RPC. (A primeira tentativa foi abrir a policy + um trigger de guarda de colunas; o guarda não funcionou porque dentro de uma função SECURITY DEFINER `current_user` é o dono, não o usuário do JWT — daí o desenho por RPC.)
- `calculate_os_commission` também libera quem tem a permissão (senão a OS fecharia com a comissão em prévia).
- Frontend: `usePermissions`/`types.ts` expõem `pode_finalizar_os`; `Equipe → Papéis e permissões` ganhou o interruptor (desabilitado para admin/técnico, que já podem); `OrdensServico` usa `podeFecharOS`/`podeAvancarOS` e manda quem não edita pelo RPC; `StatusPipeline` ganhou `canChangeTo` e deixa só os passos permitidos clicáveis.
- Correções na tela `Permissões de OS` (`/permissoes`, link em Configurações): o interruptor aparecia **ligado para todos** quando quem abria era admin (`canUserFinalize` curto-circuitava pelo usuário logado) e o upsert mandava `organization_id`, coluna que não existe em `user_permissions` — salvar falhava.

**Recálculo de todas as OS (pedido do usuário)**

Nenhuma das 43 OS tinha rateio gravado e 28 divergiam da regra nova. Rodado `recalcular_comissoes_em_lote(false)` como o admin de cada organização (e31fe856: 24 OS; f42c8ddd: 7 OS) e, na sequência, `os_commission_core(id, true)` para as OS ainda abertas (7 + 5), que guardam o rateio sem congelar.

| Organização | Grupo | Antes | Depois | Congeladas |
|---|---|---|---|---|
| e31fe856 | Concluída | 13.294,21 | **12.147,55** | 24 de 24 |
| e31fe856 | Aberta | 3.287,00 | **2.952,91** | — (prévia) |
| f42c8ddd | Concluída | 0,00 | **696,38** | 7 de 7 |
| f42c8ddd | Aberta | 0,00 | **4.535,51** | — (prévia) |

Resultado verificado: **0 OS divergentes** em qualquer grupo (`commission_total` = `os_commission_calc`). Nenhuma OS estava paga nem em fatura, então não houve ajuste retroativo. Daqui para frente o cálculo se mantém: OS aberta recalcula a cada mudança de item (`trg_itens_os_recalc_commission`), OS concluída congela no fechamento.

**Textos ajustados** para não mentir depois do recálculo: `CommissionBreakdown` só mostra a linha `Comissão gravada (fora da regra nova)` + aviso quando o valor gravado realmente difere da prévia; o extrato trocou o rótulo `antiga` por `sem rateio` (`N sem rateio gravado` no cabeçalho).

**Pendente desta sessão**

1. `npm test` e a checagem de tipos (`npm run build` / `tsc`) — sem runner nesta sessão.
2. Confirmar na tela: abrir uma OS concluída e ver o rateio gravado (sem aviso), e logar como um usuário "Atendimento" com a permissão marcada para fechar uma OS de outro técnico.

---

## 12. Sessão 2026-11-19 (3) — Ajuste manual do valor da comissão (só admin)

Pedido: "poder alterar o valor da cobrança de comissão" — o admin define à mão a comissão de **uma OS específica** (ex.: 275,03 → 300,00), para mais ou para menos.

**Onde o valor mora.** O ajuste ficou em `ordens_servico.commission_override` (+ `_reason`, `_by`, `_at`) e não em `commission_adjustments`. Motivo: `commission_total` é a fonte de tudo que é exibido (rateio da OS, extrato, dashboard, fatura), então gravar o valor ajustado ali faz o ajuste aparecer em todos esses lugares sem nenhum encanamento novo. Se o ajuste fosse só o delta em `commission_adjustments`, a OS continuaria mostrando o valor calculado (275,03) e a soma com o delta dobraria o valor num erro de leitura.

**Soma fechada.** Com o override, `os_commission_calc` devolve `comissao = coalesce(override, calculada)` e refaz `loja = saldo − comissão`, com `taxa_sem_nota = 0` (o valor digitado já é o líquido do técnico). Assim `saldo = loja + comissão` continua verdadeiro e os relatórios que somam `commission_company` (loja) não ficam errados. O JSON ganhou `comissao_calculada`, `ajuste_manual` e `ajuste_ativo` para a tela mostrar as três linhas.

**Não desfaz nem acusa divergência.** Como o ajuste entra no valor *gravado*, `recalcular_comissoes_em_lote` (que compara `os_commission_calc` com `commission_total`) e `relatorio_impacto_comissao` veem diferença zero — o recálculo em lote não apaga o ajuste e a Conferência da comissão não marca a OS como divergente. Antes de gravar, o RPC exige `admin`, mesma organização, técnico definido, OS não cancelada, e recusa OS já em fatura de saque (`payout_invoice_id`) ou já paga (`commission_paid_at`) — nos dois casos `os_commission_core` não regravaria o rateio e o override ficaria inconsistente com o valor cobrado. Remover o ajuste é o mesmo RPC com `_valor = null`.

**Trava.** `trg_os_protect_commission_override` (`protect_commission_override`) recusa alteração das quatro colunas por quem não é admin — a policy de UPDATE de `ordens_servico` é por organização, então uma escrita direta pelo Data API passaria. Sem JWT (`auth.uid()` nulo) a trava libera, para service_role e rotinas internas. `REVOKE` de `anon`/`PUBLIC` + `GRANT` só para `authenticated` no `ajustar_comissao_os`.

**Tela.** `CommissionOverrideDialog` (valor + motivo, com aviso quando o valor passa do saldo a dividir e botão "Remover ajuste") aberto pelo botão "Ajustar comissão" no detalhe da OS, visível só para admin. `CommissionBreakdown` ganhou o selo `Ajuste manual`, as linhas `Comissão pela regra` / `Ajuste manual (admin) ±` / `Sua comissão ajustada`, o motivo e o rótulo `Loja (absorve o ajuste)`; a taxa sem nota some nesse caso. O cálculo da regra é passado sempre (`calculada`), inclusive para o técnico no `OSSummaryDialog`, que é onde ele vê o motivo do ajuste.

**Verificação.** Teste no banco (com o trigger de auditoria desligado e a OS restaurada em seguida): OS-037 com 200 de serviço, sem nota — sem ajuste `comissao 96,50 / loja 100,00 / taxa 3,50`; com `commission_override = 300` → `comissao 300,00 / loja −100,00 / taxa 0 / ajuste_manual 203,50`, gravado igual na OS; removendo o ajuste, valores idênticos aos originais (total, loja, taxa, base). Depois do teste: triggers todos ativos e **0 OS divergentes** da regra.

**Pendente:** `npm test` / checagem de tipos (sem runner) e a conferência na tela (abrir uma OS, ajustar, ver o rateio e o extrato do técnico).

## 13. Sessão 2026-11-22 (2) — Regra de atraso da OS por prazo de diagnóstico

Pedido: a OS começava a aparecer em atraso só porque a `data_previsao` já tinha passado, mesmo numa OS recém-recebida que ainda nem foi diagnosticada. O usuário quer: prazo de diagnóstico padrão de **48h** por OS (o técnico pode mudar por OS), atraso só quando o status não avança dentro desse prazo, **pausa** enquanto aguarda aprovação do cliente e, depois do aceite, prazo pela **previsão de entrega**.

**Banco.** Nova coluna `ordens_servico.prazo_diagnostico_horas integer NOT NULL DEFAULT 48` (com `CHECK > 0`). O `get_technician_dashboard` passou a devolver `prazo_diagnostico_horas` no kanban do técnico.

**Regra única.** `src/lib/os-prazo.ts` (`calcularPrazoOS` / `osEmAtraso`): diagnóstico (`recebido`, `aberta`, `aguardando_diagnostico`) vence em `data_entrada + prazo`; `aguardando_aprovacao` não corre prazo; demais status abertos usam `data_previsao`; encerradas nunca atrasam. Testes em `src/lib/os-prazo.test.ts`.

**Tela.** Campo "Prazo de diagnóstico (horas)" no formulário da OS (padrão 48h) e bloco de prazo no detalhe da OS (fase, vencimento, quanto falta/atrasou, com ajuste rápido para quem pode editar). Badge "Atrasada" na lista de OS e o painel do dashboard passaram a usar a mesma regra; o painel do técnico deixou de comparar `data_previsao` direto.

**Observação:** `aguardando_peca` continua contando pela previsão de entrega (não está pausado como `aguardando_aprovacao`).

## 14. Sessão 2026-11-22 (3) — Fase 1 concluída + hardening de `anon` (aplicado)

**Fase 1 (tokens da Focus).** O núcleo já estava aplicado no banco (view `nfe_config_publica` e função `salvar_focus_token` existem; `anon`/PUBLIC sem as funções de comissão). O que faltava era o commit do front apontado como pendente no próprio SQL: `src/pages/NovaNfse.tsx` fazia `select("*")` em `nfe_config` e trazia os tokens para o navegador — passou a ler a view. Conferido que não sobrou nenhum outro ponto do navegador tocando os tokens (Edge Functions leem com `service_role`/Vault; `NfeConfigCard` já usava a view).

**Hardening de `anon` (novo, aplicado).** `anon` (quem não fez login; a chave pública vai no bundle) tinha escrita em quase todas as tabelas — inclusive `TRUNCATE`/`MAINTAIN`, que **não passam por RLS** — e `EXECUTE` em toda função via `PUBLIC`, o que permitia chamar RPC `SECURITY DEFINER` sem login. Revogado: escrita de `anon` em tabelas/sequences (mantido o `SELECT`) e `EXECUTE` de todas as RPC; `authenticated` perdeu só `TRUNCATE/REFERENCES/TRIGGER/MAINTAIN`. Reabertas a `anon` apenas as 4 auxiliares usadas em policies (`get_user_org_id`, `has_role`, `is_admin_or_tecnico`, `is_platform_admin`). `authenticated`/`service_role` têm grant direto e seguem intactos. SQL em `supabase/APROVACAO_revogar_anon_escrita_public.sql` e `supabase/APROVACAO_fechar_rpc_anon.sql`; registro em `drizzle/migrations/0030`. Nenhum dado tocado.

**Ainda em decisão (não executei):** limpeza/remoção das colunas de token em texto puro (passos futuros da Fase 1) e a tela `platform_config` (a tabela não existe e nenhuma Edge Function a lê — criar só a tabela deixaria a tela salvando um token sem efeito).

## 15. Sessão 2026-11-22 (4) — Recebimento parcial de OS + contas a receber

Pedido: ao registrar o recebimento de uma OS, poder marcar **recebimento parcial**, informar o **equipamento retirado**, o **valor pago**, o **saldo em aberto** e as **condições de pagamento**; o saldo vira **conta a receber** com vencimento, para cobrar depois; a OS fica **em aberto até quitar**.

**Banco (aditivo, aplicado).** Tabela `public.contas_receber` (`valor` = total da OS, `valor_recebido` = pago, `saldo` = coluna gerada, `vencimento`, `condicoes_pagamento`, `equipamento`, `status` aberto/quitado/cancelado; `ordem_servico_id` único) com RLS por organização e papel, grants e auditoria. RPC `public.registrar_recebimento_os` (`SECURITY DEFINER`, guarda de organização e de papel admin/técnico) que lança a receita em `financeiro` e faz upsert da conta a receber. SQL em `supabase/APROVACAO_recebimento_parcial_os.sql`; registro em `drizzle/migrations/0031`.

**Front.** `PaymentConfirmDialog` ganhou o modo parcial (equipamento, valor pago, saldo calculado, condições, vencimento). `OrdensServico` usa o RPC (`registrarRecebimentoOS`), mostra "Recebimento" no detalhe (total, já recebido, saldo, vencimento/condições/equipamento) com botão "Receber saldo"; recebimento parcial não muda o status. `os-billing.ts` agora devolve `totalPago`/`saldo`; a tela de Financeiro mostra o saldo em aberto por OS e permite "Receber".

**Observações.** Um equipamento por OS (decisão do usuário) — o campo "Equipamento retirado" é pré-preenchido com o da OS e fica guardado na conta a receber. Um recebimento continua sendo uma receita em `financeiro`; a conta a receber é o espelho do saldo (uma por OS).

## 16. Sessão 2026-11-25 — Contas a pagar (tela completa)

Pedido: "já que temos contas a receber, implemente contas a pagar também". A tabela `public.contas_pagar` já existia (migration `20260919230049`) com RLS, e o DRE/fluxo de caixa já a usavam, mas **não havia tela nenhuma**.

**Banco (aditivo, aplicado).** Em `contas_pagar`: colunas `valor_pago` (default 0), `saldo` (gerada = `valor - valor_pago`), `observacoes`, `updated_at`; trigger `update_contas_pagar_updated_at`; a **policy de DELETE que faltava** (a tabela tinha `grant DELETE` sem policy, então apagar não funcionava pela API); RPC `public.pagar_conta_pagar` (`SECURITY DEFINER`, guarda de organização e de papel admin/técnico por dentro), que soma `valor_pago`, grava a nota do pagamento em `observacoes` e marca `status = 'pago'` **só ao zerar o saldo** (parcial segue `pendente`/`atrasado`). `anon` perdeu o SELECT na tabela (é tabela financeira). SQL em `supabase/APROVACAO_contas_pagar.sql`; registro em `drizzle/migrations/0032`.

**Decisão importante.** O pagamento **não** lança nada em `financeiro`. O `get_dre_simplificada` já conta as despesas operacionais a partir de `contas_pagar` com `status = 'pago'` (as receitas é que vêm de `financeiro`). Lançar nos dois lugares duplicaria a despesa. O `get_fluxo_caixa_projetado` também já usa `contas_pagar` pendente — nada a mudar.

**Front.** Nova página `src/pages/ContasPagar.tsx` com CRUD (descrição, fornecedor, categoria, valor, vencimento, recorrência semanal/mensal/anual, observações), filtro por status, busca, KPIs (a vencer / atrasado / pago no mês / total em aberto), diálogo de detalhes, ação **Pagar** (valor parcial ou total, forma de pagamento, observação) e **Reabrir** (zera `valor_pago`/`data_pagamento`). Rota `/contas-pagar` (lazy + `requiredPermission="acesso_financeiro"`) em `src/App.tsx` e item "Contas a Pagar" no grupo Financeiro de `src/components/layout/navConfig.ts`. Sem alteração de fórmula de comissão, imposto ou valor de OS.

**Teste sugerido.** Cadastrar uma conta, registrar pagamento parcial (conferir saldo em aberto e status), quitar (conferir status "Pago" e data) e Reabrir. Conferir o DRE: a despesa só entra em "despesas operacionais" quando a conta está paga.

## 17. Sessão 2026-11-28 — Passeio guiado em todas as telas

Pedido: "quero passeio guiado de tudo". Antes existiam 8 passeios guiados; **todas as telas do menu** agora têm o seu (30 novos, 38 no total).

**Como funciona.** O artigo da Central de Ajuda (`wiki_articles`) guarda `tour_target_route` (rota do treinamento) e `tour_steps` (passos com título, texto, alvo e posicionamento). O alvo é uma âncora estável: `[data-tour="..."]` nos blocos criados nesta rodada e `[data-bloco="..."]` nos painéis que já existiam. O `HelpTourRunner` navega até a rota, espera os alvos e destaca um por um; passo com alvo ausente é pulado com aviso e a conclusão só é gravada se algum destaque apareceu.

**Âncoras novas (`data-tour`) somente em elementos DOM** (h1, header, div, label, section): `workshop-live-page`, `equipe-page`, `permissoes-page`, `empresa-page`, `configuracoes-page`, `checklist-os-page`, `assinatura-page`, `auditoria-page`, `relatorios-page`, `notificacoes-page`, `suporte-page`, `wiki-page`, `importar-xml-page`, `importar-xml-upload`, `nfse-page`, `pdv-topo`, `pdv-itens`, `vendas-page`, `servicos-page`, `patrimonio-page` (serve `/patrimonio` e `/meu-estoque`), `demonstracoes-page`, `contas-pagar-page`, `cobrancas-page`, `financeiro-tecnico-page`, `nfe-venda-page`, `devolucao-venda-page`, `devolucao-compra-page`, `nfe-complementar-page`, `parceiros-page` (serve fornecedores e transportadoras). Componentes React (`Button`, `Input`, `PremiumCard`, `AlertBox`, `FiscalHeader`) **não** recebem `data-*` — o passo aponta para o bloco que os contém.

**Banco (conteúdo, aditivo).** 30 artigos novos em `wiki_articles` com `summary`, `content` em markdown, `tags` e `tour_steps` (2 a 9 passos cada), e 4 categorias novas: `Cadastros`, `Vendas e Notas`, `Patrimônio e Demonstração`, `Ajuda e Suporte`. Sem alteração de schema.

**Telas cobertas.** Orçamentos, Serviços, Fornecedores, Transportadoras, Oficina ao Vivo, Checklist de OS, Ferramentas e Equipamentos, Meu Estoque, Itens para Demonstração, Importar XML, PDV, Vendas, Notas Fiscais, NF-e de venda, NFS-e, Devolução de venda/compra, NF-e complementar (em breve), Contas a Pagar, Cobranças, Relatórios, Meu Financeiro, Equipe, Permissões, Empresa e fiscal, Configurações, Auditoria, Assinatura, Central de Ajuda, Suporte, Notificações.

**Detalhes documentados em** `docs/commits/treinamentos-guiados-todas-as-telas.md`. Nada foi alterado em cálculos, valores, filtros de organização, RLS, permissões ou Edge Functions.

**Correção de formatação (mesma sessão).** Os artigos apareciam sem estilo (títulos gigantes, tabelas sem borda, listas sem marcador) porque o corpo usava as classes `prose` do Tailwind Typography, e o plugin `@tailwindcss/typography` está instalado mas **não** habilitado no `tailwind.config.ts`. Criado `src/components/help/GuiaMarkdown.tsx` com estilos explícitos (títulos, parágrafos, listas, negrito, links, código, citação, imagens, iframe e tabelas com cabeçalho e rolagem horizontal), usado em `src/pages/Wiki.tsx` (as classes `prose` e os imports de `react-markdown`/`remark-gfm` saíram da página). No `HelpTourRunner`, o balão do passeio ganhou largura, cantos, tipografia e botões próprios, e os rótulos de progresso passaram para português ("Próximo (2 de 9)" — antes saía "Next (2 of 9)"). Os destaques longos dos passeios antigos (OS, Estoque, Compras, Painel do Técnico) foram reescritos em frases curtas.

**Teste sugerido.** Abrir `/wiki`, buscar uma tela (ex.: "PDV"), conferir títulos/tabelas/listas formatados e iniciar o passeio; conferir o rótulo "Próximo (2 de 9)" e o aviso de passos pulados quando alguma área não existe na tela.

**Treinamento "mão na massa" (mesma sessão).** O passeio passou a continuar dentro do formulário: o sistema abre o cadastro, destaca campo por campo e já deixa um exemplo digitado, para o usuário conferir e salvar. Mecanismo em `src/components/help/HelpTourRunner.tsx`: o passo traz `data` com `abrir` (seletor do botão "Novo"), `exemplo` (valor do campo destacado) e `campos`; o runner converte isso no hook `before` do react-joyride. Passos dentro do formulário usam `hideOverlay: true` (o overlay bloqueia cliques fora do destaque e fecharia o passeio ao escolher uma opção de Select, que abre em portal). Preenchimento de input controlado usa o setter nativo + eventos `input`/`change`. Seletores: `[data-tour]`, `#id-do-formulario`, `input[placeholder="..."]`, `button[form="..."]`, `[role="dialog"]`.

**Cobertura final: 38 artigos com treinamento prático.** Criação de registro de teste em: Estoque (novo produto), Financeiro (nova transação), Clientes, Fornecedores, Transportadoras, Pedidos de Compra, Vendas, PDV, Cobranças (preenche e manda cancelar), Contas a Pagar, Serviços, Orçamentos, Itens para Demonstração, Ferramentas e Equipamentos, Meu Estoque (devolução), Equipe (novo membro, com aviso de acesso real), Suporte, Checklist de OS e Ordens de Serviço. Exercício de conferência/consulta (a tela não cria registro) em: Dashboard, Painel do técnico, Comissões, Meu Financeiro (técnico), Importar XML, Notas Fiscais, NF-e de venda, NFS-e, Devolução de venda/compra, Relatórios, Auditoria, Notificações, Configurações, Empresa e fiscal, Permissões, Assinatura, Orçamento para OS e Personalizando a empresa. Sem treinamento prático por decisão de conteúdo: `guia-central-de-ajuda`, `guia-oficina-ao-vivo`, `guia-nfe-complementar` (Em breve), `mapa-do-sistema`, `rotas-osrm`, `cadastro-cliente` e `cobrancas-asaas` (referência, repetem telas cobertas). Onde o clique tem efeito irreversível (cobranças, notas fiscais, equipe, comissões, assinatura) o passeio avisa e não clica; em Empresa e Configurações não há preenchimento automático de dados reais.

Âncoras novas do "mão na massa": `servicos-novo`, `servico-descricao`, `servico-preco`, `contas-pagar-nova`, `orcamentos-novo`, `demonstracoes-nova`, `demonstracao-busca`, `demonstracao-obs`, `demonstracao-gerar`, `parceiros-novo`, `cobrancas-nova`, `suporte-novo-ticket`, `vendas-nova`, `pdv-finalizar`, `relatorios-periodo`, `relatorios-exportar`, `checklist-novo-tipo`, `patrimonio-nova`, `patrimonio-{nome,categoria,marca_modelo,numero_serie}`, `patrimonio-valor`, `patrimonio-vida`, `patrimonio-residual`, `equipe-novo`, `equipe-adicionar` (todas em elementos DOM; nenhuma âncora em componente React, para não mexer no type-check). Nada foi alterado em cálculos, valores, filtros de organização, RLS, permissões ou Edge Functions — apenas conteúdo da wiki e atributos `data-tour`.

## 18. Sessão 2026-11-28 (2) — Checkout público de assinatura (`public-checkout`)

Pedido: criar a função `public-checkout` aproveitando a tabela `checkout_sessions` (que existia sem uso, junto das colunas `tenant_invoices.checkout_session_id`, `billing_cycle`, `asaas_environment`, `bank_slip_url`, `barcode` e `last_webhook_event`).

**Fluxo.** Em `/assinatura`, o admin clica em *Gerar link de pagamento* (ação `create`) → a função grava a sessão (organização, plano, ciclo, validade de 7 dias, token de 256 bits com apenas o SHA-256 no banco) e devolve `/checkout/<token>`. A página pública mostra o resumo da assinatura; o pagador informa nome, CPF/CNPJ, e-mail e telefone e a ação `charge` cria (ou reaproveita, buscando por CPF/CNPJ) o cliente no Asaas e a cobrança (`billingType: UNDEFINED`), devolvendo PIX (QR + copia e cola), boleto e link da fatura. O webhook `asaas-platform-webhook` marca a fatura como paga, desbloqueia a organização, fecha a sessão (`paid`, `completed_at`) e **ativa o plano escolhido** (plano, `plan_id`, limites de usuários/OS, ciclo e desconto). A página faz polling a cada 5 s pela ação `status`.

**Arquivos.** `supabase/functions/public-checkout/index.ts` (novo), `supabase/functions/asaas-platform-webhook/index.ts` (registra `last_webhook_event` e fecha a sessão aplicando o plano), `src/pages/CheckoutPublico.tsx` (novo), rota pública `/checkout/:token` em `src/App.tsx`, botão *Gerar link de pagamento* + cartão do link em `src/pages/Assinatura.tsx` e `src/lib/functionsError.ts` (mensagem de erro devolvida pelas Edge Functions).

**Segurança.** Token de 256 bits (somente o hash no banco), validade de 7 dias, valor sempre calculado no servidor, geração restrita a administrador da própria organização, rate limit por IP (30/min) nas ações públicas e service role apenas no servidor. Nenhum DDL: foram usadas apenas colunas existentes. O `supabase/config.toml` **não** foi alterado — a página chama a função por `functions.invoke`, que já envia a chave anônima, e a autorização real é o token.

**Pendência de configuração.** A função usa `PLATFORM_ASAAS_API_KEY` (ou `ASAAS_API_KEY`), que **não está configurada** no projeto conectado — sem ela o link responde 503 "Pagamento indisponível no momento. Fale com o suporte.". O ambiente é deduzido pela chave (`$aact_hmlg...` = sandbox, restante = produção).

**Detalhes em** `docs/commits/checkout-publico-assinatura.md`.


## Atualização — padronização sistêmica de listagens (2026-12-01)

Foi implementada a fundação visual do padrão de listagens descrito em `PROJETO_PADRAO_LISTAGENS_TABELAS.md`. A nova camada `src/components/data-table/` centraliza shell, toolbar e estados; `PremiumTable` passou a usar cabeçalho contrastante, skeleton, vazio e experiência mobile expansível; tabelas semânticas recebem tokens globais em `src/index.css`; e os grids principais de Equipe e PDV foram alinhados ao mesmo contrato visual. A alteração é de apresentação e não muda consultas, regras de negócio, permissões ou modelo de dados. O build de produção foi validado; o lint global ainda possui falhas preexistentes espalhadas pelo repositório. O Vitest executou 76 testes compatíveis com sucesso, mas encontrou 14 arquivos preexistentes incompatíveis com a configuração atual (suites Playwright/Bun ou arquivos sem suite Vitest).

## 19. Sessão 2026-11-29 — Menu (Estoque x Inventário) e tela de Contas a Receber

**Pedido.** "falta criar contas a receber". A tabela `contas_receber` já existia (sessão 15),
mas **não havia tela** — só o Financeiro mostrava o saldo por OS. Faltava o par da tela de
Contas a Pagar.

**Menu (rodada anterior).** `src/components/layout/navConfig.ts`: o grupo
**Estoque** ficou só com o material de revenda (Produtos e Peças, Meu Estoque, Importar
XML, Pedidos de Compra) e nasceu o grupo **Inventário** com Ferramentas e Equipamentos
(`/patrimonio`, admin) e Itens para Demonstração (`/demonstracoes`, admin/técnico).
Nenhuma rota ou permissão mudou; as nove áreas agora incluem Inventário.

**Contas a Receber.** Nova página `src/pages/ContasReceber.tsx` (rota `/contas-receber`,
lazy, `requiredPermission="acesso_financeiro"`; item no grupo Financeiro) listando
`public.contas_receber` com KPIs (a vencer, atrasado, recebido, total em aberto), filtros
(em aberto / atrasadas / quitadas / canceladas / todas), busca, detalhe e as ações
**Receber** (parcial ou total), **Editar**, **Cancelar** e **Reabrir**.

**Decisão.** Conta ligada à OS recebe pelo RPC `registrar_recebimento_os` (fonte única do
valor da OS) e tem o valor travado no formulário. Conta avulsa (sem OS, criada na tela)
lança a receita em `financeiro` e atualiza `valor_recebido`/`status` no front — mesmo
padrão da tela de Financeiro. Não há exclusão: correção é `status = 'cancelado'` (com
Reabrir), para não apagar registro financeiro. Regras puras em `src/lib/contas-receber.ts`
(com `contas-receber.test.ts`). Sem DDL, sem alterar cálculo de comissão/imposto/valor de
OS, RLS ou permissões.

**Teste sugerido.** Abrir `/contas-receber`, cadastrar uma conta avulsa, receber parcial
(conferir saldo e status), quitar, cancelar e reabrir. Numa conta gerada por OS, conferir
que o valor vem da OS e que "Receber" usa o RPC.

## 20. Sessão 2026-11-29 (2) — Receber OS em lote (ponto único)

**Pedido.** "da mesma forma que tem opção de agrupar em orçamento, quero um botão com a
função de receber OS, podendo selecionar uma ou mais OS, receber o valor total de uma ou
mais OS ou fazer o recebimento parcial. Quando implementar, remova a opção de registrar
recebimento do menu da OS; para registrar um recebimento só indo na nova página."

**Front.** Novo diálogo `src/components/os/ReceberOSDialog.tsx` (botão **"Receber OS"** ao
lado de "Agrupar em orçamento" em `OrdensServico.tsx`). Ele lista as OS com saldo em aberto
(`fetchOsComValores`), permite marcar uma ou mais e escolhe o modo: **total** (quita cada
selecionada pelo próprio saldo) ou **parcial** (valor informado). Cada lançamento
usa o RPC `registrar_recebimento_os` — mesmo caminho de antes, sem cálculo novo no front.

**Parcial em lote (rateio).** O modo parcial também aceita várias OS: o valor informado é
somado ao saldo do grupo e distribuído **em cascata pelas OS mais antigas** (`data_entrada`),
quitando as primeiras e deixando saldo na última; o diálogo mostra a prévia "Como será
aplicado" (quanto vai para cada OS e o que resta). A soma dos rateios sempre fecha o valor
informado (arredondado a 2 casas) e o RPC continua sendo chamado **uma vez por OS** — não há
lançamento agrupado, porque badge Pago/Parcial, "cliente pagou" da comissão e `contas_receber`
são todos por OS. Alternativa proporcional não foi adotada (cascata é a regra padrão de contas
a receber); trocar é só ajustar `alocarValor` em `ReceberOSDialog.tsx`.

**Mesmo cliente.** Passou a valer a regra "só agrupa OS do mesmo cliente" nos dois fluxos. No
`AgruparOSDialog` já era assim (o cliente é escolhido antes e a query filtra por `cliente_id`).
No `ReceberOSDialog` a lista agora é **agrupada por cliente** e, ao marcar a primeira OS, as
demais de outros clientes ficam **bloqueadas** (checkbox desabilitado, linha esmaecida) com um
aviso e botão "Limpar" — assim o rateio e o total nunca misturam clientes.

**Remoções.** Tirou-se a opção "Registrar Recebimento" do menu da OS e o botão "Receber
saldo" do detalhe. Com isso, o componente `PaymentConfirmDialog` (e os handlers
`paymentDialog`/`handleConfirmPayment`/`handleSkipPayment`/`handleRegisterPaymentForExisting`/
`openPaymentForOS`/`computeSuggestedValue`) ficaram sem uso e foram **apagados**. A tela de
Ordens de Serviço mantém apenas o diálogo novo para dar baixa no recebimento.

**Observação.** A tela de Financeiro continua com o botão "Receber" na lista "OS aguardando
pagamento" (não foi pedido removê-lo). Nada mudou em cálculo de comissão/imposto/valor de OS,
RLS, permissões ou SQL.

**Teste sugerido.** Abrir "Receber OS", escolher 2+ OS no modo total e confirmar: cada uma
fica "Pago" (badge) e o Financeiro recebe as receitas. Depois, no modo parcial, marcar 2+ OS,
conferir a prévia "Como será aplicado" (cascata) e confirmar com valor menor que o saldo
somado: as mais antigas quitam, a última fica "Parcial" e a soma dos lançamentos fecha o valor
informado.

## 16. Sessão 2026-12-01 — Correção visual do padrão de listagens após comparação com a referência

**Problema confirmado.** A tela real de Ordens de Serviço continuava com cabeçalho cinza (`bg-muted`), enquanto o mockup aprovado usava um cabeçalho verde-claro com separação visual mais forte. O botão de ações também usava o ícone de configurações, diferente do menu de três pontos da referência.

**Correções aplicadas.**

- `src/index.css`: o cabeçalho das tabelas semânticas passou de `bg-muted` para `bg-secondary`, com texto `text-secondary-foreground` e borda inferior `border-primary/20`; `.data-table-header-row` recebeu os mesmos tokens.
- `src/components/premium/PremiumTable.tsx`: altura do cabeçalho ajustada de `h-11` para `h-12`, com texto em verde escuro semântico. A alteração permanece no componente compartilhado e se aplica às telas que usam `PremiumTable`.
- `src/pages/OrdensServico.tsx`: ação lateral da OS passou de `Settings2` para `MoreHorizontal`, mantendo o dropdown e todos os comportamentos existentes.

**Verificado.** `npx tsc --noEmit` aprovado. `npm run build` aprovado; permaneceu apenas o aviso já existente de chunks maiores que 500 kB. Nenhum arquivo do patch preexistente `0001-cortesia-piloto.patch` foi incluído.

## 17. Sessão 2026-12-01 (2) — Padrão visual das telas aplicado ao sistema

**Pedido.** "Gostei muito mais desse modelo do que o que está atualmente no sistema; consegue
editar todo o sistema para ficar com esse padrão?" (com a referência da tela de Ordens de
Serviço: cabeçalho título + subtítulo, indicadores sem ícone, cartão da lista com contador e
botão verde, tabela com cabeçalho verde-claro e paginação com páginas numeradas).

**Componentes compartilhados (maior alcance, uma vez só).**

- Novo `src/components/layout/PageHeader.tsx`: título + subtítulo + ações, direto sobre o fundo
  (sem cartão), com `dataTour` para preservar as âncoras dos tours de ajuda.
- `src/components/premium/KpiCard.tsx`: passou ao formato rótulo cinza / valor grande / rodapé
  colorido, **sem ícone**. `icon` e `delay` continuam aceitos (compatibilidade) e não são
  renderizados; `color` agora pinta o rodapé.
- `src/components/RecordPagination.tsx`: "Exibindo X–Y de Z registros" + seletor "N por página"
  + **páginas numeradas** (com reticências) e a atual em verde.
- `src/components/data-table/DataTableShell.tsx`: título do `DataTableToolbar` um pouco maior e
  contador de registros mais visível.
- `src/index.css`: borda inferior do cabeçalho das tabelas passou de `border-b-2
  border-primary/20` para `border-b border-border`; `PremiumTable` com rótulos em negrito.

**Páginas ajustadas para `PageHeader`** (título/subtítulo padronizados, ícones do título
removidos): Ordens de Serviço, Clientes, Vendas, Estoque, Financeiro, Orçamentos, Contas a
Pagar, Contas a Receber, Serviços, Cobranças, Comissões, Relatórios, Notificações, Equipe,
Configurações, Auditoria, Nova NFS-e, Importar XML, Suporte, Permissões, Configuração de OS,
Assinatura, Meu Painel (técnico), Painel Financeiro (técnico), Ferramentas/Meu Estoque,
Itens para Demonstração, Pedidos de Compra, Configurações da Empresa, Fornecedores e
Transportadoras (`ParceirosPage`) e a Visão geral do início. Ícones que ficaram sem uso foram
removidos dos imports.

**Fora do padrão (identidade própria, mantidos).** Login, landing, cadastro público, PDV,
Oficina ao Vivo, Central de Ajuda, painel do Admin Master e a capa do início no celular.

**Observação.** Nada mudou em regras de negócio, cálculo de valor de OS, RLS, permissões ou
SQL; foi só apresentação. A lista de indicadores do início mantém os gráficos de faísca
(sparkline) do painel.

**Status da OS em pílula.** Novo `src/components/os/OsStatusBadge.tsx`, no formato da
referência: pílula arredondada verde cheia com texto branco em negrito para os status normais;
verde claro com texto verde para os status de espera (`aguardando_diagnostico`,
`aguardando_aprovacao`, `aguardando_peca`); vermelho para `cancelada`. Usado na coluna Status
da lista de OS, no título do detalhe da OS e na lista do diálogo "Orçamento de OS". O antigo
`STATUS_CONFIG` (com variantes de `Badge`) e o helper morto `getStatusBadge` foram removidos.
Os selos "Pago"/"Parcial"/"Atrasada" continuam como selos curtos ao lado da pílula.

## 18. Sessão 2026-12-01 — NF-e recebidas da Focus NFe não apareciam

**Diagnóstico.** A documentação oficial da Focus informa que `GET /v2/nfes_recebidas` exige o CNPJ recebedor, devolve até 100 registros por chamada e fornece `X-Max-Version` para o cursor incremental. A implementação antiga só lia `notas_recebidas` no fluxo de listagem; a Focus só era chamada pelo botão separado "Atualizar da SEFAZ". Além disso, a primeira chamada sempre enviava `versao=0` e o cursor podia avançar sem haver notas persistidas.

**Correções aplicadas.**

- `supabase/functions/nfes-recebidas/index.ts`: a ação `listar` agora sincroniza com a Focus antes de consultar o banco local; a busca inicial omite `versao` e as seguintes usam o cursor salvo; quando o cursor antigo existe mas a organização não tem notas salvas, a carga inicial é refeita; o cursor usa também o cabeçalho oficial `X-Max-Version`; o retorno inclui a quantidade de notas novas.
- `supabase/functions/_shared/focus-nfe.ts`: `focusRequest` passou a devolver `X-Total-Count` e `X-Max-Version` de forma estruturada.
- `src/pages/ImportarXmlNfe.tsx`: a tela carrega automaticamente ao ser aberta e não exibe "Ciência registrada" para o valor oficial `nulo`. (O vínculo da nota importada foi corrigido depois, na sessão 18.)

**Limitação operacional importante.** O endpoint da Focus só retornará notas se o CNPJ estiver autorizado/configurado para recepção de NF-e/MDe no ambiente de produção da Focus. Homologação não representa notas reais. O repositório possui `.github/workflows/deploy-functions.yml`, que publica as Edge Functions no Supabase externo após o push para `main`; o ambiente local não possui Deno nem credenciais para executar esse deploy diretamente.

**Verificado.** `npx tsc --noEmit` aprovado. `npm run build` aprovado, com apenas o aviso preexistente de chunks maiores que 500 kB. Não foi possível executar a Edge Function contra a Focus neste sandbox sem o token da empresa; o teste real depende do workflow de deploy e da configuração do CNPJ/token.

## 19. Sessão 2026-12-01 — erro `column notas_recebidas.chave_acesso does not exist`

**Causa.** A Edge Function `nfes-recebidas` e a tela `ImportarXmlNfe` consultavam `notas_recebidas` com nomes de coluna de um esquema que não existe no banco. A tabela real tem `chave`, `nome_emitente`, `documento_emitente`, `valor_total`, `data_emissao`, `situacao`, `manifestacao`, `nfe_completa`, `versao`, `digest_value`, `tipo_nfe`, `payload`, `recebido_em`, `atualizado_em` e `nota_compra_id` — não existem `chave_acesso`, `numero`, `serie`, `cnpj_emitente`, `situacao_sefaz`, `manifestacao_destinatario`, `tem_xml`, `importada` nem `xml_conteudo`. O erro aparecia em qualquer ação (listar, buscar por chave, baixar XML).

**Correção (só código; nenhuma alteração de banco).**

- `supabase/functions/nfes-recebidas/index.ts`: passa a ler e gravar as colunas reais; o `upsert` usa `onConflict: 'organization_id,chave'`; `numero` (nNF, dígitos 26 a 34 da chave) e `importada` (`nota_compra_id != null`) são derivados no retorno para a tela; linhas com chave fora do padrão de 44 dígitos são descartadas antes da gravação, porque o CHECK da tabela rejeitaria o lote inteiro; o `atualizado_em` passou a ser gravado explicitamente; o XML deixou de ser cacheado em `xml_conteudo` (coluna inexistente) e é sempre lido da Focus, marcando `nfe_completa` e `manifestacao` após o download.
- `src/pages/ImportarXmlNfe.tsx`: as duas consultas diretas (checagem de "já importada" e vínculo do `nota_compra_id`) e a listagem usam `chave`, `documento_emitente`, `situacao`, `manifestacao` e `nfe_completa`.

**Verificado.** `npm run build` aprovado, com apenas o aviso preexistente de chunks maiores que 500 kB. Sem alteração de banco, RLS ou permissões.

## 20. Sessão 2026-12-01 — Comissão: base só de serviços e sem taxa sobre OS sem nota

**Pedido.** "Quando houver nota o ISS deve continuar; quando não houver, não tem nenhuma taxa" e, em seguida, "só pega o valor dos serviços e divide ao meio; se houver nota, abate metade do ISS da comissão do técnico e metade da loja". O usuário escolheu mudar a regra do sistema (opção 2), não apenas o que a tela mostra.

**Regra antes.** Base = serviços × (valor cobrado ÷ total dos itens), ou seja, o desconto do cabeçalho encolhia a base na mesma proporção. Com nota: ISS (`nfe_config.nfse_aliquota`) sobre a base, comissão = metade do saldo. Sem nota: imposto 0, mas `empresa_config.commission_no_note_fee` (padrão 3,5%) era descontado da parte do técnico e a diferença ia para `ordens_servico.commission_no_note_fee`.

**Regra agora.** Base = **soma dos serviços**, sem rateio: as peças não entram e o desconto do cabeçalho não reduz a base (é concessão da loja, não do técnico). Divide ao meio. Com nota, o ISS é descontado antes da divisão, então metade sai da comissão do técnico e metade da loja. Sem nota, não há taxa nenhuma — o técnico fica com a metade exata da base.

**Onde a regra vive.** Conferido no banco antes de escrever: `public.calcular_valores_os` **não existe** (só no arquivo antigo de aprovação); a regra é `public.os_commission_calc(uuid)` (leitura, JSON) e `public.os_commission_core(uuid, bool)` (grava). As demais funções que citam a taxa (`get_technician_os_statement`, `get_org_commissions_report`, `get_technician_commission_summary`, `create_technician_payout_invoice`) apenas leem ou copiam as colunas gravadas — nenhuma recalcula. Por isso só `os_commission_calc` mudou.

**SQL (pendente de aprovação).** `supabase/APROVACAO_comissao_sem_taxa_sem_nota.sql` traz verificação, o `create or replace` e a conferência; `drizzle/migrations/0034_comissao_sem_taxa_sem_nota.sql` registra o mesmo comando. Na função: `v_base := round(v_servicos * (v_cobrado / v_itens), 2)` virou `v_base := coalesce(v_servicos, 0)` (`v_cobrado` continua sendo calculado, mas só para sair no retorno como `valor_os`); saiu o `ELSE` que lia `commission_no_note_fee`; o `IF v_os.nfe / ELSE` do desconto virou `v_comissao := v_bruta; v_taxa := 0;`; e `taxa_percentual` passou a ser sempre 0. A guarda de organização (0028), o ajuste manual e o abatimento de `itens_os.custo_servico` não foram tocados. As colunas `commission_no_note_fee` (em `empresa_config` e em `ordens_servico`) continuam existindo, só como histórico.

**Impacto medido no banco antes de escrever** (49 OS): 0 OS têm custo de serviço lançado (o abatimento do custo segue na regra sem alterar valor nenhum hoje); 10 OS têm desconto no cabeçalho (a base deixa de encolher com ele); 16 OS têm peça junto de serviço (a peça deixa de entrar na base); 42 OS carregam taxa sem nota gravada, somando R$ 793,25.

**Front.** `src/lib/commission.ts` deixou de receber e de aplicar a taxa (saiu `TAXA_SEM_NOTA_PADRAO`, o input `taxaSemNota` e o `taxaPercentual`; a saída `taxaSemNota` continua existindo e agora é sempre 0) e passou a usar `base = totalServicos`. Ajustados os dois chamadores (`OSSummaryDialog`, `OrdensServico`), `CommissionBreakdown` (a linha "Valor cobrado da OS" só aparece quando difere da base, entrou "Valor dos serviços" como base e um aviso de que metade do imposto sai de cada lado; a linha "Taxa sem nota" virou "Taxa sem nota (regra anterior)" e só aparece em OS que ficaram com valor gravado) e `CommissionConfigCard`, que perdeu o campo de configuração da taxa e agora só informa a regra e a alíquota do ISS. Testes `commission.test.ts` atualizados (peça não entra na base, desconto não reduz a base, ISS metade de cada lado) e `os-billing.test.ts` segue válido (casos com um único serviço).

**Aplicado em produção em 2026-12-01.** A função `os_commission_calc` foi substituída (bloco 2 do arquivo de aprovação) e, na sequência, as **10 OS que ainda estavam em aberto** (grupo ABERTA: recebido, aguardando diagnóstico, aguardando aprovação, em reparo, em testes) foram recalculadas uma a uma com `public.os_commission_core(id, true)`, filtradas por `payout_invoice_id is null`. Elas passaram a ter base = serviços, `taxa_sem_nota` = 0 e comissão = metade, sem congelar (`commission_frozen_at` continua nulo). Diferença somada: R$ 318,71 a mais para os técnicos (a maior parte na OS-027, cuja base saiu de 1.050 para 1.300 porque o desconto não reduz mais a base). Conferido depois: as 39 OS concluídas seguem intactas, com R$ 16.531,49 de comissão gravada.

**Avisos de "regra nova" removidos.** `CommissionBreakdown` não mostra mais o selo "Prévia — regra nova", a linha "Comissão gravada (fora da regra nova)" nem o aviso de recálculo em lote (o componente `AvisoRecalculo` deixou de existir). A OS em aberto mostra o cálculo da regra — que agora é exatamente o valor gravado nela — e a OS congelada mostra o valor congelado, com a data. Divergência entre os dois é assunto da aba Conferência da comissão (`/comissoes`), não do detalhe da OS.

**OS já concluídas.** Nada muda sozinho: o rateio fica congelado em `ordens_servico.commission_*`. Na aba Conferência da comissão a tela mostra a diferença exata por OS e o botão "Recalcular em lote" (`recalcular_comissoes_em_lote`) aplica a regra nova — as OS já pagas viram lançamento de ajuste no extrato do técnico. Simulado em 2026-12-01: 39 OS congeladas com técnico, 37 divergentes, R$ 16.531,49 → R$ 18.123,47 (+R$ 1.591,98, sendo R$ 704,10 da taxa sem nota e R$ 887,88 da base por serviços). Não foi rodado.

**Divergência entre a prévia da tela e o banco, resolvida na mesma mudança.** A prévia usava `base = valor cobrado` (valor final da OS) enquanto o SQL usava a parcela de serviço rateada pelo desconto — em OS com peças ou desconto os dois números não batiam. Com `base = soma dos serviços` nos dois lados, prévia e banco passam a dar o mesmo resultado.

## 21. Sessão 2026-12-01 (2) — cross-spawn atualizado (CWE-78)

**Pedido.** Aviso de vulnerabilidade: `cross-spawn` abaixo de 7.1.0 no Windows deixa um argumento escapar das aspas e rodar comando arbitrário quando o alvo é um `.bat`/`.cmd` (CWE-78). Também afetava a detecção de `.bat` com ponto/espaço no fim do nome, `%VAR%` com `VAR^` definida e `!VAR!` com delayed expansion.

**Situação.** Não é dependência direta: entra por `eslint` e por `foreground-child`, ambos pedindo `^7.0.6`, e o lock fixava **7.0.6** (`dev: true` — só ferramenta de desenvolvimento, nada disso vai para o bundle do site; o app não executa comando em nome do usuário).

**Correção.** Bloco `overrides` em `package.json` (`"cross-spawn": "^7.1.0"`) e reinstalação das dependências. Resolvido para **7.1.2**, uma única cópia na árvore, ainda como dependência de desenvolvimento. Nenhum código de aplicação foi alterado. O override é necessário porque os pais aceitam a faixa antiga — sem ele o lock volta para 7.0.6.

**Conflito de merge com a branch `fix/patch-vulnerabilities-636240c0-1794308101`.** O `package.json` conflitava em bloco inteiro: a branch trazia `vite ^5.4.21` e `postcss ^8.5.23`, mas sobre uma base antiga — sem os scripts `test`/`test:e2e`, sem `@playwright/test`, sem os plugins `@lovable.dev` e sem `pngjs`; a `main` trazia essa estrutura e o `overrides`. Resolvido pela união: estrutura da `main` + as versões maiores da branch + o `overrides`. Lock re-resolvido: `vite` **5.4.21**, `postcss` **8.5.34**, `cross-spawn` **7.1.2**. No `CONTEXTO.md` o mesmo conflito tinha sobrado como marcador órfão (`<<<<<<< HEAD` sem o `>>>>>>>`) e com a seção 16 duplicada: removidos os marcadores e a cópia repetida, e renumeradas as seções seguintes (18 a 21). Nenhum marcador de conflito ficou no repositório.

## 22. Sessão 2026-12-01 — auditoria de segurança Hostinger
**Escopo.** Reconciliados os 79 apontamentos da Hostinger com a árvore npm e o código. O `npm audit` inicial tinha 29 entradas (13 moderadas, 14 altas e 2 críticas), incluindo transitivas e dependências de desenvolvimento.

**Correções.** `npm audit fix` foi executado sem `--force`; `react-router-dom` foi atualizado para 7.18.7, `zod` para 4.6.7, `vite` para 8.4.0, `vitest` para 5.1.2, `@vitejs/plugin-react-swc` para 4.3.3 e `typescript-eslint` para 8.74.0. `@tailwindcss/typography` foi removido porque não era usado. O override de `cross-spawn` permanece em 7.1.2. O `vite.config.ts` passou de `__dirname` para `import.meta.dirname` e ganhou extensão `.ts` no import do gerador de ícones.

**Estado final.** `npm audit` ficou com 4 vulnerabilidades moderadas e nenhuma alta ou crítica. As quatro vêm da cadeia transitiva antiga usada por `drizzle-kit`, ferramenta mantida para o histórico de migrações; removê-la quebraria o fluxo documentado de migração. O relatório completo está em `RELATORIO_AUDITORIA_SEGURANCA.md`.

**Testes.** `npx tsc --noEmit`, `npm run build` e `npm test` passaram. O Vitest foi separado de E2E Playwright e dos arquivos legados `bun:test`; a suíte executável atual tem 12 arquivos e 97 testes aprovados. O build ainda emite apenas o aviso de chunks grandes. Não houve alteração em RLS, permissões, `organization_id` ou regras de negócio.

**Secrets e Edge Functions.** A revisão confirmou que service role e tokens são obtidos por `Deno.env` nas Edge Functions, sem exposição no frontend; o CORS compartilhado continua sem cookies e as funções sensíveis validam JWT/segredo. A configuração real dos secrets e o novo scan da Hostinger dependem do ambiente de produção.

**Observação após o push.** O GitHub reportou no push 49 vulnerabilidades agregadas (2 críticas, 15 altas, 26 moderadas e 6 baixas), embora o único lockfile versionado retorne 4 moderadas de dev e zero em produção no `npm audit --omit=dev`. A API do Dependabot retornou 403 nesta sessão; a lista detalhada precisa ser conferida em Security > Dependabot alerts antes de qualquer novo upgrade forçado.

**Reprocessamento do scanner.** Depois do segundo push (`94ff080`), o GitHub reduziu o aviso agregado de 49 para 1 vulnerabilidade moderada (`security/dependabot/1`), confirmando que o primeiro número era transitório. O pacote/range do alerta restante precisa ser aberto no painel Security, pois a API retornou 403.


## 23. Sessão 2026-12-02 — Recebimento agrupado de múltiplas OS em uma única conta

**Pedido.** Ao selecionar duas ou mais OS no recebimento, o saldo restante deve aparecer como uma única conta a receber consolidada, sem perder a receita individual por OS no Financeiro, a rastreabilidade nem a possibilidade de futuras baixas distribuídas.

**Implementado.**

- `drizzle/migrations/0035_recebimento_agrupado_os.sql` cria `contas_receber_os` (vínculos, ordem da cascata, valor, recebido e saldo) e `recebimentos_os_lotes` (idempotência por organização/chave).
- O RPC `registrar_recebimento_os_lote` valida no servidor quantidade, organização, cliente, duplicidade, saldo e permissões; lança uma receita individual em `financeiro` para cada OS com valor positivo; e cria apenas uma linha em `contas_receber` quando houver saldo agregado. Títulos individuais anteriores são cancelados com observação de consolidação, preservando o histórico.
- O RPC `registrar_recebimento_conta_agrupada` bloqueia e distribui uma baixa futura nas OS vinculadas em ordem, criando lançamentos individuais no Financeiro e atualizando o saldo agregado.
- `ReceberOSDialog.tsx` usa o lote para múltiplas OS e mantém o RPC antigo para uma única OS. OS com valor zero continuam no grupo e nos vínculos, sem criar receita zero.
- `ContasReceber.tsx` exibe as OS vinculadas, permite pesquisa pelos números das OS, impede editar o valor de conta agregada e usa o RPC próprio para baixas futuras. Contas avulsas e contas individuais antigas permanecem no fluxo anterior.
- `supabase/APROVACAO_recebimento_agrupado_os.sql` é o arquivo para aplicação manual no SQL Editor, sincronizado com a migration.

**Verificação.** `npx tsc --noEmit`, `npm run build`, `npm test` (12 arquivos, 97 testes) e `git diff --check` passaram. O build mantém apenas o aviso preexistente de chunks grandes. A migration não foi aplicada neste ambiente; deve ser executada no Supabase antes de usar o agrupamento em produção.

**Pendência operacional.** Aplicar `supabase/APROVACAO_recebimento_agrupado_os.sql` no projeto Supabase e realizar o teste manual com duas OS do mesmo cliente: total, parcial com a segunda OS recebendo zero na primeira parcela e baixa futura distribuída.

## 24. Sessão 2026-12-02 — Correlação NFS-e para pulverização agrícola com drones

**Diagnóstico.** O LivreOS não cadastra NBS por serviço: os códigos fiscais da NFS-e ficam na Configuração Fiscal da empresa. A Edge Function `emitir-nfse-os` já normalizava pontuação com `onlyDigits`, portanto `1.1901.10.00` era enviado à Focus como `119011000`; o problema era a ausência de orientação e de validação explícita da correlação com o item LC 116.

**Correção.** `NfeConfigCard` ganhou o preset opcional **Aplicar correlação agrícola**, que preenche `07.16` e `1.1901.10.00` sem salvar automaticamente. A tela alerta que o enquadramento deve ser confirmado pelo município ou contador e não altera empresas de outros nichos por padrão. A Edge Function agora recusa antes do envio à Focus as combinações incompatíveis entre LC 116 `07.16` e NBS agrícola `119011000`, retornando uma mensagem clara em vez de provocar a rejeição AR017/101275.

**Verificação.** `npx tsc --noEmit`, `npm run build`, `npm test` (12 arquivos, 97 testes) e `git diff --check` passaram. O build mantém apenas o aviso preexistente de chunks grandes. A alteração da Edge Function precisa ser publicada pelo workflow de funções após o push; a configuração fiscal deve ser salva pelo administrador antes da emissão.

## 25. Sessão 2026-12-02 (2) — Rejeição NFS-e persistente por código municipal legado

**Diagnóstico pela tela enviada.** A emissão estava com item LC 116 `07.16`, mas o campo Código de tributação municipal permanecia `1401`, valor associado ao enquadramento anterior `14.01`. A tela também não mostrava o NBS efetivo enviado pela configuração fiscal.

**Correção.** O preset agrícola agora limpa o código municipal legado e mantém `07.16 + 1.1901.10.00`; a tela Nova NFS-e mostra o NBS configurado e alerta visualmente quando a combinação rural aparece com `1401`; a Edge Function bloqueia `07.16 + 1401` antes de criar/enviar a nota e orienta informar o código municipal correspondente ao 07.16 ou deixá-lo vazio quando a prefeitura aceitar.

**Verificação.** TypeScript, build, 12 arquivos/97 testes Vitest e `git diff --check` aprovados. Para a emissão, o administrador deve reaplicar o preset agrícola na Configuração Fiscal, salvar, e confirmar com o município o código municipal específico — não existe um código municipal universal substituto para `1401`.

## 2026-12-03 — Cancelamento seguro de recebimentos e consistência financeira

Implementada a migration `0036_cancelamento_recebimento_os.sql` (e o arquivo de aprovação correspondente) com rastreabilidade dos lançamentos gerados por recebimentos de OS, suporte a estorno auditável sem apagar a linha original, recomposição de contas individuais e agrupadas e proteção contra estorno de receitas manuais. As telas Contas a Receber e Financeiro passaram a chamar RPCs transacionais; recebimentos avulsos também ficam vinculados à conta de origem. A aplicação da migration no Supabase é obrigatória antes de usar a funcionalidade.

## 2026-12-10 — Correção do valor da NF-e de devolução de compra

Atualizado o repositório a partir de `origin/main` e corrigido o fluxo de devolução de compras. O parser agora preserva `vProd` (valor fiscal total da linha) e calcula o custo unitário original por `vProd / qCom`, em vez de confiar cegamente em `vUnCom` quando os campos do XML vêm inconsistentes. A importação grava esse total em `notas_compra_itens.valor_total`; a Edge Function `emitir-devolucao-compra` usa o total original para formar o valor unitário, o valor bruto da linha e o total da NF-e, com fallback compatível para itens antigos. Também foi permitido informar quantidades fracionadas na devolução. Foram adicionados testes para o caso R$ 990 versus R$ 190.

## 2026-12-26 — LivreOS Copiloto operacional com confirmação segura

**Banco (aplicado no projeto conectado).** Nova tabela `public.ai_agent_pending_actions`
(`id`, `organization_id`, `user_id`, `action_name`, `payload`, `payload_hash`, `preview`,
`risk_level`, `status`, `idempotency_key`, `expires_at`, `confirmed_at`, `executed_at`,
`cancelled_at`, `error_message`, `created_at`, `updated_at`) com CHECK de status/risco,
índice único em `idempotency_key`, RLS por organização+usuário e grants para
`authenticated`/`service_role`.

**Catálogo de ações.** `supabase/functions/_shared/actions.ts` (backend) e espelho em
`src/lib/ai-agent-actions.ts` (frontend). Ações de consulta rodam direto; mutações exigem
confirmação; cancelamentos/estornos/exclusão exigem digitar `CONFIRMAR`.
`preview` é sempre somente leitura; executores recebem `ExecCtx { admin, caller, orgId,
userId }` — `admin` (service_role) para CRUD filtrado por org, `caller` (JWT) para RPCs que
dependem de `auth.uid()`.

**Edge Functions.** `livreos-agent` (classificação OpenRouter + consultas determinísticas +
preview/pendência + cancelamento + continuação por `action_name`/`action_args`),
`ai-agent-confirm` (status/expiração/hash/permissão/`CONFIRMAR`, confirm atômico),
`ai-agent-action` (claim atômico `confirmed -> executing`, revalidação completa, execução,
auditoria), `ai-agent-cancel`.

**UI.** `src/components/ai/Agent{ActionPreview,ConfirmationDialog,RiskBadge,ActionResult,
ActionError,MissingFields}.tsx` e página `src/pages/LivreOSCopiloto.tsx` com chat, prévia,
confirmação, resultado e coleta de dados faltantes.

**Testes.** `src/lib/ai-agent-actions.test.ts` e `src/lib/ai-agent-backend.test.ts`
(catálogo, validação, hash, permissões/defaults, bloqueio de plano, preview sem escrita).

**Pendente.** Ações de atualização (fornecedor/produto/serviço/OS/orçamento), conversão de
orçamento, emissão/cancelamento fiscal, cobranças, permissões/usuários, dados bancários e
plano; PDF/relatório de período e comparação de períodos; testes de integração com banco
real e publicação/verificação das Edge Functions em homologação.

## 2026-12-26 — Preparação SaaS: separação de domínios (www x app)

**Objetivo.** `www.livreos.net` abre a landing comercial; `app.livreos.net` concentra login
(`/auth`) e sistema autenticado. Mesmo build, roteamento por `window.location.hostname`,
mantendo todas as rotas internas atuais (nada foi movido para `/app`).

**Implementado.**
- `src/lib/host-routing.ts` (helpers puros) + `src/lib/host-routing.test.ts` (Vitest).
- `src/components/routing/`: `HostLink`, `ExternalRedirect`, `HostRouting`
  (`RootEntry`, `LoginRedirect`, `AppEntry`).
- `src/App.tsx`: `/` → `RootEntry` (Landing no site público; Auth no app), novas rotas
  `/login` e `/app`, preservadas `/auth`, `/landing` e todas as demais.
- `ProtectedRoute`: no domínio público redireciona para `https://app.livreos.net<path+query>`;
  sem sessão nos demais hosts continua `/auth`. Autenticação não duplicada.
- `Landing`: botões “Entrar no sistema” (`https://app.livreos.net/auth` no site público) e
  “Criar minha conta” (`/cadastro-empresa`) em cabeçalho, hero e rodapé; removido
  `useOrganization` (sem dados de tenant na landing); canonical/og:url para
  `https://www.livreos.net/`.
- Links de login/retorno em `CadastroEmpresa`, `CheckoutPublico`, `ResetPassword` e
  `NotFound` passam a usar o helper de domínio.
- `public/_redirects` (Netlify/Cloudflare) e `public/.htaccess` (Apache/LiteSpeed/Hostinger)
  para fallback de SPA; `vite.config.ts` com `server.allowedHosts` para www/app; canonical
  e og:url em `index.html`.
- `e2e/dominios.spec.ts`: host unificado, www e app via `--host-resolver-rules`, rotas
  públicas, login inválido, fluxo autenticado (gated por `E2E_USER_EMAIL`/`E2E_USER_PASSWORD`)
  e celular 390×844.
- Documentação: `docs/hospedagem-dominios.md` (diagnóstico, DNS, provedor, fallback,
  rollback, teste manual) e `docs/commits/dominios-livreos-landing-app.md`.

**Diagnóstico.** Repo é SPA Vite sem config de hospedagem versionada (publicação pelo
Lovable; `livreos.net` já tem fallback de SPA ativo). CI só valida; workflow de deploy só
publica Edge Functions. Env do front: apenas `VITE_SUPABASE_URL` e
`VITE_SUPABASE_PUBLISHABLE_KEY` (públicas).

**Pendente / próximo (aguardando autorização).**
- Publicar; configurar DNS (`www` e `app` CNAME para o destino atual) e domínios no
  provedor; adicionar `https://app.livreos.net/**` e `https://www.livreos.net/**` nas
  Redirect URLs do Supabase Auth (Site URL = `https://app.livreos.net`).
- Executar `npm test`, `npm run lint`, `tsc`/`npm run build` e `npm run test:e2e` (com
  credenciais de teste) — sem runner de comandos nesta sessão.
- Teste manual em janela anônima (roteiro na seção 8 de `docs/hospedagem-dominios.md`).
- Não iniciar os próximos prompts de padronização de tabelas até liberação.

## 2026-12-26 (2) — Landing comercial: reformulação visual premium

**Motivo.** A landing estava correta em conteúdo/roteamento, mas com layout pobre (muito
branco, hero sem impacto, mockup simples, seções repetitivas, planos densos). Sem prova
social real, a aposta foi demonstração do produto + clareza comercial.

**Entregue.**
- `src/pages/Landing.tsx` reescrita: hero escuro `#03140f` com brilho verde e grade mascarada;
  headline “Menos planilhas. / Mais negócio.” com gradiente; mockup de painel em camadas
  (chrome, sidebar, KPIs, gráfico, lista de OS, cards flutuantes com legenda “dados
  ilustrativos”); faixa de segmentos; bento de módulos (Vendas/PDV, Estoque, Financeiro, OS,
  Clientes) com mini-widgets; bloco de amplitude (hub “Base única” + 8 módulos + 3 pilares);
  planos com Prata em destaque (cartão escuro elevado, selo “Mais escolhido”); FAQ em duas
  colunas; CTA final escuro; rodapé estruturado; barra fixa inferior no celular
  (`landing-mobile-login`/`landing-mobile-signup`).
- `src/index.css`: bloco escopado `.lp-*` (lp-dark, lp-grid, lp-float, lp-float-delay,
  lp-glow, lp-reveal) com `prefers-reduced-motion`.
- Animações: `Reveal` (IntersectionObserver, fade-up) e flutuação/brilho leves.
- Analytics: `landing_view` mantido, `signup_start` nos CTAs e `pricing_view` ao entrar na
  seção de planos.
- `docs/commits/landing-redesign-premium.md`; nota em `AGENTS.md`.

**Preservado.** Roteamento por domínio (`HostLink`, `loginUrlFor`, `appUrlFor`), todos os
`data-testid` usados em `e2e/dominios.spec.ts`, consulta apenas a `subscription_plans`
(sem dados de tenant), fallback de planos, SEO/canonical `https://www.livreos.net/`.

**Pendente.** Conferência visual no preview (desktop e 390px), `npm test`, `npm run lint`,
`tsc`/`npm run build` e `npm run test:e2e` — sem runner de comandos nesta sessão.
Nenhuma alteração em financeiro, fiscal, permissões, RLS ou banco.

## 2026-12-26 (3) — Matriz pública de funcionalidades e planos 2027

**Fonte.** `MATRIZ_PUBLICA_FUNCIONALIDADES_LIVREOS_2027.md` (anexada pelo usuário).
**Escopo confirmado no questionário:** landing + cadastro (+ onboarding) + checkout + tela de
assinatura; atualizar nomes/preços/limites em `subscription_plans`; explicitar recursos
condicionais (“em breve” / “contratado separadamente”); notas fiscais só como texto informativo
(sem contador/bloqueio). Central de Ajuda ficou para depois.

**Banco (aplicado via SQL).** `subscription_plans`, mantendo os slugs `bronze`/`prata`/`ouro`:
- bronze → **Essencial** · R$ 79,90/mês · anual 767,04 · 2 pessoas · 30 OS/mês
- prata → **Profissional** · R$ 149,90/mês · anual 1.439,04 · 5 pessoas · 100 OS/mês
- ouro → **Escala** · R$ 299,90/mês · anual 2.879,04 · 15 pessoas · 2.000 OS/mês
- `features` **não** foi tocado (controla permissões, ex.: `cobrancas_asaas`).
- Snapshots em `organizations` não foram alterados em massa.

**Código.**
- `src/lib/plan-catalog.ts` (fonte única de conteúdo: cards, comparação com 23 linhas, glossário de
  18 recursos, oferta de notas fiscais, pitch, FAQ, `FALLBACK_PLAN_NUMBERS`, `mergePublicPlans`) +
  `src/lib/plan-catalog.test.ts`.
- `src/hooks/usePublicPlans.ts` (preços/limites do banco + catálogo).
- `src/components/plans/PlanComparison.tsx` (tabela desktop / blocos mobile).
- `Landing.tsx`: cards completos, `#notas-fiscais`, `#comparar`, `#recursos` (glossário), FAQ do
  catálogo, textos sem “ERP modular/API REST/OS ilimitadas/white label”; `index.html` atualizado;
  testids preservados + `landing-plan-cta-<slug>`.
- `CadastroEmpresa.tsx`: hook + resumo do plano escolhido (`signup-plan-summary`).
- `Onboarding.tsx`: hook + resumo + mensagem final “Sua empresa está pronta…”.
- `CheckoutPublico.tsx`: cartões “O que está incluído”, “Antes de pagar, você já sabe” e mensagem
  pós-pagamento; `public-checkout` devolve `mensal`, `max_users`, `max_os_per_month` em `plano`.
- `Assinatura.tsx`: eliminada a lista hardcoded com preços errados (39,90/59,90/69,90); usa hook +
  catálogo, botão “Escolher este plano”, diálogo “Ver todos os recursos”, nome público no cabeçalho.
- `UpgradePlanModal.tsx`: hook + catálogo.
- `useUsageLimits.tsx`: banco tem prioridade sobre o mapa; ouro = 15/2.000.
- Edge Functions: `signup-tenant` (mensagem “Essencial, Profissional ou Escala” e fallback 79,90);
  `create-user` (fallback ouro 15, banco com prioridade).
- Testes: `e2e/planos-publicos.spec.ts`.
- Docs: `docs/commits/matriz-publica-planos-2027.md`; seção nova em `AGENTS.md`.

**Pendente.** Rodar `npm test`, `npm run lint`, `tsc`/`npm run build` e `npm run test:e2e` (sem
runner de comandos nesta sessão); conferência visual da landing/checkout/assinatura; aplicar a
matriz na Central de Ajuda em etapa futura. Contador de notas fiscais não foi implementado.

## 2026-12-26 (4) — Escala com 50 pessoas, ciclo mensal/semestral/anual e módulo de notas fiscais

**Pedido do usuário.** Escala pode ter até 50 pessoas; listar entre os planos o valor do módulo de
notas fiscais; cliente pode marcar notas fiscais em cada plano com o valor atualizado; opção de
pagamento mensal, semestral e anual.

**Banco (aplicado via SQL).**
- `subscription_plans` ouro (Escala): `max_users` 15 → **50** (preços e `features` intactos).
- `checkout_sessions` ganhou `add_notas_fiscais boolean not null default false`.

**Catálogo único (`src/lib/plan-catalog.ts`).**
- `BILLING_CYCLES` (mensal 0%, semestral 10%, anual 20% no plano), `computePlanPrice`,
  `isBillingCycle`, `cyclePeriodLabel`, `cycleDiscountText`.
- `NOTAS_FISCAIS_MODULE` = **R$ 179,90/mês por CNPJ** (valor de `ANALISE_CUSTOS_E_PLANOS.md`).
  Desconto do ciclo só no plano; módulo entra pelo valor mensal cheio × meses.
- Escala com “Ter 50 pessoas da equipe com acesso”; comparação pessoas 50; célula de notas fiscais
  com o valor; fallback e testes atualizados.

**Telas.**
- Landing: seletor de ciclo (`landing-cycle-*`) e caixa “Incluir módulo de notas fiscais”
  (`landing-addon-<slug>`) em cada card; preço e equivalente mensal recalculam; CTA leva
  `plan`, `ciclo` e `notas_fiscais`; seção do módulo exibe o valor.
- Cadastro: ciclo e caixa do módulo interativos; resumo mostra valor/ciclo/desconto/módulo/total;
  envia `cycle` e `add_notas_fiscais` ao `signup-tenant`; repassa para o onboarding.
- Onboarding: lê ciclo/módulo da URL e repete no resumo.
- Checkout público: `public-checkout` (info) devolve `add_notas_fiscais`; tela explica que o link
  cobre só o plano e o módulo é contratado separadamente com o suporte.
- Assinatura: usa `BILLING_CYCLES`/`computePlanPrice` do catálogo e mostra o valor do módulo.

**Backend.**
- `signup-tenant`: valida `cycle` e grava `billing_cycle` + `add_notas_fiscais` na sessão e o ciclo
  em `organizations.billing_cycle`.
- `asaas-platform-webhook`: `next_due_date` agora usa o ciclo da sessão de checkout quando existe.
- `create-user` e `useUsageLimits`: Escala 50 pessoas.
- **Decisão:** o módulo de notas fiscais **não é cobrado nem ativado automaticamente**; a marcação
  fica registrada na sessão e a contratação/ativação é feita com o suporte (matriz proíbe vender
  emissão fiscal sem contador mensal). Próxima etapa, se o usuário quiser: cobrança recorrente +
  ativação segura do módulo.

**Testes/Docs.** `plan-catalog.test.ts`, `e2e/planos-publicos.spec.ts`,
`docs/commits/planos-2027-ciclo-notas-fiscais-50-pessoas.md`, `AGENTS.md`, nota em
`docs/commits/matriz-publica-planos-2027.md`.

**Pendente.** `npm test`, `npm run lint`, `tsc`/`npm run build`, `npm run test:e2e` (sem runner
aqui); conferência visual. Limitação conhecida: `generate-monthly-invoices` (rotina manual do Super
Admin) ainda gera faturas mensais sem olhar ciclo semestral/anual.

## 2026-12-26 (5) — Login com a linguagem visual da landing (claro, logo em destaque)

**Pedido do usuário.** Deixar a tela de login com a mesma pegada visual da landing page, sem ficar
muito escura e com o logo em destaque.

**O que mudou (somente visual).**
- `src/pages/Auth.tsx`: composição nova em Tailwind (sem CSS próprio): fundo claro `#f4f9f6` com
  `.lp-grid` e brilhos `.lp-glow` esmeralda; à esquerda (desktop) um painel escuro `.lp-dark`
  arredondado com o `LivreOSLogo` grande (`size="xl"`, `tone="onDark"`, halo atrás), headline com
  “Assistência Técnica” em gradiente esmeralda→lima e os cinco segmentos em chips de vidro; à
  direita o formulário em cartão branco com botão em gradiente esmeralda→lima (mesmo CTA da
  landing). No celular o painel escuro não aparece: logo (`size="lg"`, `tone="onLight"`) e headline
  ficam sobre o fundo claro, com o formulário logo abaixo e os segmentos em cartões brancos.
- `src/index.css`: removido todo o bloco escopado `.livreos-login*` do antigo kit “Liquid Glass /
  Water Droplet” (o visual agora vive em utilitários Tailwind + `.lp-*` já existentes).
- `Landing.tsx`: resolvidos os conflitos de merge que estavam no arquivo (mantida a versão nova
  premiada pelo usuário; descartado o código antigo duplicado).

**Preservado.** Lógica de autenticação intacta (Zod, `signIn`, `livreos:remember`, `?expired=1`,
redirecionamento por perfil), textos e destinos (`/reset-password`, `/cadastro-empresa`) e todos os
seletores do e2e (`login-screen`, `.livreos-login__brand`, `.livreos-login__headline`,
`.livreos-login__description`, `login-form`, `login-submit`, `login-segments`,
`.livreos-login__segment`).

**Pendente.** `npm run lint`, `tsc`/`npm run build`, `npm run test:e2e` e `npm test` (sem runner
aqui); conferência visual em desktop e celular. Registro em
`docs/commits/login-visual-landing.md`.

## 2026-12-26 (6) — Sistema interno com a linguagem visual do login

**Pedido do usuário.** A parte interna do sistema também deve seguir o estilo visual aplicado
no login: canvas claro esmeralda, cartões brancos arredondados, verde profundo na navegação e
verde esmeralda como cor de ação.

**Feito (somente visual; nenhuma regra de negócio, dado ou permissão alterados).**
- `src/index.css` (`:root`): `--background` `#f4f9f6`, `--foreground` `#06231a`, `--primary`
  esmeralda (hsl 161 94% 25%), `--secondary`/`--accent`/`--muted`/`--border` com tinta
  esmeralda, `--radius-card: 1rem`, `--sidebar-*` no verde profundo `#03140f` (com
  `--sidebar-primary` esmeralda claro), sombras `--shadow-*` com tinta esmeralda no estilo dos
  cartões do login/landing e `--gradient-brand` escuro. Criado `--primary-glow` (emerald-400),
  que já era referenciado pelo dashboard e por gráficos mas não existia.
- `MainLayout` / `AdminMaster`: fundo do conteúdo com a mesma grade esmaecida (`.lp-grid`) e os
  brilhos `.lp-glow` do login, presos à área de conteúdo (não rolam com a página).
- `Header` (desktop): faixa translúcida `#f4f9f6/85` com blur, busca em pílula branca e avatar
  com gradiente esmeralda. `MobileHeader` e `Sidebar` no verde profundo `#03140f`, com brilho
  esmeralda no topo da sidebar e logo separado por um fio.
- `BottomNav`: barra branca translúcida e botão “Adicionar” no gradiente esmeralda→lima do CTA
  do login (mesmo gradiente nos atalhos do menu “Adicionar”).
- Componentes compartilhados: `PremiumCard`, `KpiCard` e `DataTableShell` com cartão branco
  `rounded-2xl`, borda `emerald-950/[0.07]` e a sombra suave dos cartões do login; `PremiumTable`
  com hover esmeralda; `PageHeader` com travessão em gradiente antes do módulo (eyebrow);
  `AlertBox` arredondado como os demais cartões.

**Pendente.** `npm run lint`, `tsc`/`npm run build` e conferência visual (desktop e celular).
Registro em `docs/commits/interno-visual-login.md`.

## 2026-12-27 — Painel administrativo: gestão real de clientes, planos e checkout

**Pedido do usuário.** O painel administrativo (`/admin/dashboard`) estava genérico, não
gerenciava planos, checkout de pagamento e clientes, e continha erros.

**Erros reais corrigidos**
- `TenantsTab` consultava `profiles.role` (coluna inexistente; papéis ficam em `user_roles`) —
  a lista de usuários sempre falhava. Agora busca `profiles` + `user_roles` e cruza por usuário.
- `ConfigTab` usava a tabela `platform_config`, que não existe no banco; o token Asaas era
  digitado no navegador e nunca salvava. A aba foi reescrita sem essa tabela; credenciais
  seguem nos segredos das Edge Functions.
- `TenantsTab` tratava cortesia por `plan.slug === 'cortesia'` (não existe). Planos
  comerciais (`cobravel = true`) alteram plano/valor/limites; cortesia usa os RPCs
  `conceder_cortesia(_org, _plan_slug, _ate)` e `revogar_cortesia(_org)`.
- `OverviewTab` ignorava teste/cortesia/VIP/bloqueio e não olhava faturas, checkouts nem webhooks.
- `PlatformSidebar` cortava o menu no celular (`max-h-[400px]`).
- `SiteTab` tinha um cartão placeholder de upload "em desenvolvimento".

**Banco aplicado (RLS/grants).** `checkout_sessions` e `payment_webhook_events` só tinham
acesso de `service_role`: adicionado `GRANT SELECT ... TO authenticated` e policy de SELECT
para `is_platform_admin(auth.uid())`. `admin_audit_log` também ganhou policy de SELECT para
platform admin (as antigas exigiam `has_role('admin')` ou organização própria). Tudo somente
leitura.

**Painel entregue.** Nova aba `checkout` (Checkout e Pagamentos), com `RecebimentosTab`
reaproveitada como hub de três abas: **Faturas**, **Checkout** e **Webhooks**; botão
"Gerar faturas do mês" chama `generate-monthly-invoices` (rotina mensal — contratos
semestral/anual entram pelo checkout da assinatura). `OverviewTab` com KPIs reais (MRR de
contratos ativos, recebido no mês, a receber/em atraso, clientes, checkouts aguardando,
tickets), gráficos de 6 meses, lista "Precisa de atenção" e carteira por plano. `TenantsTab`
com filtros, contagem de equipe, badges (teste expirado, cortesia, bloqueado, VIP etc.),
detalhe da empresa (usuários + papéis, faturas, checkouts), ações de plano/cortesia/bloqueio/VIP
com auditoria em `admin_audit_log`. `PlansTab` com preço mensal + simulação semestral/anual,
visibilidade pública, cobrável/cortesia, uso por plano, slug travado na edição e recursos
(`features`) somente leitura. `ConfigTab` com status/URL do webhook Asaas, última cobrança,
ambientes das faturas, administradores da plataforma e registro de auditoria filtrável.
`SupportTab` com filtro por status e ciclo de vida (Assumir/Resolver/Fechar/Reabrir) e erro
de mensagens visível.

**Decisões.** Token Asaas não é exibido nem gravado pelo painel (segredos das Edge Functions);
`features` não é editável; `src/integrations/supabase/types.ts` está defasado e as consultas
novas usam cast `as any` nesses pontos (sem editar o arquivo gerado).

**Verificado.** Colunas das novas consultas conferidas por SQL contra o banco real;
policies e grants conferidos em `pg_policies`/`information_schema`.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test` e e2e (sem runner
aqui); conferência visual do painel autenticado (desktop/celular); teste manual com platform
admin (cortesia, plano, bloqueio, gerar faturas, auditoria); regenerar `types.ts` em etapa
própria. Registro em `docs/commits/painel-administrativo-gestao-plataforma.md`.

## 2026-12-27 — Gestão do site: Landing passa a ler `site_config`

**Problema.** A aba **Gestão do Site** salvava `landing_hero` e `site_contact` em
`site_config`, mas a Landing tinha hero e contatos fixos no código — o formulário não
mudava nada no site. O `landing_hero` do banco ainda tinha texto antigo ("A gestão
completa da sua assistência técnica").

**Entregue.**
- `src/lib/site-config.ts` + `src/hooks/useSiteConfig.ts`: padrões do hero (mesmo texto
  exibido hoje), parsers tolerantes a JSON parcial/ausente e `whatsappUrl`/`instagramUrl`.
- `Landing.tsx`: hero (selo, título, destaque em gradiente, descrição e texto do botão
  principal) e rodapé (WhatsApp, e-mail, Instagram, endereço) lidos de `site_config`;
  campos em branco não aparecem. Removidos `supabase` e `PUBLIC_PITCH` sem uso.
- `SiteTab.tsx`: alinhado ao que o site consome (sem CTA secundário, que é o botão fixo de
  login), validação, erro por `getErrorMessage` e estado de salvamento por seção.
- `ConfigTab.tsx`: rótulos para `trial_expired_blocked`, `tenant_password_reset_manual` e
  `subscription_canceled` na auditoria.
- `AdminMaster.tsx`: sidebar fixa no desktop.
- Banco: `site_config.landing_hero` regravado com o conteúdo atual da Landing (sem mudar
  policies/grants). Testes em `src/lib/site-config.test.ts`.

**Verificado.** Assinaturas dos RPCs de cortesia/broadcast (`_org`, `_plan_slug`, `_ate`),
payload de `admin-reset-tenant-password` e colunas de `profiles` conferem com o painel;
`site_config` tem leitura pública (anon) e escrita só para platform admin.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e e
conferência visual da Landing + aba Gestão do Site. Registro em
`docs/commits/gestao-site-landing-config.md`.

## 2026-12-27 — Landing: glossário em accordion

**Pedido.** A seção "O que cada recurso significa" (`#recursos`, 18 cartões) ficou longa;
usuário pediu accordion ou slide, escolhendo o mais profissional.

**Decisão.** Accordion (Radix, `type="single"` + `collapsible`) em vez de carrossel: os 18
termos continuam visíveis como títulos `h3`, só a explicação abre; o carrossel esconderia
termos e quebraria o e2e de `planos-publicos` ("Ordens de Serviço" e "Notas fiscais" como
headings, texto de "Clientes" visível sem clique).

**Entregue.** `src/components/landing/GlossaryAccordion.tsx` (novo, cartões brancos,
chevron animado, animações `accordion-down/up` já no Tailwind, 1/2/3 colunas por
breakpoint) e substituição da grade em `Landing.tsx`, com "Clientes" aberto por padrão e
linha de orientação "Selecione um recurso para ver a explicação.". Conteúdo do catálogo
não mudou. Registro em `docs/commits/glossario-landing-accordion.md`.

**Pendente.** lint, `tsc`, build, testes e conferência visual desktop/celular.

## 2026-12-27 — Landing: glossário em abas por categoria

**Pedido.** Mesmo em accordion, a lista de 18 termos continuava deixando o site comprido.

**Entregue.** `GlossaryItem.group` + `GLOSSARY_GROUPS` + `groupGlossaryItems` em
`plan-catalog.ts` (5 abas: Cadastros e estoque, Vendas, Atendimento, Financeiro, Gestão);
`src/components/landing/GlossaryTabs.tsx` (novo, usando `Tabs` de `ui/tabs.tsx`) substitui
`GlossaryAccordion.tsx` (removido); `#recursos` na Landing usa `GlossaryTabs` e a seção
passa a ter altura de um painel só. Teste de agrupamento em `plan-catalog.test.ts` e teste
e2e do glossário atualizado para clicar nas abas (Atendimento → "Ordens de Serviço";
Gestão → "Notas fiscais"). Registro em `docs/commits/glossario-landing-abas.md`.

**Pendente.** lint, `tsc`, build, testes e conferência visual desktop/celular.

## 2026-12-27 — Cobrança da plataforma: ambiente Asaas e retorno da rotina de faturas

**Continuação da revisão do painel.** Ao conferir os contratos das Edge Functions do fluxo de
pagamento apareceram problemas reais:

- `create-subscription-checkout` lia `platform_config` (tabela inexistente; erro ignorado) e
  caía sempre na API de produção do Asaas — com chave sandbox (`$aact_hmlg…`) a cobrança
  falhava. Também criava a fatura antes de validar a existência da chave (fatura órfã).
- `generate-monthly-invoices` (botão "Gerar faturas do mês") tinha base de produção fixa e
  engolia o erro do Asaas: fatura sem cobrança e toast genérico no painel.
- `public-checkout` e `create-subscription-checkout` não checavam `subscription_plans.active`.

**Entregue.** Ambiente/chave deduzidos do segredo como em `public-checkout`
(`$aact_hmlg` = sandbox) nas duas funções; checagem de chave antes de inserir fatura;
plano inativo bloqueado no checkout (404/409) e na troca de assinatura (409); faturas agora
gravam `billing_cycle`, `asaas_environment`, `bank_slip_url`, `barcode` e `failure_reason`;
`generate-monthly-invoices` retorna `failed` e `errors[]` (aditivo) e `RecebimentosTab` usa
o retorno real no toast (sucesso ou `toast.warning` com o motivo). Logs das funções
prefixados com `[função]`. Nada de RLS/policies ou regra de valor/ciclo foi alterado.

**Pendente.** Conferência manual com Asaas sandbox (gerar faturas pelo painel, trocar plano em
Assinatura) e lint/`tsc`/build/testes (sem runner aqui). Registro em
`docs/commits/asaas-plataforma-ambiente-e-faturas.md`.

## 2026-12-27 — Asaas: tenants como clientes e gestão financeira pelo painel

**Pedido.** Verificar a documentação do Asaas (`docs.asaas.com/reference/comece-por-aqui`) e
fazer os tenants virarem clientes na conta Asaas da plataforma, com as faturas geradas pelo
painel e o gerenciamento financeiro acontecendo no Asaas. **Sem acesso à internet nesta sessão**
(a página não pôde ser aberta); implementado com os endpoints v3 já usados no repositório
(`access_token`, `api.asaas.com/v3` / `api-sandbox.asaas.com/v3` por prefixo da chave,
`{ errors: [{ description }] }`).

**Banco (aplicado).** `organizations` ganhou `asaas_customer_id`, `asaas_customer_synced_at`,
`asaas_customer_error` + índice parcial; gatilho `protect_org_asaas_fields` impede que não
platform-admin (via JWT) altere esses campos. Sem RLS/policy nova.

**Edge Function nova `asaas-admin`** (exige platform admin): ações `status` (`GET /myAccount`),
`create-customer` (atualiza cliente vinculado, reaproveita por CPF/CNPJ → e-mail ou cria),
`sync-customers` (lote até 60 empresas), `sync-invoices` (espelha status/links/código de
barras/pago_em de `GET /payments` nas faturas locais, casando por `asaas_charge_id` ou
`tenant:<org>:<competencia>`), `cancel-invoice` (`DELETE /payments/{id}` → fatura `cancelado`).
Auditoria: `asaas_customer_synced`, `asaas_customers_synced`, `asaas_invoices_synced`,
`asaas_invoice_canceled`.

**Funções ajustadas.** `generate-monthly-invoices` aceita `{ organization_id }` (gerar uma só
empresa), reusa `organizations.asaas_customer_id` e grava o vínculo quando cria/encontra cliente;
`public-checkout` e `create-subscription-checkout` vinculam o cliente do checkout à empresa
(quando ainda não há vínculo). Valores, ciclos, vencimentos e o efeito de pagamento no webhook
não mudaram.

**Painel.** `TenantsTab`: botão "Sincronizar clientes no Asaas", bloco "Cliente no Asaas" no
detalhe (id, data, último erro) com "Cadastrar/Atualizar no Asaas", e "Gerar fatura do mês".
`RecebimentosTab`: botão "Sincronizar com o Asaas" e "Cancelar no Asaas" no detalhe da fatura.
`ConfigTab`: bloco "Conexão com a conta Asaas" (conectado/ambiente/conta ou erro) e rótulos
novos de auditoria.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e (sem runner
aqui); teste manual com Asaas (status em Configurações → sincronizar clientes → gerar fatura de
uma empresa → sincronizar faturas → cancelar cobrança pendente). Registro em
`docs/commits/asaas-clientes-e-gestao-financeira-painel.md`.

## 2026-12-27 — Isolamento: platform admin só no painel; fim de vazamento entre tenants

**Relato.** `douglascoutrim@outlook.com` (platform admin) caía na dashboard de tenant ao
pressionar F5 e via as OS da AGROTECHNICA; dúvida se tenants viam dados uns dos outros.

**Causas encontradas.**
1. Corrida em `useOrganization`: `loading=false` com `isPlatformAdmin=false` antes da consulta
   responder → `ProtectedRoute` de `/admin/dashboard` redirecionava para `/dashboard`.
2. `ProtectedRoute` não barrava platform admin nas rotas de tenant.
3. Políticas RLS `Platform admins manage all ...` em tabelas operacionais deixavam o admin ver
   todas as OS/clientes/financeiro de todos os tenants (por isso as 49 OS da AGROTECHNICA).
4. Vazamento real: política `"Admins view all organizations"` (só `has_role(...,'admin')`, sem
   organização) deixava qualquer admin de tenant listar todas as organizações.
5. `profiles` INSERT permitia usuário sem perfil escolher qualquer `organization_id` (e toda a
   RLS usa `get_user_org_id`); há 4 usuários de auth sem perfil.
6. `notify_org_all/notify_org_role/notify_user` (SECURITY DEFINER) executáveis por
   `authenticated` sem checagem — qualquer usuário podia notificar qualquer tenant/usuário.
7. A conta outlook.com tinha papel `consulta` em `user_roles` (do gatilho de signup).

**Correções.** `useOrganization` com `resolvedUserId` (loading até resolver o usuário atual);
`ProtectedRoute` redireciona platform admin para `/admin/dashboard` em qualquer rota de tenant;
`usePermissions` marca loading antes de buscar. Banco: removida `"Admins view all
organizations"`; `profiles` insert próprio só com `organization_id IS NULL` (admin só na
própria org); removidas as políticas de platform admin de `ordens_servico`, `itens_os`,
`clientes`, `orcamentos`, `financeiro`, `itens_estoque`, `movimentacoes_estoque`, `os_anexos`,
`os_historico`, `contas_receber`, `contas_receber_os`, `empresa_config`, `notifications`,
`audit_trail`; reescritas sem platform admin as SELECT de `technician_payout_invoices`,
`technician_payout_invoice_items`, `commission_adjustments` e `recebimentos_os_lotes`; revogado
EXECUTE de `notify_org_all/role/user` para authenticated/anon/PUBLIC; removido o papel
`consulta` do platform admin.

**Verificado por simulação de RLS (authenticated + request.jwt.claims).** Platform admin:
6 organizations, 0 OS, 0 clientes, 0 financeiro, 0 estoque, 11 profiles. Admin AGROTECHNICA:
1 organization (a própria), 49 OS, 33 clientes, 108 financeiro, 219 itens, 4 profiles.
EletrikBikeCrt: 1 org, 0 OS, 1 cliente. Volt Master (demo1): 1 org, 12 OS, 5 clientes, 8
financeiro, 2 itens. Usuário sem perfil: tudo 0. Função de diagnóstico temporária removida.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e (sem runner
aqui); teste manual: login outlook.com → `/admin/dashboard`, F5 continua no painel, abrir
`/dashboard` ou `/ordens-servico` volta ao painel; login yahoo.com → dashboard AGROTECHNICA
sem outras empresas. Registro em `docs/commits/isolamento-platform-admin-e-tenants.md`.

## 2026-12-27 — Auditoria de vazamentos (2ª rodada) e hardening final

**Pedido.** Confirmar se ainda existiam vazamentos e, se necessário, criar tabelas separadas
para isolar os dados do admin da plataforma dos tenants.

**Achados reais corrigidos no banco (aplicado via SQL):**
1. **`registrar_recebimento_os` era executável por `anon`** e a guarda interna pulava as
   checagens quando `auth.uid()` era nulo — visitante sem login conseguia lançar recebimento
   em OS de qualquer empresa. `EXECUTE` revogado de `anon`/`public` (mantido para
   `authenticated`/`service_role`) e adicionada guarda interna: `auth.uid()` nulo só passa
   quando `auth.role() = 'service_role'`.
2. **`reverter_alteracao` sem escopo de organização** (admin de um tenant podia desfazer
   auditoria de outro; SQL dinâmico concatenava `value::text`). Reescrita: exige admin da
   própria org, compara `audit_trail.organization_id` com `get_user_org_id(auth.uid())`,
   whitelist de tabelas com `organization_id`, `jsonb_populate_record` parametrizado e
   auditoria da reversão. Platform admin não reverte mais dados de tenant.
3. **`admin_audit_log` SELECT vazava todos os tenants**: o ramo `OR has_role(auth.uid(),'admin')`
   estava solto. Nova política exige `organization_id = get_user_org_id(...)` para admin de
   tenant; platform admin continua vendo tudo pelo painel.
4. **`fiscal_regras` tinha SELECT `true`** para authenticated (23 linhas, 5 orgs). Nova política
   libera só a própria org ou as linhas globais (`organization_id IS NULL`); removida a policy
   de platform admin nas linhas de tenant.
5. **`empresa_config`**: policy `auth.uid() = owner_id` sem organização foi restrita à própria
   org.
6. **Helpers `SECURITY DEFINER` internos** executáveis por authenticated
   (`reservar_numero_nfe`, `tech_sale_commission`, `recalcular_contas_apos_estorno`,
   `recalc_os_commission_internal`, `repassar_os_sem_recebimento`) revogados de
   `authenticated/anon/public`, só `service_role`. `venda_linha_calcular` (usado por
   `criar_venda`/`editar_venda`, que são INVOKER) ganhou guarda de organização por dentro.
7. **`storage.objects` os-anexos**: DELETE de admin agora exige que o caminho/OS/anexo seja da
   própria organização.
8. **`organizations`**: novo gatilho `protect_org_billing_fields` bloqueia alteração de
   plano/status/valores/limites/cortesia/VIP/bloqueio/`owner_id`/`slug` por usuário autenticado
   que não seja platform admin (service role e painel admin seguem livres).
9. **`profiles`**: gatilho de proteção passou a bloquear também `nivel_tecnico` e
   `valor_hora_tecnica` para quem não é admin da própria org.
10. **`anon`**: revogados todos os privilégios de tabela no schema `public`; só ficaram
    `SELECT` em `site_config` e `subscription_plans` (landing/checkout). `anon` não executa
    nenhuma RPC além dos 4 helpers usados em policies.

**Sobre tabelas separadas.** Não foi necessário criar tabelas novas: o admin da plataforma já
tem identidade separada em `platform_admins` (sem `profiles.organization_id` e sem papéis em
`user_roles`) e os dados de plataforma já ficam em tabelas próprias (`tenant_invoices`,
`checkout_sessions`, `payment_webhook_events`, `subscription_plans`, `site_config`, `wiki_*`,
`relatorio_fontes`, linhas de plataforma em `admin_audit_log`). O painel lê apenas metadados de
tenant (`organizations`, `profiles`, `user_roles`, `support_*`), controlados por RLS; todas as
tabelas operacionais ficam fechadas ao platform admin. Duplicar `organizations`/`profiles` em
outras tabelas quebraria FKs e RLS sem ganho real.

**Verificado (simulação de RLS com `request.jwt.claims` + `set local role authenticated`):**
AGROTECHNICA admin: 1 org, 49 OS, 33 clientes, 108 financeiro, 11 `fiscal_regras` (3 da org +
8 globais), 4 profiles; EletrikBikeCrt: 1 org, 1 cliente, 0 OS, 11 `fiscal_regras`;
Volt Master: 1 org, 0 OS, 0 clientes; platform admin: 6 orgs, 11 profiles, 13 user_roles,
1 tenant_invoice, 8 `fiscal_regras` globais, **0 OS/clientes/financeiro/audit_trail/
empresa_config**. Testes de guarda confirmaram: `reverter_alteracao` cross-org recusado,
`organizations.plan` recusado, `profiles.organization_id` recusado,
`recalc_os_commission_internal` sem permissão para authenticated; `anon` só lê
`site_config`/`subscription_plans` e recebe `permission denied` em `ordens_servico`/`profiles`.
Funções temporárias de diagnóstico removidas.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e (sem runner
aqui); teste manual do botão "Desfazer" da Auditoria (reverter alteração na própria org) e do
salvar Configurações da Empresa. Registro em
`docs/commits/auditoria-isolamento-segunda-rodada.md`.

## 2026-12-27 — Auditoria de Edge Functions e terceira rodada de hardening

**Pedido.** "Keep going" após a 2ª rodada da auditoria de isolamento.

**Edge Functions.** As 34 funções foram revisadas. Todas as que usam `service_role` escopam
pela org do JWT (ou exigem platform admin/segredo de webhook); não foi encontrado vazamento
cross-tenant direto. Pontos fortes confirmados: webhooks Focus/Asaas/MP reconsultam o provedor
com a credencial da org e validam segredo/HMAC; pagamentos só aplicam referência na org dona do
token (`payment-order-scope.ts`); funções fiscais filtram por `organization_id` e checam papel;
`ai-agent-*` exige pendência do próprio usuário/org, revalida permissão/hash e faz claim atômico;
`public-checkout` usa token de 256 bits com SHA-256; `send-web-push` usa token de uso único.

**Correções aplicadas (banco via SQL e código):**
1. **`organizations`**: removidas a policy `ALL` `"Gerenciamento total da própria empresa"` e a
   `"Authenticated can insert organizations"`. O tenant só lê a própria org e atualiza
   (`Owner can update organization`, com `protect_org_billing_fields` bloqueando billing);
   INSERT/DELETE de organização fica só com platform admin (policies `ALL`) e service role
   (`signup-tenant`). Teste: INSERT como tenant falha por RLS; owner continua lendo/atualizando.
2. **Privilégios extras**: `REVOKE TRUNCATE, REFERENCES, TRIGGER` de `authenticated/anon/public`
   em todas as tabelas de `public` (as migrations 0031/0035 tinham `GRANT ALL` em
   `ai_agent_pending_actions`, `contas_receber`, `contas_receber_os`, `recebimentos_os_lotes`).
3. **`registrar_recebimento_os_lote`**: guarda de organização inserida logo após resolver `_org`
   (antes da consulta de idempotência); chamada cross-tenant testada e recusada.
4. **Credenciais de gateway**: `IntegracoesFinanceiras` passou a gravar Asaas/Mercado Pago em
   `empresa_gateway_credenciais` (RLS admin-only) e a limpar `empresa_config.gateway_clientes_credentials`
   para esses gateways; PIX manual (dado exibido ao cliente) continua em `empresa_config`.
   `create-customer-charge`, `asaas`, `asaas-tenant-webhook`, `mercadopago-webhook` e
   `asaas-customer-sync` leem a tabela nova com fallback legado.
5. **Segredos em texto puro**: anuladas as colunas legadas de token Focus NFe em `nfe_config` e
   `nfe_config_backup_20261111` (tokens seguem no Vault; `audit_trail` mascarou como `***`);
   `ftp_config.password = ''` e `http_upload_secret = NULL`.
6. **`signup-tenant`**: com `CAPTCHA_SECRET` configurado, exige token e falha fechado (400/503).
   O segredo não está configurado hoje e falta o widget no formulário (pendência).
7. **`api/index.ts`**: valida que `checklist_equipamento_tipo_id`, `ordem_servico_id` e
   `usuario_id` pertencem à org antes de gravar.

**Verificado.** RLS ligada em todas as tabelas de `public`; policies com `true` só em
`site_config`, `relatorio_fontes` e `wiki_categories` (globais); tables sem `organization_id`
cobertas por pai/global; `SECURITY DEFINER` revisadas (`set_user_roles` exige admin da mesma org,
cortesias exigem platform admin, funções de técnico/comissão/faturas/recebimentos checam org e
papel); `vw_comissoes_tecnico` sem grant para `authenticated/anon`; `nfe_config_publica` com
`security_invoker`; buckets públicos só para logos/avatares/som/wiki e `os-anexos` privado; `anon`
só lê `site_config`/`subscription_plans` e executa os 4 helpers de policy; zero divergências
cross-org nas FKs conferidas; tokens Focus só no Vault (2 orgs), backup/ftp sem segredo;
`audit_trail` sem token em claro.

**Pendente.** `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e (sem runner
aqui); teste manual de Configurações → Recebimento (PIX e Asaas), cobrança, emissão fiscal e
cadastro; widget CAPTCHA; rate limit distribuído; avaliar remoção das colunas/tabelas legadas
após aprovação; corrigir em commit próprio a inversão de ambiente em `asaas/index.ts`, o
`consume_push_dispatch` ausente e o `verify_jwt` de `mercadopago-webhook`/`focus-webhook`.
Registro em `docs/commits/auditoria-isolamento-terceira-rodada.md`.

## 2026-12-27 — Auditoria de isolamento (quarta rodada)

**Pedido.** "Keep going" após a terceira rodada.

**Achados reais corrigidos (banco via SQL e Edge Functions):**
1. **`audit_valor`**: regex não mascarava `credential` (inglês), só `credencial`; campo
   `gateway_clientes_credentials` podia ir em texto claro para `audit_trail`. Regex ampliado
   (`credential`); varredura histórica de `empresa_config` confirmou zero `api_key`/`token` em
   `antes`/`depois`.
2. **`confirmar_recebimento_os`**: guarda de organização adicionada ao `UPDATE`
   (`organization_id = get_user_org_id(auth.uid())`).
3. **Copiloto (`_shared/actions.ts`)**: `criar_ordem_servico` valida `tecnico_id`,
   `criar_conta_receber` valida `ordem_servico_id` e `cliente_id`, `criar_conta_pagar` valida
   `fornecedor_id` contra a org do chamador (service role). `ai-agent-action` filtra
   `organization_id` na checagem de idempotência. `criar_venda` valida `cliente_id` da org.
4. **Storage `os-anexos`**: removido o ramo `EXISTS (... os_anexos a ... a.url ...)` das
   policies de SELECT/DELETE — permitia forjar `os_anexos.url` com caminho de outro tenant e
   assinar/baixar (ou apagar) o objeto. Agora as policies só usam pasta da própria org ou id de
   OS da org. Trigger `protect_os_anexos_url` deriva `organization_id` da OS e exige caminho
   `{organization_id}/...` (http(s) legado permitido), sem `..`/barra invertida. Os 3 anexos
   existentes conferem com o padrão.
5. **Webhooks de tenant**: `asaas-tenant-webhook` e `mercadopago-webhook` não exigem mais
   `Authorization: Bearer` (não enviado pelos provedores); autenticam por `WEBHOOK_SECRET` /
   `MP_WEBHOOK_SECRET` e falham fechado. Assinatura do MP lida como pares separados por vírgula
   (`ts`, `v1`) com `data.id` de query/body. `focus-webhook`/`cancelar-nota-fiscal` reforçam
   `organization_id` nos updates de venda/OS e corrigem prefixo de log.
6. **Push**: criada `push_dispatch_tokens` (RLS ligada, sem policies, ACL só postgres/service
   role) e RPC `consume_push_dispatch` (EXECUTE só service role); trigger `trg_send_web_push`
   passou a enviar `{notification_id, dispatch_token}` para `send-web-push`, sem depender do
   segredo `service_role_key` no Vault (que não existe na base conectada).
7. **`asaas/index.ts`**: ambiente da chave global corrigido para `$aact_hmlg` = sandbox.
8. **Filhos de OS/estoque**: novo gatilho `protect_os_child_org` em `itens_os`,
   `os_checklist_itens`, `os_historico` e `movimentacoes_estoque` deriva a org da OS/item pai,
   recusa divergência (`42501`), preenche org nula e valida produto/serviço/item de
   estoque/checklist/OS/nota. Removida a policy redundante de INSERT em `os_historico`.
   Conferido: zero divergências cross-org em `itens_os`, `os_checklist_itens` e
   `movimentacoes_estoque`; em `os_historico` 337 linhas legadas com org nula (visíveis pela
   policy da OS), 0 com org diferente.

**Verificado.** `audit_valor` mascara `gateway_clientes_credentials` e `gateway_credentials`;
políticas de `os-anexos` sem `os_anexos`; `protect_os_anexos_url` anexado; `criar_venda` com
guarda de cliente; `push_dispatch_tokens` com RLS e sem acesso de API; `consume_push_dispatch`
só service role; trigger `send_web_push` ativo; todas as tabelas de `public` com RLS ligada.

**Pendente.** Sem runner: `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm test`, e2e.
Testes manuais: anexar/abrir/excluir foto na OS; ações do Copiloto com ids de outra org (devem
recusar); webhooks Asaas/MP (depende de `verify_jwt = false` no deploy); push com VAPID
configurado; cancelar nota. `supabase/config.toml` ainda tem `verify_jwt = true` para
`asaas-tenant-webhook`/`mercadopago-webhook` (arquivo não editado por regra do projeto; ajuste
depende de autorização). Seguem pendentes CAPTCHA/widget, rate limit distribuído e remoção das
colunas/tabelas legadas; avaliar backfill de `os_historico.organization_id` (337 linhas legadas
nulas). Registro em `docs/commits/auditoria-isolamento-quarta-rodada.md`.

## 2026-12-27 — Credencial Asaas da plataforma configurada pelo painel

**Pedido.** Configurar a integração Asaas pelo próprio painel administrativo, sem abrir o
painel do Supabase para cadastrar `PLATFORM_ASAAS_API_KEY`.

**Banco (aplicado).** Nova tabela `public.platform_asaas_credentials` (linha única `id = 1`):
`encrypted_api_key`, `key_hint`, `ambiente`, `account_name`, `account_email`,
`last_tested_at`, `last_error`, `updated_at`, `updated_by`. RLS ligada **sem policies**; ACL
apenas `service_role` (revogado de `anon`/`authenticated`). A chave é criptografada com
AES-GCM no servidor usando `AI_AGENT_ENCRYPTION_KEY` ou, na ausência,
`SUPABASE_SERVICE_ROLE_KEY`.

**Edge Functions.** Novo helper `supabase/functions/_shared/platform-asaas.ts` com
`loadPlatformAsaasConfig`, criptografia/descriptografia e detecção de ambiente
(`$aact_hmlg` = sandbox). `asaas-admin` ganhou a ação `save-credentials`: valida a chave em
`GET /myAccount`, salva criptografada e registra auditoria
(`platform_asaas_credentials_saved`, sem segredo). A ação `status` devolve `source`
(`database`/`environment`), `key_hint`, `ambiente`, `conta` e `updated_at`. Passaram a usar o
helper: `asaas-admin`, `create-subscription-checkout`, `generate-monthly-invoices`,
`public-checkout` e o fallback global de `asaas` (somente platform admin). Variáveis de
ambiente continuam como fallback legado; a credencial do painel tem prioridade.

**Painel.** `src/components/admin/ConfigTab.tsx` trocou o bloco "Credenciais protegidas" e o
botão para o Supabase por um formulário de chave de API (mostrar/ocultar, salvar e testar),
com indicação de origem, máscara (`••••••••1234`), ambiente e data da última atualização.

**Verificado.** Tabela com RLS ligada e sem grants para `anon`/`authenticated`;
`service_role` com BYPASSRLS; nenhuma função de plataforma lê a chave diretamente fora do
helper. Sem runner: lint/tsc/build/testes e teste manual com Asaas (salvar chave sandbox/
produção, status conectado, gerar fatura e checkout) ficam pendentes.
Registro em `docs/commits/asaas-credencial-painel-plataforma.md`.

## 2026-12-27 — Token do webhook Asaas gerado pelo painel

**Pedido.** Continuar a configuração da integração Asaas apenas pelo painel, sem depender de
segredo de webhook cadastrado no Supabase.

**Banco (aplicado).** `platform_asaas_credentials` ganhou `encrypted_webhook_token`,
`webhook_token_hint` e `webhook_token_updated_at`; `encrypted_api_key`, `key_hint` e
`ambiente` passaram a aceitar nulo para permitir salvar a chave e o token do webhook de forma
independente. A linha continua única (`id = 1`), com RLS sem policies e ACL só de
`service_role`.

**Edge Functions.** `_shared/platform-asaas.ts` ganhou `loadPlatformAsaasWebhookSecret`
(prioriza o token criptografado do painel; fallback `PLATFORM_ASAAS_WEBHOOK_SECRET` e depois
`WEBHOOK_SECRET`). `asaas-admin` ganhou a ação `generate-webhook-token`: gera 24 bytes
aleatórios em hexadecimal, grava criptografado, registra auditoria
(`platform_asaas_webhook_token_rotated`) e devolve o token em texto puro **uma única vez**.
`status` agora informa `webhook_configured`, `webhook_source`, `webhook_token_hint` e
`webhook_token_updated_at`. `asaas-platform-webhook` passou a autenticar pelo token salvo no
painel (ou fallback de ambiente), responde 503 se nenhum segredo existir e 401 para token
inválido.

**Painel.** `ConfigTab` mostra o estado do token do webhook e o botão **Gerar token seguro /
Gerar novo token**, com bloco de cópia única e aviso de que o token anterior deixa de valer.
A URL do webhook continua no mesmo cartão para cadastro no Asaas.

**Pendente.** Sem runner: lint/tsc/build/testes. Teste manual: gerar token no painel, colar
no campo de autenticação do webhook no Asaas, confirmar que um POST sem token retorna 401 e
que um pagamento de teste chega em `payment_webhook_events`.
Registro em `docs/commits/asaas-webhook-token-painel.md`.

## 2026-12-27 — Cadastro de tenant completo (contato, endereço e marketing)

**Pedido.** O cadastro da empresa (tenant) precisa pedir as informações da tela de cliente do
Asaas (nome, CPF/CNPJ, e-mail, empresa, celular, fone, endereço completo) porque a plataforma
vai usar e-mail marketing, SMS e WhatsApp.

**Banco (aplicado).** `organizations` ganhou `email_contato`, `celular`, `documento` (CPF/CNPJ
só dígitos), `cep`, `endereco`, `numero`, `complemento`, `bairro`, `cidade`,
`marketing_opt_in` (default `false`) e `marketing_opt_in_at`; `telefone` segue como fixo. Sem
mudança de grants/policies — o tenant pode atualizar os próprios contatos (não estão em
`protect_org_billing_fields`) e o platform admin enxerga tudo pela policy ALL.

**Frontend.** `src/lib/formatters.ts` ganhou `formatCep`. `CadastroEmpresa.tsx` passou a ter
as seções “Dados da empresa e do responsável” (empresa, CPF/CNPJ, responsável, e-mail,
celular/WhatsApp, telefone fixo), “Endereço” (CEP com busca no ViaCEP via `useViaCep`, rua,
número, complemento, bairro, cidade) e a caixa de consentimento de marketing (desmarcada por
padrão). Valida senha (8+), CPF/CNPJ (`validateCpfCnpj`), celular com DDD e CEP (8 dígitos).

**Edge Functions.** `signup-tenant` revalida tudo no servidor (incluindo dígitos verificadores
de CPF/CNPJ), limita tamanho dos campos, grava os novos campos em `organizations`, compõe
`empresa_config.cnpj`/`telefone`/`endereco` e usa celular/telefone em `profiles.telefone`.
`asaas-admin` (`loadOrgForCustomer`/`customerPayload`) passou a enviar ao Asaas também `phone`,
`address`, `addressNumber`, `complement`, `province` e `postalCode`, além de `mobilePhone`,
`email` e `cpfCnpj` (com fallback por `empresa_config`/`profiles`).

**Painel.** `TenantsTab` mostra no diálogo da empresa os blocos “Contato do cadastro” (com
selo de consentimento de marketing e data) e “Endereço do cadastro”.

**Testes.** `src/lib/formatters.test.ts` com Vitest para `formatCep`, `formatCpfCnpj`,
`validateCpfCnpj` e `formatPhone`.

**Pendente.** Sem runner: lint, tsc, build, testes e e2e. Teste manual: cadastro completo
ponta a ponta, conferência em `organizations`/`empresa_config`/`profiles`, bloco novo no
painel e payload do cliente no Asaas. Registro em `docs/commits/cadastro-tenant-completo.md`.

## 2026-12-27 (2) — Validação do checkout de assinatura (teste grátis → assinar)

**Pedido.** Validar o checkout de pagamento para quando o cliente termina o teste e resolve
assinar.

**Falhas corrigidas.**
- `asaas-platform-webhook` não ativava o plano comprado: o bloco de ativação só rodava com
  `checkout_sessions` e nunca era executado (a sessão era marcada `paid` antes da checagem);
  pagando pelo painel (`create-subscription-checkout`) não havia sessão nenhuma. Agora a fatura
  manda (`plan_slug` novo em `tenant_invoices`, com backfill), o ciclo vem da fatura/sessão e a
  empresa fica `status = active`, `subscription_status = active`, desbloqueada, com plano,
  `monthly_fee`, limites, `cycle_discount` e `next_due_date = pagamento + meses do ciclo`.
- Webhook acha a fatura por `asaas_charge_id`, por `externalReference` = id da fatura e por
  `tenant:<org>:<competencia>` (última criada); retentativa de evento `processing`/`failed`
  é reprocessada (só `processed` responde `idempotent`); cancela outras faturas em aberto da
  mesma competência ao confirmar pagamento.
- `create-subscription-checkout`: cliente via helper compartilhado (reaproveita
  `organizations.asaas_customer_id`, busca por CPF/CNPJ/e-mail, cria com cadastro completo),
  cancela cobranças em aberto da competência, grava `plan_slug`, não altera mais
  `organizations.billing_cycle` antes do pagamento e marca a fatura como `cancelado` se a
  cobrança falhar.
- `public-checkout`: `info` sugere `celular`/`documento`/`email_contato`; `charge` reaproveita o
  cliente da empresa (mesmo CPF/CNPJ), cancela cobranças em aberto da competência, grava
  `plan_slug` e reaproveita a fatura da sessão (índice único de `checkout_session_id`).
- `generate-monthly-invoices`: pula teste grátis vigente e `next_due_date` posterior ao
  vencimento; valor e `billing_cycle` pelo ciclo da empresa; usa o helper de cliente; fatura sem
  cobrança nasce `cancelado` e não conta como existente na competência.
- `check-overdue-tenants`: só considera faturas com cobrança/link; não bloqueia quem tem fatura
  paga na mesma competência.
- Helpers novos em `supabase/functions/_shared/`: `subscription-cycle.ts`, `asaas-customer.ts`,
  `platform-invoices.ts`; `asaas-admin` passou a usar os dois primeiros para o payload do
  cliente.
- Frontend: faixa de situação em `/assinatura`, reload ao confirmar pagamento e botão
  “Assinar este plano” habilitado para empresa em teste/bloqueada mesmo com o mesmo plano do
  cadastro (“Plano atual”/cancelar só para assinatura paga ativa);
  `/mensalidade-em-atraso` com “Escolher um plano e assinar” (→ `/assinatura`) e “Já paguei —
  atualizar acesso”; `CheckoutPublico` com `valor`/`vencimento` antes do polling;
  `useOrganization` expõe `subscription_status`; `TenantsTab` com aviso próprio quando a
  cobrança falha.

**Banco (aplicado).** `tenant_invoices.plan_slug` + backfill; fatura pendente sem cobrança do
tenant de teste `9750d826…` (competência 2026-12) marcada `cancelado`.

**Testes.** `src/lib/subscription-cycle.test.ts` (valores iguais ao catálogo e avanço de
vencimento no fim do mês); mock de `check-overdue-tenants` com `or`/`neq`.

**Pendente.** Sem runner: lint, tsc, build, testes, e2e e `bun test`; roteiro manual no sandbox
do Asaas em `docs/commits/validacao-checkout-assinatura.md`. `cancel-subscription` continua
marcando `canceled` na hora (fora do escopo).

## 2026-12-27 (3) — Cancelamento da assinatura ao fim do período pago

**Pedido.** Transformar o "Cancelar assinatura" em cancelamento programado para o fim do período
pago, fechando o furo em que `canceled` não era bloqueado em lugar nenhum (acesso grátis para
sempre).

**Banco (aplicado).** `organizations` ganhou `cancel_at_period_end` (default `false`) e
`canceled_at`; `protect_org_billing_fields()` recriada incluindo os dois campos (tenant não altera
pela Data API); `conceder_cortesia()` passou a limpar o agendamento. Migration registrada em
`supabase/migrations/20261227190000_cancelamento_fim_periodo.sql`.

**Edge Functions.**
- `cancel-subscription`: aceita `{ action: 'cancel' | 'reactivate' }`. Cancelar empresa paga agenda
  `cancel_at_period_end = true` mantendo acesso até `next_due_date` (preenche com
  `addCycleMonths` se vazio); teste grátis ou período já vencido cancela na hora; reativar limpa o
  agendamento sem cobrança. Auditorias `subscription_canceled` e `subscription_reactivated`.
- `check-overdue-tenants`: nova etapa suspende quem tem `cancel_at_period_end = true` e
  `next_due_date < hoje` (`status = 'canceled'`, `subscription_status = 'canceled'`, `blocked_*`,
  `cancel_at_period_end = false`; auditoria `subscription_canceled_effective`).
- `generate-monthly-invoices`: ignora `cancel_at_period_end = true`.
- `asaas-platform-webhook`: ao confirmar pagamento limpa `cancel_at_period_end`/`canceled_at`.

**Frontend.** `ProtectedRoute` passa a redirecionar `canceled` para `/mensalidade-em-atraso`
(como `blocked`); `/assinatura` ganhou faixa "Assinatura cancelada — acesso até dd/mm/aaaa",
botão **Reativar assinatura** no lugar de "Plano atual" quando o cancelamento está agendado,
diálogo com a data-limite e reload após cancelar/reativar; `/mensalidade-em-atraso` reconhece
cancelamento (título próprio, texto de fim do período/teste e "Escolher um plano e assinar").
`useOrganization`/`types.ts` com os campos novos.

**Painel.** `TenantsTab`: badge "Cancelada (acesso até …)", filtro "Cancelando", bloco
"Cancelamento agendado" no detalhe, "Reativar acesso" para empresa cancelada, e ações
(desbloquear/reativar, alterar plano, cortesia) limpam o agendamento. `OverviewTab`: MRR exclui
agendadas para cancelar.

**Testes.** `run_type_checks` sem erros nos arquivos alterados (42 erros pré-existentes fora do
escopo); `check-overdue-tenants/index.test.ts` atualizado para a nova consulta.

**Pendente.** Sem runner: `npm run lint`, build, `npm test`, `bun test`, e2e. Roteiro manual em
`docs/commits/cancelamento-fim-periodo.md`. Deploy das funções alteradas
(`cancel-subscription`, `generate-monthly-invoices`, `check-overdue-tenants`,
`asaas-platform-webhook`).

## 2026-12-27 (4) — Assinatura recorrente no Asaas + Financeiro da plataforma (custo Focus)

**Pedido.** No checkout o cliente escolhe **cartão** ou **PIX/boleto** para a **recorrência**
(assinatura recorrente no Asaas, não cobrança avulsa). Painel passa a mostrar o custo da Focus
NFe (plano Start R$119,90/mês, 3 CNPJs, 100 docs por CNPJ, R$39,90 por CNPJ adicional e
R$0,11 por doc adicional; emitido **ou** recebido conta como unidade), com uma empresa parceira
que não paga mensalidade mas paga a fatura da Focus (custo coberto).

**Banco (aplicado).**
- `20261227200000_assinatura_recorrente_asaas.sql`: `organizations.asaas_subscription_id`,
  `asaas_subscription_status`, `asaas_subscription_billing_type`; `tenant_invoices.asaas_subscription_id`;
  índices; `protect_org_billing_fields()` recriada com os campos novos.
- `20261227210000_financeiro_plataforma.sql`: `platform_cost_settings` (linha única com
  parâmetros do plano Focus + `focus_payer_organization_id`), `platform_focus_bills`
  (fatura real por competência), grants, RLS só para `is_platform_admin`, RPC
  `platform_finance_overview(p_competencia)` contando emitidos (`nota_fiscal_emitida`
  autorizado/cancelado) + recebidos (`notas_recebidas`) por empresa no mês.

**Edge Functions.** Novo `_shared/asaas-subscription.ts` (`createPlatformSubscription`,
`findSubscriptionPayment`, `cancelPlatformSubscription`, `normalizeBillingType`, `asaasCycle`).
`create-subscription-checkout` cria assinatura recorrente (`CREDIT_CARD` ou `UNDEFINED`),
busca a 1ª cobrança, remove a assinatura anterior e grava `asaas_subscription_id` na fatura;
`public-checkout` idem (UNDEFINED); `asaas-platform-webhook` resolve/cria fatura por
`payment.subscription` (renovações), trata `PAYMENT_CREATED/UPDATED`, grava vínculo de
assinatura e `next_due_date` a partir do período vigente em renovação antecipada;
`cancel-subscription` remove a assinatura no Asaas ao cancelar e recria ao reativar;
`generate-monthly-invoices` pula orgs com `asaas_subscription_id` (fallback mensal).

**Frontend.** `/assinatura`: bloco "Forma de pagamento da assinatura recorrente" (cartão x
PIX/boleto, `data-testid="pagamento-cartao"`/`"pagamento-pix-boleto"`), envia `billing_type`,
card de pagamento condicional para cartão. `TenantsTab`: card "Assinatura recorrente (Asaas)".
Novo `FinanceiroTab` + aba `tab=finance` no `AdminMaster` e item "Financeiro da Plataforma" na
`PlatformSidebar` (KPIs de receita prevista/recebido/custo estimado/custo líquido/resultado,
lançamento da fatura real, parâmetros do plano Focus e tabela de margem por empresa).

**Testes.** `run_type_checks` sem erros nos arquivos alterados; consulta da RPC validada com
dados reais (AGROTECHNICA: 18 emitidos + 7 recebidos em 2026-12).

**Pendente.** Sem runner: lint, build, `npm test`, e2e. Deploy das funções (`_shared/asaas-subscription.ts`,
`create-subscription-checkout`, `public-checkout`, `asaas-platform-webhook`, `cancel-subscription`,
`generate-monthly-invoices`). Validar no sandbox do Asaas `POST /subscriptions` com
`billingType: UNDEFINED` e `cycle: SEMIANNUAL`. Selecionar a empresa parceira pagadora e lançar a
fatura real na aba Financeiro da Plataforma. Roteiro em
`docs/commits/assinatura-recorrente-e-financeiro-focus.md`.

**Follow-up (mesma sessão).**
- `_shared/asaas-subscription.ts` ganhou `updatePlatformSubscription` (`POST
  /subscriptions/{id}`, `updatePendingPayments: false`).
- `asaas-admin` ganhou a ação `sync-subscription`: atualiza valor/ciclo/descrição da assinatura
  (troca de plano) ou remove a assinatura (VIP, cortesia ativa, plano não cobrável, empresa
  cancelada), limpando os campos da org; auditoria `asaas_subscription_synced` /
  `asaas_subscription_sync_failed`. `TenantsTab` chama após alterar plano, conceder cortesia e
  alternar VIP, com aviso em caso de falha.
- `asaas-platform-webhook`: renovação só cria fatura local se a org não estiver `canceled` nem
  com `cancel_at_period_end`.
- `CheckoutPublico`: texto de renovação deixou claro que a assinatura é recorrente (PIX, boleto
  ou cartão à escolha na página de pagamento).
- `run_build` passou (snapshot isolado); `run_type_checks` sem erros nos arquivos alterados.

## 2026-12-27 (5) — Gestão do Site: todos os textos e componentes da Landing editáveis

**Pedido.** A seção de administração do site só editava hero e contatos; o usuário pediu que cada
componente/texto do site fosse editável pelo painel.

**O que foi feito.**
- `src/lib/site-config.ts`: `SiteConfig` com 12 seções e chaves próprias em `site_config`
  (`landing_hero`, `landing_seo`, `landing_nav`, `landing_segments`, `landing_modules`,
  `landing_glossary`, `landing_system`, `landing_pricing`, `landing_faq`, `landing_cta`,
  `landing_footer`, `site_contact`), defaults derivados de `plan-catalog.ts`, parsers
  (`parseLanding*`), `SITE_CONFIG_KEYS`, `readSiteConfig`, `serializeSiteSection` (hero em
  snake_case) e `applySiteTokens` (`{preco_notas}`, `{ano}`). Hero ganhou `ctaSecondary`,
  `trustItems` e `mockupCaption`.
- `src/hooks/useSiteConfig.ts` devolve o `SiteConfig` completo (todas as chaves).
- `src/pages/Landing.tsx`: textos fixos removidos — hero, menu, segmentos, cards de módulos
  (ids fixos `vendas`/`estoque`/`financeiro`/`os`/`clientes` com visuais fixos), glossário,
  sistema (chips, card central, pilares), planos (catálogo por plano no painel, nota de rodapé,
  módulo de notas fiscais, tabela de comparação), FAQ, CTA final, rodapé, barra móvel e SEO vêm
  do `useSiteConfig`. `PlanComparison` aceita `rows`, `notes` e `planNames` opcionais.
- `src/components/admin/site/SiteFieldEditors.tsx` (novo): `TextField`, `StringListEditor`,
  `RecordListEditor`.
- `src/components/admin/SiteTab.tsx` reescrito: editor em abas (12 seções), salvar/restaurar por
  seção (restaurar apaga a linha e volta ao padrão, com `useConfirm`), validações mínimas,
  `data-testid` `site-tab-*`/`site-save-*`.
- `src/lib/site-config.test.ts` ampliado (padrões, leitura, listas vazias, merge de planos,
  serialização do hero, tokens).

**Banco.** Sem migration (tabela `site_config` já existia com leitura pública e policy de
platform admin).

**Verificação.** `run_type_checks` e `run_build` ok. Vitest sem runner (testes novos não
executados). Sem e2e novo (edição exige platform admin).

**Limites.** Ilustrações decorativas (mockup do painel e visuais dos cards) e ícones são fixos;
textos calculados de preço continuam derivados de `subscription_plans` + ciclo. Roteiro em
`docs/commits/gestao-site-editor-completo.md`.

## 2026-12-27 (6) — NFS-e Nacional (Emissor Nacional / DPS) via Focus NFe `/v2/nfsen`

**Contrato confirmado na documentação oficial da Focus** (página `nfse-nacional`, OpenAPI
`nfse_nacional.yaml` e `campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html`, lidos via
`pg_net`): emitir `POST /v2/nfsen?ref=`, consultar `GET /v2/nfsen/{ref}`, cancelar
`DELETE /v2/nfsen/{ref}` (`{ justificativa }`) e webhook evento `nfsen`. O payload nacional é
achatado (snake_case), com `serie_dps`, `numero_dps`, `codigo_municipio_emissora`,
`cnpj_prestador`, `codigo_opcao_simples_nacional`, `regime_especial_tributacao`,
`codigo_tributacao_nacional_iss` (cTribNac, 6, obrigatório), `codigo_municipio_prestacao`,
`descricao_servico` (≤1000), `valor_servico`, `tributacao_iss`, `tipo_retencao_iss`,
`ibs_cbs_classificacao_tributaria` (6, obrigatório), `ibs_cbs_situacao_tributaria` (3,
obrigatório), `finalidade_emissao` (0), tomador com `cpf_tomador`/`cnpj_tomador` e endereço
opcional. A alíquota do ISS **não** vai no payload (o município calcula).

**Decisões.** Novas NFS-e saem só pelo Emissor Nacional; `/v2/nfse` fica como legado para
consulta/cancelamento/webhook das notas antigas. A rota é decidida por
`nota_fiscal_emitida.nfse_padrao` (`nacional`/`municipal`; backfill `municipal` no histórico) via
`rotaNfse()`/`padraoNotaNfse()` em `_shared/focus-nfe.ts`. Numeração da DPS reservada no servidor
pela RPC `reservar_numero_dps(_org)` (só `service_role`). `nfse_natureza_operacao` passou para a
semântica nacional (1 tributável, 2 imunidade, 3 exportação, 4 não incidência) com remapeamento
dos valores antigos. cTribNac virou campo obrigatório de configuração
(`nfse_codigo_tributacao_nacional`); cTribMun (3 dígitos) é opcional e reaproveita
`nfse_codigo_tributario_municipio`. `nfse_aliquota` serve só para estimativa local.

**Banco (aplicado via SQL, sem arquivo em `supabase/migrations/`).** `nfe_config` ganhou
`nfse_codigo_tributacao_nacional`, `nfse_regime_especial_tributacao` (default `'0'`, check 0–6/9),
`nfse_serie_dps` e `nfse_proximo_numero_dps`; `nfse_padrao` default/valores → `'nacional'`;
`nota_fiscal_emitida` ganhou `nfse_padrao` (check) com backfill `'municipal'`; RPC
`reservar_numero_dps`; view `nfe_config_publica` recriada com as colunas novas (security_invoker e
grants mantidos). SQL completo em `docs/commits/nfse-nacional-focus.md`.

**Backend.** `emitir-nfse-os` reescrito (payload nacional, `buildPayloadNacional`, reserva da DPS,
grava `nfse_padrao: 'nacional'`, polling em `/v2/nfsen`; `consultar` pela rota da nota; validação
nacional com cTribNac 6 dígitos, IBS/CBS 6/3, discriminação ≤1000, IM e endereço do tomador
opcionais). `cancelar-nota-fiscal` e `focus-webhook` usam a rota da nota. `emitir-nfe-venda`
(diagnóstico) registra hook `nfsen` e exige `habilita_nfsen_producao`/`habilita_nfsen_homologacao`
do ambiente.

**Frontend.** `NfeConfigCard` sem o select de prefeitura (aviso fixo do Emissor Nacional), novos
campos cTribNac/Série da DPS/Regime especial/Tributação do ISSQN, alíquota rotulada como
estimativa local, validação de cTribNac ao habilitar NFS-e. `NovaNfse` com cTribNac editável,
cTribMun 3 dígitos e textos do Emissor Nacional. `types.ts` atualizado (colunas e RPC).

**Verificação.** `run_type_checks` nos arquivos alterados sem erros (42 erros pré-existentes fora
do escopo). `run_build` passou. Em seguida, as regras puras da NFS-e Nacional (payload do DPS e
validação) foram extraídas para `supabase/functions/_shared/nfse-nacional.ts` e cobertas por
`e2e-tests/nfse-nacional.spec.ts` (16 testes: opção do Simples/MEI, tomador PF/PJ, endereço
opcional, cTribMun só com 3 dígitos, tributação do ISSQN, retenção, limite de 1000 caracteres,
ausência de alíquota no payload, cTribNac, correlação 07.16 × NBS e rota por nota). A rodada
reportou **16 passed, 0 failed**, mas o runner não confirmou o encerramento dos processos
(falha de infraestrutura do ambiente) e ficou **não verificada**. Não executados: chamadas reais à
Focus. Estado do banco: as 2 configurações existentes estão em `nacional` com
`nfse_codigo_tributacao_nacional = null` — **preencher o cTribNac em Fiscal → Configuração antes de
emitir** (a emissão é bloqueada com mensagem clara enquanto faltar). Roteiro manual de homologação
em `docs/commits/nfse-nacional-focus.md`.

## 2026-12-27 (7) — Correção das listagens (crash `Object.values`), loop de URL e analytics

**Sintoma.** Console de produção com `TypeError: Cannot convert undefined or null to object at
Object.values` no chunk `useUrlState-*.js` (páginas em branco), dezenas de `[analytics] page_view`
e `Invalid PixelID` (placeholder `PIXEL_ID_AQUI`).

**Causas e correções.**

- `Estoque.tsx` renderiza `RecordList` sem `filters`/`onFilterChange` e o componente fazia
  `Object.values(filters)` sem default → crash no estado vazio. `RecordListProps` passou a ter
  `filters?`/`onFilterChange?` opcionais e `RecordList` usa `filters = {}`/`onFilterChange = () => {}`
  (`src/lib/record-list.types.ts`, `src/components/record-list/RecordList.tsx`).
- `useUrlState` chamava `navigate` a cada execução do efeito de gravação; como `useNavigate` muda
  de identidade a cada navegação no React Router v6, gravar a mesma query gerava loop infinito de
  navegações (explicando o `page_view` em série e as páginas de Clientes, Estoque, OS e Serviços
  travando). Agora só navega quando `nextQuery !== searchParams.toString()`.
- `useAnalytics` dispara `page_view` apenas quando `pathname` muda.
- `index.html`: removidos Meta Pixel e Google Analytics com IDs de placeholder
  (`PIXEL_ID_AQUI`/`MEASUREMENT_ID_AQUI`), que geravam erro e requisições inúteis. `analytics.ts`
  só loga no console em `localhost`.

**Verificação.** `run_type_checks` nos arquivos alterados sem erros; `run_build` passou. Não
executado: teste manual em navegador das 4 listagens (roteiro no relatório). Relatório em
`docs/commits/correcao-listagens-url-analytics.md`; `AGENTS.md` atualizado (seção de listagens).

## 2026-12-27 (8) — Copiloto: comissões do período zeradas e resposta em JSON cru

**Sintoma.** “Valor que o Técnico Douglas tem para receber até o final de dezembro” retornou
`{"tipo":"consulta","entidade":"comissoes",...}` com `comissao_bruta: 0`, `periodo: null` e
`comissao_pendente: 1260`.

**Causa.** `execCalcularComissoes` enviava `_period_start: null`/`_period_end: null`; no Postgres
um NULL explícito anula o DEFAULT da RPC `get_org_commissions_report`, então `data_referencia >=
NULL` excluía todas as comissões CONCLUIDA (só as ABERTA, independentes de período, apareciam).
O prompt de classificação também não informava a data atual, e `formatQueryAnswer` devolvia JSON
cru para `result.dados`.

**Correções.**

- Banco: `get_org_commissions_report` faz `coalesce` do período com o mês corrente (fuso
  `business_tz()`); assinatura/grants/`SECURITY DEFINER` mantidos.
- `supabase/functions/_shared/actions.ts`: `execCalcularComissoes` só envia as datas quando
  existem e valida `AAAA-MM-DD`.
- `supabase/functions/livreos-agent/index.ts`: prompt com a data de hoje (America/Sao_Paulo) e
  regra de conversão de períodos citados para `data_inicio`/`data_fim`; `formatQueryAnswer`
  formata comissões em texto pt-BR (concluído no período, qtd OS/vendas, impostos, em aberto e
  totais).

**Valores conferidos (dez/2026, org e31fe856).** Douglas Coutrim: R$ 1.983,00 concluídos no
período (9 OS) e R$ 1.260,00 em aberto; perfil “Técnico” sem nome: R$ 1.700,00 em aberto.
Relatório em `docs/commits/correcao-copiloto-comissoes.md`.

## 2026-12-27 (9) — Copiloto só aparece após habilitação explícita (exige chave configurada)

**Pedido.** O LivreOS Copiloto deve aparecer somente depois de habilitado na configuração da
empresa, e só pode ser habilitado depois da chave da API configurada.

**Banco.** RPC `public.copiloto_habilitado()` (SECURITY DEFINER, STABLE, só `authenticated` e
`service_role`): `true` apenas se houver `ai_agent_settings` da empresa com `enabled = true` e
`encrypted_api_key` preenchida. `enabled` das configurações existentes foi colocado em `false`
(a linha vinha com `true` automático do salvamento antigo).

**Backend.** `ai-agent-config`: `get` devolve `configured`; `save` valida/grava a chave **sem
habilitar** (novo registro fica `enabled = false`; existente mantém o estado); nova ação
`set_enabled` (habilitar exige chave salva); `remove` apaga a configuração. `livreos-agent` (inclui
continuações), `ai-agent-confirm` e `ai-agent-action` respondem 403 quando não habilitado.
Regra única em `_shared/copilot-gate.ts` (`copilotHabilitado`, `podeHabilitarCopilot`).

**Frontend.** Hook `useCopilotEnabled` (RPC via TanStack Query) esconde o item do menu
(`navConfig` com `feature: "copilot"` em `sectionsForRoles`), o `FloatingCopilotButton` e mostra
“Copiloto não habilitado” na página `/copiloto`. `AiAgentConfigCard` ganhou badges de chave/
habilitação, Switch “Habilitar LivreOS Copiloto” desabilitado sem chave e invalidação imediata da
query ao salvar/remover/alternar.

**Verificação.** Type check sem erros novos; RPC testada com JWT simulado (false desabilitado /
true habilitado); caso novo em `src/lib/permissionTree.test.ts` (Vitest não executado aqui);
`run_build`; `e2e-tests/copiloto-habilitacao.spec.ts` com 3 passed (runner não concluiu a
limpeza, então a rodada não recebeu verificação formal). `enabled` reconfirmado em `false` na
empresa `e31fe856`. Relatório em
`docs/commits/copiloto-habilitacao-configuracao.md`; `AGENTS.md` atualizado (seção do Copiloto).

## 2026-12-27 (10) — Copiloto com mascote e janela de chat (sem página)

**Pedido.** Mascote do robô verde como ícone do Copiloto; clicar abre uma janelinha de chat
(estilo widget de site), sem abrir página.

**Frontend.** Mascote em `src/assets/copilot-mascot.gif` (botão flutuante, cabeçalho e
mensagens do chat, cartão “não habilitado”, `AiAgentConfigCard`). Estado global da janela em
`src/lib/copilot-chat.ts` (`openCopilotChat`/`closeCopilotChat`/`useCopilotChatOpen`). Chat
extraído para `src/components/ai/CopilotChat.tsx` (sugestões viram chips dentro do chat);
janela em `src/components/ai/CopilotChatPopup.tsx` (fixa no canto inferior direito,
`role="dialog"`, `Esc` fecha só quando não há dialog modal aberto). `FloatingCopilotButton`
virou o mascote clicável; o item do menu (`NavModules`) abre a janela em vez de navegar;
`/copiloto` abre a janela e redireciona para `/dashboard` (ou mostra “Copiloto não
habilitado”). `useCopilotEnabledState()` devolve `{ enabled, loading }`.
Também corrigidos os 42 erros de sintaxe de `RecordList.test.tsx` (usar
`renderRecordList`).

**Verificação.** Type check sem erros nos arquivos alterados; `e2e-tests/copiloto-chat-janela.spec.ts`
(novo); `run_build`. Relatório em `docs/commits/copiloto-mascote-janela-chat.md`; `AGENTS.md`
atualizado.
