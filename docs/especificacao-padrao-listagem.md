# Especificação — Padrão Global de Telas de Listagem (Registros)

**Status:** Etapa de auditoria e especificação apenas.  
**Próxima ação:** aguardar aprovação para iniciar a implementação da tela-piloto.  
**Idioma da UI:** pt-BR.

---

## 1. Diagnóstico das diferenças entre as telas

Foram analisadas: `Clientes.tsx`, `Servicos.tsx`, `Equipe.tsx`, `Cobrancas.tsx`, `Notificacoes.tsx`, `Auditoria.tsx`, `Fornecedores.tsx` (via `ParceirosPage`), além dos componentes compartilhados `DataTableShell.tsx`, `DataTableStates.tsx`, `RecordPagination.tsx`, `PremiumTable.tsx`, `EmptyState.tsx`, `usePagination.ts`, `pagination.ts`, `useConfirm.tsx` e os tipos em `src/integrations/supabase/types.ts`.

### 1.1 Componentes de infraestrutura existentes

| Componente | Responsabilidade | Uso |
|---|---|---|
| `DataTableShell` | Wrapper visual (`section` com borda/sombra) | Apenas `PremiumTable` |
| `DataTableToolbar` | Barra de título/contagem/ações | Não usado em nenhuma listagem |
| `DataTableSkeleton` | Loading em grade | Apenas `PremiumTable` |
| `DataTableEmpty` | Vazio com ícone/ação | Apenas `PremiumTable` |
| `DataTableError` | Erro com retry | Não usado em nenhuma listagem |
| `PremiumTable` | Tabela + paginação local (client-side) | `Clientes` |
| `RecordPagination` | Controles de paginação (server-side props) | `Servicos`, `Equipe`, `Cobrancas`, `Notificacoes`, `Auditoria` |
| `EmptyState` (os) | Vazio com ícone/título/descrição/ação | `Servicos` |
| `usePagination` | Fatia array em memória (client-side) | `Servicos`, `Equipe`, `Cobrancas`, `Notificacoes` |
| `paginationRange` | Cálculo de range (offset/end/first/last) | `usePagination`, `RecordPagination` |

### 1.2 Diferenças observadas entre telas

| Dimensão | Clientes | Servicos | Equipe | Cobrancas | Notificacoes | Auditoria |
|---|---|---|---|---|---|---|
| **Fonte de dados** | Supabase direto (`.from('clientes')`) | Supabase direto | Supabase direto (3 tabelas) | Edge Function `asaas` | Hook `useNotifications` | Supabase direto (`audit_trail`) |
| **Filtro de busca** | Input local, filtro em memória (`useMemo`) | Input local, filtro em memória | Input local, filtro em memória | Input local, filtro em memória | Tabs + filtro "não lidas" | Input + 5 selects (data, ação, tabela, usuário, busca) |
| **Filtros estruturados** | Não | Não | Não | Não | Tab + unread | Data de/até, ação, tabela, usuário, busca |
| **Paginação** | Client-side via `PremiumTable` (não expõe `RecordPagination`) | `usePagination` + `RecordPagination` | `usePagination` + `RecordPagination` | `usePagination` + `RecordPagination` | `usePagination` + `RecordPagination` | Manual (`pagina`, `porPagina`, `count: 'exact'`, `.range()`) |
| **Ordenação** | `.order('nome')` fixo na query | `.order('descricao')` fixo | Sem ordenação explícita | Sem ordenação explícita | Sem ordenação explícita | `.order('created_at', { ascending: false })` fixo |
| **Loading** | `useState(true)` + `setLoading(false)` no `finally` | Mesmo padrão | Mesmo padrão | `setLoading(true/false)` | Hook retorna `loading` | `setCarregando(true/false)` |
| **Empty state** | `PremiumTable` (`emptyMessage`, `emptyIcon`, `emptyAction`) | `EmptyState` (componente próprio) | Texto simples "Nenhum membro encontrado" | Card customizado com ícone Receipt | Card customizado com ícone Inbox | Texto simples centralizado |
| **Erro** | `toast.error('Erro ao carregar clientes')` genérico | `toast.error('Erro ao carregar serviços')` | `toast.error('Erro ao carregar equipe')` | `console.error` silencioso + nenhum toast | Nenhum tratamento de erro visível | `toast.error(getErrorMessage(e))` |
| **Sem permissão** | Não tratado | Não tratado | Não tratado | Não tratado | Não tratado | Não tratado |
| **Preservação de filtros** | Estado local apenas (perde ao navegar para fora) | Estado local apenas | Estado local apenas | Estado local apenas | Estado local apenas | Estado local apenas |
| **URL state** | Não usa URL | Não usa URL | Não usa URL | Não usa URL | Não usa URL | Não usa URL |
| **Seleção em massa** | Não existe | Não existe | Não existe | Não existe | Não existe | Não existe |
| **Ações por linha** | Editar / Excluir (ícones) | Editar / Excluir (ícones) | Permissões / Editar / Excluir | Ver detalhes (olho) | Remover (lixeira) + navegar | Desfazer (RotateCcw) + abrir detalhe |
| **Modal de confirmação** | `useConfirm` (AlertDialog) | `useConfirm` (AlertDialog) | `useConfirm` (AlertDialog) | Não usa confirmação | Não usa confirmação | Dialog próprio (não usa `useConfirm`) |
| **Toast** | `sonner` (`toast.error/success`) | `sonner` | `sonner` | `sonner` | Nenhum | `sonner` + `getErrorMessage` |
| **Layout wrapper** | `MainLayout` + `PainelOrdenavel` | `MainLayout` + `PainelOrdenavel` | `MainLayout` | `MainLayout` + `PainelOrdenavel` | `MainLayout` | `MainLayout` + `PainelOrdenavel` |
| **Cabeçalho** | `PageHeader` | `PageHeader` | `PageHeader` | `PageHeader` | `PageHeader` | `PageHeader` |
| **CSV/Export** | `CsvImportExport` (import+export) | `CsvImportExport` (import+export) | Não | Não | Não | CSV + PDF próprios |
| **KPIs acima da lista** | Sim (`KpiCard`) | Não | Não | Sim (`Card` custom) | Não | Não |
| **Testes** | Não | Não | Não | Não | Não | Não |

### 1.3 Problemas identificados

1. **Não há contrato único.** Cada tela reinventa loading, vazio, erro, paginação e busca.
2. **Estado visual e consulta de dados estão misturados.** Não há separação entre "estou carregando", "não há dados", "erro na consulta" e "sem permissão para ver".
3. **Filtros não sobrevivem à navegação.** Não há persistência em URL nem em estado compartilhado; ao voltar de um cadastro/edição, os filtros são perdidos.
4. **Paginação inconsistente.** Algumas telas paginam no cliente (`usePagination` sobre array completo), outras no servidor (`Auditoria` com `.range()`), outras não paginam de fato (`Clientes` renderiza tudo dentro do `PremiumTable`).
5. **Não há seleção em massa** em nenhuma tela de listagem.
6. **Acessibilidade desigual.** Algumas tabelas usam `<table>` sem `aria-label`, outras usam `div` grid sem semântica de tabela; botoes de ação nem sempre têm `aria-label`.
7. **URLs não são compartilháveis.** Filtros, busca, ordenação e página não estão na URL, então não dá para enviar um link de uma listagem filtrada para outro usuário.
8. **Testes existentes cobrem apenas `pagination.ts`** (`src/lib/pagination.test.ts`). Não há testes de componentes de listagem.

---

## 2. Especificação do componente padrão de listagem

O contrato deve separar claramente três camadas:

1. **Estado visual** (loading, vazio, erro, sem permissão, sucesso) — responsabilidade do componente de UI.
2. **Consulta de dados** (busca, filtros, ordenação, paginação) — responsabilidade do hook/serviço de dados.
3. **Regras de negócio** (quem pode ver, o que pode fazer, validações de exclusão) — responsabilidade da página/piloto, nunca do componente padrão.

### 2.1 Princípios

- **Um componente padrão, muitas telas.** O componente padrão é agnóstico de negócio: recebe colunas, dados, handlers de ação e renderiza a estrutura comum.
- **Não quebra o existente.** Telas atuais continuam funcionando. O padrão é adotado incrementalmente, começando por uma tela-piloto.
- **URL como fonte de verdade para filtros.** Busca, filtros, ordenação e página são serializados em query params (com exceção de dados sensíveis).
- **Filtros preservados ao voltar.** Ao retornar de um cadastro/edição/detalhe, a listagem restaura os filtros da URL (ou `sessionStorage` como fallback).
- **Acessibilidade por padrão.** Tabelas semânticas, `aria-label` em botoes de ação, foco visível, navegação por teclado.

### 2.2 Camada de estado visual (contrato)

O componente padrão expõe estes estados mutuamente exclusivos:

| Estado | Condição | Renderização |
|---|---|---|
| `loading` | Consulta em curso | Skeleton ou spinner, sem tabela |
| `empty` | Consulta concluída, 0 registros, sem erro | EmptyState com mensagem e ação opcional |
| `error` | Falha na consulta | DataTableError com botão "Tentar novamente" |
| `noPermission` | Usuário sem permissão de leitura na tela | Alerta de acesso negado, sem tabela |
| `data` | Consulta concluída, > 0 registros | Tabela + paginação + controles de ação |

### 2.3 API do componente padrão (proposta detalhada na seção 5)

O componente padrão (`RecordList` ou similar) recebe:

- `columns`: definição de colunas (chave, rótulo, renderizador, ordenável, largura, alinhamento).
- `items`: dados da página atual.
- `total`: total de registros (para paginação server-side).
- `page`, `pageSize`, `onPageChange`, `onPageSizeChange`: controles de paginação.
- `sort`, `onSortChange`: ordenação.
- `filters`: filtros atuais (tipados).
- `onFilterChange`: atualização de filtros.
- `onSearch`: busca textual.
- `rowActions`: ações por linha (editar, excluir, visualizar, custom).
- `bulkActions`: ações em massa (excluir selecionados, etc.).
- `selectedIds`: IDs selecionados.
- `onSelectionChange`: mudança de seleção.
- `loading`, `error`, `hasPermission`: estados de consulta/permissão.
- `emptyMessage`, `emptyAction`: personalização do vazio.
- `toastOnError`: se deve mostrar toast automático em erro (padrão: sim).

---

## 3. Matriz: reutilizado, refatorado ou criado

| Item | Destino | Justificativa |
|---|---|---|
| `DataTableShell` | **Reutilizado** | Já é o wrapper visual padrão; usado por `PremiumTable`. |
| `DataTableToolbar` | **Reutilizado** | Já existe, não usado; pode ser adotado pelo componente padrão. |
| `DataTableSkeleton` | **Reutilizado** | Loading padronizado; usado por `PremiumTable`. |
| `DataTableEmpty` | **Reutilizado** | Vazio padronizado; usado por `PremiumTable`. |
| `DataTableError` | **Reutilizado** | Erro com retry; existe mas não é usado. |
| `RecordPagination` | **Reutilizado** | Controles de paginação já padronizados; usado por 5 telas. |
| `usePagination` | **Reutilizado (client-side)** | Útil para telas que paginam no cliente; não é alterado. |
| `paginationRange` | **Reutilizado** | Cálculo puro, testado; sem alteração. |
| `EmptyState` (os) | **Reutilizado** | Vazio customizado; pode ser mantido para telas específicas. |
| `useConfirm` | **Reutilizado** | Confirmação de exclusão/ação destrutiva; já usado por 3 telas. |
| `sonner` (`toast`) | **Reutilizado** | Padrão de notificação já estabelecido. |
| `PageHeader` | **Reutilizado** | Cabeçalho de página já padronizado. |
| `MainLayout` + `PainelOrdenavel` | **Reutilizado** | Layout de shell; sem alteração. |
| `PremiumTable` | **Refatorado** | Mistura dados locais com paginação; será adaptado para aceitar dados externos (server-side) ou substituído pelo componente padrão em novas telas. |
| Tabelas customizadas (`Clientes`, `Servicos`, `Equipe`, `Cobrancas`, `Auditoria`, `Notificacoes`) | **Refatorado incrementalmente** | Cada tela será migrada uma por uma, começando pela piloto. Nenhuma regra de negócio muda. |
| Hooks de busca por tela (`fetchClientes`, `fetchServicos`, etc.) | **Refatorado** | Padronizados em um hook genérico de listagem (`useRecordList` ou similar) que encapsula Supabase + filtros + paginação. |
| Filtros em estado local (`useState`) | **Criado** | Hook/Utilitário para sincronizar filtros com URL (query params). |
| Componente padrão de listagem (`RecordList`) | **Criado** | Novo componente que une shell, tabela, estados, paginação e ações. |
| Tipos TypeScript de filtro/coluna/ação | **Criado** | Novos tipos em `src/lib/` ou `src/types/`. |
| Testes do componente padrão | **Criado** | Testes Vitest para loading, vazio, erro, sem permissão, paginação. |

---

## 4. Especificação dos estados da URL

### 4.1 Parâmetros de query

| Parâmetro | Tipo | Descrição | Exemplo |
|---|---|---|---|
| `search` | `string` | Busca textual livre | `?search=joao` |
| `page` | `number` (≥1) | Página atual | `?page=2` |
| `pageSize` | `number` (10\|20\|50) | Registros por página | `?pageSize=20` |
| `sort` | `string` | Campo de ordenação | `?sort=nome` |
| `sortDir` | `"asc"\|"desc"` | Direção da ordenação | `?sortDir=desc` |
| `f_<campo>` | `string\|number\|boolean` | Filtro estruturado por campo | `?f_status=ativo&f_cidade=Sao Paulo` |

### 4.2 Regras de serialização

- **Busca (`search`):** sempre preservada na URL. Ao voltar para a listagem, o input de busca é preenchido com o valor da URL.
- **Filtros (`f_*`):** serializados como `f_<nomeDoCampo>=<valor>`. Valores vazios ou "todos" são omitidos da URL (limpeza automática).
- **Paginação (`page`, `pageSize`):** `page` resetado para 1 sempre que `search`, `sort`, `sortDir` ou qualquer `f_*` mudar. `pageSize` persistido na URL (preferência do usuário).
- **Ordenação (`sort`, `sortDir`):** preservada na URL. Clicar no cabeçalho da coluna alterna `asc` → `desc` → remove ordenação.
- **Valores sensíveis:** nunca serializar CPF, CNPJ, e-mail, telefone, valores financeiros ou IDs de usuário na URL. Esses filtros ficam apenas em `sessionStorage` (ou estado local) e são perdidos ao fechar a aba — comportamento aceitável e seguro.

### 4.3 Estratégia de preservação ao voltar

1. Ao sair da listagem para um cadastro/edição/detalhe, os filtros atuais já estão na URL (exceto sensíveis, que ficam em `sessionStorage` sob chave `<route>|filters`).
2. Ao retornar (`navigate(-1)` ou link de "Voltar"), a página lê os query params e restaura o estado.
3. Filtros sensíveis são restaurados do `sessionStorage` se existirem.
4. Se não houver query params nem `sessionStorage`, a listagem abre no estado inicial (página 1, sem busca, sem filtros).

### 4.4 Plano para não quebrar URLs e testes existentes

- **Nenhuma URL existente é alterada.** As telas atuais continuam sem parâmetros de query. O suporte a URL é opt-in: apenas a tela-piloto (e as migradas posteriormente) usam o novo padrão.
- **Testes existentes (`pagination.test.ts`) continuam válidos.** `paginationRange` e `usePagination` não são alterados.
- **Novos testes** são adicionados para o componente padrão e o hook de URL, sem tocar nos testes atuais.

---

## 5. Proposta de API TypeScript (filtros, colunas, ações, seleção em massa)

```typescript
// src/lib/record-list.types.ts

export type SortDirection = 'asc' | 'desc';

export interface RecordColumn<T> {
  key: string;
  label: string;
  width?: string;
  align?: 'left' | 'center' | 'right';
  sortable?: boolean;
  render: (item: T) => React.ReactNode;
  hideable?: boolean;
  hiddenByDefault?: boolean;
}

export interface RecordFilterDef {
  key: string;
  label: string;
  type: 'text' | 'select' | 'date' | 'boolean' | 'number';
  options?: { value: string; label: string }[];
  // Se true, o valor não é serializado na URL (dado sensível)
  sensitive?: boolean;
}

export interface RecordRowAction<T> {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  variant?: 'default' | 'ghost' | 'outline' | 'destructive';
  disabled?: (item: T) => boolean;
  onClick: (item: T) => void;
  requiresConfirmation?: boolean;
  confirmationTitle?: string;
  confirmationDescription?: (item: T) => string;
}

export interface RecordBulkAction<T> {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  variant?: 'default' | 'destructive';
  disabled?: (selected: T[]) => boolean;
  onClick: (items: T[]) => void;
  requiresConfirmation?: boolean;
}

export interface RecordListProps<T> {
  // Dados
  items: T[];
  total: number;
  loading: boolean;
  error: Error | null;
  hasPermission: boolean;

  // Colunas
  columns: RecordColumn<T>[];

  // Identificador
  getRowId: (item: T) => string;

  // Paginação
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;

  // Ordenação
  sort?: string;
  sortDir?: SortDirection;
  onSortChange: (sort: string, dir: SortDirection) => void;

  // Busca
  search: string;
  onSearchChange: (value: string) => void;

  // Filtros estruturados
  filters: Record<string, string | number | boolean | null>;
  onFilterChange: (filters: Record<string, string | number | boolean | null>) => void;
  filterDefs?: RecordFilterDef[];

  // Ações por linha
  rowActions?: RecordRowAction<T>[];

  // Seleção em massa
  bulkActions?: RecordBulkAction<T>[];
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  selectAllEnabled?: boolean;

  // Estados visuais customizáveis
  emptyMessage?: string;
  emptyAction?: { label: string; onClick: () => void };
  emptyIcon?: React.ReactNode;
  title?: string;
  subtitle?: string;
  toolbarActions?: React.ReactNode;

  // Callbacks
  onErrorRetry?: () => void;
  toastOnError?: boolean;
}
```

### 5.1 Hook de dados proposto (não implementado nesta etapa)

```typescript
// src/hooks/useRecordList.ts (proposta)
export function useRecordList<T>(options: {
  tableName: string;
  organizationId: string;
  defaultFilters?: RecordFilterDef[];
  defaultSort?: string;
  defaultSortDir?: SortDirection;
  defaultPageSize?: number;
  sensitiveFields?: string[]; // não vão para a URL
}) { ... }
```

Este hook encapsularia: chamada ao Supabase com `organization_id`, aplicação de filtros, ordenação, paginação server-side (`.range()`), contagem (`count: 'exact'`), loading, erro e toast automático.

---

## 6. Critérios de acessibilidade

### 6.1 Tabela

- Usar `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>` (semântica nativa) ou garantir `role="table"`, `role="rowgroup"`, `role="row"`, `role="columnheader"`, `role="cell"` quando usar `div`.
- `<th>` com `scope="col"` para cabeçalhos de coluna.
- Cabeçalhos ordenáveis: `aria-sort="none\|ascending\|descending"`, `aria-label="Ordenar por {label}"`, `tabIndex={0}`, `onKeyDown` para Enter/Space.
- Tabela com `aria-label` ou `aria-labelledby` referenciando o título da seção.
- Linhas clicáveis: usar `<button>` dentro da célula de ação, não `onClick` direto no `<tr>` (evita problemas de foco e leitor de tela).

### 6.2 Formulário de filtros

- Cada input/select com `<Label>` associado (`htmlFor` ↔ `id`).
- Campo de busca com `aria-label="Buscar {entidade}"` e `role="searchbox"` quando aplicável.
- Botão "Limpar filtros" visível quando houver filtros ativos.
- Mensagem de contagem de resultados anunciada (`aria-live="polite"`): "X registros encontrados".

### 6.3 Menus e ações

- Menus de ação (dropdown) via `DropdownMenu` do shadcn (já acessível por padrão: teclado, foco, `aria-haspopup`, `aria-expanded`).
- Botões de ação por linha com `aria-label` descritivo: "Editar {nome}", "Excluir {nome}", "Ver detalhes {nome}".
- Ações destrutivas: `variant="destructive"`, confirmação obrigatória via `useConfirm` ou `AlertDialog`.
- Seleção em massa: checkbox no cabeçalho com `aria-label="Selecionar todos"`; checkboxes de linha com `aria-label="Selecionar {nome}"`.
- Contador de selecionados anunciado: "X itens selecionados".

### 6.4 Estados

- Loading: `aria-busy="true"` na tabela/região, `aria-label="Carregando registros"`.
- Vazio: `aria-label="Nenhum registro encontrado"` + descrição.
- Erro: `role="alert"` ou `aria-live="assertive"` para a mensagem de erro; botão "Tentar novamente" com foco automático opcional.
- Sem permissão: `aria-label="Acesso negado"` com mensagem clara do que é necessário.

### 6.5 Paginação

- `RecordPagination` já tem `aria-label` nos botões e `aria-current="page"` na página ativa. Manter e estender para o componente padrão.
- Indicador "Exibindo X–Y de Z registros" com `aria-live="polite"`.

---

## 7. Plano de migração incremental (começando por uma tela-piloto)

### 7.1 Tela-piloto sugerida: `Servicos.tsx`

Motivos:
- É uma tela de cadastro simples (CRUD de serviços).
- Já usa `usePagination` + `RecordPagination` (padrão parcial).
- Tem busca, loading, vazio (`EmptyState`), erro (toast), confirmação (`useConfirm`).
- Não tem KPIs complexos nem exportação, reduzindo escopo da migração.
- Não é a tela mais crítica do negócio, minimizando risco.

### 7.2 Etapas do plano

| Etapa | Ação | Escopo | Critério de conclusão |
|---|---|---|---|
| **0 — Aprovação** | Revisar este documento | — | Stakeholder aprova especificação |
| **1 — Componente padrão** | Criar `RecordList` (ou similar) + tipos + hook de URL | `src/components/record-list/`, `src/lib/record-list.types.ts`, `src/hooks/useUrlState.ts` (ou similar) | Componente renderiza loading, vazio, erro, sem permissão, dados e paginação |
| **2 — Testes do padrão** | Testes Vitest do componente padrão | `src/components/record-list/*.test.ts` | Testes passam: loading, vazio, erro, paginação, seleção |
| **3 — Piloto: Servicos** | Migrar `Servicos.tsx` para o padrão | `src/pages/Servicos.tsx` | Mesma funcionalidade, mesma UI visual (sem alterar regras de negócio), filtros na URL |
| **4 — Validação piloto** | Testes manuais + regressão | Tela de Serviços | Busca, paginação, editar/excluir, voltar preserva filtros, URLs não quebram |
| **5 — Migração das demais** | `Clientes`, `Equipe`, `Cobrancas`, `Notificacoes`, `Auditoria`, `Fornecedores` | Uma tela por PR | Cada tela mantém suas regras de negócio; adota o padrão visual e de URL |
| **6 — Limpeza** | Remover duplicações (ex: `PremiumTable` se não for mais usado) | `src/components/premium/PremiumTable.tsx` | Sem regressão; `PremiumTable` mantido se ainda houver uso |

### 7.3 Regras de ouro da migração

- **Não alterar regras de negócio.** Validações de duplicata, sincronização com Asaas, permissões, exclusão com impacto, etc., permanecem exatamente como estão.
- **Não quebrar URLs existentes.** As rotas (`/servicos`, `/clientes`, etc.) não mudam. Apenas query params são adicionados nas telas migradas.
- **Não quebrar testes existentes.** `pagination.test.ts` e quaisquer outros testes continuam passando.
- **Uma tela por vez.** Não refatorar todas as páginas nesta etapa. Apenas a piloto é implementada agora, após aprovação.

---

## 8. Critérios de aceitação (checklist)

- [ ] O contrato diferencia claramente estado visual (loading/vazio/erro/sem permissão/dados), consulta de dados (hook/Supabase) e regras de negócio (página/piloto).
- [ ] A especificação contempla loading, vazio, erro, ausência de permissão e paginação.
- [ ] Há estratégia para preservar filtros ao voltar para a listagem (URL + `sessionStorage` para dados sensíveis).
- [ ] Há plano para não quebrar URLs e testes existentes (migração incremental, opt-in, sem alterar rotas nem `pagination.test.ts`).
- [ ] Não há alteração de regras de negócio em nenhuma tela.
- [ ] Apenas a tela-piloto será implementada nesta etapa, após aprovação.

---

**Aguardando aprovação para iniciar a implementação da etapa 1 (componente padrão) e etapa 3 (tela-piloto `Servicos`).**