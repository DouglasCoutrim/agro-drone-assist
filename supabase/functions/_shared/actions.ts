/**
 * Catálogo de ações do LivreOS Copiloto (backend / Edge Functions).
 *
 * - Cada ação tem nome estável, schema de entrada, permissão, nível de risco,
 *   preview (SEMPRE somente leitura) e executor.
 * - Executores recebem um ExecCtx com dois clients:
 *     admin  → service_role (ignora RLS, sempre filtrado por organization_id)
 *     caller → JWT do usuário (necessário para RPCs que dependem de auth.uid())
 * - Nada é executado sem confirmação explícita do usuário.
 */

import {
  ROLES_ADMIN,
  ROLES_EQUIPE,
  ROLES_TODOS,
  type CopilotActionAccess,
} from "./copilot-access.ts";
import type { EntityKind } from "./copilot-entities.ts";
import {
  COPILOT_REPORT_LIMITS,
  buildReportCsv,
  buildReportPdfBytes,
  reportFileName,
  uploadReportFile,
  type ReportData,
  type ReportFormat,
} from "./copilot-report-file.ts";

export type RiskLevel = "normal" | "financial" | "fiscal" | "critical";

export type ActionStatus =
  | "draft"
  | "awaiting_confirmation"
  | "confirmed"
  | "executing"
  | "executed"
  | "cancelled"
  | "expired"
  | "failed";

export interface FieldRule {
  type: "string" | "number" | "boolean";
  required?: boolean;
  min?: number;
  max?: number;
  /** Valores válidos; fora da lista a validação rejeita (nunca coage em silêncio). */
  enum?: string[];
  description?: string;
}

export interface ExecCtx {
  admin: any;
  caller: any;
  orgId: string;
  userId: string;
  /** Papéis do usuário (para não expor custo a quem não é admin). */
  roles?: string[];
  /** Construtor do jsPDF injetado pela Edge Function (relatório em PDF). */
  reportPdfCtor?: any;
}

export interface ActionPreviewData {
  summary: Record<string, any>;
  warnings: string[];
}

/** Campo de entidade resolvível sem UUID: id interno OU referência falada. */
export interface EntityFieldSpec {
  /** Campo do id interno no schema (ex.: cliente_id). */
  field: string;
  /** Campo da referência falada (ex.: cliente_ref: nome, telefone, documento). */
  refField: string;
  kind: EntityKind;
  required: boolean;
  /** Rótulo em português para mensagens e formulário de faltantes. */
  label: string;
}

export interface ActionDefinition {
  name: string;
  description?: string;
  risk: RiskLevel;
  /** Nome semântico da operação (exibição/auditoria); quem decide é `access`. */
  permission: string;
  /** Acesso igual ao da tela: href, papéis, operação e recurso do plano. */
  access: CopilotActionAccess;
  entityFields?: EntityFieldSpec[];
  requiresConfirmation: boolean;
  requiresTypedConfirmation?: boolean;
  schema: Record<string, FieldRule>;
  preview: (args: any, ctx: ExecCtx) => Promise<any>;
  execute: (args: any, ctx: ExecCtx) => Promise<any>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type ValidationResult = { ok: true; data: any } | { ok: false; error: string };

function validateArgs(schema: Record<string, FieldRule>, args: any): ValidationResult {
  if (args === null || typeof args !== "object" || Array.isArray(args)) {
    return { ok: false, error: "Argumentos inválidos" };
  }
  for (const key of Object.keys(args)) {
    if (!(key in schema)) return { ok: false, error: `Parâmetro desconhecido: ${key}` };
  }
  const data: any = {};
  for (const [field, rules] of Object.entries(schema)) {
    const value = args[field];
    const empty = value === undefined || value === null || value === "";
    if (rules.required && empty) {
      return { ok: false, error: `Campo obrigatório ausente: ${field}` };
    }
    if (empty) continue;
    if (rules.type === "string" && typeof value !== "string") {
      return { ok: false, error: `Campo ${field} deve ser texto` };
    }
    if (rules.type === "number" && typeof value !== "number") {
      return { ok: false, error: `Campo ${field} deve ser numérico` };
    }
    if (rules.type === "boolean" && typeof value !== "boolean") {
      return { ok: false, error: `Campo ${field} deve ser booleano` };
    }
    if (rules.type === "string" && rules.min !== undefined && value.length < rules.min) {
      return { ok: false, error: `Campo ${field} deve ter pelo menos ${rules.min} caracteres` };
    }
    if (rules.type === "string" && rules.max !== undefined && value.length > rules.max) {
      return { ok: false, error: `Campo ${field} deve ter no máximo ${rules.max} caracteres` };
    }
    if (rules.type === "number" && rules.min !== undefined && value < rules.min) {
      return { ok: false, error: `Campo ${field} deve ser maior ou igual a ${rules.min}` };
    }
    if (rules.type === "number" && rules.max !== undefined && value > rules.max) {
      return { ok: false, error: `Campo ${field} deve ser menor ou igual a ${rules.max}` };
    }
    if (rules.enum && !rules.enum.includes(value)) {
      return { ok: false, error: `Campo ${field} deve ser um de: ${rules.enum.join(", ")}` };
    }
    data[field] = value;
  }
  return { ok: true, data };
}

/** JSON canônico (chaves ordenadas) para hash estável independente da ordem. */
export function canonicalJson(value: any): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

async function hashPayload(payload: any): Promise<string> {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(canonicalJson(payload));
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function getUserOrg(admin: any, userId: string): Promise<string> {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", userId)
    .maybeSingle();
  if (error || !profile?.organization_id) throw new Error("Usuário não vinculado a uma empresa");
  return profile.organization_id as string;
}

/**
 * Chave de idempotência derivada: mesma empresa + usuário + ação + payload
 * no mesmo dia (America/Sao_Paulo) é o mesmo pedido. Pedir duas vezes,
 * retry ou duplo toque reaproveita a pendente em vez de executar de novo;
 * no dia seguinte o mesmo pedido legítimo volta a ser permitido.
 */
export async function deriveIdempotencyKey(
  orgId: string,
  userId: string,
  actionName: string,
  args: any,
  now: Date = new Date(),
): Promise<string> {
  const dia = now.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const hash = await hashPayload({ orgId, userId, actionName, args, dia });
  return `copiloto:${hash}`;
}

export type PendingReuse = "reuse_preview" | "in_progress" | "already_executed" | "create";

/** O que fazer quando já existe pendente com a mesma chave derivada. */
export function pendingReuseDecision(existing: { status: string } | null): PendingReuse {
  if (!existing) return "create";
  if (existing.status === "awaiting_confirmation") return "reuse_preview";
  if (existing.status === "confirmed" || existing.status === "executing") return "in_progress";
  if (existing.status === "executed") return "already_executed";
  return "create";
}

function compact(summary: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(summary)) {
    if (v === undefined || v === null || v === "") continue;
    out[k] = v;
  }
  return out;
}

function parseJsonItems(raw: any, fieldLabel: string): any[] {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) throw new Error("não é uma lista");
      return parsed;
    } catch {
      throw new Error(`${fieldLabel} deve ser uma lista JSON válida`);
    }
  }
  return [];
}

async function findCliente(admin: any, orgId: string, clienteId: string) {
  const { data } = await admin
    .from("clientes")
    .select("id, nome, email, telefone, cpf_cnpj, endereco, cidade, estado, cep, observacoes")
    .eq("organization_id", orgId)
    .eq("id", clienteId)
    .maybeSingle();
  return data;
}

async function findOs(admin: any, orgId: string, osId: string) {
  const { data } = await admin
    .from("ordens_servico")
    .select("id, numero, status, valor_final, cliente_id")
    .eq("organization_id", orgId)
    .eq("id", osId)
    .maybeSingle();
  return data;
}

async function findTecnico(admin: any, orgId: string, tecnicoId: string) {
  const { data } = await admin
    .from("profiles")
    .select("id, nome, email")
    .eq("organization_id", orgId)
    .eq("id", tecnicoId)
    .maybeSingle();
  return data;
}

async function findFornecedor(admin: any, orgId: string, fornecedorId: string) {
  const { data } = await admin
    .from("fornecedores")
    .select("id, nome, nome_fantasia")
    .eq("organization_id", orgId)
    .eq("id", fornecedorId)
    .maybeSingle();
  return data;
}

async function findContaReceber(admin: any, orgId: string, contaId: string) {
  const { data } = await admin
    .from("contas_receber")
    .select("id, descricao, valor, valor_recebido, saldo, status, vencimento, cliente_id, ordem_servico_id")
    .eq("organization_id", orgId)
    .eq("id", contaId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Consultas (não exigem confirmação; somente leitura)
// ---------------------------------------------------------------------------

/** Teto de página das consultas do Copiloto (o total real vem do count). */
const QUERY_LIMIT_MAX = 100;

function queryLimit(args: Record<string, unknown>): number {
  const n = Number(args?.limit);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), QUERY_LIMIT_MAX) : 50;
}

/** Termo de busca seguro para ilike/or do PostgREST (sem curingas nem sintaxe). */
function buscaTermo(args: Record<string, unknown>): string | null {
  const raw = typeof args?.busca === "string" ? args.busca.trim() : "";
  const clean = raw.replace(/[%_,()\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || null;
}

function buscaOr(columns: string[], termo: string): string {
  return columns.map((c) => `${c}.ilike.%${termo}%`).join(",");
}

function dataValida(value: unknown): string | null {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

async function execListClientes(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("clientes")
    .select("id, nome, email, telefone, cpf_cnpj, cidade, estado, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["nome", "email", "telefone", "cpf_cnpj"], termo));
  if (args.cidade) query = query.ilike("cidade", `%${String(args.cidade).replace(/[%_]/g, "")}%`);
  const { data, error, count } = await query.order("nome", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "clientes", total: count ?? (data || []).length, registros: data || [] };
}

async function execConsultarCliente(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("clientes")
    .select("id, nome, email, telefone, cpf_cnpj, endereco, cidade, estado, cep, observacoes, created_at")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.cliente_id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { tipo: "consulta", entidade: "cliente", encontrado: false };
  return { tipo: "consulta", entidade: "cliente", encontrado: true, registro: data };
}

async function execListFornecedores(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("fornecedores")
    .select("id, nome, nome_fantasia, cpf_cnpj, contato, telefone, email, cidade, estado, ativo", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["nome", "nome_fantasia", "cpf_cnpj", "telefone", "email"], termo));
  const { data, error, count } = await query.order("nome", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "fornecedores", total: count ?? (data || []).length, registros: data || [] };
}

async function execListProdutosEstoque(args: any, ctx: ExecCtx) {
  // Custo é dado de admin (relatório de estoque é admin): não expõe a técnico/consulta.
  const colunas = ctx.roles?.includes("admin")
    ? "id, codigo, descricao, categoria, quantidade, estoque_minimo, preco_venda, custo_unitario, ativo"
    : "id, codigo, descricao, categoria, quantidade, estoque_minimo, preco_venda, ativo";
  let query = ctx.admin
    .from("itens_estoque")
    .select(colunas, { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["descricao", "codigo", "categoria"], termo));
  if (args.categoria) query = query.ilike("categoria", `%${String(args.categoria).replace(/[%_]/g, "")}%`);
  if (args.estoque_baixo === true) {
    // quantidade <= estoque_minimo não é comparável no PostgREST: filtra em
    // memória sobre uma janela limitada e o total é o filtrado dessa janela.
    const { data, error } = await query.order("descricao", { ascending: true }).limit(1000);
    if (error) throw error;
    const baixos = (data || []).filter((r: { quantidade?: unknown; estoque_minimo?: unknown }) => Number(r.quantidade ?? 0) <= Number(r.estoque_minimo ?? 0));
    return { tipo: "consulta", entidade: "produtos_estoque", total: baixos.length, registros: baixos.slice(0, queryLimit(args)) };
  }
  const { data, error, count } = await query.order("descricao", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "produtos_estoque", total: count ?? (data || []).length, registros: data || [] };
}

async function execListServicos(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("servicos")
    .select("id, descricao, preco, tipo_cobranca, valor_fixo, valor_hora, ativo", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.ilike("descricao", `%${termo}%`);
  if (typeof args.ativo === "boolean") query = query.eq("ativo", args.ativo);
  const { data, error, count } = await query.order("descricao", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "servicos", total: count ?? (data || []).length, registros: data || [] };
}

async function execListOrdensServico(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("ordens_servico")
    .select("id, numero, cliente_id, tipo_equipamento, modelo_equipamento, descricao_problema, status, prioridade, valor_final, tecnico_id, data_entrada, data_conclusao, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  if (args.status) query = query.eq("status", args.status);
  if (args.prioridade) query = query.eq("prioridade", args.prioridade);
  if (args.cliente_id) query = query.eq("cliente_id", args.cliente_id);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["numero", "descricao_problema", "modelo_equipamento"], termo));
  const inicio = dataValida(args.data_inicio);
  const fim = dataValida(args.data_fim);
  if (inicio) query = query.gte("created_at", `${inicio}T00:00:00`);
  if (fim) query = query.lte("created_at", `${fim}T23:59:59`);
  const { data, error, count } = await query.order("created_at", { ascending: false }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "ordens_servico", total: count ?? (data || []).length, registros: data || [] };
}

async function execListVendas(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("vendas")
    .select("id, numero, cliente_nome, cliente_cpf_cnpj, valor_total, forma_pagamento, status_pagamento, data_venda, criado_em", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["cliente_nome", "numero"], termo));
  if (args.status_pagamento) query = query.eq("status_pagamento", args.status_pagamento);
  if (args.forma_pagamento) query = query.eq("forma_pagamento", args.forma_pagamento);
  const inicio = dataValida(args.data_inicio);
  const fim = dataValida(args.data_fim);
  if (inicio) query = query.gte("data_venda", inicio);
  if (fim) query = query.lte("data_venda", fim);
  const { data, error, count } = await query.order("criado_em", { ascending: false }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "vendas", total: count ?? (data || []).length, registros: data || [] };
}

/** Pedidos de compra da empresa (antes, por bug, listava fornecedores). */
async function execListCompras(args: Record<string, unknown>, ctx: ExecCtx) {
  let query = ctx.admin
    .from("pedidos_compra")
    .select("id, numero, titulo, setor, observacoes, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["titulo", "observacoes"], termo));
  if (args.setor) query = query.eq("setor", args.setor);
  const { data, error, count } = await query.order("created_at", { ascending: false }).limit(queryLimit(args));
  if (error) throw error;
  const registros = (data || []).map((r: Record<string, unknown>) => ({ ...r, descricao: r.titulo }));
  return { tipo: "consulta", entidade: "compras", total: count ?? registros.length, registros };
}


function hojeBr(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
}

/**
 * Resumo das contas em aberto da empresa (total e vencidas) para a resposta
 * organizada do chat. Respeita os mesmos filtros de cliente/busca da lista.
 */
async function resumoContasAbertas(
  ctx: ExecCtx,
  tabela: "contas_receber" | "contas_pagar",
  statusAberto: string,
  colunaVencimento: string,
  filtros: { cliente_id?: unknown; termo?: string | null; categoria?: unknown },
) {
  let query = ctx.admin
    .from(tabela)
    .select(`saldo, ${colunaVencimento}`)
    .eq("organization_id", ctx.orgId)
    .eq("status", statusAberto);
  if (filtros.cliente_id) query = query.eq("cliente_id", filtros.cliente_id);
  if (filtros.termo) query = query.ilike("descricao", `%${filtros.termo}%`);
  if (filtros.categoria) query = query.ilike("categoria", `%${String(filtros.categoria).replace(/[%_]/g, "")}%`);
  const { data, error } = await query.limit(5000);
  if (error) throw error;
  const hoje = hojeBr();
  let totalAberto = 0;
  let totalVencido = 0;
  let qtdVencidas = 0;
  for (const linha of data || []) {
    const saldo = Number((linha as any).saldo) || 0;
    totalAberto += saldo;
    const venc = String((linha as any)[colunaVencimento] ?? "").slice(0, 10);
    if (venc && venc < hoje) { totalVencido += saldo; qtdVencidas += 1; }
  }
  return {
    hoje,
    qtd_aberto: (data || []).length,
    total_aberto: Math.round(totalAberto * 100) / 100,
    qtd_vencidas: qtdVencidas,
    total_vencido: Math.round(totalVencido * 100) / 100,
  };
}

async function execListContasReceber(args: any, ctx: ExecCtx) {
  // Por padrão só em aberto: cancelada e quitada misturadas na lista era a
  // bagunça do print de 2026-12-30. Status explícito continua respeitado.
  const filtroStatus = typeof args.status === "string" && args.status ? args.status : "aberto";
  let query = ctx.admin
    .from("contas_receber")
    .select("id, descricao, cliente_id, valor, valor_recebido, saldo, vencimento, status, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId)
    .eq("status", filtroStatus);
  const termo = buscaTermo(args);
  if (termo) query = query.ilike("descricao", `%${termo}%`);
  if (args.cliente_id) query = query.eq("cliente_id", args.cliente_id);
  if (args.vencidas === true) {
    query = query.eq("status", "aberto").lt("vencimento", hojeBr());
  }
  const ate = dataValida(args.vencimento_ate);
  if (ate) query = query.lte("vencimento", ate);
  const { data, error, count } = await query.order("vencimento", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  const resumo = await resumoContasAbertas(ctx, "contas_receber", "aberto", "vencimento", {
    cliente_id: args.cliente_id, termo,
  });
  return {
    tipo: "consulta", entidade: "contas_receber",
    total: count ?? (data || []).length, registros: data || [],
    filtro_status: args.vencidas === true ? "aberto" : filtroStatus, resumo,
  };
}

async function execListContasPagar(args: any, ctx: ExecCtx) {
  const filtroStatus = typeof args.status === "string" && args.status ? args.status : "pendente";
  let query = ctx.admin
    .from("contas_pagar")
    .select("id, descricao, fornecedor_id, categoria, valor, valor_pago, saldo, data_vencimento, status", { count: "exact" })
    .eq("organization_id", ctx.orgId)
    .eq("status", filtroStatus);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["descricao", "categoria"], termo));
  if (args.categoria) query = query.ilike("categoria", `%${String(args.categoria).replace(/[%_]/g, "")}%`);
  if (args.vencidas === true) {
    query = query.eq("status", "pendente").lt("data_vencimento", hojeBr());
  }
  const ate = dataValida(args.vencimento_ate);
  if (ate) query = query.lte("data_vencimento", ate);
  const { data, error, count } = await query.order("data_vencimento", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  const resumo = await resumoContasAbertas(ctx, "contas_pagar", "pendente", "data_vencimento", {
    termo, categoria: args.categoria,
  });
  return {
    tipo: "consulta", entidade: "contas_pagar",
    total: count ?? (data || []).length, registros: data || [],
    filtro_status: args.vencidas === true ? "pendente" : filtroStatus, resumo,
  };
}

async function execListFinanceiro(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("financeiro")
    .select("id, tipo, descricao, valor, data_transacao, categoria, ordem_servico_id, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["descricao", "categoria"], termo));
  if (args.tipo) query = query.eq("tipo", args.tipo);
  if (args.categoria) query = query.ilike("categoria", `%${String(args.categoria).replace(/[%_]/g, "")}%`);
  const inicio = dataValida(args.data_inicio);
  const fim = dataValida(args.data_fim);
  if (inicio) query = query.gte("data_transacao", inicio);
  if (fim) query = query.lte("data_transacao", fim);
  const { data, error, count } = await query.order("data_transacao", { ascending: false }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "financeiro", total: count ?? (data || []).length, registros: data || [] };
}

async function execListUsuarios(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("profiles")
    .select("id, nome, email, telefone, created_at", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  const termo = buscaTermo(args);
  if (termo) query = query.or(buscaOr(["nome", "email"], termo));
  const { data, error, count } = await query.order("nome", { ascending: true }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "usuarios", total: count ?? (data || []).length, registros: data || [] };
}

async function execListNotasFiscais(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("nota_fiscal_emitida")
    .select("id, tipo, numero, serie, valor_total, status, emitida_em, cancelada_em", { count: "exact" })
    .eq("organization_id", ctx.orgId);
  if (args.status) query = query.eq("status", args.status);
  if (args.tipo) query = query.eq("tipo", args.tipo);
  const inicio = dataValida(args.data_inicio);
  const fim = dataValida(args.data_fim);
  if (inicio) query = query.gte("emitida_em", `${inicio}T00:00:00`);
  if (fim) query = query.lte("emitida_em", `${fim}T23:59:59`);
  const { data, error, count } = await query.order("emitida_em", { ascending: false }).limit(queryLimit(args));
  if (error) throw error;
  return { tipo: "consulta", entidade: "notas_fiscais", total: count ?? (data || []).length, registros: data || [] };
}

async function execCalcularComissoes(args: any, ctx: ExecCtx) {
  // Só envia as datas quando informadas: passar null explícito anula o DEFAULT
  // da RPC (mês corrente) e zeraria os totais do período.
  const params: Record<string, string> = {};
  for (const [field, param] of [["data_inicio", "_period_start"], ["data_fim", "_period_end"]] as const) {
    const value = args[field];
    if (value === undefined || value === null || value === "") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
      throw new Error(`Campo ${field} deve estar no formato AAAA-MM-DD`);
    }
    params[param] = String(value);
  }
  const rpc = await ctx.caller.rpc("get_org_commissions_report", params);
  if (rpc.error) throw rpc.error;
  return { tipo: "consulta", entidade: "comissoes", dados: rpc.data };
}

async function execConsultarPlano(args: any, ctx: ExecCtx) {
  const { data: org, error } = await ctx.admin
    .from("organizations")
    .select("id, name, plan, status, max_users, max_os_per_month, monthly_fee, trial_ends_at, next_due_date, subscription_status")
    .eq("id", ctx.orgId)
    .maybeSingle();
  if (error) throw error;
  return { tipo: "consulta", entidade: "plano", organizacao: org };
}

/** Fontes válidas do relatório (catálogo public.relatorio_fontes). */
export const RELATORIO_FONTES = [
  "ordens_servico",
  "vendas",
  "clientes",
  "itens_estoque",
  "movimentacoes_estoque",
  "financeiro",
  "nota_fiscal_emitida",
  "fornecedores",
  // Contas não estão no catálogo da RPC gerar_relatorio; o executor monta
  // essas fontes direto da tabela, com a mesma permissão da tela. Sem isto,
  // "PDF das contas a receber" não tinha para onde ir (2026-12-30).
  "contas_receber",
  "contas_pagar",
] as const;

const RELATORIO_OPERADORES = ["eq", "neq", "gt", "gte", "lt", "lte", "ilike"] as const;


/** Fonte de relatório de contas, montada da tabela (fora do catálogo da RPC). */
async function relatorioContas(
  args: any,
  ctx: ExecCtx,
  fonte: "contas_receber" | "contas_pagar",
  limite: number,
): Promise<ReportData> {
  const receber = fonte === "contas_receber";
  const statusAberto = receber ? "aberto" : "pendente";
  const colunaVencimento = receber ? "vencimento" : "data_vencimento";
  // Filtro de situação explícito é respeitado; sem ele, só em aberto.
  const filtroStatus = args.filtro_campo === "status" && typeof args.filtro_valor === "string"
    ? args.filtro_valor.trim().toLowerCase()
    : null;
  const statusValidos = receber ? ["aberto", "quitado", "cancelado"] : ["pendente", "pago", "cancelado"];
  const status = filtroStatus && statusValidos.includes(filtroStatus) ? filtroStatus : statusAberto;
  let query = ctx.admin
    .from(fonte)
    .select(`descricao, valor, saldo, ${colunaVencimento}, status`, { count: "exact" })
    .eq("organization_id", ctx.orgId)
    .eq("status", status);
  const inicio = dataValida(args.data_inicio);
  const fim = dataValida(args.data_fim);
  if (inicio) query = query.gte(colunaVencimento, inicio);
  if (fim) query = query.lte(colunaVencimento, fim);
  if (args.filtro_campo === "descricao" && typeof args.filtro_valor === "string" && args.filtro_valor.trim()) {
    query = query.ilike("descricao", `%${args.filtro_valor.trim().replace(/[%_]/g, "")}%`);
  }
  const { data, error, count } = await query
    .order(colunaVencimento, { ascending: true })
    .limit(limite);
  if (error) throw error;
  const rotuloStatus: Record<string, string> = {
    aberto: "Em aberto", pendente: "Pendente", quitado: "Quitado", pago: "Pago", cancelado: "Cancelado",
  };
  const linhas = (data || []).map((linha: any) => ({
    descricao: linha.descricao,
    valor: linha.valor,
    saldo: linha.saldo,
    vencimento: linha[colunaVencimento],
    status: rotuloStatus[String(linha.status)] || String(linha.status ?? ""),
  }));
  const total = count ?? linhas.length;
  return {
    fonte,
    rotulo: receber ? "Contas a receber" : "Contas a pagar",
    colunas: [
      { nome: "descricao", rotulo: "Descrição", tipo: "texto" },
      { nome: "valor", rotulo: "Valor", tipo: "moeda" },
      { nome: "saldo", rotulo: "Saldo", tipo: "moeda" },
      { nome: "vencimento", rotulo: "Vencimento", tipo: "data" },
      { nome: "status", rotulo: "Situação", tipo: "texto" },
    ],
    linhas,
    total_linhas: total,
    limitado: total > linhas.length,
  };
}

async function execGerarRelatorio(args: any, ctx: ExecCtx) {
  const fonte = RELATORIO_FONTES.includes(args.fonte) ? args.fonte : "vendas";
  const formato: ReportFormat = ["pdf", "csv"].includes(args.formato) ? args.formato : "texto";
  const tetoFonte = COPILOT_REPORT_LIMITS[formato];
  const limiteFonte = Math.min(Math.max(Number(args.limite) || (formato === "texto" ? 100 : tetoFonte), 1), tetoFonte);
  if (fonte === "contas_receber" || fonte === "contas_pagar") {
    const dadosContas = await relatorioContas(args, ctx, fonte, limiteFonte);
    return entregarRelatorio(args, ctx, fonte, formato, dadosContas);
  }
  // Colunas e filtros válidos vêm do catálogo: o modelo não conhece os nomes
  // internos, então coluna inventada é descartada e, sem nenhuma válida,
  // entram as primeiras do catálogo. Sem isto a RPC sempre levantava exceção
  // ("Selecione ao menos uma coluna" / "Coluna inválida").
  const { data: cfg } = await ctx.admin
    .from("relatorio_fontes")
    .select("colunas, filtros")
    .eq("id", fonte)
    .maybeSingle();
  const catalogoMeta: any[] = Array.isArray(cfg?.colunas) ? cfg.colunas : [];
  const catalogo: string[] = catalogoMeta.map((c: any) => String(c?.nome || "")).filter(Boolean);
  const pedidas: string[] = args.colunas
    ? (Array.isArray(args.colunas) ? args.colunas : String(args.colunas).split(",")).map((c: any) => String(c).trim()).filter(Boolean)
    : [];
  const validas = pedidas.filter((c) => catalogo.includes(c));
  // Arquivo leva mais colunas que o texto do chat, sem despejar a fonte inteira.
  const colunas = validas.length ? validas : catalogo.slice(0, formato === "texto" ? 6 : 10);
  if (!colunas.length) {
    throw new Error("Não consegui montar esse relatório agora. Tente novamente em instantes.");
  }

  // Filtro opcional validado contra o catálogo da fonte: campo fora da lista
  // de filtros ou operador desconhecido é descartado, nunca vai cru à RPC.
  const filtrosPermitidos: string[] = Array.isArray(cfg?.filtros)
    ? cfg.filtros.map((f: any) => String(f || "")).filter(Boolean)
    : [];
  const filtros: { campo: string; operador: string; valor: string }[] = [];
  const filtroCampo = typeof args.filtro_campo === "string" ? args.filtro_campo.trim() : "";
  const filtroValor = typeof args.filtro_valor === "string" ? args.filtro_valor.trim() : "";
  const filtroOperador = RELATORIO_OPERADORES.includes(args.filtro_operador)
    ? args.filtro_operador
    : "ilike";
  if (filtroCampo && filtroValor && filtrosPermitidos.includes(filtroCampo)) {
    const tipo = String(catalogoMeta.find((c: any) => c?.nome === filtroCampo)?.tipo || "texto");
    const valor = tipo === "numero" || tipo === "moeda"
      ? filtroValor.replace(/R\$\s*/i, "").trim().replace(/\./g, "").replace(",", ".")
      : filtroValor;
    filtros.push({ campo: filtroCampo, operador: filtroOperador, valor });
  }

  const teto = COPILOT_REPORT_LIMITS[formato];
  const limite = Math.min(Math.max(Number(args.limite) || (formato === "texto" ? 100 : teto), 1), teto);
  const rpc = await ctx.caller.rpc("gerar_relatorio", {
    _fonte: fonte,
    _colunas: colunas,
    _filtros: filtros,
    _data_inicio: args.data_inicio || null,
    _data_fim: args.data_fim || null,
    _limite: limite,
  });
  if (rpc.error) {
    throw new Error(rpc.error.message || "Não consegui gerar esse relatório.");
  }
  const dados = (rpc.data ?? {}) as ReportData;
  return entregarRelatorio(args, ctx, fonte, formato, dados);
}

async function entregarRelatorio(args: any, ctx: ExecCtx, fonte: string, formato: ReportFormat, dados: ReportData) {
  if (formato === "texto") {
    return { tipo: "consulta", entidade: "relatorio", dados };
  }

  const linhas = Array.isArray(dados.linhas) ? dados.linhas : [];
  const totalLinhas = typeof dados.total_linhas === "number" ? dados.total_linhas : linhas.length;
  const limitado = Boolean(dados.limitado) || totalLinhas > linhas.length;
  const now = new Date();
  const filename = reportFileName(fonte, formato, now);
  let bytes: Uint8Array;
  if (formato === "csv") {
    bytes = new TextEncoder().encode(buildReportCsv(dados));
  } else {
    const { data: emp } = await ctx.admin
      .from("empresa_config")
      .select("nome_empresa, cnpj, telefone, endereco")
      .eq("organization_id", ctx.orgId)
      .maybeSingle();
    const { data: org } = await ctx.admin
      .from("organizations")
      .select("name")
      .eq("id", ctx.orgId)
      .maybeSingle();
    const periodo = args.data_inicio || args.data_fim
      ? `Período: ${args.data_inicio || "início"} a ${args.data_fim || "hoje"}`
      : "Período: todos os registros";
    if (!ctx.reportPdfCtor) {
      throw new Error("Não consegui gerar o PDF agora. Peça em CSV ou tente novamente em instantes.");
    }
    bytes = buildReportPdfBytes(ctx.reportPdfCtor, dados, {
      empresaNome: emp?.nome_empresa || org?.name || "Empresa",
      empresaDetalhes: [
        [emp?.cnpj ? `CNPJ: ${emp.cnpj}` : "", emp?.telefone ? `Tel: ${emp.telefone}` : ""]
          .filter(Boolean)
          .join("  |  "),
        emp?.endereco || "",
      ],
      periodoLabel: periodo,
      emitidoEm: now.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    });
  }
  const arquivo = await uploadReportFile(ctx.admin, {
    orgId: ctx.orgId,
    userId: ctx.userId,
    filename,
    formato,
    bytes,
    linhas: linhas.length,
    totalLinhas,
    limitado,
    now,
  });
  // Não devolve as linhas junto do arquivo: o cartão basta e o histórico do
  // chat não carrega a lista inteira nem a URL assinada para o modelo.
  return {
    tipo: "consulta",
    entidade: "relatorio",
    dados: { fonte, rotulo: dados.rotulo, total_linhas: totalLinhas, limitado },
    arquivo,
  };
}

async function execConsultarIndicadores(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("get_workshop_board");
  if (rpc.error) throw rpc.error;
  return { tipo: "consulta", entidade: "indicadores", dados: rpc.data };
}

// ---------------------------------------------------------------------------
// Executores de mutação (normal)
// ---------------------------------------------------------------------------

async function execCriarCliente(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("clientes")
    .insert({
      organization_id: ctx.orgId,
      nome: args.nome,
      email: args.email || null,
      telefone: args.telefone,
      cpf_cnpj: args.cpf_cnpj || null,
      endereco: args.endereco || null,
      cidade: args.cidade || null,
      estado: args.estado || null,
      cep: args.cep || null,
      observacoes: args.observacoes || null,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "cliente", id: data.id, registro: data };
}

async function execAtualizarCliente(args: any, ctx: ExecCtx) {
  // Atualização parcial: só grava o campo que veio; omitido não apaga o atual.
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  for (const field of ["nome", "email", "telefone", "cpf_cnpj", "endereco", "cidade", "estado", "cep", "observacoes"]) {
    if (args[field] !== undefined) patch[field] = args[field];
  }
  if (Object.keys(patch).length === 1) throw new Error("Informe ao menos um campo para atualizar");
  const { data, error } = await ctx.admin
    .from("clientes")
    .update(patch)
    .eq("id", args.cliente_id)
    .eq("organization_id", ctx.orgId)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Cliente não encontrado nesta organização");
  return { tipo: "acao", entidade: "cliente", id: data.id, registro: data };
}

async function execCriarFornecedor(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("fornecedores")
    .insert({
      organization_id: ctx.orgId,
      nome: args.nome,
      nome_fantasia: args.nome_fantasia || "",
      cpf_cnpj: args.cpf_cnpj || "",
      contato: args.contato || "",
      telefone: args.telefone || "",
      email: args.email || "",
      cep: args.cep || "",
      endereco: args.endereco || "",
      numero: args.numero || "",
      complemento: args.complemento || "",
      bairro: args.bairro || "",
      cidade: args.cidade || "",
      estado: args.estado || "",
      observacoes: args.observacoes || "",
      ativo: true,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "fornecedor", id: data.id, registro: data };
}

async function execCriarProduto(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("itens_estoque")
    .insert({
      organization_id: ctx.orgId,
      codigo: args.codigo,
      descricao: args.descricao,
      categoria: args.categoria || "geral",
      custo_unitario: args.custo_unitario || 0,
      preco_venda: args.preco_venda || 0,
      quantidade: args.quantidade || 0,
      estoque_minimo: args.estoque_minimo || 5,
      ncm: args.ncm || null,
      cest: args.cest || null,
      cfop: args.cfop || "5102",
      origem: args.origem || 0,
      csosn: args.csosn || "102",
      unidade: args.unidade || "UN",
      gtin: args.gtin || null,
      emite_nfe: args.emite_nfe !== false,
      ativo: true,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "produto", id: data.id, registro: data };
}

async function execCriarServico(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("servicos")
    .insert({
      organization_id: ctx.orgId,
      descricao: args.descricao,
      preco: args.preco || 0,
      tempo_estimado: args.tempo_estimado || null,
      tipo_cobranca: args.tipo_cobranca || "fixo",
      valor_fixo: args.valor_fixo || null,
      valor_hora: args.valor_hora || null,
      hora_minima: args.hora_minima || 0,
      fracionamento: args.fracionamento || "exato",
      nivel_minimo: args.nivel_minimo || 1,
      desconto_maximo_percentual: args.desconto_maximo_percentual || 0,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "servico", id: data.id, registro: data };
}

async function execCriarOrdemServico(args: any, ctx: ExecCtx) {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Cliente não encontrado nesta organização");
  if (args.tecnico_id && !(await findTecnico(ctx.admin, ctx.orgId, args.tecnico_id))) {
    throw new Error("Técnico não encontrado nesta organização");
  }

  const TIPOS_EQUIPAMENTO = ["drone_agricola", "drone_convencional", "controle", "bateria", "outro"];
  const TIPOS_OS = ["normal", "revisao"];
  const tipoEquipamento = TIPOS_EQUIPAMENTO.includes(args.tipo_equipamento) ? args.tipo_equipamento : "outro";
  const tipoOs = TIPOS_OS.includes(args.tipo_os) ? args.tipo_os : "normal";

  const { data: lastOs } = await ctx.admin
    .from("ordens_servico")
    .select("numero")
    .eq("organization_id", ctx.orgId)
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle();
  let sequencia = 1;
  if (lastOs?.numero) {
    const match = String(lastOs.numero).match(/(\d+)$/);
    if (match) sequencia = parseInt(match[1], 10) + 1;
  }
  const numero = `OS-${String(sequencia).padStart(3, "0")}`;

  const { data, error } = await ctx.admin
    .from("ordens_servico")
    .insert({
      organization_id: ctx.orgId,
      numero,
      cliente_id: args.cliente_id,
      tipo_equipamento: tipoEquipamento,
      modelo_equipamento: args.modelo_equipamento || null,
      numero_serie: args.numero_serie || null,
      descricao_problema: args.descricao_problema,
      diagnostico: args.diagnostico || null,
      tecnico_id: args.tecnico_id || null,
      status: "recebido",
      prioridade: args.prioridade || "normal",
      valor_orcamento: args.valor_orcamento || null,
      valor_final: args.valor_final || null,
      observacoes: args.observacoes || null,
      marca: args.marca || null,
      tipo_os: tipoOs,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "ordem_servico", id: data.id, numero, registro: data };
}

async function execCriarOrcamento(args: any, ctx: ExecCtx) {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Cliente não encontrado nesta organização");

  const { data, error } = await ctx.admin
    .from("orcamentos")
    .insert({
      organization_id: ctx.orgId,
      cliente_id: args.cliente_id,
      equipamento: args.equipamento || "",
      descricao: args.descricao || "",
      valor: args.valor || 0,
      desconto: args.desconto || 0,
      status: "pendente",
      vendedor_id: ctx.userId,
      itens: parseJsonItems(args.itens, "Itens"),
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "orcamento", id: data.id, registro: data };
}

async function execCriarVenda(args: any, ctx: ExecCtx) {
  const itens = parseJsonItems(args.itens, "Itens");
  if (itens.length === 0) throw new Error("Informe ao menos um item em itens (JSON)");

  const payload = {
    cliente_id: args.cliente_id || null,
    cliente_nome: args.cliente_nome || "Consumidor",
    cliente_cpf_cnpj: args.cliente_cpf_cnpj || null,
    cliente_email: args.cliente_email || null,
    forma_pagamento: args.forma_pagamento || null,
    status_pagamento: args.status_pagamento || "pendente",
    obs: args.obs || null,
    itens,
  };
  const chave = await deriveIdempotencyKey(ctx.orgId, ctx.userId, "criar_venda", args);
  const rpc = await ctx.caller.rpc("criar_venda_idempotente", {
    _payload: payload, _chave_idempotencia: chave, _href: "/vendas",
  });
  if (rpc.error) throw rpc.error;
  const vendaId = rpc.data?.venda_id || rpc.data?.id;
  return { tipo: "acao", entidade: "venda", id: vendaId, registro: rpc.data, ja_executado: !!rpc.data?.ja_executado };
}

async function execCriarPedidoCompra(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("pedidos_compra")
    .insert({
      organization_id: ctx.orgId,
      setor: args.setor || "estoque",
      titulo: args.titulo,
      observacoes: args.observacoes || "",
      solicitado_por: ctx.userId,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "pedido_compra", id: data.id, registro: data };
}

async function execCriarContaReceber(args: any, ctx: ExecCtx) {
  if (args.ordem_servico_id && !(await findOs(ctx.admin, ctx.orgId, args.ordem_servico_id))) {
    throw new Error("OS não encontrada nesta organização");
  }
  if (args.cliente_id && !(await findCliente(ctx.admin, ctx.orgId, args.cliente_id))) {
    throw new Error("Cliente não encontrado nesta organização");
  }

  const { data, error } = await ctx.admin
    .from("contas_receber")
    .insert({
      organization_id: ctx.orgId,
      ordem_servico_id: args.ordem_servico_id || null,
      cliente_id: args.cliente_id || null,
      descricao: args.descricao,
      equipamento: args.equipamento || null,
      valor: args.valor || 0,
      valor_recebido: 0,
      vencimento: args.vencimento || null,
      condicoes_pagamento: args.condicoes_pagamento || null,
      observacoes: args.observacoes || null,
      created_by: ctx.userId,
      status: "aberto",
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "conta_receber", id: data.id, registro: data };
}

async function execCriarContaPagar(args: any, ctx: ExecCtx) {
  if (args.fornecedor_id && !(await findFornecedor(ctx.admin, ctx.orgId, args.fornecedor_id))) {
    throw new Error("Fornecedor não encontrado nesta organização");
  }

  const { data, error } = await ctx.admin
    .from("contas_pagar")
    .insert({
      organization_id: ctx.orgId,
      fornecedor_id: args.fornecedor_id || null,
      descricao: args.descricao,
      categoria: args.categoria,
      valor: args.valor || 0,
      valor_pago: 0,
      data_vencimento: args.data_vencimento,
      status: "pendente",
      recorrente: args.recorrente || false,
      periodicidade: args.periodicidade || null,
      created_by: ctx.userId,
      observacoes: args.observacoes || null,
    })
    .select()
    .single();
  if (error) throw error;
  return { tipo: "acao", entidade: "conta_pagar", id: data.id, registro: data };
}

async function execRegistrarRecebimento(args: any, ctx: ExecCtx) {
  const chave = await deriveIdempotencyKey(ctx.orgId, ctx.userId, "registrar_recebimento", args);
  const rpc = await ctx.caller.rpc("registrar_recebimento_os_idempotente", {
    p_os_id: args.os_id,
    p_valor: args.valor,
    p_forma: args.forma || null,
    p_equipamento: args.equipamento || null,
    p_condicoes: args.condicoes || null,
    p_vencimento: null,
    p_obs: args.obs || null,
    p_chave_idempotencia: chave,
    p_href: "/financeiro",
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "recebimento", registro: rpc.data, ja_executado: !!rpc.data?.ja_executado };
}

async function execRegistrarPagamento(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("pagar_conta_pagar", {
    p_conta_id: args.conta_id,
    p_valor: args.valor,
    p_forma: args.forma || null,
    p_obs: args.obs || null,
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "pagamento", registro: rpc.data };
}

async function execMovimentarEstoque(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("ajustar_estoque", {
    _item_id: args.item_id,
    _delta: args.delta,
    _motivo: args.motivo || "Ajuste via Copiloto",
    _origem_tipo: args.origem_tipo || "manual",
    _origem_id: args.origem_id || null,
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "estoque", item_id: args.item_id, novo_saldo: rpc.data };
}

async function execAlterarComissao(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("ajustar_comissao_os", {
    _os_id: args.os_id,
    _valor: args.valor,
    _motivo: args.motivo || null,
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "comissao", os_id: args.os_id, registro: rpc.data };
}

// ---------------------------------------------------------------------------
// Executores críticos (confirmação reforçada)
// ---------------------------------------------------------------------------

async function execCancelarRecebimento(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("cancelar_recebimento_conta", {
    p_conta_id: args.conta_id,
    p_motivo: args.motivo || "Cancelamento via Copiloto",
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "recebimento_cancelado", registro: rpc.data };
}

async function execEstornarLancamento(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("cancelar_recebimento_financeiro", {
    p_financeiro_id: args.financeiro_id,
    p_motivo: args.motivo || "Estorno via Copiloto",
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "lancamento_estornado", registro: rpc.data };
}

async function execCancelarOS(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("ordens_servico")
    .update({ status: "cancelada", updated_at: new Date().toISOString() })
    .eq("id", args.os_id)
    .eq("organization_id", ctx.orgId)
    .select()
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("OS não encontrada nesta organização");
  return { tipo: "acao", entidade: "os_cancelada", id: data.id, registro: data };
}

async function execCancelarVenda(args: any, ctx: ExecCtx) {
  const chave = await deriveIdempotencyKey(ctx.orgId, ctx.userId, "cancelar_venda", args);
  const rpc = await ctx.caller.rpc("cancelar_venda_idempotente", {
    _venda_id: args.venda_id, _chave_idempotencia: chave,
  });
  if (rpc.error) throw rpc.error;
  const vendaId = rpc.data?.venda_id || rpc.data?.id || args.venda_id;
  return { tipo: "acao", entidade: "venda_cancelada", id: vendaId, registro: rpc.data, ja_executado: !!rpc.data?.ja_executado };
}

const ALLOWED_DELETE_TABLES = new Set([
  "clientes",
  "fornecedores",
  "itens_estoque",
  "servicos",
  "orcamentos",
  "ordens_servico",
  "contas_receber",
  "contas_pagar",
  "pedidos_compra",
]);

async function execExcluirRegistro(args: any, ctx: ExecCtx) {
  if (!ALLOWED_DELETE_TABLES.has(args.tabela)) {
    throw new Error(`Tabela não permitida para exclusão: ${args.tabela}`);
  }
  const { data, error } = await ctx.admin
    .from(args.tabela)
    .delete()
    .eq("id", args.registro_id)
    .eq("organization_id", ctx.orgId)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Registro não encontrado nesta organização");
  return { tipo: "acao", entidade: "exclusao", tabela: args.tabela, id: args.registro_id };
}

// ---------------------------------------------------------------------------
// Previews (SOMENTE LEITURA — nunca executam mutação)
// Prévia fiel: tudo que será gravado aparece, com antes → depois em edição,
// itens e total em venda/orçamento e efeito colateral avisado. Campo oculto
// relevante é defeito: quem confirma precisa ver o que confirma.
// ---------------------------------------------------------------------------

const rotulo = (v: any) => (v === undefined || v === null || v === "" ? "—" : v);

async function prevCriarCliente(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar cliente",
      Nome: args.nome,
      Telefone: args.telefone,
      "E-mail": args.email,
      "CPF/CNPJ": args.cpf_cnpj,
      Endereço: args.endereco,
      Cidade: args.cidade,
      Estado: args.estado,
      CEP: args.cep,
      Observações: args.observacoes,
    }),
    warnings: [],
  };
}

async function prevAtualizarCliente(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const atual = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!atual) throw new Error("Não encontrei esse cliente nesta empresa. Nada foi alterado.");
  const campos: Array<[string, string]> = [
    ["nome", "Nome"], ["telefone", "Telefone"], ["email", "E-mail"], ["cpf_cnpj", "CPF/CNPJ"],
    ["endereco", "Endereço"], ["cidade", "Cidade"], ["estado", "Estado"], ["cep", "CEP"],
    ["observacoes", "Observações"],
  ];
  const summary: Record<string, any> = { Ação: "Atualizar cliente", Cliente: atual.nome };
  for (const [field, label] of campos) {
    if (args[field] !== undefined) summary[label] = `${rotulo(atual[field])} → ${rotulo(args[field])}`;
  }
  return { summary, warnings: [] };
}

async function prevCriarFornecedor(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar fornecedor",
      Nome: args.nome,
      "Nome fantasia": args.nome_fantasia,
      "CPF/CNPJ": args.cpf_cnpj,
      Contato: args.contato,
      Telefone: args.telefone,
      "E-mail": args.email,
      Endereço: [args.endereco, args.numero, args.complemento, args.bairro].filter(Boolean).join(", ") || undefined,
      Cidade: args.cidade,
      Estado: args.estado,
      CEP: args.cep,
      Observações: args.observacoes,
      Situação: "Ativo",
    }),
    warnings: [],
  };
}

async function prevCriarProduto(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar produto",
      Código: args.codigo,
      Descrição: args.descricao,
      Categoria: args.categoria || "geral",
      "Custo unitário": args.custo_unitario || 0,
      "Preço de venda": args.preco_venda || 0,
      "Estoque inicial": args.quantidade || 0,
      "Estoque mínimo": args.estoque_minimo ?? 5,
      Unidade: args.unidade || "UN",
      NCM: args.ncm,
      CEST: args.cest,
      CFOP: args.cfop || "5102",
      CSOSN: args.csosn || "102",
      Origem: args.origem ?? 0,
      GTIN: args.gtin,
      "Emite NF-e": args.emite_nfe !== false ? "Sim" : "Não",
    }),
    warnings: (args.quantidade || 0) > 0
      ? ["O estoque inicial entra como saldo do produto, sem movimentação de entrada registrada."]
      : [],
  };
}

async function prevCriarServico(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar serviço",
      Descrição: args.descricao,
      Preço: args.preco,
      "Tempo estimado": args.tempo_estimado,
      "Tipo de cobrança": args.tipo_cobranca || "fixo",
      "Valor fixo": args.valor_fixo,
      "Valor por hora": args.valor_hora,
      "Hora mínima": args.hora_minima,
      Fracionamento: args.fracionamento,
      "Nível mínimo do técnico": args.nivel_minimo,
      "Desconto máximo (%)": args.desconto_maximo_percentual,
    }),
    warnings: [],
  };
}

async function prevCriarOrdemServico(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Não encontrei esse cliente nesta empresa. Nada foi alterado.");
  let tecnicoNome: string | undefined;
  if (args.tecnico_id) {
    const tecnico = await findTecnico(ctx.admin, ctx.orgId, args.tecnico_id);
    if (!tecnico) throw new Error("Não encontrei esse técnico nesta empresa. Nada foi alterado.");
    tecnicoNome = tecnico.nome || tecnico.email || "Técnico da equipe";
  }
  return {
    summary: compact({
      Ação: "Criar ordem de serviço",
      Cliente: cliente.nome,
      "Tipo de equipamento": args.tipo_equipamento,
      Equipamento: args.modelo_equipamento,
      Marca: args.marca,
      "Número de série": args.numero_serie,
      Problema: args.descricao_problema,
      Diagnóstico: args.diagnostico,
      Técnico: tecnicoNome || "Sem técnico definido",
      Prioridade: args.prioridade || "normal",
      "Tipo de OS": args.tipo_os || "normal",
      "Valor do orçamento": args.valor_orcamento,
      "Valor final": args.valor_final,
      Observações: args.observacoes,
      "Status inicial": "Recebido",
    }),
    warnings: ["O número da OS é gerado pelo sistema ao confirmar."],
  };
}

/** Linhas legíveis dos itens de orçamento/venda, com total calculado. */
function itensResumo(itens: any[]): { linhas: string[]; total: number } {
  const linhas: string[] = [];
  let total = 0;
  for (const item of itens) {
    const nome = item?.nome_produto || item?.descricao || item?.nome || "Item";
    const qtd = Number(item?.quantidade) || 1;
    const preco = Number(item?.preco_unitario ?? item?.preco ?? item?.valor) || 0;
    const descontoPct = Number(item?.desconto_percentual) || 0;
    const subtotal = qtd * preco * (1 - descontoPct / 100);
    total += subtotal;
    linhas.push(
      `${qtd}× ${nome} — ${preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}` +
        (descontoPct ? ` com ${descontoPct}% de desconto` : "") +
        ` = ${subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`,
    );
  }
  return { linhas, total: Math.round(total * 100) / 100 };
}

async function prevCriarOrcamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Não encontrei esse cliente nesta empresa. Nada foi alterado.");
  const itens = parseJsonItems(args.itens, "Itens");
  const { linhas, total } = itensResumo(itens);
  const warnings: string[] = [];
  if (itens.length && Math.abs(total - (Number(args.valor) || 0)) > 0.01) {
    warnings.push("O valor informado não bate com a soma dos itens. Confira antes de confirmar.");
  }
  return {
    summary: compact({
      Ação: "Criar orçamento",
      Cliente: cliente.nome,
      Equipamento: args.equipamento,
      Descrição: args.descricao,
      Itens: linhas.length ? linhas : undefined,
      "Soma dos itens": itens.length ? total : undefined,
      Valor: args.valor,
      Desconto: args.desconto || 0,
      "Status inicial": "Pendente",
    }),
    warnings,
  };
}

async function prevCriarVenda(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const itens = parseJsonItems(args.itens, "Itens");
  if (itens.length === 0) throw new Error("Informe ao menos um item da venda.");
  const warnings = ["A venda baixa o estoque dos produtos que movimentam estoque."];
  let clienteNome = args.cliente_nome || "Consumidor";
  if (args.cliente_id) {
    const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
    if (!cliente) throw new Error("Não encontrei esse cliente nesta empresa. Nada foi alterado.");
    clienteNome = cliente.nome;
  }
  // Preço de item de catálogo vem do cadastro (a RPC ignora preço enviado):
  // a prévia busca o preço real para o total não mentir.
  const itensComPreco: any[] = [];
  for (const item of itens) {
    const copia = { ...item };
    if (item?.produto_id) {
      const { data: produto } = await ctx.admin
        .from("itens_estoque")
        .select("id, descricao, preco_venda, quantidade")
        .eq("organization_id", ctx.orgId)
        .eq("id", item.produto_id)
        .maybeSingle();
      if (!produto) throw new Error("Um dos produtos da venda não foi encontrado nesta empresa. Nada foi alterado.");
      copia.nome_produto = copia.nome_produto || produto.descricao;
      copia.preco_unitario = Number(produto.preco_venda) || 0;
      if ((Number(item.quantidade) || 0) > (Number(produto.quantidade) || 0)) {
        warnings.push(`Estoque de ${produto.descricao} é ${produto.quantidade}; a venda pede ${item.quantidade}.`);
      }
    } else if (item?.servico_id) {
      const { data: servico } = await ctx.admin
        .from("servicos")
        .select("id, descricao, preco")
        .eq("organization_id", ctx.orgId)
        .eq("id", item.servico_id)
        .maybeSingle();
      if (!servico) throw new Error("Um dos serviços da venda não foi encontrado nesta empresa. Nada foi alterado.");
      copia.nome_produto = copia.nome_produto || servico.descricao;
      copia.preco_unitario = Number(servico.preco) || 0;
    }
    itensComPreco.push(copia);
  }
  const { linhas, total } = itensResumo(itensComPreco);
  return {
    summary: compact({
      Ação: "Criar venda",
      Cliente: clienteNome,
      "CPF/CNPJ": args.cliente_cpf_cnpj,
      "E-mail": args.cliente_email,
      Itens: linhas,
      Total: total,
      "Forma de pagamento": args.forma_pagamento,
      "Status do pagamento": args.status_pagamento || "pendente",
      Observações: args.obs,
    }),
    warnings,
  };
}

async function prevCriarPedidoCompra(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar pedido de compra",
      Setor: args.setor || "estoque",
      Título: args.titulo,
      Observações: args.observacoes,
    }),
    warnings: [],
  };
}

async function prevCriarContaReceber(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  let clienteNome: string | undefined;
  let osNumero: string | undefined;
  if (args.cliente_id) {
    const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
    if (!cliente) throw new Error("Não encontrei esse cliente nesta empresa. Nada foi alterado.");
    clienteNome = cliente.nome;
  }
  if (args.ordem_servico_id) {
    const os = await findOs(ctx.admin, ctx.orgId, args.ordem_servico_id);
    if (!os) throw new Error("Não encontrei essa OS nesta empresa. Nada foi alterado.");
    osNumero = os.numero;
  }
  return {
    summary: compact({
      Ação: "Criar conta a receber",
      Cliente: clienteNome,
      OS: osNumero,
      Descrição: args.descricao,
      Equipamento: args.equipamento,
      Valor: args.valor,
      Vencimento: args.vencimento,
      "Condições de pagamento": args.condicoes_pagamento,
      Observações: args.observacoes,
      "Status inicial": "Em aberto",
    }),
    warnings: [],
  };
}

async function prevCriarContaPagar(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  let fornecedorNome: string | undefined;
  if (args.fornecedor_id) {
    const fornecedor = await findFornecedor(ctx.admin, ctx.orgId, args.fornecedor_id);
    if (!fornecedor) throw new Error("Não encontrei esse fornecedor nesta empresa. Nada foi alterado.");
    fornecedorNome = fornecedor.nome_fantasia || fornecedor.nome;
  }
  return {
    summary: compact({
      Ação: "Criar conta a pagar",
      Fornecedor: fornecedorNome,
      Descrição: args.descricao,
      Categoria: args.categoria,
      Valor: args.valor,
      Vencimento: args.data_vencimento,
      Recorrente: args.recorrente ? `Sim${args.periodicidade ? ` (${args.periodicidade})` : ""}` : "Não",
      Observações: args.observacoes,
      "Status inicial": "Pendente",
    }),
    warnings: [],
  };
}

async function prevRegistrarRecebimento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const os = await findOs(ctx.admin, ctx.orgId, args.os_id);
  if (!os) throw new Error("Não encontrei essa OS nesta empresa. Nada foi alterado.");
  const warnings: string[] = [];
  if (os.status === "cancelada") warnings.push("A OS informada está cancelada.");
  const { data: conta } = await ctx.admin
    .from("contas_receber")
    .select("valor, valor_recebido, saldo, status")
    .eq("organization_id", ctx.orgId)
    .eq("ordem_servico_id", args.os_id)
    .maybeSingle();
  const saldoAtual = conta ? Number(conta.saldo) : null;
  if (saldoAtual !== null && Number(args.valor) > saldoAtual) {
    warnings.push("O valor é maior que o saldo em aberto da OS. Confira antes de confirmar.");
  }
  let clienteNome: string | undefined;
  if (os.cliente_id) {
    const cliente = await findCliente(ctx.admin, ctx.orgId, os.cliente_id);
    clienteNome = cliente?.nome;
  }
  return {
    summary: compact({
      Ação: "Registrar recebimento",
      OS: os.numero,
      Cliente: clienteNome,
      "Valor da OS": os.valor_final,
      "Saldo em aberto": saldoAtual ?? undefined,
      "Valor recebido agora": args.valor,
      "Saldo depois": saldoAtual !== null ? Math.max(0, saldoAtual - Number(args.valor)) : undefined,
      "Forma de pagamento": args.forma,
      Equipamento: args.equipamento,
      Condições: args.condicoes,
      Observações: args.obs,
    }),
    warnings,
  };
}

async function prevRegistrarPagamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: conta } = await ctx.admin
    .from("contas_pagar")
    .select("id, descricao, valor, valor_pago, saldo, status, data_vencimento, fornecedor_id")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.conta_id)
    .maybeSingle();
  if (!conta) throw new Error("Não encontrei essa conta a pagar nesta empresa. Nada foi alterado.");
  const warnings: string[] = [];
  if (conta.status === "pago") warnings.push("Esta conta já está marcada como paga.");
  if (conta.status === "cancelado") warnings.push("Esta conta está cancelada.");
  const saldo = Number(conta.saldo) || 0;
  if (Number(args.valor) > saldo) warnings.push("O valor é maior que o saldo da conta. Confira antes de confirmar.");
  let fornecedorNome: string | undefined;
  if (conta.fornecedor_id) {
    const fornecedor = await findFornecedor(ctx.admin, ctx.orgId, conta.fornecedor_id);
    fornecedorNome = fornecedor?.nome_fantasia || fornecedor?.nome;
  }
  return {
    summary: compact({
      Ação: "Registrar pagamento",
      Conta: conta.descricao,
      Fornecedor: fornecedorNome,
      Vencimento: conta.data_vencimento,
      "Valor da conta": conta.valor,
      "Já pago": conta.valor_pago,
      "Saldo atual": saldo,
      "Valor pago agora": args.valor,
      "Saldo depois": Math.max(0, saldo - Number(args.valor)),
      "Forma de pagamento": args.forma,
      Observações: args.obs,
    }),
    warnings,
  };
}

async function prevMovimentarEstoque(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: item } = await ctx.admin
    .from("itens_estoque")
    .select("id, codigo, descricao, quantidade")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.item_id)
    .maybeSingle();
  if (!item) throw new Error("Não encontrei esse produto nesta empresa. Nada foi alterado.");
  const warnings: string[] = [];
  const atual = Number(item.quantidade) || 0;
  const novo = atual + Number(args.delta || 0);
  if (novo < 0) warnings.push(`O saldo resultaria negativo (${novo}).`);
  return {
    summary: compact({
      Ação: "Movimentar estoque",
      Item: `${item.codigo || ""} ${item.descricao}`.trim(),
      "Saldo atual": atual,
      Alteração: args.delta,
      "Novo saldo": novo,
      Motivo: args.motivo || "Ajuste via Copiloto",
      Origem: args.origem_tipo,
    }),
    warnings,
  };
}

async function prevAlterarComissao(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const os = await findOs(ctx.admin, ctx.orgId, args.os_id);
  if (!os) throw new Error("Não encontrei essa OS nesta empresa. Nada foi alterado.");
  const { data: osFull } = await ctx.admin
    .from("ordens_servico")
    .select("commission_total, commission_override, tecnico_id")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.os_id)
    .maybeSingle();
  let tecnicoNome: string | undefined;
  if (osFull?.tecnico_id) {
    const tecnico = await findTecnico(ctx.admin, ctx.orgId, osFull.tecnico_id);
    tecnicoNome = tecnico?.nome || tecnico?.email;
  }
  const atual = osFull?.commission_override ?? osFull?.commission_total;
  return {
    summary: compact({
      Ação: "Alterar comissão",
      OS: os.numero,
      Técnico: tecnicoNome,
      "Comissão atual": atual ?? undefined,
      "Nova comissão": args.valor,
      Motivo: args.motivo,
    }),
    warnings: ["Esta ação altera a comissão paga ao técnico."],
  };
}

async function prevCancelarRecebimento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const conta = await findContaReceber(ctx.admin, ctx.orgId, args.conta_id);
  if (!conta) throw new Error("Não encontrei essa conta a receber nesta empresa. Nada foi alterado.");
  let clienteNome: string | undefined;
  let osNumero: string | undefined;
  if (conta.cliente_id) clienteNome = (await findCliente(ctx.admin, ctx.orgId, conta.cliente_id))?.nome;
  if (conta.ordem_servico_id) osNumero = (await findOs(ctx.admin, ctx.orgId, conta.ordem_servico_id))?.numero;
  return {
    summary: compact({
      Ação: "Cancelar recebimento",
      Conta: conta.descricao,
      Cliente: clienteNome,
      OS: osNumero,
      "Valor da conta": conta.valor,
      "Valor recebido": conta.valor_recebido,
      Saldo: conta.saldo,
      Vencimento: conta.vencimento,
      Status: conta.status,
      Motivo: args.motivo,
    }),
    warnings: ["Esta operação cancela o recebimento e estorna o lançamento financeiro. Não pode ser desfeita."],
  };
}

async function prevEstornarLancamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: lanc } = await ctx.admin
    .from("financeiro")
    .select("id, descricao, valor, tipo, data_transacao, categoria")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.financeiro_id)
    .maybeSingle();
  if (!lanc) throw new Error("Não encontrei esse lançamento nesta empresa. Nada foi alterado.");
  return {
    summary: compact({
      Ação: "Estornar lançamento",
      Descrição: lanc.descricao,
      Categoria: lanc.categoria,
      Tipo: lanc.tipo,
      Valor: lanc.valor,
      Data: lanc.data_transacao,
      Motivo: args.motivo,
    }),
    warnings: ["Esta operação estorna um lançamento financeiro. Não pode ser desfeita."],
  };
}

async function prevCancelarOS(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const os = await findOs(ctx.admin, ctx.orgId, args.os_id);
  if (!os) throw new Error("Não encontrei essa OS nesta empresa. Nada foi alterado.");
  const warnings = ["A OS será marcada como cancelada. Não pode ser desfeita."];
  if (["concluida", "finalizada", "entregue"].includes(os.status)) {
    warnings.push(`Esta OS já está ${os.status}. Cancelar agora muda o histórico dela.`);
  }
  if (os.status === "cancelada") warnings.push("Esta OS já está cancelada.");
  let clienteNome: string | undefined;
  if (os.cliente_id) clienteNome = (await findCliente(ctx.admin, ctx.orgId, os.cliente_id))?.nome;
  return {
    summary: compact({
      Ação: "Cancelar OS",
      OS: os.numero,
      Cliente: clienteNome,
      "Status atual": os.status,
      Valor: os.valor_final,
    }),
    warnings,
  };
}

async function prevCancelarVenda(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: venda } = await ctx.admin
    .from("vendas")
    .select("id, numero, cliente_nome, valor_total, status_pagamento, forma_pagamento")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.venda_id)
    .maybeSingle();
  if (!venda) throw new Error("Não encontrei essa venda nesta empresa. Nada foi alterado.");
  const { data: itens } = await ctx.admin
    .from("venda_itens")
    .select("nome_produto, quantidade, preco_unitario")
    .eq("venda_id", args.venda_id)
    .limit(50);
  const linhas = (Array.isArray(itens) ? itens : []).map(
    (i: any) => `${i.quantidade}× ${i.nome_produto || "Item"}`,
  );
  return {
    summary: compact({
      Ação: "Cancelar venda",
      Venda: venda.numero,
      Cliente: venda.cliente_nome,
      Itens: linhas.length ? linhas : undefined,
      Valor: venda.valor_total,
      "Forma de pagamento": venda.forma_pagamento,
      "Status do pagamento": venda.status_pagamento,
    }),
    warnings: ["A venda será cancelada e o estoque dos itens tende a ser devolvido. Não pode ser desfeita."],
  };
}

/** Tabela de exclusão → entidade resolvível por nome/número/código. */
export const DELETE_TABLE_KIND: Record<string, EntityKind> = {
  clientes: "cliente",
  fornecedores: "fornecedor",
  itens_estoque: "item_estoque",
  servicos: "servico",
  orcamentos: "orcamento",
  ordens_servico: "ordem_servico",
  contas_receber: "conta_receber",
  contas_pagar: "conta_pagar",
  pedidos_compra: "pedido_compra",
};

const DELETE_TABLE_LABELS: Record<string, string> = {
  clientes: "Cliente",
  fornecedores: "Fornecedor",
  itens_estoque: "Produto",
  servicos: "Serviço",
  orcamentos: "Orçamento",
  ordens_servico: "Ordem de serviço",
  contas_receber: "Conta a receber",
  contas_pagar: "Conta a pagar",
  pedidos_compra: "Pedido de compra",
};

async function prevExcluirRegistro(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  if (!ALLOWED_DELETE_TABLES.has(args.tabela)) {
    throw new Error("Esse tipo de registro não pode ser excluído pelo Copiloto.");
  }
  const { data } = await ctx.admin
    .from(args.tabela)
    .select("*")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.registro_id)
    .maybeSingle();
  if (!data) throw new Error("Não encontrei esse registro nesta empresa. Nada foi excluído.");
  const nome =
    data.nome || data.nome_fantasia || data.descricao || data.titulo || data.numero ||
    data.equipamento || "Registro sem nome";
  return {
    summary: compact({
      Ação: "Excluir registro",
      Tipo: DELETE_TABLE_LABELS[args.tabela] || args.tabela,
      Registro: data.numero && data.descricao ? `${data.numero} — ${data.descricao}` : nome,
      Valor: data.valor ?? data.valor_final ?? data.preco ?? data.preco_venda,
      Status: data.status,
      Telefone: data.telefone,
      Código: data.codigo,
    }),
    warnings: ["Esta exclusão é permanente e não pode ser desfeita. Registros ligados a ele podem impedir a exclusão."],
  };
}

// ---------------------------------------------------------------------------
// Registro centralizado de ações
// ---------------------------------------------------------------------------

const ACTIONS: Record<string, ActionDefinition> = {};

interface QueryEntry {
  name: string;
  description: string;
  permission: string;
  access: CopilotActionAccess;
  entityFields?: EntityFieldSpec[];
  schema: Record<string, FieldRule>;
  exec: (args: any, ctx: ExecCtx) => Promise<any>;
}

interface MutationEntry {
  name: string;
  description: string;
  permission: string;
  access: CopilotActionAccess;
  entityFields?: EntityFieldSpec[];
  risk: RiskLevel;
  requiresTyped?: boolean;
  schema: Record<string, FieldRule>;
  preview: (args: any, ctx: ExecCtx) => Promise<ActionPreviewData>;
  execute: (args: any, ctx: ExecCtx) => Promise<any>;
}

const listLimit: FieldRule = { type: "number", min: 1, max: 100, description: "máximo de registros retornados" };
const nameStr: FieldRule = { type: "string", required: true, min: 2, max: 200 };
const optStr: FieldRule = { type: "string", max: 500 };
const money: FieldRule = { type: "number", min: 0 };
const moneyRequired: FieldRule = { type: "number", required: true, min: 0.01, description: "valor em reais, maior que zero" };
const busca: FieldRule = { type: "string", max: 80, description: "texto para buscar (nome, descrição, código ou número)" };
const dataStr: FieldRule = { type: "string", max: 10, description: "data AAAA-MM-DD" };
const idStr: FieldRule = { type: "string", max: 64, description: "id interno, só se vier do contexto da tela; nunca invente — prefira o campo de referência com o nome/número que o usuário falou" };
const optId: FieldRule = { type: "string", max: 64, description: "id interno do registro, se conhecido do contexto da tela" };
const refCliente: FieldRule = { type: "string", max: 120, description: "cliente como o usuário falou: nome, telefone ou CPF/CNPJ" };
const refTecnico: FieldRule = { type: "string", max: 120, description: "técnico como o usuário falou: nome ou e-mail" };
const refFornecedor: FieldRule = { type: "string", max: 120, description: "fornecedor como o usuário falou: nome, fantasia ou CNPJ" };
const refOs: FieldRule = { type: "string", max: 120, description: "OS como o usuário falou: número (ex.: 123 ou OS-123) ou equipamento" };
const refConta: FieldRule = { type: "string", max: 160, description: "conta como o usuário falou: descrição ou categoria" };
const refItem: FieldRule = { type: "string", max: 160, description: "produto como o usuário falou: descrição ou código" };
const refLancamento: FieldRule = { type: "string", max: 160, description: "lançamento como o usuário falou: descrição ou categoria" };
const refVenda: FieldRule = { type: "string", max: 120, description: "venda como o usuário falou: número ou nome do cliente" };
const refRegistro: FieldRule = { type: "string", max: 160, description: "registro como o usuário falou: nome, número, código ou descrição" };
const STATUS_OS = ["recebido", "aberta", "aguardando_diagnostico", "aguardando_aprovacao", "aprovado", "em_andamento", "em_reparo", "em_testes", "aguardando_peca", "pronto_retirada", "concluida", "finalizada", "entregue", "cancelada"];
const FORMAS_PAGAMENTO = ["pix", "dinheiro", "cartao_credito", "cartao_debito", "boleto", "transferencia"];

const queries: QueryEntry[] = [
  { name: "listar_clientes", description: "Lista clientes da empresa, com busca por nome, e-mail, telefone ou documento", permission: "clientes.read", access: { href: "/clientes", roles: ROLES_TODOS, operation: "leitura" }, exec: execListClientes, schema: { limit: listLimit, busca, cidade: optStr } },
  { name: "consultar_cliente", description: "Detalhes de um cliente pelo nome, telefone ou documento", permission: "clientes.read", access: { href: "/clientes", roles: ROLES_TODOS, operation: "leitura" }, entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: true, label: "Cliente" }], exec: execConsultarCliente, schema: { cliente_id: idStr, cliente_ref: refCliente } },
  { name: "listar_fornecedores", description: "Lista fornecedores da empresa, com busca por nome ou documento", permission: "fornecedores.read", access: { href: "/fornecedores", roles: ROLES_TODOS, operation: "leitura" }, exec: execListFornecedores, schema: { limit: listLimit, busca } },
  { name: "listar_produtos_estoque", description: "Lista produtos e peças do estoque, com busca, categoria e estoque baixo", permission: "produtos.read", access: { href: "/estoque", roles: ROLES_TODOS, operation: "leitura" }, exec: execListProdutosEstoque, schema: { limit: listLimit, busca, categoria: optStr, estoque_baixo: { type: "boolean", description: "true para só itens no estoque mínimo ou abaixo" } } },
  { name: "listar_servicos", description: "Lista serviços cadastrados e preços", permission: "servicos.read", access: { href: "/servicos", roles: ROLES_TODOS, operation: "leitura" }, exec: execListServicos, schema: { limit: listLimit, busca, ativo: { type: "boolean" } } },
  { name: "consultar_ordens_servico", description: "Consulta ordens de serviço por status, prioridade, cliente, busca ou período", permission: "ordens_servico.read", access: { href: "/ordens-servico", roles: ROLES_TODOS, operation: "leitura" }, entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: false, label: "Cliente" }], exec: execListOrdensServico, schema: { limit: listLimit, busca, status: { ...optStr, enum: STATUS_OS }, prioridade: { ...optStr, enum: ["baixa", "media", "alta"] }, cliente_id: optId, cliente_ref: refCliente, data_inicio: dataStr, data_fim: dataStr } },
  { name: "consultar_vendas", description: "Consulta vendas por cliente, pagamento ou período", permission: "vendas.read", access: { href: "/vendas", roles: ROLES_EQUIPE, operation: "leitura" }, exec: execListVendas, schema: { limit: listLimit, busca, status_pagamento: { ...optStr, enum: ["pendente", "pago", "parcial", "cancelado"] }, forma_pagamento: { ...optStr, enum: FORMAS_PAGAMENTO }, data_inicio: dataStr, data_fim: dataStr } },
  { name: "consultar_compras", description: "Consulta pedidos de compra da empresa", permission: "pedidos_compra.read", access: { href: "/compras", roles: ROLES_EQUIPE, operation: "leitura" }, exec: execListCompras, schema: { limit: listLimit, busca, setor: optStr } },
  { name: "consultar_contas_receber", description: "Consulta contas a receber, inclusive vencidas e por vencimento", permission: "contas_receber.read", access: { href: "/contas-receber", roles: ROLES_EQUIPE, operation: "leitura", planFeature: "contas_receber" }, entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: false, label: "Cliente" }], exec: execListContasReceber, schema: { limit: listLimit, busca, status: { ...optStr, enum: ["aberto", "quitado", "cancelado"] }, cliente_id: optId, cliente_ref: refCliente, vencidas: { type: "boolean", description: "true para só contas em aberto já vencidas" }, vencimento_ate: dataStr } },
  { name: "consultar_contas_pagar", description: "Consulta contas a pagar, inclusive vencidas e por categoria", permission: "contas_pagar.read", access: { href: "/contas-pagar", roles: ROLES_EQUIPE, operation: "leitura", planFeature: "contas_pagar" }, exec: execListContasPagar, schema: { limit: listLimit, busca, status: { ...optStr, enum: ["pendente", "pago", "cancelado"] }, categoria: optStr, vencidas: { type: "boolean", description: "true para só contas pendentes já vencidas" }, vencimento_ate: dataStr } },
  { name: "consultar_financeiro", description: "Consulta lançamentos financeiros (receitas e despesas) por período", permission: "financeiro.read", access: { href: "/financeiro", roles: ROLES_EQUIPE, operation: "leitura" }, exec: execListFinanceiro, schema: { limit: listLimit, busca, tipo: { ...optStr, enum: ["receita", "despesa"] }, categoria: optStr, data_inicio: dataStr, data_fim: dataStr } },
  { name: "listar_usuarios", description: "Lista usuários da equipe da empresa", permission: "equipe.read", access: { href: "/equipe", roles: ROLES_ADMIN, operation: "leitura" }, exec: execListUsuarios, schema: { limit: listLimit, busca } },
  { name: "consultar_notas_fiscais", description: "Consulta notas fiscais emitidas por status ou período", permission: "notas_fiscais.read", access: { href: "/fiscal/notas", roles: ROLES_EQUIPE, operation: "leitura" }, exec: execListNotasFiscais, schema: { limit: listLimit, status: optStr, tipo: optStr, data_inicio: dataStr, data_fim: dataStr } },
  { name: "calcular_comissoes", description: "Comissões dos técnicos no período (sem datas, mês corrente)", permission: "comissoes.read", access: { href: "/comissoes", roles: ROLES_ADMIN, operation: "leitura" }, exec: execCalcularComissoes, schema: { data_inicio: dataStr, data_fim: dataStr } },
  { name: "consultar_plano", description: "Plano, assinatura e limites da empresa", permission: "assinatura.read", access: { href: "/assinatura", roles: ROLES_ADMIN, operation: "leitura" }, exec: execConsultarPlano, schema: {} },
  { name: "gerar_relatorio", description: "Relatório no chat ou arquivo PDF/CSV para baixar no próprio chat. Use para pedidos de relatório, listagem completa ou exportação; se pedirem PDF, CSV, planilha ou arquivo, preencha formato", permission: "relatorios.read", access: { href: "/relatorios", roles: ROLES_TODOS, operation: "leitura" }, exec: execGerarRelatorio, schema: { fonte: { ...optStr, enum: [...RELATORIO_FONTES], description: "fonte do relatório; sem fonte citada, deixe fora (padrão vendas)" }, formato: { ...optStr, enum: ["texto", "pdf", "csv"], description: "pdf ou csv quando pedirem arquivo para baixar; sem pedido de arquivo, deixe fora" }, colunas: { ...optStr, description: "colunas separadas por vírgula; se não souber os nomes internos, deixe fora que o sistema escolhe as principais" }, filtro_campo: { ...optStr, description: "campo do filtro citado pelo usuário; se não souber o nome interno, deixe fora" }, filtro_operador: { ...optStr, enum: ["eq", "neq", "gt", "gte", "lt", "lte", "ilike"], description: "eq igual, ilike contém; sem certeza, deixe fora" }, filtro_valor: { ...optStr, description: "valor do filtro como o usuário falou, ex.: despesa, pago, Cristalina" }, data_inicio: dataStr, data_fim: dataStr, limite: { type: "number", min: 1, max: 5000, description: "máximo de linhas; PDF até 1000, CSV até 5000, texto até 500" } } },
  { name: "consultar_indicadores", description: "Indicadores operacionais da oficina", permission: "oficina.read", access: { href: "/workshop/live", roles: ROLES_TODOS, operation: "leitura" }, exec: execConsultarIndicadores, schema: {} },
];

for (const q of queries) {
  ACTIONS[q.name] = {
    name: q.name,
    description: q.description,
    risk: "normal",
    permission: q.permission,
    access: q.access,
    entityFields: q.entityFields,
    requiresConfirmation: false,
    schema: q.schema,
    preview: q.exec,
    execute: q.exec,
  };
}

const mutations: MutationEntry[] = [
  // Cadastros
  {
    name: "criar_cliente",
    description: "Cadastra um cliente novo (nome e telefone obrigatórios)",
    permission: "clientes.create",
    access: { href: "/clientes", roles: ROLES_EQUIPE, operation: "criacao" },
    risk: "normal",
    schema: {
      nome: nameStr,
      telefone: { type: "string", required: true, min: 5, max: 30 },
      email: optStr,
      cpf_cnpj: optStr,
      endereco: optStr,
      cidade: optStr,
      estado: optStr,
      cep: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarCliente,
    execute: execCriarCliente,
  },
  {
    name: "atualizar_cliente",
    description: "Atualiza dados de um cliente existente; só os campos enviados mudam",
    permission: "clientes.update",
    access: { href: "/clientes", roles: ROLES_EQUIPE, operation: "edicao" },
    entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: true, label: "Cliente" }],
    risk: "normal",
    schema: {
      cliente_id: idStr,
      cliente_ref: refCliente,
      nome: { type: "string", min: 2, max: 200 },
      telefone: { type: "string", min: 5, max: 30 },
      email: optStr,
      cpf_cnpj: optStr,
      endereco: optStr,
      cidade: optStr,
      estado: optStr,
      cep: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevAtualizarCliente,
    execute: execAtualizarCliente,
  },
  {
    name: "criar_fornecedor",
    description: "Cadastra um fornecedor novo",
    permission: "fornecedores.create",
    access: { href: "/fornecedores", roles: ROLES_EQUIPE, operation: "criacao" },
    risk: "normal",
    schema: {
      nome: nameStr,
      nome_fantasia: optStr,
      cpf_cnpj: optStr,
      contato: optStr,
      telefone: optStr,
      email: optStr,
      cep: optStr,
      endereco: optStr,
      numero: optStr,
      complemento: optStr,
      bairro: optStr,
      cidade: optStr,
      estado: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarFornecedor,
    execute: execCriarFornecedor,
  },
  {
    name: "criar_produto",
    description: "Cadastra produto ou peça no estoque",
    permission: "produtos.create",
    access: { href: "/estoque", roles: ROLES_EQUIPE, operation: "criacao" },
    risk: "normal",
    schema: {
      codigo: { type: "string", required: true, min: 1, max: 60 },
      descricao: { type: "string", required: true, min: 2, max: 300 },
      categoria: optStr,
      custo_unitario: money,
      preco_venda: money,
      quantidade: { type: "number", min: 0 },
      estoque_minimo: { type: "number", min: 0 },
      ncm: optStr,
      cest: optStr,
      cfop: optStr,
      origem: { type: "number", min: 0, max: 8 },
      csosn: optStr,
      unidade: optStr,
      gtin: optStr,
      emite_nfe: { type: "boolean" },
    },
    preview: prevCriarProduto,
    execute: execCriarProduto,
  },
  {
    name: "criar_servico",
    description: "Cadastra um serviço com preço",
    permission: "servicos.create",
    access: { href: "/servicos", roles: ROLES_EQUIPE, operation: "criacao" },
    risk: "normal",
    schema: {
      descricao: { type: "string", required: true, min: 2, max: 300 },
      preco: moneyRequired,
      tempo_estimado: optStr,
      tipo_cobranca: optStr,
      valor_fixo: money,
      valor_hora: money,
      hora_minima: money,
      fracionamento: optStr,
      nivel_minimo: { type: "number", min: 0 },
      desconto_maximo_percentual: { type: "number", min: 0, max: 100 },
    },
    preview: prevCriarServico,
    execute: execCriarServico,
  },
  {
    name: "criar_ordem_servico",
    description: "Abre uma ordem de serviço para um cliente (nome, telefone ou documento em cliente_ref)",
    permission: "ordens_servico.create",
    access: { href: "/ordens-servico", roles: ROLES_EQUIPE, operation: "criacao" },
    entityFields: [
      { field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: true, label: "Cliente" },
      { field: "tecnico_id", refField: "tecnico_ref", kind: "tecnico", required: false, label: "Técnico" },
    ],
    risk: "normal",
    schema: {
      cliente_id: idStr,
      cliente_ref: refCliente,
      tipo_equipamento: { ...optStr, enum: ["drone_agricola", "drone_convencional", "controle", "bateria", "outro"] },
      modelo_equipamento: optStr,
      numero_serie: optStr,
      descricao_problema: { type: "string", required: true, min: 2, max: 2000 },
      diagnostico: { type: "string", max: 2000 },
      tecnico_id: optId,
      tecnico_ref: refTecnico,
      prioridade: { ...optStr, enum: ["baixa", "media", "alta"] },
      valor_orcamento: money,
      valor_final: money,
      observacoes: { type: "string", max: 2000 },
      marca: optStr,
      tipo_os: { ...optStr, enum: ["normal", "revisao"] },
    },
    preview: prevCriarOrdemServico,
    execute: execCriarOrdemServico,
  },
  {
    name: "criar_orcamento",
    description: "Cria orçamento para um cliente (nome, telefone ou documento em cliente_ref)",
    permission: "orcamentos.create",
    access: { href: "/orcamentos", roles: ROLES_EQUIPE, operation: "criacao" },
    entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: true, label: "Cliente" }],
    risk: "normal",
    schema: {
      cliente_id: idStr,
      cliente_ref: refCliente,
      equipamento: optStr,
      descricao: { type: "string", required: true, min: 2, max: 2000 },
      valor: moneyRequired,
      desconto: money,
      itens: optStr,
    },
    preview: prevCriarOrcamento,
    execute: execCriarOrcamento,
  },
  {
    name: "criar_venda",
    description: "Registra uma venda; itens em JSON com nome_produto, quantidade e preco_unitario (produto do estoque pode ir pelo nome, o sistema resolve)",
    permission: "vendas.create",
    access: { href: "/pdv", roles: ROLES_EQUIPE, operation: "financeiro" },
    entityFields: [{ field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: false, label: "Cliente" }],
    risk: "financial",
    schema: {
      cliente_id: optId,
      cliente_ref: refCliente,
      cliente_nome: optStr,
      cliente_cpf_cnpj: optStr,
      cliente_email: optStr,
      forma_pagamento: { ...optStr, enum: FORMAS_PAGAMENTO },
      status_pagamento: { ...optStr, enum: ["pendente", "pago"] },
      obs: { type: "string", max: 2000 },
      itens: { type: "string", required: true, max: 20000 },
    },
    preview: prevCriarVenda,
    execute: execCriarVenda,
  },
  {
    name: "criar_pedido_compra",
    description: "Cria um pedido de compra interno",
    permission: "pedidos_compra.create",
    access: { href: "/compras", roles: ROLES_EQUIPE, operation: "criacao" },
    risk: "normal",
    schema: {
      setor: optStr,
      titulo: { type: "string", required: true, min: 2, max: 200 },
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarPedidoCompra,
    execute: execCriarPedidoCompra,
  },
  {
    name: "criar_conta_receber",
    description: "Cria uma conta a receber com valor",
    permission: "contas_receber.create",
    access: { href: "/contas-receber", roles: ROLES_EQUIPE, operation: "financeiro", planFeature: "contas_receber" },
    entityFields: [
      { field: "ordem_servico_id", refField: "os_ref", kind: "ordem_servico", required: false, label: "Ordem de serviço" },
      { field: "cliente_id", refField: "cliente_ref", kind: "cliente", required: false, label: "Cliente" },
    ],
    risk: "financial",
    schema: {
      ordem_servico_id: optId,
      os_ref: refOs,
      cliente_id: optId,
      cliente_ref: refCliente,
      descricao: { type: "string", required: true, min: 2, max: 300 },
      equipamento: optStr,
      valor: moneyRequired,
      vencimento: dataStr,
      condicoes_pagamento: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarContaReceber,
    execute: execCriarContaReceber,
  },
  {
    name: "criar_conta_pagar",
    description: "Cria uma conta a pagar com valor e vencimento",
    permission: "contas_pagar.create",
    access: { href: "/contas-pagar", roles: ROLES_EQUIPE, operation: "financeiro", planFeature: "contas_pagar" },
    entityFields: [{ field: "fornecedor_id", refField: "fornecedor_ref", kind: "fornecedor", required: false, label: "Fornecedor" }],
    risk: "financial",
    schema: {
      fornecedor_id: optId,
      fornecedor_ref: refFornecedor,
      descricao: { type: "string", required: true, min: 2, max: 300 },
      categoria: { type: "string", required: true, min: 2, max: 100 },
      valor: { type: "number", required: true, min: 0 },
      data_vencimento: { type: "string", required: true, min: 8, max: 30 },
      recorrente: { type: "boolean" },
      periodicidade: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarContaPagar,
    execute: execCriarContaPagar,
  },
  {
    name: "registrar_recebimento",
    description: "Registra recebimento de uma OS (número em os_ref)",
    permission: "recebimento.registrar",
    access: { href: "/ordens-servico", roles: ROLES_EQUIPE, operation: "financeiro" },
    entityFields: [{ field: "os_id", refField: "os_ref", kind: "ordem_servico", required: true, label: "Ordem de serviço" }],
    risk: "financial",
    schema: {
      os_id: idStr,
      os_ref: refOs,
      valor: { type: "number", required: true, min: 0.01 },
      forma: { ...optStr, enum: FORMAS_PAGAMENTO },
      equipamento: optStr,
      condicoes: optStr,
      obs: { type: "string", max: 2000 },
    },
    preview: prevRegistrarRecebimento,
    execute: execRegistrarRecebimento,
  },
  {
    name: "registrar_pagamento",
    description: "Registra pagamento de uma conta a pagar (descrição em conta_ref)",
    permission: "pagamento.registrar",
    access: { href: "/contas-pagar", roles: ROLES_EQUIPE, operation: "financeiro", planFeature: "contas_pagar" },
    entityFields: [{ field: "conta_id", refField: "conta_ref", kind: "conta_pagar", required: true, label: "Conta a pagar" }],
    risk: "financial",
    schema: {
      conta_id: idStr,
      conta_ref: refConta,
      valor: { type: "number", required: true, min: 0.01 },
      forma: { ...optStr, enum: FORMAS_PAGAMENTO },
      obs: { type: "string", max: 2000 },
    },
    preview: prevRegistrarPagamento,
    execute: execRegistrarPagamento,
  },
  {
    name: "movimentar_estoque",
    description: "Ajusta a quantidade de um item de estoque (delta positivo entra, negativo sai)",
    permission: "estoque.movimentar",
    access: { href: "/estoque", roles: ROLES_EQUIPE, operation: "edicao" },
    entityFields: [{ field: "item_id", refField: "item_ref", kind: "item_estoque", required: true, label: "Produto" }],
    risk: "normal",
    schema: {
      item_id: idStr,
      item_ref: refItem,
      delta: { type: "number", required: true },
      motivo: { type: "string", max: 500 },
      origem_tipo: optStr,
      origem_id: optStr,
    },
    preview: prevMovimentarEstoque,
    execute: execMovimentarEstoque,
  },
  {
    name: "alterar_comissao",
    description: "Altera o valor de comissão de uma OS",
    permission: "comissao.alterar",
    access: { href: "/comissoes", roles: ROLES_ADMIN, operation: "financeiro" },
    entityFields: [{ field: "os_id", refField: "os_ref", kind: "ordem_servico", required: true, label: "Ordem de serviço" }],
    risk: "financial",
    schema: {
      os_id: idStr,
      os_ref: refOs,
      valor: { type: "number", required: true, min: 0 },
      motivo: { type: "string", max: 500 },
    },
    preview: prevAlterarComissao,
    execute: execAlterarComissao,
  },

  // Críticas (confirmação reforçada — digitar CONFIRMAR)
  {
    name: "cancelar_recebimento",
    description: "Cancela um recebimento (crítica, exige CONFIRMAR)",
    permission: "recebimento.cancelar",
    access: { href: "/contas-receber", roles: ROLES_EQUIPE, operation: "financeiro", planFeature: "contas_receber" },
    entityFields: [{ field: "conta_id", refField: "conta_ref", kind: "conta_receber", required: true, label: "Conta a receber" }],
    risk: "financial",
    requiresTyped: true,
    schema: {
      conta_id: idStr,
      conta_ref: refConta,
      motivo: { type: "string", max: 500 },
    },
    preview: prevCancelarRecebimento,
    execute: execCancelarRecebimento,
  },
  {
    name: "estornar_lancamento",
    description: "Estorna um lançamento financeiro (crítica, exige CONFIRMAR)",
    permission: "lancamento.estornar",
    access: { href: "/financeiro", roles: ROLES_EQUIPE, operation: "financeiro" },
    entityFields: [{ field: "financeiro_id", refField: "lancamento_ref", kind: "financeiro", required: true, label: "Lançamento financeiro" }],
    risk: "financial",
    requiresTyped: true,
    schema: {
      financeiro_id: idStr,
      lancamento_ref: refLancamento,
      motivo: { type: "string", max: 500 },
    },
    preview: prevEstornarLancamento,
    execute: execEstornarLancamento,
  },
  {
    name: "cancelar_os",
    description: "Cancela uma ordem de serviço (crítica, exige CONFIRMAR)",
    permission: "os.cancelar",
    access: { href: "/ordens-servico", roles: ROLES_EQUIPE, operation: "exclusao" },
    entityFields: [{ field: "os_id", refField: "os_ref", kind: "ordem_servico", required: true, label: "Ordem de serviço" }],
    risk: "critical",
    requiresTyped: true,
    schema: {
      os_id: idStr,
      os_ref: refOs,
    },
    preview: prevCancelarOS,
    execute: execCancelarOS,
  },
  {
    name: "cancelar_venda",
    description: "Cancela uma venda (crítica, exige CONFIRMAR)",
    permission: "venda.cancelar",
    access: { href: "/vendas", roles: ROLES_EQUIPE, operation: "financeiro" },
    entityFields: [{ field: "venda_id", refField: "venda_ref", kind: "venda", required: true, label: "Venda" }],
    risk: "financial",
    requiresTyped: true,
    schema: {
      venda_id: idStr,
      venda_ref: refVenda,
    },
    preview: prevCancelarVenda,
    execute: execCancelarVenda,
  },
  {
    name: "excluir_registro",
    description: "Exclui um registro permanentemente (crítica, exige CONFIRMAR)",
    permission: "registro.excluir",
    access: { href: "/configuracoes", roles: ROLES_ADMIN, operation: "exclusao" },
    risk: "critical",
    requiresTyped: true,
    schema: {
      tabela: { type: "string", required: true, enum: ["clientes", "fornecedores", "itens_estoque", "servicos", "orcamentos", "ordens_servico", "contas_receber", "contas_pagar", "pedidos_compra"] },
      registro_id: idStr,
      registro_ref: refRegistro,
    },
    preview: prevExcluirRegistro,
    execute: execExcluirRegistro,
  },
];

for (const m of mutations) {
  ACTIONS[m.name] = {
    name: m.name,
    description: m.description,
    risk: m.risk,
    permission: m.permission,
    access: m.access,
    entityFields: m.entityFields,
    requiresConfirmation: true,
    requiresTypedConfirmation: m.requiresTyped,
    schema: m.schema,
    preview: m.preview,
    execute: m.execute,
  };
}

export function getAction(name: string): ActionDefinition | undefined {
  return ACTIONS[name];
}

export function listActions(): ActionDefinition[] {
  return Object.values(ACTIONS);
}

export { validateArgs, hashPayload, getUserOrg };
export type { ValidationResult };
