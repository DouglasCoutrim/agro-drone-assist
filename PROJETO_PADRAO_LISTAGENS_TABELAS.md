# Projeto de padronização sistêmica de listagens e tabelas — LivreOS

**Repositório:** `DouglasCoutrim/agro-drone-assist`  
**Branch analisado:** `piloto/cortesia-interna`  
**Stack observada:** React 18, Vite, TypeScript, Tailwind CSS, shadcn/ui, Supabase  
**Status deste documento:** proposta para revisão e aprovação antes da implementação  
**Escopo desta etapa:** diagnóstico e desenho do padrão; nenhuma migração de tela deve ser considerada concluída apenas pela criação deste arquivo.

---

## 1. Objetivo

Criar um padrão único, reutilizável e previsível para todas as telas que exibem registros no LivreOS — tabelas, listas administrativas, grids de registros e listagens financeiras/operacionais.

O objetivo não é apenas deixar o cabeçalho mais colorido. O sistema deve passar a responder da mesma forma às perguntas que o usuário faz em qualquer listagem:

- Onde começa a lista e onde estão os filtros?
- Qual área é o cabeçalho e quais áreas são registros?
- Como sei que a lista está carregando, vazia ou com erro?
- Como pesquiso, filtro, ordeno e navego entre páginas?
- Onde estão as ações de cada registro?
- Como a mesma informação funciona no celular?

A regra principal do projeto é:

> **Uma tela-piloto validará componentes e decisões de design; depois, o mesmo contrato será aplicado ao restante do sistema. Não serão criadas soluções visuais isoladas por página.**

---

## 2. Diagnóstico da situação atual

### 2.1 O problema é sistêmico

A base compartilhada `src/components/ui/table.tsx` é deliberadamente neutra. O cabeçalho atualmente possui apenas borda inferior e texto `text-muted-foreground`; a linha possui borda, hover genérico e estado selecionado baseado em `bg-muted`. Isso permite muita variação local e não produz a diferenciação visual solicitada entre cabeçalho e registros.

A inspeção encontrou **14 arquivos TSX com uso das primitivas `Table`/`TableHeader`/`TableHead`**, além de componentes que renderizam listagens sem usar a primitiva semântica:

- `PremiumTable`, usado em telas como Ordens de Serviço, Vendas, Clientes, Estoque, Financeiro, Orçamentos, Contas e cadastros;
- grid manual da Equipe;
- grid manual do PDV;
- listagens administrativas e fiscais com wrappers próprios;
- tabelas internas de diálogos, relatórios e detalhes.

O número acima é uma contagem estrutural do código, não uma métrica de uso ou importância das telas.

### 2.2 Famílias de implementação encontradas

#### A. Tabelas semânticas diretas

Usam `Table`, `TableHeader`, `TableHead`, `TableBody`, `TableRow` e `TableCell`. Exemplos identificados:

- `src/pages/Auditoria.tsx`;
- `src/components/admin/TenantsTab.tsx`;
- `src/pages/Relatorios.tsx`;
- componentes fiscais, de comissão e de demonstrativos.

Características atuais:

- cabeçalho dependente de classes locais ou do estilo neutro do primitivo;
- espaçamento diferente entre telas;
- estados vazios e loading geralmente implementados no próprio arquivo;
- ações e alinhamento de colunas definidos de modo não uniforme;
- algumas tabelas internas de diálogo são confundidas visualmente com tabelas principais.

#### B. `PremiumTable`

`src/components/premium/PremiumTable.tsx` já oferece uma base mais consistente:

- cabeçalho com `bg-muted/50`;
- wrapper com borda, raio e fundo de card;
- loading com skeleton;
- estado vazio com ícone e ação opcional;
- paginação por `RecordPagination`;
- versão desktop em tabela e versão mobile em linhas expansíveis;
- opções de hover, zebra e clique na linha.

Apesar de ser a melhor base atual, ainda há pontos a resolver:

- o contrato de coluna é pequeno e não contempla ordenação, acessibilidade, visibilidade ou prioridade mobile;
- a cor do cabeçalho continua discreta e não possui token semântico específico;
- o comportamento mobile divide a implementação entre `PremiumTable` e regras antigas do `index.css`;
- a propriedade `striped` é opcional e não há decisão sistêmica sobre zebra;
- não há um shell comum para toolbar, título, contagem, filtros, ações em massa e estados;
- `data: any[]` reduz a segurança de tipos.

#### C. Grids e listas manuais

Foram identificados casos como:

- `src/pages/Equipe.tsx`, que usa `hidden md:grid` para o cabeçalho e outra grid para cada usuário;
- `src/pages/PDV.tsx`, com cabeçalho em grid e estilo próprio;
- outras listas operacionais e administrativas com `div`, `grid-cols-*`, `border-t` e `hover:bg-*`.

Esses casos podem funcionar para layouts específicos, mas hoje não compartilham os mesmos tokens, densidade, estados, semântica ou comportamento mobile das tabelas.

### 2.3 Filtros, busca e paginação

Há padrões parcialmente compartilhados, mas não um contrato único:

- `RecordPagination` já padroniza intervalo de registros, tamanho de página e navegação;
- `usePagination` faz paginação local e reseta a página em mudanças de filtro/tamanho;
- algumas telas usam `RecordPagination`, outras usam controles locais ou paginação embutida;
- buscas possuem alturas, textos, ícones e larguras diferentes;
- filtros são posicionados em toolbars diferentes, algumas com ação primária e outras sem hierarquia clara;
- ordenação não aparece como capacidade comum no componente reutilizável.

### 2.4 Estados de dados

Já existe `EstadoErro`, com mensagem e tentativa novamente, mas o padrão não é universal. Também há:

- skeletons diferentes;
- loaders isolados;
- mensagens de vazio em `div`, `TableCell`, cards ou listas;
- distinção incompleta entre “não há registros cadastrados” e “nenhum resultado para os filtros atuais”;
- casos em que um erro de consulta poderia aparecer como lista vazia se o fluxo não for tratado explicitamente.

### 2.5 Responsividade

`src/index.css` possui duas ideias concorrentes:

1. `.responsive-table` pode ocultar `thead` e empilhar células no mobile, usando `data-label`;
2. `PremiumTable` oculta a tabela desktop e apresenta linhas móveis expansíveis.

A coexistência cria risco de uma tabela receber dois comportamentos, nenhum comportamento ou uma experiência diferente sem decisão consciente. O novo padrão deve escolher um comportamento por tipo de listagem e retirar gradualmente a dependência de regras globais implícitas.

---

## 3. Princípios do novo padrão

1. **Clareza antes de decoração.** A cor do cabeçalho deve separar visualmente a estrutura sem competir com status, alertas e ações.
2. **Consistência por contrato.** Cabeçalho, linha, estados, toolbar e paginação devem ser componentes compartilhados.
3. **Semântica preservada.** Tabelas realmente tabulares continuarão usando `table`, `thead`, `tbody`, `th` e `td`.
4. **Mobile como adaptação planejada.** Não basta esconder o cabeçalho; cada linha deve continuar compreensível sem depender apenas de posição visual.
5. **Estados explícitos.** Loading, erro, vazio sem filtros e vazio com filtros são estados diferentes.
6. **Ações previsíveis.** A ação principal da tela fica na toolbar; ações do registro ficam em uma coluna final ou menu contextual.
7. **Acessibilidade por padrão.** Foco visível, contraste adequado, labels, `aria-sort`, `aria-label`, alvos de toque e navegação por teclado.
8. **Domínio separado de apresentação.** Busca, filtro, paginação e ordenação não devem ser reimplementados com regras visuais em cada página.
9. **Migração incremental e reversível.** Cada etapa deve compilar, ser revisada e manter comportamento de negócio.
10. **Não presumir prioridade por suposição.** A ordem de migração deve considerar risco técnico, reutilização e validação do usuário, não afirmar quais telas são mais usadas sem instrumentação.

---

## 4. Especificação visual proposta

### 4.1 Container da listagem

Toda listagem principal deve possuir um `DataTableShell` com:

- `background: card`;
- `border: border`;
- `border-radius` consistente com os cards do sistema;
- overflow horizontal controlado;
- separação clara entre toolbar, conteúdo e paginação;
- largura total disponível, sem criar rolagem horizontal na página inteira.

A tabela interna não deve adicionar uma segunda borda ou raio conflitante quando já estiver dentro do shell.

### 4.2 Cabeçalho

Proposta inicial, a validar visualmente na tela-piloto:

- fundo semântico próprio, preferencialmente `bg-muted` ou um token equivalente com contraste suficiente;
- borda inferior mais forte que a borda das linhas, por exemplo `border-b-2 border-border`;
- texto `text-foreground` ou equivalente de contraste AA, em vez de depender somente de `text-muted-foreground`;
- tipografia de 11–12 px, `font-semibold`, com `tracking-wide` e capitalização discreta — sem transformar todos os rótulos em texto agressivamente maiúsculo;
- altura e padding uniformes, por exemplo 44–48 px no desktop;
- cabeçalho sticky somente quando houver decisão específica de viewport/scroll, para não criar sobreposição inesperada;
- estados de ordenação com ícone e `aria-sort`;
- coluna de ações com largura fixa e rótulo acessível, mesmo que visualmente o texto seja ocultado.

A cor deve diferenciar cabeçalho e registro, mas não usar o verde de sucesso como fundo padrão. Status de negócio, como “Pago”, “Em reparo” ou “Bloqueado”, devem continuar reservados aos badges.

### 4.3 Linhas e células

- altura mínima confortável e densidade padrão única;
- borda inferior sutil entre registros;
- hover com contraste moderado, sem apagar badges ou estados;
- zebra desativada por padrão para evitar ruído; habilitação apenas quando uma listagem muito densa demonstrar benefício;
- estado selecionado com fundo semântico diferente do hover e indicador de foco;
- primeira coluna normalmente com destaque de identificação (`font-medium`), sem aplicar negrito a todas as células;
- valores monetários alinhados à direita e com numerais tabulares;
- datas, códigos e identificadores com tratamento consistente;
- truncamento acompanhado de `title` ou mecanismo acessível quando houver perda de conteúdo;
- ações alinhadas à direita, sem ícones sem tooltip/label.

### 4.4 Status e badges

O `Badge` deve representar estado de negócio, não estrutura da tabela. O projeto não propõe substituir todos os badges por cor de linha.

Deve haver uma convenção de semântica:

- neutro/informativo;
- sucesso;
- atenção;
- perigo/destrutivo;
- indisponível/cancelado.

Cada cor deve manter texto legível em tema claro e escuro. Emojis em filtros ou status devem ser evitados como único significado visual.

---

## 5. Toolbar de listagem

Toda listagem principal deve seguir esta hierarquia:

1. título e descrição/contagem opcional;
2. ação primária, quando existir, como “Novo cliente” ou “Nova OS”;
3. busca;
4. filtros principais;
5. filtros secundários e ações auxiliares, em menu quando houver excesso;
6. limpar filtros, quando houver filtros ativos.

### Regras

- busca deve ter label acessível, placeholder específico e ícone apenas como apoio;
- alteração de busca/filtro deve resetar a página para 1;
- filtros ativos devem ser identificáveis sem depender apenas de cor;
- o estado filtrado deve informar quando nenhum registro corresponde aos critérios;
- “Atualizar”/recarregar deve ser ação secundária e manter feedback de loading;
- a toolbar deve quebrar em linhas no mobile sem perder a ação primária;
- não misturar campos de formulário de criação com filtros da listagem.

Componente previsto: `DataTableToolbar`.

---

## 6. Ordenação, seleção e ações

### Ordenação

Quando a tela oferecer ordenação:

- coluna ordenável deve ter botão ou alvo de teclado claro;
- usar `aria-sort="ascending"`, `descending` ou `none`;
- indicar visualmente a direção;
- preservar ordenação ao trocar página, salvo decisão de produto;
- diferenciar ordenação local de ordenação no servidor.

Não adicionar ordenação fictícia a telas cuja consulta não a suporte corretamente.

### Seleção

A seleção de linha só deve existir quando houver ação em massa ou fluxo de comparação. Quando existir:

- checkbox no cabeçalho com estado parcial;
- `aria-label` específico por registro;
- barra de ações em massa após a primeira seleção;
- confirmação para operações destrutivas;
- seleção não pode desaparecer silenciosamente ao trocar página sem uma regra definida.

### Ações por registro

- até duas ações de alta frequência podem aparecer diretamente;
- ações adicionais ficam em `DropdownMenu`/menu contextual;
- ação destrutiva deve ter separação visual e confirmação conforme o risco;
- clique na linha não deve conflitar com botões internos;
- em mobile, as ações devem existir dentro do detalhe expandido ou de um menu claramente acessível.

---

## 7. Estados padronizados

### Loading

Criar `DataTableSkeleton` com:

- mesma quantidade aproximada de colunas/linhas da tabela;
- animação reduzida quando `prefers-reduced-motion` estiver ativo;
- `role="status"` e texto/label acessível;
- preservação da altura aproximada para evitar deslocamento da página.

### Vazio sem filtros

Mensagem orientada à ação, por exemplo:

> “Nenhum cliente cadastrado ainda.”

Quando apropriado, incluir botão “Novo cliente”.

### Vazio com filtros

Mensagem diferente:

> “Nenhum resultado encontrado para os filtros atuais.”

Incluir “Limpar filtros” quando houver uma ação simples para recuperar resultados.

### Erro

Usar `EstadoErro` ou sua evolução compartilhada:

- mensagem amigável;
- não expor detalhes técnicos no texto principal;
- botão “Tentar novamente”;
- preservação do contexto de filtros quando uma nova tentativa ocorrer;
- log técnico separado conforme a infraestrutura existente.

### Sucesso parcial ou aviso

Quando dados auxiliares falharem, não apresentar toda a tabela como erro se os registros principais puderem ser exibidos. A tela deve indicar claramente qual parte está indisponível.

---

## 8. Paginação padronizada

A base será `RecordPagination`, com evolução visual e acessível, sem duplicar regras de cálculo.

Contrato mínimo:

- total de registros;
- página atual;
- tamanho da página;
- ações primeira/anterior/próxima/última;
- seletor de tamanho;
- intervalo exibido;
- disabled correto quando não houver página anterior/próxima;
- estado de uma única página sem controles desnecessários, se aprovado no piloto.

Decisões a validar:

- valores permitidos: manter `10, 20, 50` ou incluir 100;
- mensagem para total zero;
- paginação local versus servidor;
- preservação de página ao atualizar dados;
- eventual modo de cursor para consultas muito grandes — fora da primeira fase.

O `usePagination` continuará responsável apenas pela paginação local. A camada de UI não deve assumir que toda tela carrega todos os registros.

---

## 9. Responsividade mobile

### Decisão proposta

Adotar um único padrão oficial para listagens principais: no desktop, tabela semântica; no mobile, linhas/cartões compactos com resumo das duas colunas mais importantes e detalhes expansíveis, inspirado no `PremiumTable`.

O modo de tabela empilhada por CSS em `.responsive-table` deverá ser considerado legado durante a migração. Não remover imediatamente: primeiro catalogar dependências, migrar telas e só então desativar a regra por etapas.

### Regras mobile

- pelo menos 44 px de área de toque;
- resumo deve mostrar identificador principal e status/valor mais relevante;
- detalhes devem exibir labels explícitos;
- ações não podem ficar escondidas somente por hover;
- filtros devem ocupar largura disponível e poder rolar horizontalmente apenas quando necessário;
- não usar rolagem horizontal como solução padrão para tabelas com muitas colunas;
- preservar ordem lógica e leitura por leitor de tela.

Exceções possíveis: tabelas fiscais, comparativas ou de auditoria com grande densidade de colunas podem manter rolagem horizontal controlada, desde que tenham cabeçalho identificável e sejam aprovadas no teste mobile.

---

## 10. Arquitetura de componentes proposta

A arquitetura deve evoluir a partir dos componentes existentes, evitando criar uma segunda biblioteca paralela.

### Componentes

- `src/components/data-table/DataTableShell.tsx`  
  Container da listagem, composição de toolbar, conteúdo e paginação.
- `src/components/data-table/DataTableToolbar.tsx`  
  Busca, filtros, ação primária, limpar filtros e ações auxiliares.
- `src/components/data-table/DataTableHeader.tsx`  
  Cabeçalho com colunas, alinhamento, ordenação e acessibilidade.
- `src/components/data-table/DataTableEmpty.tsx`  
  Vazio sem filtros e vazio filtrado.
- `src/components/data-table/DataTableSkeleton.tsx`  
  Loading reutilizável e acessível.
- `src/components/data-table/DataTablePagination.tsx`  
  Evolução ou wrapper de `RecordPagination`, preservando compatibilidade.
- `src/components/data-table/DataTableColumnVisibility.tsx`  
  Fase posterior, somente para tabelas com muitas colunas.
- `src/components/data-table/types.ts`  
  Tipos genéricos de coluna, ordenação, seleção e prioridade mobile.

### Relação com componentes existentes

- `Table`, `TableHeader`, `TableHead`, `TableBody`, `TableRow` e `TableCell` continuam sendo os primitivos semânticos;
- `PremiumTable` deve ser refatorado ou adaptado para usar os componentes de `data-table`, em vez de criar um padrão concorrente;
- `RecordPagination` deve permanecer compatível durante a migração;
- `EstadoErro` deve ser incorporado ao contrato de estados;
- `Badge`, `Button`, `DropdownMenu`, `Skeleton` e `Select` continuam sendo os blocos visuais oficiais.

### Tipos sugeridos

```ts
type DataTableColumn<T> = {
  key: string;
  label: string;
  align?: "left" | "center" | "right";
  width?: string;
  sortable?: boolean;
  hideOnMobile?: boolean;
  mobilePriority?: "primary" | "secondary" | "detail";
  render: (row: T) => React.ReactNode;
};
```

A implementação final deve evitar `any[]` onde for possível e permitir que páginas mantenham seus tipos Supabase.

---

## 11. Padrões que devem ser evitados

- alterar somente a cor de uma tabela e declarar a tela como padronizada;
- adicionar classes diferentes em cada página para o mesmo cabeçalho;
- usar `bg-primary`/verde forte no cabeçalho inteiro sem validar contraste e hierarquia;
- usar cor como único indicador de status;
- esconder `thead` no mobile sem fornecer labels ou resumo;
- duplicar paginação, skeleton e estado vazio em cada tela;
- transformar qualquer grid em `<table>` sem avaliar sua semântica;
- alterar consultas Supabase junto com refatoração visual sem necessidade;
- introduzir ordenação visual sem alterar a fonte dos dados corretamente;
- migrar todas as páginas em um commit grande e difícil de revisar.

---

## 12. Plano de migração por fases

### Fase 0 — Aprovação e baseline

- revisar este documento;
- escolher a tela-piloto;
- registrar screenshot/estado atual em desktop e mobile;
- executar `npm run lint`, `npm run build` e testes disponíveis;
- confirmar que o patch não altera regras de negócio.

### Fase 1 — Fundação compartilhada

- definir tokens/classes do cabeçalho e linha no componente base;
- criar tipos de colunas;
- criar `DataTableShell`, toolbar, estados e skeleton;
- evoluir `RecordPagination` sem quebrar consumidores;
- estabelecer regras de foco e contraste;
- adicionar testes de renderização/estados dos componentes.

### Fase 2 — Tela-piloto

A sugestão é começar por **Ordens de Serviço**, pois é a tela representada pelo problema relatado e já utiliza `PremiumTable`. A migração deve incluir somente a listagem principal, não reescrever os diálogos e regras de negócio da OS.

Critérios da fase:

- cabeçalho visualmente diferenciado;
- toolbar consistente;
- loading, vazio, erro e paginação uniformes;
- ações previsíveis;
- mobile validado;
- comparação antes/depois;
- revisão do usuário antes de expandir.

### Fase 3 — Grupo operacional

Migrar, após aprovação da piloto:

- Clientes;
- Estoque;
- Serviços;
- Orçamentos;
- Vendas;
- PDV, quando a estrutura de grid permitir sem prejudicar o fluxo de lançamento.

A ordem interna deve ser definida pela dependência técnica e pelo risco de cada tela, não por uma afirmação não instrumentada de frequência de uso.

### Fase 4 — Grupo financeiro e administrativo

- Cobrancas;
- ContasPagar;
- Financeiro;
- Recebimentos;
- Equipe;
- Tenants;
- Auditoria.

Nesta fase devem ser tratados filtros complexos, permissões, ações destrutivas e tabelas densas.

### Fase 5 — Relatórios, fiscal e componentes internos

- Relatórios;
- Notas Fiscais;
- tabelas fiscais internas;
- demonstrativos;
- comissões;
- tabelas de detalhes em diálogos.

Nem toda tabela interna precisa do mesmo shell de uma listagem principal. O contrato visual de cabeçalho, célula, estados e responsividade deve ser compartilhado, mas a toolbar e paginação podem ser omitidas quando não fizerem sentido.

### Fase 6 — Retirada de legado

- localizar dependências restantes de `.responsive-table` e grids manuais;
- migrar exceções justificadas;
- remover regras CSS não utilizadas;
- documentar exceções permanentes;
- atualizar guia de desenvolvimento para impedir regressão.

---

## 13. Estratégia de commits e revisão

Cada fase deve ser separada em commits pequenos e verificáveis, por exemplo:

1. `feat(ui): criar contrato base de data tables`;
2. `feat(ui): padronizar cabeçalho e estados da tabela`;
3. `refactor(os): migrar listagem de ordens para data table`;
4. `test(ui): cobrir estados e responsividade da listagem`;
5. `docs(ui): registrar padrão de listagens`.

Cada relatório de commit deve informar:

- arquivos alterados;
- comportamento incluído;
- comportamento deliberadamente não alterado;
- validações executadas e resultado;
- screenshots ou observações desktop/mobile;
- riscos conhecidos e próximo passo.

Não fazer commit, push ou alteração de produção como parte deste documento sem autorização correspondente.

---

## 14. Critérios de aceite

### Visuais

- cabeçalho distingue-se claramente das linhas sem usar cor de status;
- contraste de texto e fundo é legível em tema claro e escuro;
- alinhamento, padding e altura são consistentes;
- hover, foco e seleção não se confundem;
- ações ficam visualmente agrupadas e não deslocam colunas.

### Funcionais

- busca e filtros resetam a página quando necessário;
- vazio inicial e vazio filtrado têm mensagens distintas;
- erro possui tentativa novamente;
- loading não exibe uma tabela vazia enganosa;
- paginação informa intervalo e impede navegação inválida;
- ações preservam permissões e confirmações existentes;
- nenhuma consulta ou regra de negócio é modificada sem necessidade documentada.

### Responsividade e acessibilidade

- tela utilizável em viewport móvel sem depender de hover;
- linhas móveis apresentam identificador, contexto e ações;
- navegação por teclado possui foco visível;
- cabeçalhos e controles têm labels acessíveis;
- ordenação, seleção e expansão informam estado ao leitor de tela;
- respeita `prefers-reduced-motion`.

### Qualidade técnica

- TypeScript sem novos erros;
- lint e build aprovados;
- testes existentes aprovados;
- não há duplicação evitável do padrão em novos arquivos;
- componentes genéricos não dependem de regras específicas de OS, vendas ou drones.

---

## 15. Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Alterar o componente base quebrar telas legadas | introduzir tokens e classes compatíveis; migrar em pequenos passos; validar build e screenshots |
| Duas estratégias mobile entrarem em conflito | escolher um padrão oficial e mapear dependências antes de remover CSS legado |
| Refatoração visual afetar ações de negócio | separar commits de UI e lógica; não alterar handlers/consultas sem necessidade |
| Cabeçalho com contraste insuficiente em tema escuro | validar tokens nos dois temas e aplicar teste de contraste |
| Tabelas muito densas ficarem ilegíveis | prever densidade, prioridades mobile e exceções documentadas |
| Aumento de complexidade do componente genérico | manter primeira fase enxuta; adiar column visibility e cursor pagination |
| Migração perder comportamentos específicos | checklist por tela e relatório de regressão funcional |
| Falsa sensação de padronização por migrar só `PremiumTable` | incluir grids manuais e tabelas diretas no inventário de conclusão |

---

## 16. Fora do escopo inicial

- reformulação completa do design system;
- alteração de regras de preço, permissões, Supabase ou modelo de dados;
- criação de novos módulos de negócio;
- medição de uso real sem instrumentação;
- paginação por cursor ou otimização de consultas de grande volume;
- edição inline universal;
- exportação, impressão ou filtros salvos como parte obrigatória da primeira versão;
- reescrita integral de todas as páginas em um único ciclo;
- alteração da identidade visual da landing page ou do login.

Esses assuntos podem ser projetos posteriores, mas não devem ser misturados com a primeira padronização visual.

---

## 17. Decisões que precisam de aprovação antes da implementação

1. Aprovar o cabeçalho com fundo semântico distinto (`bg-muted`/token equivalente), texto mais contrastante e borda inferior reforçada.
2. Aprovar `PremiumTable` como ponto de partida técnico, convergindo para uma arquitetura `DataTable` compartilhada.
3. Aprovar o padrão mobile de linhas expansíveis para listagens principais.
4. Aprovar Ordens de Serviço como tela-piloto.
5. Aprovar a migração por fases, sem alterar todas as telas em um único commit.
6. Aprovar a regra de que novas listagens devem usar os componentes compartilhados, salvo exceção documentada.

Após a aprovação, a próxima entrega deve ser somente a Fase 1 + uma proposta visual implementada na tela-piloto, seguida de revisão antes da expansão sistêmica.

---

## 18. Conclusão

O LivreOS não precisa de uma correção isolada em cada cabeçalho. Ele precisa de um contrato comum para listar dados. A base existente reduz o custo desse trabalho, especialmente por já existir `PremiumTable`, `RecordPagination`, `usePagination`, `EstadoErro` e os primitivos shadcn/ui. O principal trabalho será consolidar esses recursos, eliminar variações locais e migrar gradualmente as telas que ainda usam tabelas diretas ou grids manuais.

A proposta preserva a identidade atual do sistema, melhora a leitura e torna o padrão aplicável a diferentes nichos — não apenas assistência técnica ou drones — por manter a camada de listagem independente do domínio.
