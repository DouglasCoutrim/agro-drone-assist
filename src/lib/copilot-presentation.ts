import { ACTION_REGISTRY, type ActionField } from "@/lib/ai-agent-actions";

/**
 * Apresentação do Copiloto: tudo que chega à tela passa por aqui para o
 * usuário nunca ver nome interno de ação, campo, tabela ou jargão técnico.
 * Não muda contrato nem regra — só traduz o que já existe para português claro.
 */

const INTERNAL_KEYS = new Set([
  "id",
  "organization_id",
  "user_id",
  "cliente_id",
  "tecnico_id",
  "fornecedor_id",
  "ordem_servico_id",
  "os_id",
  "conta_id",
  "venda_id",
  "item_id",
  "financeiro_id",
  "registro_id",
  "origem_id",
  "action_id",
  "payload_hash",
  "idempotency_key",
  "chave_acesso",
  "protocolo",
  "created_at",
  "updated_at",
]);

const FIELD_LABELS: Record<string, string> = {
  nome: "Nome",
  nome_fantasia: "Nome fantasia",
  cliente: "Cliente",
  cliente_nome: "Cliente",
  cliente_ref: "Cliente (nome, telefone ou documento)",
  tecnico_ref: "Técnico (nome ou e-mail)",
  fornecedor_ref: "Fornecedor (nome ou CNPJ)",
  os_ref: "OS (número ou equipamento)",
  conta_ref: "Conta (descrição)",
  item_ref: "Produto (descrição ou código)",
  lancamento_ref: "Lançamento (descrição)",
  venda_ref: "Venda (número ou cliente)",
  registro_ref: "Registro (nome, número ou código)",
  tecnico: "Técnico",
  fornecedor: "Fornecedor",
  telefone: "Telefone",
  email: "E-mail",
  cpf_cnpj: "CPF/CNPJ",
  documento: "Documento",
  endereco: "Endereço",
  numero: "Número",
  complemento: "Complemento",
  bairro: "Bairro",
  cidade: "Cidade",
  estado: "Estado",
  cep: "CEP",
  observacoes: "Observações",
  obs: "Observações",
  descricao: "Descrição",
  descricao_problema: "Descrição do problema",
  diagnostico: "Diagnóstico",
  equipamento: "Equipamento",
  tipo_equipamento: "Tipo de equipamento",
  modelo_equipamento: "Modelo do equipamento",
  numero_serie: "Número de série",
  prioridade: "Prioridade",
  valor: "Valor",
  valor_total: "Valor total",
  valor_final: "Valor final",
  valor_orcamento: "Valor do orçamento",
  valor_recebido: "Valor recebido",
  valor_pago: "Valor pago",
  saldo: "Saldo",
  preco: "Preço",
  preco_venda: "Preço de venda",
  custo_unitario: "Custo unitário",
  quantidade: "Quantidade",
  estoque_minimo: "Estoque mínimo",
  data: "Data",
  data_inicio: "Data inicial",
  data_fim: "Data final",
  data_vencimento: "Vencimento",
  vencimento: "Vencimento",
  forma: "Forma de pagamento",
  forma_pagamento: "Forma de pagamento",
  status: "Status",
  status_pagamento: "Status do pagamento",
  categoria: "Categoria",
  codigo: "Código",
  itens: "Itens",
  total: "Total",
  total_linhas: "Total de registros",
  registros: "Registros",
  fonte: "Fonte do relatório",
  rotulo: "Relatório",
  plano: "Plano",
  empresa: "Empresa",
  mensalidade: "Mensalidade",
  limite: "Limite",
  motivo: "Motivo",
  recorrente: "Recorrente",
  periodicidade: "Periodicidade",
  condicoes: "Condições",
  condicoes_pagamento: "Condições de pagamento",
  tempo_estimado: "Tempo estimado",
  tipo_cobranca: "Tipo de cobrança",
  valor_fixo: "Valor fixo",
  valor_hora: "Valor por hora",
  desconto: "Desconto",
  setor: "Setor",
  titulo: "Título",
  contato: "Contato",
  delta: "Quantidade",
  origem_tipo: "Origem",
  tabela: "Tipo de registro",
};

const STATUS_LABELS: Record<string, string> = {
  recebido: "Recebido",
  aberta: "Aberta",
  aguardando_diagnostico: "Aguardando diagnóstico",
  aguardando_aprovacao: "Aguardando aprovação",
  aprovado: "Aprovado",
  em_andamento: "Em andamento",
  em_reparo: "Em reparo",
  em_testes: "Em testes",
  aguardando_peca: "Aguardando peça",
  pronto_retirada: "Pronto para retirada",
  concluida: "Concluída",
  finalizada: "Finalizada",
  entregue: "Entregue",
  cancelada: "Cancelada",
  cancelado: "Cancelado",
  aberto: "Em aberto",
  quitado: "Quitado",
  pendente: "Pendente",
  pago: "Pago",
  parcial: "Parcial",
  ativo: "Ativo",
  inativo: "Inativo",
  autorizado: "Autorizado",
  rejeitado: "Rejeitado",
  denegado: "Denegado",
  processando: "Processando",
  receita: "Receita",
  despesa: "Despesa",
  active: "Ativo",
  trial: "Em teste",
  blocked: "Bloqueado",
  cancelled: "Cancelado",
};

const MONEY_KEYS = /(valor|preco|saldo|total|fee|mensalidade|comissao|custo|desconto)/i;
const DATE_KEYS = /(data|vencimento|emitida|entrada|conclusao|trial|due)/i;
const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function sentenceCase(value: string): string {
  const text = value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

export function humanizeFieldLabel(key: string): string {
  const normalized = key.trim().toLowerCase();
  if (FIELD_LABELS[normalized]) return FIELD_LABELS[normalized];
  if (normalized.endsWith("_id")) {
    const base = normalized.slice(0, -3);
    return FIELD_LABELS[base] || sentenceCase(base);
  }
  return sentenceCase(key);
}

function formatMoney(value: unknown): string {
  const n = Number(value);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number.isFinite(n) ? n : 0,
  );
}

function formatDateBr(value: unknown): string {
  const iso = String(value ?? "").slice(0, 10);
  const [ano, mes, dia] = iso.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : "";
}

export function formatCopilotValue(value: unknown, key = ""): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (typeof value === "number") {
    return MONEY_KEYS.test(key) ? formatMoney(value) : new Intl.NumberFormat("pt-BR").format(value);
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "Nenhum item";
    const primitives = value.filter((item) => ["string", "number", "boolean"].includes(typeof item));
    if (primitives.length === value.length) {
      return primitives.slice(0, 30).map((item) => formatCopilotValue(item, key)).join(", ");
    }
    return `${value.length} item(ns)`;
  }
  if (typeof value === "object") {
    const entries = presentationEntries(value as Record<string, unknown>, 4);
    return entries.map((entry) => `${entry.label}: ${entry.value}`).join("; ") || "—";
  }
  const text = String(value);
  if (DATE_KEYS.test(key)) {
    const date = formatDateBr(text);
    if (date) return date;
  }
  if (key === "status" || key.endsWith("_status") || key === "tipo") {
    return STATUS_LABELS[text] || sentenceCase(text);
  }
  return sanitizeCopilotText(text);
}

export interface PresentationEntry {
  label: string;
  value: string;
}

const WRAPPER_KEYS = new Set(["dados", "resultado", "registro", "cliente", "ordem_servico", "venda", "organizacao"]);

export function presentationEntries(
  input: unknown,
  maxEntries = 8,
): PresentationEntry[] {
  if (input === null || input === undefined || input === "") return [];
  if (typeof input !== "object" || Array.isArray(input)) {
    return [{ label: "Detalhes", value: formatCopilotValue(input) }];
  }

  const entries: PresentationEntry[] = [];
  const visit = (obj: Record<string, unknown>, depth: number) => {
    for (const [key, value] of Object.entries(obj)) {
      if (entries.length >= maxEntries) return;
      const normalized = key.toLowerCase();
      if (INTERNAL_KEYS.has(normalized) || value === null || value === undefined || value === "") continue;
      if (
        depth === 0 &&
        WRAPPER_KEYS.has(normalized) &&
        value !== null &&
        typeof value === "object" &&
        !Array.isArray(value)
      ) {
        visit(value as Record<string, unknown>, depth + 1);
        continue;
      }
      entries.push({ label: humanizeFieldLabel(key), value: formatCopilotValue(value, key) });
    }
  };
  visit(input as Record<string, unknown>, 0);
  return entries;
}

function jsonToReadableText(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    const entries = presentationEntries(parsed, 12);
    if (!entries.length) return null;
    return entries.map((entry) => `- **${entry.label}:** ${entry.value}`).join("\n");
  } catch {
    return null;
  }
}

/**
 * Limpa texto vindo do modelo/servidor antes de mostrar: sem nome interno de
 * ação ou campo, sem UUID, sem jargão e sem JSON cru.
 */
export function sanitizeCopilotText(input: unknown): string {
  if (input === null || input === undefined) return "";
  let text = String(input).trim();
  if (!text) return "";

  const readableJson = jsonToReadableText(text);
  if (readableJson) return readableJson;

  text = text
    .replace(
      /\b[\w ]+ is not defined\.?/gi,
      "Não consegui concluir agora. Confira os dados e tente novamente.",
    )
    .replace(
      /\b(?:ReferenceError|TypeError|SyntaxError|RangeError)\b:?[^.]*\.?/gi,
      "Não consegui concluir agora. Confira os dados e tente novamente.",
    )
    .replace(/Edge Function returned a non-2xx status code\.?/gi, "Não consegui concluir agora. Tente novamente.")
    .replace(/status de erro \(não 2xx\)/gi, "uma falha temporária")
    .replace(/status não 2xx/gi, "falha temporária")
    .replace(/non-2xx/gi, "temporária")
    .replace(/\bEdge Functions?\b/gi, "sistema")
    .replace(/\bações de backend\b/gi, "ações no sistema")
    .replace(/\bno backend\b/gi, "no sistema")
    .replace(/\bbackend\b/gi, "sistema")
    .replace(/\bfrontend\b/gi, "tela")
    .replace(/\bRPC\b/g, "operação")
    .replace(/\bpayload\b/gi, "dados")
    .replace(/\bservice_role\b/gi, "sistema")
    .replace(/\borganization_id\b/gi, "empresa")
    .replace(/\buser_id\b/gi, "usuário")
    .replace(/manipular a tela do navegador/gi, "clicar na tela por você")
    .replace(/Minha atuação é via ações no sistema:/gi, "Eu trabalho direto no sistema:");

  // "(ação `consultar_contas_receber`)" some inteiro; o rótulo em português fica.
  text = text.replace(/\s*\((?:ação|action)\s+`?[a-z][a-z0-9_]*`?\)/gi, "");

  const actions = Object.values(ACTION_REGISTRY).sort((a, b) => b.name.length - a.name.length);
  for (const action of actions) {
    const name = escapeRegExp(action.name);
    text = text
      .replace(new RegExp(`\\bação\\s+\`?${name}\`?`, "gi"), action.label)
      .replace(new RegExp(`\`${name}\``, "g"), action.label)
      .replace(new RegExp(`\\b${name}\\b`, "g"), action.label);
  }

  // Crase em volta de valor simples vira texto comum; snake_case vira palavras.
  text = text.replace(/`([a-z][a-z0-9_]*)`/gi, (_match, value: string) => value.replace(/_/g, " "));
  text = text.replace(/\b[a-z]+(?:_[a-z]+)+\b/g, (value) => value.replace(/_/g, " "));

  text = text
    .replace(/\s*\((?:id|código)\s*:\s*[0-9a-f-]{36}\)/gi, "")
    .replace(UUID_RE, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  return text;
}

const ROUTE_LABELS: Array<[string, string]> = [
  ["/dashboard", "Início"],
  ["/ordens-servico", "Ordens de Serviço"],
  ["/orcamentos", "Orçamentos"],
  ["/clientes", "Clientes"],
  ["/servicos", "Serviços"],
  ["/pdv", "Nova Venda"],
  ["/vendas", "Pedidos de Venda"],
  ["/fiscal", "Notas Fiscais"],
  ["/estoque/importar-xml", "Importar XML"],
  ["/estoque", "Produtos e Peças"],
  ["/meu-estoque", "Meu Estoque"],
  ["/compras", "Pedidos de Compra"],
  ["/fornecedores", "Fornecedores"],
  ["/transportadoras", "Transportadoras"],
  ["/patrimonio", "Ferramentas e Equipamentos"],
  ["/demonstracoes", "Itens para Demonstração"],
  ["/financeiro", "Financeiro"],
  ["/contas-receber", "Contas a Receber"],
  ["/contas-pagar", "Contas a Pagar"],
  ["/cobrancas", "Cobranças"],
  ["/comissoes", "Comissões"],
  ["/relatorios", "Relatórios"],
  ["/empresa", "Empresa e fiscal"],
  ["/configuracoes", "Configurações"],
  ["/equipe", "Equipe"],
  ["/permissoes", "Permissões"],
  ["/admin/configuracao-os", "Checklist de OS"],
  ["/auditoria", "Auditoria"],
  ["/assinatura", "Assinatura"],
  ["/workshop/live", "Oficina ao Vivo"],
  ["/technician/dashboard", "Meu Painel"],
  ["/technician/financeiro", "Meu Financeiro"],
  ["/wiki", "Central de Ajuda"],
  ["/suporte", "Suporte"],
  ["/notificacoes", "Notificações"],
];

export function copilotContextLabel(route: string, entity?: string | null): string {
  const found = ROUTE_LABELS.find(([prefix]) => route === prefix || route.startsWith(`${prefix}/`));
  const area = found?.[1] || "LivreOS";
  const record =
    entity === "ordem_servico"
      ? "OS aberta"
      : entity === "cliente"
        ? "cliente aberto"
        : null;
  return record ? `em ${area} · ${record}` : `em ${area}`;
}

/** Chips honestos: só pedidos que o Copiloto já sabe atender hoje. */
export function copilotSuggestions(route: string, entity?: string | null): string[] {
  if (entity === "ordem_servico") {
    return ["Consultar esta OS", "Consultar contas a receber", "Abrir outra OS"];
  }
  if (entity === "cliente" || route.startsWith("/clientes")) {
    return ["Listar clientes", "Cadastrar cliente", "Consultar contas a receber"];
  }
  if (route.startsWith("/ordens-servico") || route.startsWith("/workshop")) {
    return ["Consultar ordens de serviço", "Abrir uma OS", "Indicadores da empresa"];
  }
  if (route.startsWith("/contas-receber") || route.startsWith("/financeiro") || route.startsWith("/cobrancas")) {
    return ["Consultar contas a receber", "Consultar contas a pagar", "Gerar relatório financeiro"];
  }
  if (route.startsWith("/contas-pagar")) {
    return ["Consultar contas a pagar", "Consultar contas a receber", "Gerar relatório financeiro"];
  }
  if (route.startsWith("/estoque") || route.startsWith("/meu-estoque") || route.startsWith("/compras")) {
    return ["Listar produtos e estoque", "Cadastrar produto", "Consultar compras"];
  }
  if (route.startsWith("/relatorios")) {
    return ["Relatório financeiro em PDF", "Relatório de vendas em CSV", "Indicadores da empresa"];
  }
  if (route.startsWith("/pdv") || route.startsWith("/vendas")) {
    return ["Consultar vendas", "Listar produtos e estoque", "Consultar contas a receber"];
  }
  if (route.startsWith("/orcamentos")) {
    return ["Criar orçamento", "Listar clientes", "Consultar ordens de serviço"];
  }
  if (route.startsWith("/servicos")) {
    return ["Listar serviços", "Cadastrar serviço", "Consultar ordens de serviço"];
  }
  if (route.startsWith("/fiscal")) {
    return ["Consultar notas fiscais", "Gerar relatório financeiro", "Indicadores da empresa"];
  }
  if (route.startsWith("/equipe") || route.startsWith("/configuracoes") || route.startsWith("/empresa")) {
    return ["Listar usuários", "Consultar plano", "Indicadores da empresa"];
  }
  return ["Indicadores da empresa", "Consultar contas a receber", "Listar clientes"];
}

export function copilotBusyLabel(view: string, actionLabel?: string | null): string {
  if (view === "executing") return actionLabel ? `Executando: ${actionLabel}…` : "Executando…";
  if (view === "confirming") return "Conferindo sua confirmação…";
  if (view === "missing_fields") return "Preparando a prévia…";
  return "Entendendo seu pedido…";
}

export interface FieldPresentation {
  label: string;
  placeholder: string;
  helper?: string;
  inputMode?: "text" | "decimal" | "tel" | "email";
  type: "text" | "number" | "date" | "textarea" | "select";
}

export function fieldPresentation(field: string, definition?: ActionField): FieldPresentation {
  const label = humanizeFieldLabel(field);
  const isId = field.endsWith("_id");
  const isDate = field.includes("data") || field.includes("vencimento");
  const isLongText = ["observacoes", "descricao", "descricao_problema", "diagnostico", "obs", "motivo", "itens"].includes(field);

  if (definition?.type === "boolean") {
    return { label, placeholder: "", type: "select" };
  }
  if (isDate && definition?.type === "string") {
    return { label, placeholder: "", type: "date" };
  }
  if (isLongText) {
    return {
      label,
      placeholder: field === "itens" ? "Descreva os itens" : definition?.placeholder || "",
      helper: field === "itens" ? "Informe produto ou serviço, quantidade e valor." : undefined,
      type: "textarea",
    };
  }
  return {
    label,
    placeholder: isId ? `Código do ${label.toLowerCase()}` : definition?.placeholder || "",
    helper: isId ? "Use o código do registro já cadastrado." : undefined,
    inputMode:
      definition?.type === "number"
        ? "decimal"
        : field.includes("telefone")
          ? "tel"
          : field.includes("email")
            ? "email"
            : "text",
    type: definition?.type === "number" ? "number" : "text",
  };
}
