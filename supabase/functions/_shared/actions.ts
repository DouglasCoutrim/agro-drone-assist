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
}

export interface ExecCtx {
  admin: any;
  caller: any;
  orgId: string;
  userId: string;
}

export interface ActionPreviewData {
  summary: Record<string, any>;
  warnings: string[];
}

export interface ActionDefinition {
  name: string;
  risk: RiskLevel;
  permission: string;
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
    data[field] = value;
  }
  return { ok: true, data };
}

async function hashPayload(payload: any): Promise<string> {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(JSON.stringify(payload));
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

const DEFAULT_PERMISSIONS: Record<string, boolean> = {
  acesso_dashboard: true,
  acesso_os: true,
  acesso_meu_painel: true,
  acesso_oficina_vivo: true,
  acesso_clientes: true,
  acesso_estoque: true,
  acesso_servicos: true,
  acesso_financeiro: false,
  acesso_cobrancas: false,
  acesso_orcamentos: true,
  acesso_rotas: true,
  acesso_relatorios: true,
  acesso_equipe: true,
  acesso_empresa: true,
  acesso_configuracoes: true,
  acesso_checklist: true,
  acesso_notificacoes: true,
  acesso_wiki: true,
  acesso_suporte: true,
};

// Mapeia a permissão declarada em cada ação para a coluna de user_permissions.
const PERMISSION_COLUMN: Record<string, string> = {
  "clientes.create": "acesso_clientes",
  "clientes.update": "acesso_clientes",
  "fornecedores.create": "acesso_clientes",
  "produtos.create": "acesso_estoque",
  "servicos.create": "acesso_servicos",
  "ordens_servico.create": "acesso_os",
  "orcamentos.create": "acesso_orcamentos",
  "vendas.create": "acesso_financeiro",
  "pedidos_compra.create": "acesso_estoque",
  "contas_receber.create": "acesso_financeiro",
  "contas_pagar.create": "acesso_financeiro",
  "recebimento.registrar": "acesso_financeiro",
  "pagamento.registrar": "acesso_financeiro",
  "estoque.movimentar": "acesso_estoque",
  "comissao.alterar": "acesso_financeiro",
  "recebimento.cancelar": "acesso_financeiro",
  "lancamento.estornar": "acesso_financeiro",
  "os.cancelar": "acesso_os",
  "venda.cancelar": "acesso_financeiro",
  "registro.excluir": "acesso_configuracoes",
};

async function checkPermission(admin: any, userId: string, permission: string): Promise<boolean> {
  const column = PERMISSION_COLUMN[permission] || (permission in DEFAULT_PERMISSIONS ? permission : null);
  if (!column) return false;

  const { data: perms, error } = await admin
    .from("user_permissions")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return false;

  if (!perms) return Boolean(DEFAULT_PERMISSIONS[column]);
  return Boolean(perms[column]);
}

async function checkPlanLimit(admin: any, orgId: string): Promise<{ ok: boolean; message?: string }> {
  const { data: org, error } = await admin
    .from("organizations")
    .select("status, blocked_at, active")
    .eq("id", orgId)
    .maybeSingle();
  if (error || !org) return { ok: false, message: "Organização não encontrada" };
  if (org.status === "blocked" || org.blocked_at || org.active === false) {
    return { ok: false, message: "Organização bloqueada. Regularize a situação antes de executar ações." };
  }
  return { ok: true };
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
    .select("id, nome")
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
    .select("id")
    .eq("organization_id", orgId)
    .eq("id", tecnicoId)
    .maybeSingle();
  return data;
}

async function findFornecedor(admin: any, orgId: string, fornecedorId: string) {
  const { data } = await admin
    .from("fornecedores")
    .select("id")
    .eq("organization_id", orgId)
    .eq("id", fornecedorId)
    .maybeSingle();
  return data;
}

async function findContaReceber(admin: any, orgId: string, contaId: string) {
  const { data } = await admin
    .from("contas_receber")
    .select("id, descricao, valor, valor_recebido, saldo, status")
    .eq("organization_id", orgId)
    .eq("id", contaId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Consultas (não exigem confirmação; somente leitura)
// ---------------------------------------------------------------------------

async function execListClientes(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("clientes")
    .select("id, nome, email, telefone, cpf_cnpj, cidade, estado, created_at")
    .eq("organization_id", ctx.orgId)
    .order("nome", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "clientes", total: (data || []).length, registros: data || [] };
}

async function execConsultarCliente(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("clientes")
    .select("*")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.cliente_id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { tipo: "consulta", entidade: "cliente", encontrado: false };
  return { tipo: "consulta", entidade: "cliente", encontrado: true, registro: data };
}

async function execListFornecedores(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("fornecedores")
    .select("id, nome, nome_fantasia, cpf_cnpj, contato, telefone, email, cidade, estado, ativo")
    .eq("organization_id", ctx.orgId)
    .order("nome", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "fornecedores", total: (data || []).length, registros: data || [] };
}

async function execListProdutosEstoque(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("itens_estoque")
    .select("id, codigo, descricao, categoria, quantidade, estoque_minimo, preco_venda, custo_unitario, ativo")
    .eq("organization_id", ctx.orgId)
    .order("descricao", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "produtos_estoque", total: (data || []).length, registros: data || [] };
}

async function execListServicos(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("servicos")
    .select("id, descricao, preco, tipo_cobranca, valor_fixo, valor_hora, ativo")
    .eq("organization_id", ctx.orgId)
    .order("descricao", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "servicos", total: (data || []).length, registros: data || [] };
}

async function execListOrdensServico(args: any, ctx: ExecCtx) {
  let query = ctx.admin
    .from("ordens_servico")
    .select("id, numero, cliente_id, tipo_equipamento, modelo_equipamento, descricao_problema, status, prioridade, valor_final, tecnico_id, data_entrada, data_conclusao, created_at")
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false })
    .limit(args.limit || 50);
  if (args.status) query = query.eq("status", args.status);
  const { data, error } = await query;
  if (error) throw error;
  return { tipo: "consulta", entidade: "ordens_servico", total: (data || []).length, registros: data || [] };
}

async function execListVendas(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("vendas")
    .select("id, numero, cliente_nome, cliente_cpf_cnpj, valor_total, forma_pagamento, status_pagamento, data_venda, criado_em")
    .eq("organization_id", ctx.orgId)
    .order("criado_em", { ascending: false })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "vendas", total: (data || []).length, registros: data || [] };
}

async function execListContasReceber(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("contas_receber")
    .select("id, descricao, cliente_id, valor, valor_recebido, saldo, vencimento, status, created_at")
    .eq("organization_id", ctx.orgId)
    .order("vencimento", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "contas_receber", total: (data || []).length, registros: data || [] };
}

async function execListContasPagar(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("contas_pagar")
    .select("id, descricao, fornecedor_id, categoria, valor, valor_pago, saldo, data_vencimento, status")
    .eq("organization_id", ctx.orgId)
    .order("data_vencimento", { ascending: true })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "contas_pagar", total: (data || []).length, registros: data || [] };
}

async function execListFinanceiro(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("financeiro")
    .select("id, tipo, descricao, valor, data_transacao, categoria, ordem_servico_id, created_at")
    .eq("organization_id", ctx.orgId)
    .order("data_transacao", { ascending: false })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "financeiro", total: (data || []).length, registros: data || [] };
}

async function execListUsuarios(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("profiles")
    .select("id, nome, email, telefone, created_at")
    .eq("organization_id", ctx.orgId)
    .order("nome", { ascending: true });
  if (error) throw error;
  return { tipo: "consulta", entidade: "usuarios", total: (data || []).length, registros: data || [] };
}

async function execListNotasFiscais(args: any, ctx: ExecCtx) {
  const { data, error } = await ctx.admin
    .from("nota_fiscal_emitida")
    .select("id, tipo, numero, serie, chave_acesso, protocolo, valor_total, status, emitida_em, cancelada_em")
    .eq("organization_id", ctx.orgId)
    .order("emitida_em", { ascending: false })
    .limit(args.limit || 50);
  if (error) throw error;
  return { tipo: "consulta", entidade: "notas_fiscais", total: (data || []).length, registros: data || [] };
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

async function execGerarRelatorio(args: any, ctx: ExecCtx) {
  const rpc = await ctx.caller.rpc("gerar_relatorio", {
    _fonte: args.fonte || "vendas",
    _colunas: args.colunas ? (Array.isArray(args.colunas) ? args.colunas : String(args.colunas).split(",").map((c) => c.trim()).filter(Boolean)) : [],
    _filtros: args.filtros || [],
    _data_inicio: args.data_inicio || null,
    _data_fim: args.data_fim || null,
    _limite: args.limite || 5000,
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "consulta", entidade: "relatorio", dados: rpc.data };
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
  const { data, error } = await ctx.admin
    .from("clientes")
    .update({
      nome: args.nome,
      email: args.email || null,
      telefone: args.telefone,
      cpf_cnpj: args.cpf_cnpj || null,
      endereco: args.endereco || null,
      cidade: args.cidade || null,
      estado: args.estado || null,
      cep: args.cep || null,
      observacoes: args.observacoes || null,
      updated_at: new Date().toISOString(),
    })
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
  const rpc = await ctx.caller.rpc("criar_venda", { _payload: payload });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "venda", id: rpc.data, registro: { id: rpc.data } };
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
  const rpc = await ctx.caller.rpc("registrar_recebimento_os", {
    p_os_id: args.os_id,
    p_valor: args.valor,
    p_forma: args.forma || null,
    p_equipamento: args.equipamento || null,
    p_condicoes: args.condicoes || null,
    p_vencimento: null,
    p_obs: args.obs || null,
    p_grupo_id: null,
  });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "recebimento", registro: rpc.data };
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
  const rpc = await ctx.caller.rpc("cancelar_venda", { _venda_id: args.venda_id });
  if (rpc.error) throw rpc.error;
  return { tipo: "acao", entidade: "venda_cancelada", id: rpc.data, registro: { id: rpc.data } };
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
// ---------------------------------------------------------------------------

async function prevCriarCliente(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar cliente",
      Nome: args.nome,
      Telefone: args.telefone,
      "E-mail": args.email,
      "CPF/CNPJ": args.cpf_cnpj,
      Cidade: args.cidade,
      Estado: args.estado,
    }),
    warnings: [],
  };
}

async function prevAtualizarCliente(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const atual = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!atual) throw new Error("Cliente não encontrado nesta organização");
  return {
    summary: compact({
      Ação: "Atualizar cliente",
      Cliente: atual.nome,
      "Novo nome": args.nome,
      Telefone: args.telefone,
      "E-mail": args.email,
    }),
    warnings: [],
  };
}

async function prevCriarFornecedor(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar fornecedor",
      Nome: args.nome,
      "Nome fantasia": args.nome_fantasia,
      Telefone: args.telefone,
      "E-mail": args.email,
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
      Categoria: args.categoria,
      "Custo unitário": args.custo_unitario,
      "Preço de venda": args.preco_venda,
      "Estoque inicial": args.quantidade,
    }),
    warnings: [],
  };
}

async function prevCriarServico(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar serviço",
      Descrição: args.descricao,
      Preço: args.preco,
      "Tipo de cobrança": args.tipo_cobranca,
    }),
    warnings: [],
  };
}

async function prevCriarOrdemServico(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Cliente não encontrado nesta organização");
  return {
    summary: compact({
      Ação: "Criar ordem de serviço",
      Cliente: cliente.nome,
      Equipamento: args.modelo_equipamento || args.tipo_equipamento,
      Problema: args.descricao_problema,
      Prioridade: args.prioridade,
      Técnico: args.tecnico_id,
    }),
    warnings: [],
  };
}

async function prevCriarOrcamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
  if (!cliente) throw new Error("Cliente não encontrado nesta organização");
  return {
    summary: compact({
      Ação: "Criar orçamento",
      Cliente: cliente.nome,
      Equipamento: args.equipamento,
      Descrição: args.descricao,
      Valor: args.valor,
      Desconto: args.desconto,
    }),
    warnings: [],
  };
}

async function prevCriarVenda(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const itens = parseJsonItems(args.itens, "Itens");
  if (itens.length === 0) throw new Error("Informe ao menos um item em itens (JSON)");
  const warnings = ["A venda debitata o estoque dos produtos que movimentam estoque."];
  let clienteNome = args.cliente_nome || "Consumidor";
  if (args.cliente_id) {
    const cliente = await findCliente(ctx.admin, ctx.orgId, args.cliente_id);
    if (!cliente) throw new Error("Cliente não encontrado nesta organização");
    clienteNome = cliente.nome;
  }
  return {
    summary: compact({
      Ação: "Criar venda",
      Cliente: clienteNome,
      "Quantidade de itens": itens.length,
      "Forma de pagamento": args.forma_pagamento,
      "Status do pagamento": args.status_pagamento || "pendente",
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

async function prevCriarContaReceber(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar conta a receber",
      Descrição: args.descricao,
      Valor: args.valor,
      Vencimento: args.vencimento,
      "Condições de pagamento": args.condicoes_pagamento,
    }),
    warnings: [],
  };
}

async function prevCriarContaPagar(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  return {
    summary: compact({
      Ação: "Criar conta a pagar",
      Descrição: args.descricao,
      Categoria: args.categoria,
      Valor: args.valor,
      Vencimento: args.data_vencimento,
      Recorrente: args.recorrente ? "Sim" : undefined,
    }),
    warnings: [],
  };
}

async function prevRegistrarRecebimento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const os = await findOs(ctx.admin, ctx.orgId, args.os_id);
  if (!os) throw new Error("OS não encontrada nesta organização");
  const warnings: string[] = [];
  if (os.status === "cancelada") warnings.push("A OS informada está cancelada.");
  return {
    summary: compact({
      Ação: "Registrar recebimento",
      OS: os.numero || os.id,
      Valor: args.valor,
      "Forma de pagamento": args.forma,
      Observações: args.obs,
    }),
    warnings,
  };
}

async function prevRegistrarPagamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: conta } = await ctx.admin
    .from("contas_pagar")
    .select("id, descricao, valor, valor_pago, saldo, status")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.conta_id)
    .maybeSingle();
  if (!conta) throw new Error("Conta a pagar não encontrada nesta organização");
  const warnings: string[] = [];
  if (conta.status === "pago") warnings.push("Esta conta já está marcada como paga.");
  return {
    summary: compact({
      Ação: "Registrar pagamento",
      Conta: conta.descricao,
      "Valor da conta": conta.valor,
      "Saldo atual": conta.saldo,
      "Valor pago": args.valor,
      "Forma de pagamento": args.forma,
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
  if (!item) throw new Error("Item não encontrado nesta organização");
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
      Motivo: args.motivo,
    }),
    warnings,
  };
}

async function prevAlterarComissao(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const os = await findOs(ctx.admin, ctx.orgId, args.os_id);
  if (!os) throw new Error("OS não encontrada nesta organização");
  return {
    summary: compact({
      Ação: "Alterar comissão",
      OS: os.numero || os.id,
      "Nova comissão": args.valor,
      Motivo: args.motivo,
    }),
    warnings: ["Esta ação altera a comissão paga ao técnico."],
  };
}

async function prevCancelarRecebimento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const conta = await findContaReceber(ctx.admin, ctx.orgId, args.conta_id);
  if (!conta) throw new Error("Conta a receber não encontrada nesta organização");
  return {
    summary: compact({
      Ação: "Cancelar recebimento",
      Conta: conta.descricao,
      "Valor recebido": conta.valor_recebido,
      Saldo: conta.saldo,
      Motivo: args.motivo,
    }),
    warnings: ["Esta operação cancela o recebimento e estorna o lançamento financeiro. Não pode ser desfeita."],
  };
}

async function prevEstornarLancamento(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: lanc } = await ctx.admin
    .from("financeiro")
    .select("id, descricao, valor, tipo, data_transacao")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.financeiro_id)
    .maybeSingle();
  if (!lanc) throw new Error("Lançamento financeiro não encontrado nesta organização");
  return {
    summary: compact({
      Ação: "Estornar lançamento",
      Descrição: lanc.descricao,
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
  if (!os) throw new Error("OS não encontrada nesta organização");
  return {
    summary: compact({
      Ação: "Cancelar OS",
      OS: os.numero || os.id,
      "Status atual": os.status,
    }),
    warnings: ["A OS será marcada como cancelada. Não pode ser desfeita."],
  };
}

async function prevCancelarVenda(args: any, ctx: ExecCtx): Promise<ActionPreviewData> {
  const { data: venda } = await ctx.admin
    .from("vendas")
    .select("id, numero, cliente_nome, valor_total, status_pagamento")
    .eq("organization_id", ctx.orgId)
    .eq("id", args.venda_id)
    .maybeSingle();
  if (!venda) throw new Error("Venda não encontrada nesta organização");
  return {
    summary: compact({
      Ação: "Cancelar venda",
      Venda: venda.numero || venda.id,
      Cliente: venda.cliente_nome,
      Valor: venda.valor_total,
      "Status do pagamento": venda.status_pagamento,
    }),
    warnings: ["A venda será cancelada e o estoque dos itens tende a ser devolvido. Não pode ser desfeita."],
  };
}

async function prevExcluirRegistro(args: any, _ctx: ExecCtx): Promise<ActionPreviewData> {
  if (!ALLOWED_DELETE_TABLES.has(args.tabela)) {
    throw new Error(`Tabela não permitida para exclusão: ${args.tabela}`);
  }
  return {
    summary: compact({
      Ação: "Excluir registro",
      Tabela: args.tabela,
      Registro: args.registro_id,
    }),
    warnings: ["Esta exclusão é permanente e não pode ser desfeita."],
  };
}

// ---------------------------------------------------------------------------
// Registro centralizado de ações
// ---------------------------------------------------------------------------

const ACTIONS: Record<string, ActionDefinition> = {};

interface QueryEntry {
  name: string;
  permission: string;
  schema: Record<string, FieldRule>;
  exec: (args: any, ctx: ExecCtx) => Promise<any>;
}

interface MutationEntry {
  name: string;
  permission: string;
  risk: RiskLevel;
  requiresTyped?: boolean;
  schema: Record<string, FieldRule>;
  preview: (args: any, ctx: ExecCtx) => Promise<ActionPreviewData>;
  execute: (args: any, ctx: ExecCtx) => Promise<any>;
}

const listLimit: FieldRule = { type: "number", min: 1, max: 1000 };
const nameStr: FieldRule = { type: "string", required: true, min: 2, max: 200 };
const optStr: FieldRule = { type: "string", max: 500 };
const money: FieldRule = { type: "number", min: 0 };

const queries: QueryEntry[] = [
  { name: "listar_clientes", permission: "acesso_clientes", exec: execListClientes, schema: { limit: listLimit } },
  { name: "consultar_cliente", permission: "acesso_clientes", exec: execConsultarCliente, schema: { cliente_id: { type: "string", required: true } } },
  { name: "listar_fornecedores", permission: "acesso_clientes", exec: execListFornecedores, schema: { limit: listLimit } },
  { name: "listar_produtos_estoque", permission: "acesso_estoque", exec: execListProdutosEstoque, schema: { limit: listLimit } },
  { name: "listar_servicos", permission: "acesso_servicos", exec: execListServicos, schema: { limit: listLimit } },
  { name: "consultar_ordens_servico", permission: "acesso_os", exec: execListOrdensServico, schema: { limit: listLimit, status: optStr } },
  { name: "consultar_vendas", permission: "acesso_financeiro", exec: execListVendas, schema: { limit: listLimit } },
  { name: "consultar_compras", permission: "acesso_estoque", exec: execListFornecedores, schema: { limit: listLimit } },
  { name: "consultar_contas_receber", permission: "acesso_financeiro", exec: execListContasReceber, schema: { limit: listLimit } },
  { name: "consultar_contas_pagar", permission: "acesso_financeiro", exec: execListContasPagar, schema: { limit: listLimit } },
  { name: "consultar_financeiro", permission: "acesso_financeiro", exec: execListFinanceiro, schema: { limit: listLimit } },
  { name: "listar_usuarios", permission: "acesso_equipe", exec: execListUsuarios, schema: {} },
  { name: "consultar_notas_fiscais", permission: "acesso_financeiro", exec: execListNotasFiscais, schema: { limit: listLimit } },
  { name: "calcular_comissoes", permission: "acesso_financeiro", exec: execCalcularComissoes, schema: { data_inicio: optStr, data_fim: optStr } },
  { name: "consultar_plano", permission: "acesso_dashboard", exec: execConsultarPlano, schema: {} },
  { name: "gerar_relatorio", permission: "acesso_relatorios", exec: execGerarRelatorio, schema: { fonte: optStr, colunas: optStr, data_inicio: optStr, data_fim: optStr, limite: { type: "number", min: 1, max: 10000 } } },
  { name: "consultar_indicadores", permission: "acesso_dashboard", exec: execConsultarIndicadores, schema: {} },
];

for (const q of queries) {
  ACTIONS[q.name] = {
    name: q.name,
    risk: "normal",
    permission: q.permission,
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
    permission: "clientes.create",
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
    permission: "clientes.update",
    risk: "normal",
    schema: {
      cliente_id: { type: "string", required: true },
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
    preview: prevAtualizarCliente,
    execute: execAtualizarCliente,
  },
  {
    name: "criar_fornecedor",
    permission: "fornecedores.create",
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
    permission: "produtos.create",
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
    permission: "servicos.create",
    risk: "normal",
    schema: {
      descricao: { type: "string", required: true, min: 2, max: 300 },
      preco: money,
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
    permission: "ordens_servico.create",
    risk: "normal",
    schema: {
      cliente_id: { type: "string", required: true },
      tipo_equipamento: optStr,
      modelo_equipamento: optStr,
      numero_serie: optStr,
      descricao_problema: { type: "string", required: true, min: 2, max: 2000 },
      diagnostico: { type: "string", max: 2000 },
      tecnico_id: optStr,
      prioridade: optStr,
      valor_orcamento: money,
      valor_final: money,
      observacoes: { type: "string", max: 2000 },
      marca: optStr,
      tipo_os: optStr,
    },
    preview: prevCriarOrdemServico,
    execute: execCriarOrdemServico,
  },
  {
    name: "criar_orcamento",
    permission: "orcamentos.create",
    risk: "normal",
    schema: {
      cliente_id: { type: "string", required: true },
      equipamento: optStr,
      descricao: { type: "string", required: true, min: 2, max: 2000 },
      valor: money,
      desconto: money,
      itens: optStr,
    },
    preview: prevCriarOrcamento,
    execute: execCriarOrcamento,
  },
  {
    name: "criar_venda",
    permission: "vendas.create",
    risk: "financial",
    schema: {
      cliente_id: optStr,
      cliente_nome: optStr,
      cliente_cpf_cnpj: optStr,
      cliente_email: optStr,
      forma_pagamento: optStr,
      status_pagamento: optStr,
      obs: { type: "string", max: 2000 },
      itens: { type: "string", required: true, max: 20000 },
    },
    preview: prevCriarVenda,
    execute: execCriarVenda,
  },
  {
    name: "criar_pedido_compra",
    permission: "pedidos_compra.create",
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
    permission: "contas_receber.create",
    risk: "financial",
    schema: {
      ordem_servico_id: optStr,
      cliente_id: optStr,
      descricao: { type: "string", required: true, min: 2, max: 300 },
      equipamento: optStr,
      valor: money,
      vencimento: optStr,
      condicoes_pagamento: optStr,
      observacoes: { type: "string", max: 2000 },
    },
    preview: prevCriarContaReceber,
    execute: execCriarContaReceber,
  },
  {
    name: "criar_conta_pagar",
    permission: "contas_pagar.create",
    risk: "financial",
    schema: {
      fornecedor_id: optStr,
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
    permission: "recebimento.registrar",
    risk: "financial",
    schema: {
      os_id: { type: "string", required: true },
      valor: { type: "number", required: true, min: 0.01 },
      forma: optStr,
      equipamento: optStr,
      condicoes: optStr,
      obs: { type: "string", max: 2000 },
    },
    preview: prevRegistrarRecebimento,
    execute: execRegistrarRecebimento,
  },
  {
    name: "registrar_pagamento",
    permission: "pagamento.registrar",
    risk: "financial",
    schema: {
      conta_id: { type: "string", required: true },
      valor: { type: "number", required: true, min: 0.01 },
      forma: optStr,
      obs: { type: "string", max: 2000 },
    },
    preview: prevRegistrarPagamento,
    execute: execRegistrarPagamento,
  },
  {
    name: "movimentar_estoque",
    permission: "estoque.movimentar",
    risk: "normal",
    schema: {
      item_id: { type: "string", required: true },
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
    permission: "comissao.alterar",
    risk: "financial",
    schema: {
      os_id: { type: "string", required: true },
      valor: { type: "number", required: true, min: 0 },
      motivo: { type: "string", max: 500 },
    },
    preview: prevAlterarComissao,
    execute: execAlterarComissao,
  },

  // Críticas (confirmação reforçada — digitar CONFIRMAR)
  {
    name: "cancelar_recebimento",
    permission: "recebimento.cancelar",
    risk: "financial",
    requiresTyped: true,
    schema: {
      conta_id: { type: "string", required: true },
      motivo: { type: "string", max: 500 },
    },
    preview: prevCancelarRecebimento,
    execute: execCancelarRecebimento,
  },
  {
    name: "estornar_lancamento",
    permission: "lancamento.estornar",
    risk: "financial",
    requiresTyped: true,
    schema: {
      financeiro_id: { type: "string", required: true },
      motivo: { type: "string", max: 500 },
    },
    preview: prevEstornarLancamento,
    execute: execEstornarLancamento,
  },
  {
    name: "cancelar_os",
    permission: "os.cancelar",
    risk: "critical",
    requiresTyped: true,
    schema: {
      os_id: { type: "string", required: true },
    },
    preview: prevCancelarOS,
    execute: execCancelarOS,
  },
  {
    name: "cancelar_venda",
    permission: "venda.cancelar",
    risk: "financial",
    requiresTyped: true,
    schema: {
      venda_id: { type: "string", required: true },
    },
    preview: prevCancelarVenda,
    execute: execCancelarVenda,
  },
  {
    name: "excluir_registro",
    permission: "registro.excluir",
    risk: "critical",
    requiresTyped: true,
    schema: {
      tabela: { type: "string", required: true },
      registro_id: { type: "string", required: true },
    },
    preview: prevExcluirRegistro,
    execute: execExcluirRegistro,
  },
];

for (const m of mutations) {
  ACTIONS[m.name] = {
    name: m.name,
    risk: m.risk,
    permission: m.permission,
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

export { validateArgs, hashPayload, getUserOrg, checkPermission, checkPlanLimit };
export type { ValidationResult };
