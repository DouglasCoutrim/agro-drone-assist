/**
 * Catálogo de ações do LivreOS Copiloto (frontend).
 *
 * Espelha o registro de ações do backend para validação e exibição no cliente.
 * Nunca confia em dados enviados pelo frontend para autorização — o backend
 * revalida tudo antes de executar.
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

export interface ActionField {
  type: "string" | "number" | "boolean";
  required?: boolean;
  min?: number;
  max?: number;
  label?: string;
  placeholder?: string;
}

export interface ActionDefinition {
  name: string;
  risk: RiskLevel;
  permission: string;
  requiresConfirmation: boolean;
  requiresTypedConfirmation?: boolean;
  schema: Record<string, ActionField>;
  label: string;
  description: string;
}

export interface ActionPreview {
  type: "action_preview";
  action_id: string;
  action_name: string;
  risk_level: RiskLevel;
  requires_confirmation: boolean;
  expires_at: string;
  summary: Record<string, any>;
  warnings: string[];
  available_actions: string[];
}

export interface PendingAction {
  id: string;
  organization_id: string;
  user_id: string;
  action_name: string;
  payload: any;
  payload_hash: string;
  preview: any;
  risk_level: RiskLevel;
  status: ActionStatus;
  idempotency_key: string;
  expires_at: string;
  confirmed_at: string | null;
  executed_at: string | null;
  cancelled_at: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Schemas de campos (reutilizados entre ações)
// ---------------------------------------------------------------------------

const campoNome: ActionField = { type: "string", required: true, label: "Nome", placeholder: "Nome completo" };
const campoTelefone: ActionField = { type: "string", required: true, label: "Telefone", placeholder: "(11) 99999-9999" };
const campoEmail: ActionField = { type: "string", label: "E-mail", placeholder: "email@empresa.com" };
const campoCpfCnpj: ActionField = { type: "string", label: "CPF/CNPJ", placeholder: "000.000.000-00" };
const campoDescricao: ActionField = { type: "string", required: true, label: "Descrição", placeholder: "Descreva o item" };
const campoValor: ActionField = { type: "number", required: true, label: "Valor", min: 0.01 };
const campoValorOpcional: ActionField = { type: "number", label: "Valor", min: 0 };
const campoDataVencimento: ActionField = { type: "string", required: true, label: "Vencimento", placeholder: "YYYY-MM-DD" };

// ---------------------------------------------------------------------------
// Registro de ações
// ---------------------------------------------------------------------------

const campoRefCliente = { type: "string" as const, label: "Cliente (nome, telefone ou documento)", placeholder: "Ex.: Maria Silva" };
const campoRefTecnico = { type: "string" as const, label: "Técnico (nome ou e-mail)" };
const campoRefFornecedor = { type: "string" as const, label: "Fornecedor (nome ou CNPJ)" };
const campoRefOs = { type: "string" as const, label: "OS (número ou equipamento)", placeholder: "Ex.: 123" };
const campoRefConta = { type: "string" as const, label: "Conta (descrição)", placeholder: "Ex.: conta de energia" };
const campoRefItem = { type: "string" as const, label: "Produto (descrição ou código)" };
const campoRefLancamento = { type: "string" as const, label: "Lançamento (descrição)" };
const campoRefVenda = { type: "string" as const, label: "Venda (número ou cliente)" };
const campoRefRegistro = { type: "string" as const, label: "Registro (nome, número ou código)" };
const campoIdInterno = { type: "string" as const, label: "Registro" };

export const ACTION_REGISTRY: Record<string, ActionDefinition> = {
  // Consultas (sem confirmação)
  listar_clientes: {
    name: "listar_clientes",
    risk: "normal",
    permission: "clientes.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Listar clientes",
    description: "Consulta a lista de clientes da empresa",
  },
  consultar_cliente: {
    name: "consultar_cliente",
    risk: "normal",
    permission: "clientes.read",
    requiresConfirmation: false,
    schema: { cliente_id: campoIdInterno, cliente_ref: campoRefCliente },
    label: "Consultar cliente",
    description: "Consulta os dados de um cliente específico",
  },
  listar_fornecedores: {
    name: "listar_fornecedores",
    risk: "normal",
    permission: "fornecedores.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Listar fornecedores",
    description: "Consulta a lista de fornecedores da empresa",
  },
  listar_produtos_estoque: {
    name: "listar_produtos_estoque",
    risk: "normal",
    permission: "produtos.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Listar produtos e estoque",
    description: "Consulta produtos e níveis de estoque",
  },
  listar_servicos: {
    name: "listar_servicos",
    risk: "normal",
    permission: "servicos.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Listar serviços",
    description: "Consulta o catálogo de serviços",
  },
  consultar_ordens_servico: {
    name: "consultar_ordens_servico",
    risk: "normal",
    permission: "ordens_servico.read",
    requiresConfirmation: false,
    schema: {
      limit: { type: "number", label: "Limite de registros", min: 1, max: 100 },
      status: { type: "string", label: "Filtrar por status" },
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
    },
    label: "Consultar ordens de serviço",
    description: "Consulta as ordens de serviço da empresa",
  },
  consultar_vendas: {
    name: "consultar_vendas",
    risk: "normal",
    permission: "vendas.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Consultar vendas",
    description: "Consulta as vendas da empresa",
  },
  consultar_compras: {
    name: "consultar_compras",
    risk: "normal",
    permission: "pedidos_compra.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Consultar compras",
    description: "Consulta os pedidos de compra da empresa",
  },
  consultar_contas_receber: {
    name: "consultar_contas_receber",
    risk: "normal",
    permission: "contas_receber.read",
    requiresConfirmation: false,
    schema: {
      limit: { type: "number", label: "Limite de registros", min: 1, max: 100 },
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
    },
    label: "Consultar contas a receber",
    description: "Consulta contas a receber em aberto",
  },
  consultar_contas_pagar: {
    name: "consultar_contas_pagar",
    risk: "normal",
    permission: "contas_pagar.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Consultar contas a pagar",
    description: "Consulta contas a pagar",
  },
  consultar_financeiro: {
    name: "consultar_financeiro",
    risk: "normal",
    permission: "financeiro.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Consultar financeiro",
    description: "Consulta lançamentos financeiros",
  },
  listar_usuarios: {
    name: "listar_usuarios",
    risk: "normal",
    permission: "equipe.read",
    requiresConfirmation: false,
    schema: {},
    label: "Listar usuários",
    description: "Consulta os usuários da empresa",
  },
  consultar_notas_fiscais: {
    name: "consultar_notas_fiscais",
    risk: "normal",
    permission: "notas_fiscais.read",
    requiresConfirmation: false,
    schema: { limit: { type: "number", label: "Limite de registros", min: 1, max: 100 } },
    label: "Consultar notas fiscais",
    description: "Consulta notas fiscais emitidas",
  },
  calcular_comissoes: {
    name: "calcular_comissoes",
    risk: "normal",
    permission: "comissoes.read",
    requiresConfirmation: false,
    schema: {
      data_inicio: { type: "string", label: "Data inicial", placeholder: "YYYY-MM-DD" },
      data_fim: { type: "string", label: "Data final", placeholder: "YYYY-MM-DD" },
    },
    label: "Calcular comissões",
    description: "Calcula comissões por técnico no período",
  },
  consultar_plano: {
    name: "consultar_plano",
    risk: "normal",
    permission: "assinatura.read",
    requiresConfirmation: false,
    schema: {},
    label: "Consultar plano",
    description: "Consulta o plano e limites da empresa",
  },
  gerar_relatorio: {
    name: "gerar_relatorio",
    risk: "normal",
    permission: "relatorios.read",
    requiresConfirmation: false,
    schema: {
      fonte: { type: "string", label: "Fonte do relatório" },
      formato: { type: "string", label: "Formato (texto, PDF ou CSV)" },
      colunas: { type: "string", label: "Colunas" },
      filtro_campo: { type: "string", label: "Campo do filtro" },
      filtro_operador: { type: "string", label: "Operador do filtro" },
      filtro_valor: { type: "string", label: "Valor do filtro" },
      data_inicio: { type: "string", label: "Data inicial" },
      data_fim: { type: "string", label: "Data final" },
      limite: { type: "number", label: "Limite de registros", min: 1, max: 5000 },
    },
    label: "Gerar relatório",
    description: "Relatório no chat ou arquivo PDF/CSV para baixar",
  },
  consultar_indicadores: {
    name: "consultar_indicadores",
    risk: "normal",
    permission: "oficina.read",
    requiresConfirmation: false,
    schema: {},
    label: "Consultar indicadores",
    description: "Consulta indicadores do negócio",
  },

  // Ações com confirmação normal
  criar_cliente: {
    name: "criar_cliente",
    risk: "normal",
    permission: "clientes.create",
    requiresConfirmation: true,
    schema: {
      nome: campoNome,
      telefone: campoTelefone,
      email: campoEmail,
      cpf_cnpj: campoCpfCnpj,
      endereco: { type: "string", label: "Endereço" },
      cidade: { type: "string", label: "Cidade" },
      estado: { type: "string", label: "Estado" },
      cep: { type: "string", label: "CEP" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar cliente",
    description: "Cadastra um novo cliente na empresa",
  },
  atualizar_cliente: {
    name: "atualizar_cliente",
    risk: "normal",
    permission: "clientes.update",
    requiresConfirmation: true,
    schema: {
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
      nome: { ...campoNome, required: false },
      telefone: { ...campoTelefone, required: false },
      email: campoEmail,
      cpf_cnpj: campoCpfCnpj,
      endereco: { type: "string", label: "Endereço" },
      cidade: { type: "string", label: "Cidade" },
      estado: { type: "string", label: "Estado" },
      cep: { type: "string", label: "CEP" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Atualizar cliente",
    description: "Atualiza os dados de um cliente existente",
  },
  criar_fornecedor: {
    name: "criar_fornecedor",
    risk: "normal",
    permission: "fornecedores.create",
    requiresConfirmation: true,
    schema: {
      nome: { type: "string", required: true, label: "Nome" },
      nome_fantasia: { type: "string", label: "Nome fantasia" },
      cpf_cnpj: campoCpfCnpj,
      contato: { type: "string", label: "Contato" },
      telefone: { type: "string", label: "Telefone" },
      email: campoEmail,
      cep: { type: "string", label: "CEP" },
      endereco: { type: "string", label: "Endereço" },
      numero: { type: "string", label: "Número" },
      complemento: { type: "string", label: "Complemento" },
      bairro: { type: "string", label: "Bairro" },
      cidade: { type: "string", label: "Cidade" },
      estado: { type: "string", label: "Estado" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar fornecedor",
    description: "Cadastra um novo fornecedor",
  },
  criar_produto: {
    name: "criar_produto",
    risk: "normal",
    permission: "produtos.create",
    requiresConfirmation: true,
    schema: {
      codigo: { type: "string", required: true, label: "Código" },
      descricao: campoDescricao,
      categoria: { type: "string", label: "Categoria" },
      custo_unitario: { type: "number", label: "Custo unitário", min: 0 },
      preco_venda: campoValorOpcional,
      quantidade: { type: "number", label: "Quantidade inicial", min: 0 },
      estoque_minimo: { type: "number", label: "Estoque mínimo", min: 0 },
      unidade: { type: "string", label: "Unidade" },
      ncm: { type: "string", label: "NCM" },
      cest: { type: "string", label: "CEST" },
      cfop: { type: "string", label: "CFOP" },
      csosn: { type: "string", label: "CSOSN" },
      origem: { type: "number", label: "Origem", min: 0 },
      gtin: { type: "string", label: "GTIN" },
      emite_nfe: { type: "boolean", label: "Emite NF-e" },
    },
    label: "Criar produto",
    description: "Cadastra um novo produto no estoque",
  },
  criar_servico: {
    name: "criar_servico",
    risk: "normal",
    permission: "servicos.create",
    requiresConfirmation: true,
    schema: {
      descricao: campoDescricao,
      preco: campoValor,
      tempo_estimado: { type: "string", label: "Tempo estimado" },
      tipo_cobranca: { type: "string", label: "Tipo de cobrança" },
      valor_fixo: { type: "number", label: "Valor fixo", min: 0 },
      valor_hora: { type: "number", label: "Valor por hora", min: 0 },
      hora_minima: { type: "number", label: "Hora mínima", min: 0 },
      fracionamento: { type: "number", label: "Fracionamento", min: 0 },
      nivel_minimo: { type: "string", label: "Nível mínimo do técnico" },
      desconto_maximo_percentual: { type: "number", label: "Desconto máximo (%)", min: 0 },
    },
    label: "Criar serviço",
    description: "Cadastra um novo serviço no catálogo",
  },
  criar_ordem_servico: {
    name: "criar_ordem_servico",
    risk: "normal",
    permission: "ordens_servico.create",
    requiresConfirmation: true,
    schema: {
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
      tipo_equipamento: { type: "string", label: "Tipo de equipamento" },
      modelo_equipamento: { type: "string", label: "Modelo do equipamento" },
      numero_serie: { type: "string", label: "Número de série" },
      descricao_problema: { type: "string", required: true, label: "Descrição do problema" },
      diagnostico: { type: "string", label: "Diagnóstico" },
      tecnico_id: campoIdInterno,
      tecnico_ref: campoRefTecnico,
      prioridade: { type: "string", label: "Prioridade" },
      valor_orcamento: { type: "number", label: "Valor do orçamento", min: 0 },
      valor_final: { type: "number", label: "Valor final", min: 0 },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar ordem de serviço",
    description: "Abre uma nova ordem de serviço",
  },
  criar_orcamento: {
    name: "criar_orcamento",
    risk: "normal",
    permission: "orcamentos.create",
    requiresConfirmation: true,
    schema: {
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
      equipamento: { type: "string", label: "Equipamento" },
      descricao: { type: "string", required: true, label: "Descrição" },
      valor: campoValor,
      desconto: { type: "number", label: "Desconto", min: 0 },
      itens: { type: "string", label: "Itens (JSON)" },
    },
    label: "Criar orçamento",
    description: "Gera um novo orçamento",
  },
  criar_venda: {
    name: "criar_venda",
    risk: "financial",
    permission: "vendas.create",
    requiresConfirmation: true,
    schema: {
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
      cliente_nome: { type: "string", label: "Nome do cliente" },
      cliente_cpf_cnpj: campoCpfCnpj,
      cliente_email: campoEmail,
      forma_pagamento: { type: "string", label: "Forma de pagamento" },
      status_pagamento: { type: "string", label: "Status do pagamento" },
      obs: { type: "string", label: "Observações" },
      itens: { type: "string", required: true, label: "Itens (JSON)" },
    },
    label: "Criar venda",
    description: "Registra uma nova venda",
  },
  criar_pedido_compra: {
    name: "criar_pedido_compra",
    risk: "normal",
    permission: "pedidos_compra.create",
    requiresConfirmation: true,
    schema: {
      setor: { type: "string", label: "Setor" },
      titulo: { type: "string", required: true, label: "Título" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar pedido de compra",
    description: "Abre um novo pedido de compra",
  },
  criar_conta_receber: {
    name: "criar_conta_receber",
    risk: "financial",
    permission: "contas_receber.create",
    requiresConfirmation: true,
    schema: {
      ordem_servico_id: campoIdInterno,
      os_ref: campoRefOs,
      cliente_id: campoIdInterno,
      cliente_ref: campoRefCliente,
      descricao: { type: "string", required: true, label: "Descrição" },
      equipamento: { type: "string", label: "Equipamento" },
      valor: campoValor,
      vencimento: campoDataVencimento,
      condicoes_pagamento: { type: "string", label: "Condições de pagamento" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar conta a receber",
    description: "Registra uma nova conta a receber",
  },
  criar_conta_pagar: {
    name: "criar_conta_pagar",
    risk: "financial",
    permission: "contas_pagar.create",
    requiresConfirmation: true,
    schema: {
      fornecedor_id: campoIdInterno,
      fornecedor_ref: campoRefFornecedor,
      descricao: { type: "string", required: true, label: "Descrição" },
      categoria: { type: "string", required: true, label: "Categoria" },
      valor: campoValor,
      data_vencimento: campoDataVencimento,
      recorrente: { type: "boolean", label: "Recorrente" },
      periodicidade: { type: "string", label: "Periodicidade" },
      observacoes: { type: "string", label: "Observações" },
    },
    label: "Criar conta a pagar",
    description: "Registra uma nova conta a pagar",
  },
  registrar_recebimento: {
    name: "registrar_recebimento",
    risk: "financial",
    permission: "recebimento.registrar",
    requiresConfirmation: true,
    schema: {
      os_id: campoIdInterno,
      os_ref: campoRefOs,
      valor: { type: "number", required: true, label: "Valor recebido", min: 0 },
      forma: { type: "string", label: "Forma de pagamento" },
      equipamento: { type: "string", label: "Equipamento" },
      condicoes: { type: "string", label: "Condições" },
      obs: { type: "string", label: "Observações" },
    },
    label: "Registrar recebimento",
    description: "Registra o recebimento de uma OS",
  },
  registrar_pagamento: {
    name: "registrar_pagamento",
    risk: "financial",
    permission: "pagamento.registrar",
    requiresConfirmation: true,
    schema: {
      conta_id: campoIdInterno,
      conta_ref: campoRefConta,
      valor: { type: "number", required: true, label: "Valor pago", min: 0 },
      forma: { type: "string", label: "Forma de pagamento" },
      obs: { type: "string", label: "Observações" },
    },
    label: "Registrar pagamento",
    description: "Registra o pagamento de uma conta",
  },
  movimentar_estoque: {
    name: "movimentar_estoque",
    risk: "normal",
    permission: "estoque.movimentar",
    requiresConfirmation: true,
    schema: {
      item_id: campoIdInterno,
      item_ref: campoRefItem,
      delta: { type: "number", required: true, label: "Quantidade (positiva = entrada, negativa = saída)" },
      motivo: { type: "string", label: "Motivo" },
      origem_tipo: { type: "string", label: "Tipo de origem" },
      origem_id: { type: "string", label: "Origem" },
    },
    label: "Movimentar estoque",
    description: "Ajusta a quantidade de um item no estoque",
  },
  alterar_comissao: {
    name: "alterar_comissao",
    risk: "financial",
    permission: "comissao.alterar",
    requiresConfirmation: true,
    schema: {
      os_id: campoIdInterno,
      os_ref: campoRefOs,
      valor: { type: "number", required: true, label: "Valor da comissão", min: 0 },
      motivo: { type: "string", label: "Motivo" },
    },
    label: "Alterar comissão",
    description: "Ajusta o valor da comissão de uma OS",
  },

  // Ações críticas (confirmação reforçada)
  cancelar_recebimento: {
    name: "cancelar_recebimento",
    risk: "financial",
    permission: "recebimento.cancelar",
    requiresConfirmation: true,
    requiresTypedConfirmation: true,
    schema: {
      conta_id: campoIdInterno,
      conta_ref: campoRefConta,
      motivo: { type: "string", label: "Motivo do cancelamento" },
    },
    label: "Cancelar recebimento",
    description: "Cancela um recebimento e estorna o financeiro",
  },
  estornar_lancamento: {
    name: "estornar_lancamento",
    risk: "financial",
    permission: "lancamento.estornar",
    requiresConfirmation: true,
    requiresTypedConfirmation: true,
    schema: {
      financeiro_id: campoIdInterno,
      lancamento_ref: campoRefLancamento,
      motivo: { type: "string", label: "Motivo do estorno" },
    },
    label: "Estornar lançamento",
    description: "Estorna um lançamento financeiro",
  },
  cancelar_os: {
    name: "cancelar_os",
    risk: "critical",
    permission: "os.cancelar",
    requiresConfirmation: true,
    requiresTypedConfirmation: true,
    schema: {
      os_id: campoIdInterno,
      os_ref: campoRefOs,
    },
    label: "Cancelar OS",
    description: "Cancela uma ordem de serviço",
  },
  cancelar_venda: {
    name: "cancelar_venda",
    risk: "financial",
    permission: "venda.cancelar",
    requiresConfirmation: true,
    requiresTypedConfirmation: true,
    schema: {
      venda_id: campoIdInterno,
      venda_ref: campoRefVenda,
    },
    label: "Cancelar venda",
    description: "Cancela uma venda e devolve ao estoque",
  },
  excluir_registro: {
    name: "excluir_registro",
    risk: "critical",
    permission: "registro.excluir",
    requiresConfirmation: true,
    requiresTypedConfirmation: true,
    schema: {
      tabela: { type: "string", required: true, label: "Tipo de registro" },
      registro_id: campoIdInterno,
      registro_ref: campoRefRegistro,
    },
    label: "Excluir registro",
    description: "Exclui um registro do sistema",
  },
};

export function getAction(name: string): ActionDefinition | undefined {
  return ACTION_REGISTRY[name];
}

export function listActions(): ActionDefinition[] {
  return Object.values(ACTION_REGISTRY);
}

export function getActionsByRisk(risk: RiskLevel): ActionDefinition[] {
  return Object.values(ACTION_REGISTRY).filter((a) => a.risk === risk);
}

export function getActionsRequiringConfirmation(): ActionDefinition[] {
  return Object.values(ACTION_REGISTRY).filter((a) => a.requiresConfirmation);
}

export function getActionsRequiringTypedConfirmation(): ActionDefinition[] {
  return Object.values(ACTION_REGISTRY).filter((a) => a.requiresTypedConfirmation);
}

/**
 * Valida argumentos contra o schema de uma ação (mesma lógica do backend).
 * Retorna { ok: true, data } ou { ok: false, error }.
 */
export function validateActionArgs(
  actionName: string,
  args: any,
): { ok: true; data: any } | { ok: false; error: string } {
  const action = getAction(actionName);
  if (!action) return { ok: false, error: `Ação desconhecida: ${actionName}` };

  const data: any = {};
  for (const [field, rules] of Object.entries(action.schema)) {
    const value = args?.[field];
    if (rules.required && (value === undefined || value === null || value === "")) {
      return { ok: false, error: `Campo obrigatório ausente: ${rules.label || field}` };
    }
    if (value === undefined || value === null) continue;
    if (rules.type === "string" && typeof value !== "string") {
      return { ok: false, error: `Campo ${rules.label || field} deve ser texto` };
    }
    if (rules.type === "number" && typeof value !== "number") {
      return { ok: false, error: `Campo ${rules.label || field} deve ser numérico` };
    }
    if (rules.type === "boolean" && typeof value !== "boolean") {
      return { ok: false, error: `Campo ${rules.label || field} deve ser booleano` };
    }
    if (rules.type === "string" && rules.min !== undefined && value.length < rules.min) {
      return { ok: false, error: `Campo ${rules.label || field} deve ter pelo menos ${rules.min} caracteres` };
    }
    if (rules.type === "string" && rules.max !== undefined && value.length > rules.max) {
      return { ok: false, error: `Campo ${rules.label || field} deve ter no máximo ${rules.max} caracteres` };
    }
    if (rules.type === "number" && rules.min !== undefined && value < rules.min) {
      return { ok: false, error: `Campo ${rules.label || field} deve ser maior ou igual a ${rules.min}` };
    }
    data[field] = value;
  }
  for (const key of Object.keys(args || {})) {
    if (!(key in action.schema)) {
      return { ok: false, error: `Parâmetro desconhecido: ${key}` };
    }
  }
  return { ok: true, data };
}

/**
 * Campos de entidade obrigatórios por ação: id interno OU referência falada
 * (nome, número, telefone, documento). O usuário nunca precisa de UUID.
 */
export const ENTITY_FIELD_GROUPS: Record<string, Array<{ field: string; refField: string }>> = {
  consultar_cliente: [{ field: "cliente_id", refField: "cliente_ref" }],
  atualizar_cliente: [{ field: "cliente_id", refField: "cliente_ref" }],
  criar_ordem_servico: [{ field: "cliente_id", refField: "cliente_ref" }],
  criar_orcamento: [{ field: "cliente_id", refField: "cliente_ref" }],
  registrar_recebimento: [{ field: "os_id", refField: "os_ref" }],
  registrar_pagamento: [{ field: "conta_id", refField: "conta_ref" }],
  movimentar_estoque: [{ field: "item_id", refField: "item_ref" }],
  alterar_comissao: [{ field: "os_id", refField: "os_ref" }],
  cancelar_recebimento: [{ field: "conta_id", refField: "conta_ref" }],
  estornar_lancamento: [{ field: "financeiro_id", refField: "lancamento_ref" }],
  cancelar_os: [{ field: "os_id", refField: "os_ref" }],
  cancelar_venda: [{ field: "venda_id", refField: "venda_ref" }],
  excluir_registro: [{ field: "registro_id", refField: "registro_ref" }],
};

/**
 * Retorna as chaves dos campos obrigatórios ainda não preenchidos.
 * Entidade faltante volta como campo de referência (legível), nunca id.
 */
export function getMissingFields(actionName: string, args: any): string[] {
  const action = getAction(actionName);
  if (!action) return [];
  const missing: string[] = [];
  for (const [field, rules] of Object.entries(action.schema)) {
    if (rules.required && (args?.[field] === undefined || args?.[field] === null || args?.[field] === "")) {
      missing.push(field);
    }
  }
  for (const group of ENTITY_FIELD_GROUPS[actionName] ?? []) {
    const hasId = args?.[group.field] !== undefined && args?.[group.field] !== null && args?.[group.field] !== "";
    const hasRef = args?.[group.refField] !== undefined && args?.[group.refField] !== null && args?.[group.refField] !== "";
    if (!hasId && !hasRef) missing.push(group.refField);
  }
  return missing;
}

/**
 * Retorna a cor/badge para um nível de risco.
 */
export function getRiskBadgeProps(risk: RiskLevel) {
  switch (risk) {
    case "normal":
      return { variant: "default" as const, label: "Baixo risco" };
    case "financial":
      return { variant: "warning" as const, label: "Risco financeiro" };
    case "fiscal":
      return { variant: "warning" as const, label: "Risco fiscal" };
    case "critical":
      return { variant: "destructive" as const, label: "Risco crítico" };
  }
}