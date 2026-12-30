/**
 * Resolução de entidade sem UUID (Lote 1 do Copiloto operador).
 *
 * O usuário fala "a Maria do telefone final 4321", "OS 123", "o filtro de
 * óleo", "a conta da Copel". O servidor resolve nome/número/código/telefone/
 * documento para o registro DENTRO da organização, antes da prévia:
 * - um candidato (ou um exato entre parciais): resolve;
 * - vários: devolve candidatos para desambiguação em botões, nunca chute;
 * - nenhum: diz que não achou, sem inventar registro.
 */

export type EntityKind =
  | 'cliente'
  | 'tecnico'
  | 'fornecedor'
  | 'ordem_servico'
  | 'conta_receber'
  | 'conta_pagar'
  | 'item_estoque'
  | 'servico'
  | 'financeiro'
  | 'venda'
  | 'orcamento'
  | 'pedido_compra';

export interface EntityCandidate {
  id: string;
  label: string;
  detail: string;
}

export type ResolveResult =
  | { status: 'resolved'; id: string; label: string }
  | { status: 'ambiguous'; candidates: EntityCandidate[] }
  | { status: 'not_found' };

interface EntitySpec {
  table: string;
  select: string;
  /** Colunas de texto buscáveis por trecho (ilike). */
  searchColumns: string[];
  /** Colunas comparadas só por dígitos (telefone/documento). */
  digitColumns?: string[];
  label: (row: Record<string, unknown>) => string;
  detail: (row: Record<string, unknown>) => string;
  /** Valores de correspondência exata (número, código, documento, telefone). */
  exactValues: (row: Record<string, unknown>) => string[];
  /** Rótulo em português para mensagens. */
  nome: string;
}

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const digits = (v: unknown) => txt(v).replace(/\D/g, '');
const money = (v: unknown) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v) || 0);
const dateBr = (v: unknown) => {
  const iso = txt(v).slice(0, 10);
  const [a, m, d] = iso.split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
};

export const ENTITY_SPECS: Record<EntityKind, EntitySpec> = {
  cliente: {
    table: 'clientes',
    select: 'id, nome, telefone, email, cpf_cnpj, cidade, estado',
    searchColumns: ['nome', 'email', 'telefone', 'cpf_cnpj'],
    digitColumns: ['telefone', 'cpf_cnpj'],
    nome: 'cliente',
    label: (r) => txt(r.nome) || 'Cliente sem nome',
    detail: (r) => [txt(r.telefone), txt(r.cpf_cnpj), [txt(r.cidade), txt(r.estado)].filter(Boolean).join('/')].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.nome), digits(r.telefone), digits(r.cpf_cnpj)],
  },
  tecnico: {
    table: 'profiles',
    select: 'id, nome, email, telefone',
    searchColumns: ['nome', 'email'],
    nome: 'técnico',
    label: (r) => txt(r.nome) || txt(r.email) || 'Usuário sem nome',
    detail: (r) => [txt(r.email), txt(r.telefone)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.nome), txt(r.email)],
  },
  fornecedor: {
    table: 'fornecedores',
    select: 'id, nome, nome_fantasia, cpf_cnpj, telefone, cidade, estado',
    searchColumns: ['nome', 'nome_fantasia', 'cpf_cnpj', 'telefone'],
    digitColumns: ['telefone', 'cpf_cnpj'],
    nome: 'fornecedor',
    label: (r) => txt(r.nome_fantasia) || txt(r.nome) || 'Fornecedor sem nome',
    detail: (r) => [txt(r.nome), txt(r.cpf_cnpj), txt(r.telefone)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.nome), txt(r.nome_fantasia), digits(r.cpf_cnpj), digits(r.telefone)],
  },
  ordem_servico: {
    table: 'ordens_servico',
    select: 'id, numero, status, valor_final, modelo_equipamento, descricao_problema, cliente_id',
    searchColumns: ['numero', 'modelo_equipamento', 'descricao_problema', 'numero_serie'],
    nome: 'ordem de serviço',
    label: (r) => `OS ${txt(r.numero)}`,
    detail: (r) => [txt(r.modelo_equipamento), txt(r.status).replace(/_/g, ' '), r.valor_final != null ? money(r.valor_final) : ''].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.numero), digits(r.numero)],
  },
  conta_receber: {
    table: 'contas_receber',
    select: 'id, descricao, valor, saldo, vencimento, status, ordem_servico_id',
    searchColumns: ['descricao', 'equipamento'],
    nome: 'conta a receber',
    label: (r) => txt(r.descricao) || 'Conta a receber',
    detail: (r) => [`Saldo ${money(r.saldo ?? r.valor)}`, dateBr(r.vencimento) ? `vence ${dateBr(r.vencimento)}` : '', txt(r.status)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.descricao)],
  },
  conta_pagar: {
    table: 'contas_pagar',
    select: 'id, descricao, categoria, valor, saldo, data_vencimento, status',
    searchColumns: ['descricao', 'categoria'],
    nome: 'conta a pagar',
    label: (r) => txt(r.descricao) || 'Conta a pagar',
    detail: (r) => [txt(r.categoria), `Saldo ${money(r.saldo ?? r.valor)}`, dateBr(r.data_vencimento) ? `vence ${dateBr(r.data_vencimento)}` : '', txt(r.status)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.descricao)],
  },
  item_estoque: {
    table: 'itens_estoque',
    select: 'id, codigo, descricao, categoria, quantidade, preco_venda',
    searchColumns: ['descricao', 'codigo', 'categoria'],
    nome: 'produto',
    label: (r) => txt(r.descricao) || 'Produto sem descrição',
    detail: (r) => [r.codigo ? `código ${txt(r.codigo)}` : '', `estoque ${txt(r.quantidade)}`, money(r.preco_venda)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.codigo), txt(r.descricao)],
  },
  servico: {
    table: 'servicos',
    select: 'id, descricao, preco',
    searchColumns: ['descricao'],
    nome: 'serviço',
    label: (r) => txt(r.descricao) || 'Serviço sem descrição',
    detail: (r) => money(r.preco),
    exactValues: (r) => [txt(r.descricao)],
  },
  financeiro: {
    table: 'financeiro',
    select: 'id, descricao, categoria, valor, tipo, data_transacao',
    searchColumns: ['descricao', 'categoria'],
    nome: 'lançamento financeiro',
    label: (r) => txt(r.descricao) || 'Lançamento financeiro',
    detail: (r) => [txt(r.tipo), money(r.valor), dateBr(r.data_transacao)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.descricao)],
  },
  venda: {
    table: 'vendas',
    select: 'id, numero, cliente_nome, valor_total, status_pagamento, data_venda',
    searchColumns: ['numero', 'cliente_nome'],
    nome: 'venda',
    label: (r) => `Venda ${txt(r.numero)}`,
    detail: (r) => [txt(r.cliente_nome), money(r.valor_total), txt(r.status_pagamento).replace(/_/g, ' '), dateBr(r.data_venda)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.numero), digits(r.numero)],
  },
  orcamento: {
    table: 'orcamentos',
    select: 'id, equipamento, descricao, valor, status',
    searchColumns: ['equipamento', 'descricao'],
    nome: 'orçamento',
    label: (r) => txt(r.equipamento) || txt(r.descricao) || 'Orçamento',
    detail: (r) => [money(r.valor), txt(r.status)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.equipamento), txt(r.descricao)],
  },
  pedido_compra: {
    table: 'pedidos_compra',
    select: 'id, numero, titulo, setor',
    searchColumns: ['titulo', 'numero'],
    nome: 'pedido de compra',
    label: (r) => txt(r.titulo) || `Pedido ${txt(r.numero)}`,
    detail: (r) => [r.numero ? `número ${txt(r.numero)}` : '', txt(r.setor)].filter(Boolean).join(' · '),
    exactValues: (r) => [txt(r.numero), digits(r.numero), txt(r.titulo)],
  },
};

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Termo seguro para ilike/or do PostgREST (sem curingas nem sintaxe). */
function safeTerm(ref: string): string {
  return ref.replace(/[%_,()\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): boolean {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/**
 * Resolve uma referência falada para o registro da organização.
 * Busca ampla limitada e pontuação em memória: exato vence parcial,
 * documento/telefone compara só dígitos, número de OS/venda compara
 * com e sem prefixo. Empate no topo vira desambiguação.
 */
export async function resolveEntity(
  admin: any,
  orgId: string,
  kind: EntityKind,
  ref: string,
): Promise<ResolveResult> {
  const spec = ENTITY_SPECS[kind];
  const termo = safeTerm(ref);
  if (!termo) return { status: 'not_found' };

  // UUID colado pelo usuário/sistema: valida dentro da organização.
  if (isUuid(termo)) {
    const { data } = await admin
      .from(spec.table)
      .select(spec.select)
      .eq('organization_id', orgId)
      .eq('id', termo)
      .maybeSingle();
    if (!data) return { status: 'not_found' };
    return { status: 'resolved', id: String(data.id), label: spec.label(data) };
  }

  const orFilter = spec.searchColumns.map((c) => `${c}.ilike.%${termo}%`).join(',');
  const query = admin.from(spec.table).select(spec.select).eq('organization_id', orgId).or(orFilter);
  const { data, error } = await query.limit(25);
  if (error) throw error;
  let rows: Record<string, unknown>[] = Array.isArray(data) ? data : [];

  // Telefone/documento com formatação diferente não casa no ilike:
  // se a referência é majoritariamente dígitos, busca janela e compara dígitos.
  const refDigits = digits(termo);
  if (rows.length === 0 && refDigits.length >= 4 && spec.digitColumns?.length) {
    const { data: janela } = await admin
      .from(spec.table)
      .select(spec.select)
      .eq('organization_id', orgId)
      .limit(500);
    rows = (Array.isArray(janela) ? janela : []).filter((r: Record<string, unknown>) =>
      spec.digitColumns!.some((c) => {
        const d = digits(r[c]);
        return d.length >= 4 && (d.endsWith(refDigits) || d.includes(refDigits));
      }),
    );
  }

  // "OS 123" / "venda 45": o número gravado pode ter prefixo e zeros.
  if (rows.length === 0 && refDigits.length >= 1 && (kind === 'ordem_servico' || kind === 'venda' || kind === 'pedido_compra')) {
    const { data: janela } = await admin
      .from(spec.table)
      .select(spec.select)
      .eq('organization_id', orgId)
      .limit(500);
    rows = (Array.isArray(janela) ? janela : []).filter(
      (r: Record<string, unknown>) => digits(r.numero).replace(/^0+/, '') === refDigits.replace(/^0+/, ''),
    );
  }

  if (rows.length === 0) return { status: 'not_found' };

  const refNorm = normalize(termo);
  const score = (row: Record<string, unknown>): number => {
    let best = 0;
    for (const value of spec.exactValues(row)) {
      if (!value) continue;
      const vNorm = normalize(value);
      if (vNorm === refNorm) best = Math.max(best, 100);
      else if (refDigits.length >= 4 && digits(value) === refDigits) best = Math.max(best, 100);
      else if (refDigits.length >= 4 && digits(value).endsWith(refDigits)) best = Math.max(best, 80);
      else if (vNorm.startsWith(refNorm)) best = Math.max(best, 60);
      else if (vNorm.includes(refNorm)) best = Math.max(best, 40);
    }
    return best;
  };

  const scored = rows
    .map((row) => ({ row, score: score(row) }))
    .sort((a, b) => b.score - a.score);
  const top = scored[0];
  const tied = scored.filter((s) => s.score === top.score);

  if (tied.length === 1) {
    return { status: 'resolved', id: String(top.row.id), label: spec.label(top.row) };
  }
  return {
    status: 'ambiguous',
    candidates: tied.slice(0, 5).map(({ row }) => ({
      id: String(row.id),
      label: spec.label(row),
      detail: spec.detail(row),
    })),
  };
}

/** Busca um registro por id dentro da organização (rótulo para prévia). */
export async function findEntityLabel(
  admin: any,
  orgId: string,
  kind: EntityKind,
  id: string,
): Promise<{ id: string; label: string; detail: string; row: Record<string, unknown> } | null> {
  const spec = ENTITY_SPECS[kind];
  const { data } = await admin
    .from(spec.table)
    .select(spec.select)
    .eq('organization_id', orgId)
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  return { id: String(data.id), label: spec.label(data), detail: spec.detail(data), row: data };
}

// ---------------------------------------------------------------------------
// Resolução dos campos de entidade de uma ação
// ---------------------------------------------------------------------------

export interface ActionEntityField {
  field: string;
  refField: string;
  kind: EntityKind;
  required: boolean;
  label: string;
}

export type ResolveActionResult =
  | { status: 'ok'; args: Record<string, unknown> }
  | {
      status: 'ambiguous';
      field: string;
      label: string;
      candidates: EntityCandidate[];
      args: Record<string, unknown>;
    }
  | { status: 'not_found'; label: string; ref: string }
  | { status: 'missing'; labels: string[] };

/** Entidade da tela aberta → campo que ela preenche ("esta OS", "este cliente"). */
const SCREEN_FIELD_KIND: Record<string, EntityKind> = {
  ordem_servico: 'ordem_servico',
  cliente: 'cliente',
  venda: 'venda',
  orcamento: 'orcamento',
  produto: 'item_estoque',
  servico: 'servico',
  conta_receber: 'conta_receber',
  conta_pagar: 'conta_pagar',
};

/**
 * Resolve todos os campos de entidade da ação: id do contexto da tela,
 * referência falada ou id já conhecido. Devolve args com ids resolvidos
 * (sem os campos *_ref) ou o motivo de parar (ambiguidade, não encontrado,
 * faltante obrigatório).
 */
export async function resolveActionEntities(
  admin: any,
  orgId: string,
  entityFields: ActionEntityField[] | undefined,
  rawArgs: Record<string, unknown>,
  screen?: { entity: string | null; recordId: string | null } | null,
): Promise<ResolveActionResult> {
  const args: Record<string, unknown> = { ...rawArgs };
  const missing: string[] = [];

  for (const spec of entityFields ?? []) {
    const id = typeof args[spec.field] === 'string' ? String(args[spec.field]).trim() : '';
    const ref = typeof args[spec.refField] === 'string' ? String(args[spec.refField]).trim() : '';
    delete args[spec.refField];

    if (id) {
      // Id vindo do modelo sem ser UUID é referência disfarçada: resolve como texto.
      if (isUuid(id)) {
        args[spec.field] = id;
        continue;
      }
      const resolved = await resolveEntity(admin, orgId, spec.kind, id);
      if (resolved.status === 'resolved') {
        args[spec.field] = resolved.id;
        continue;
      }
      if (resolved.status === 'ambiguous') {
        return { status: 'ambiguous', field: spec.field, label: spec.label, candidates: resolved.candidates, args };
      }
      return { status: 'not_found', label: spec.label, ref: id };
    }

    if (ref) {
      const resolved = await resolveEntity(admin, orgId, spec.kind, ref);
      if (resolved.status === 'resolved') {
        args[spec.field] = resolved.id;
        continue;
      }
      if (resolved.status === 'ambiguous') {
        return { status: 'ambiguous', field: spec.field, label: spec.label, candidates: resolved.candidates, args };
      }
      return { status: 'not_found', label: spec.label, ref };
    }

    // "esta OS" / "este cliente": registro aberto na tela preenche o campo.
    if (screen?.entity && screen.recordId && SCREEN_FIELD_KIND[screen.entity] === spec.kind) {
      args[spec.field] = screen.recordId;
      continue;
    }

    if (spec.required) missing.push(spec.label);
  }

  if (missing.length) return { status: 'missing', labels: missing };
  return { status: 'ok', args };
}

/**
 * Itens de venda falados pelo nome: produto/serviço do catálogo é resolvido
 * para o id (preço e estoque vêm do cadastro). Nome que não existe no
 * catálogo continua item manual, como na tela; nome ambíguo pergunta.
 */
export async function resolveSaleItems(
  admin: any,
  orgId: string,
  itens: any[],
): Promise<
  | { status: 'ok'; itens: any[] }
  | { status: 'ambiguous'; itemIndex: number; idField: 'produto_id' | 'servico_id'; label: string; candidates: EntityCandidate[] }
> {
  const out: any[] = [];
  for (let i = 0; i < itens.length; i++) {
    const item = { ...(itens[i] ?? {}) };
    const nome = String(item.nome_produto || item.descricao || item.nome || '').trim();
    if (!item.produto_id && !item.servico_id && nome) {
      const produto = await resolveEntity(admin, orgId, 'item_estoque', nome);
      if (produto.status === 'resolved') {
        item.produto_id = produto.id;
        item.nome_produto = item.nome_produto || produto.label;
      } else if (produto.status === 'ambiguous') {
        return { status: 'ambiguous', itemIndex: i, idField: 'produto_id', label: nome, candidates: produto.candidates };
      } else {
        const servico = await resolveEntity(admin, orgId, 'servico', nome);
        if (servico.status === 'resolved') {
          item.servico_id = servico.id;
          item.nome_produto = item.nome_produto || servico.label;
        } else if (servico.status === 'ambiguous') {
          return { status: 'ambiguous', itemIndex: i, idField: 'servico_id', label: nome, candidates: servico.candidates };
        }
        // Não achou no catálogo: item manual, igual à tela de vendas.
      }
    }
    out.push(item);
  }
  return { status: 'ok', itens: out };
}
