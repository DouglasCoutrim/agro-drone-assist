/**
 * Núcleo puro do LivreOS Copiloto (sem Deno, sem rede): modelo fixo,
 * contrato da classificação, contexto sanitizado e formatação de respostas.
 * Testável no Vitest a partir de src/lib/copilot-core.test.ts.
 *
 * Modelo: decisão de Douglas (2026-12-29) — sempre Nemotron no OpenRouter.
 * Identificador escolhido: nvidia/nemotron-3-ultra-550b-a55b:free
 * (Nemotron 3 Ultra, variante gratuita listada no OpenRouter em dez/2026,
 * contexto de 1M tokens, custo zero dentro dos limites do plano gratuito:
 * 20 req/min e 50/dia por conta, 1.000/dia após comprar US$ 10 em créditos).
 * É o Nemotron de texto mais forte da lista gratuita, o que importa para
 * seguir o contrato JSON e classificar intenção em português. Sem
 * "openrouter/free": nada de sorteio de modelo a cada requisição.
 * Risco conhecido: variante :free pode sair do catálogo; se sair, a chamada
 * falha com erro claro do provedor (nunca troca de modelo em silêncio).
 */
export const NEMOTRON_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";

/** Abaixo disto, o Copiloto pergunta em vez de executar. */
export const CONFIDENCE_THRESHOLD = 0.6;

/**
 * Mensagem legível de qualquer erro lançado. Erros do PostgREST/Supabase são
 * objetos simples com `message` (não instâncias de Error): sem isto eles
 * viram "[object Object]" na tela e na auditoria.
 */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  if (isPlainObject(error) && typeof error.message === "string" && error.message.trim()) {
    return error.message;
  }
  return fallback;
}

export interface ResolvedModel {
  model: string;
  /** Modelo que estava salvo na empresa (null quando não havia). */
  configured: string | null;
  /** true quando o salvo era outro modelo e foi migrado para o Nemotron. */
  migrated: boolean;
  /** Aviso para mostrar na tela quando houve migração; null caso contrário. */
  warning: string | null;
}

/**
 * O modelo é sempre o Nemotron. Se a empresa tinha outro identificador salvo
 * (inclusive o antigo "openrouter/free"), migra com aviso explícito — nunca
 * troca em silêncio.
 */
export function resolveCopilotModel(configured: string | null | undefined): ResolvedModel {
  const saved = typeof configured === "string" && configured.trim() ? configured.trim() : null;
  if (!saved || saved === NEMOTRON_MODEL) {
    return { model: NEMOTRON_MODEL, configured: saved, migrated: false, warning: null };
  }
  return {
    model: NEMOTRON_MODEL,
    configured: saved,
    migrated: true,
    warning: `O modelo do Copiloto agora é sempre o Nemotron (${NEMOTRON_MODEL}). O modelo salvo anteriormente (${saved}) não é mais usado.`,
  };
}

// ---------------------------------------------------------------------------
// Contrato da classificação
// ---------------------------------------------------------------------------

export interface Classification {
  action: string | null;
  args: Record<string, unknown>;
  confidence: number;
  response: string | null;
  /** Até 2 ações alternativas plausíveis, para a pergunta de esclarecimento. */
  alternatives: string[];
}

export type ParseResult =
  | { ok: true; classification: Classification }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Valida a saída do modelo contra o contrato. Qualquer desvio (JSON quebrado,
 * ação desconhecida, confiança fora de 0–1, args não-objeto) vira erro de
 * contrato — o texto cru do modelo nunca chega ao usuário.
 */
export function parseClassification(content: string, validActions: ReadonlySet<string>): ParseResult {
  const cleaned = String(content || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: "resposta fora do contrato JSON" };
  }
  if (!isPlainObject(parsed)) return { ok: false, error: "resposta não é um objeto JSON" };

  const rawAction = parsed.action;
  let action: string | null;
  if (rawAction === null || rawAction === undefined || rawAction === "") {
    action = null;
  } else if (typeof rawAction === "string" && validActions.has(rawAction.trim())) {
    action = rawAction.trim();
  } else {
    return { ok: false, error: `ação desconhecida: ${String(rawAction)}` };
  }

  const args = parsed.args === undefined ? {} : parsed.args;
  if (!isPlainObject(args)) return { ok: false, error: "args não é um objeto" };

  const confidence = parsed.confidence;
  if (typeof confidence !== "number" || !Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    return { ok: false, error: "confidence fora de 0 a 1" };
  }

  const response = parsed.response;
  if (response !== null && response !== undefined && typeof response !== "string") {
    return { ok: false, error: "response não é texto" };
  }

  const alternatives: string[] = [];
  if (Array.isArray(parsed.alternatives)) {
    for (const item of parsed.alternatives) {
      if (typeof item === "string" && validActions.has(item.trim()) && item.trim() !== action && !alternatives.includes(item.trim())) {
        alternatives.push(item.trim());
      }
      if (alternatives.length >= 2) break;
    }
  }

  return {
    ok: true,
    classification: {
      action,
      args,
      confidence,
      response: typeof response === "string" && response.trim() ? response.trim() : null,
      alternatives,
    },
  };
}

/** Confiança baixa com ação escolhida = perguntar antes de executar. */
export function needsClarification(c: Classification): boolean {
  return c.action !== null && c.confidence < CONFIDENCE_THRESHOLD;
}

// ---------------------------------------------------------------------------
// Contexto: histórico e tela (sanitizados no servidor, nunca confiar no front)
// ---------------------------------------------------------------------------

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export const HISTORY_MAX_MESSAGES = 10;
export const HISTORY_MAX_CHARS_PER_MESSAGE = 1000;

/** Últimas N mensagens, só user/assistant, com teto de tamanho por mensagem. */
export function sanitizeHistory(input: unknown): HistoryMessage[] {
  if (!Array.isArray(input)) return [];
  const out: HistoryMessage[] = [];
  for (const item of input) {
    if (!isPlainObject(item)) continue;
    const role = item.role;
    if (role !== "user" && role !== "assistant") continue;
    if (typeof item.content !== "string") continue;
    const content = item.content.trim().slice(0, HISTORY_MAX_CHARS_PER_MESSAGE);
    if (!content) continue;
    out.push({ role, content });
  }
  return out.slice(-HISTORY_MAX_MESSAGES);
}

export interface ScreenContext {
  route: string;
  entity: string | null;
  recordId: string | null;
}

const SCREEN_ENTITIES = new Set([
  "ordem_servico",
  "cliente",
  "venda",
  "orcamento",
  "produto",
  "servico",
  "conta_receber",
  "conta_pagar",
]);

/**
 * Contexto da tela: rota (sem query/hash), entidade e id do registro aberto.
 * Nada de rótulo/nome do registro — minimiza dado pessoal enviado ao provedor.
 */
export function sanitizeScreenContext(input: unknown): ScreenContext | null {
  if (!isPlainObject(input)) return null;
  const rawRoute = typeof input.route === "string" ? input.route.trim() : "";
  const route = rawRoute.split(/[?#]/)[0].slice(0, 120);
  if (!route.startsWith("/") || !/^\/[a-zA-Z0-9/_-]*$/.test(route)) return null;
  const entity = typeof input.entity === "string" && SCREEN_ENTITIES.has(input.entity) ? input.entity : null;
  const rawId = typeof input.record_id === "string" ? input.record_id.trim() : "";
  const recordId = entity && /^[a-zA-Z0-9-]{1,64}$/.test(rawId) ? rawId : null;
  return { route, entity, recordId };
}

// ---------------------------------------------------------------------------
// Rota determinística (2026-12-30): pedido explícito de arquivo e chips de
// consulta não dependem do humor do modelo. Em produção, "gera em PDF" após
// consultar contas a receber voltou como texto porque contas a receber não
// era fonte de relatório e a classificação caiu na consulta sem formato; e o
// chip "Consultar contas a receber" uma vez nem foi entendido. Aqui o
// servidor corrige a rota antes de executar — permissão, tenant e plano
// continuam validados depois, como em qualquer ação.
// ---------------------------------------------------------------------------

function normalizeText(text: string): string {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Formato de arquivo pedido explicitamente na mensagem, ou null. */
export function detectRequestedFileFormat(message: string): "pdf" | "csv" | null {
  const text = normalizeText(String(message || ""));
  if (/\bpdf\b/.test(text)) return "pdf";
  if (/\b(csv|planilha|excel|xlsx)\b/.test(text)) return "csv";
  return null;
}

const FONTE_KEYWORDS: [RegExp, string][] = [
  [/contas? a receber|a receber|recebiveis/, "contas_receber"],
  [/contas? a pagar|a pagar/, "contas_pagar"],
  [/ordens de servico|\bos\b/, "ordens_servico"],
  [/vendas?/, "vendas"],
  [/clientes?/, "clientes"],
  [/fornecedores?/, "fornecedores"],
  [/estoque|produtos?/, "itens_estoque"],
  [/notas? fiscais?|nfe/, "nota_fiscal_emitida"],
  [/financeiro|receitas?|despesas?/, "financeiro"],
];

const CONSULTA_PARA_FONTE: Record<string, string> = {
  consultar_contas_receber: "contas_receber",
  consultar_contas_pagar: "contas_pagar",
  consultar_ordens_servico: "ordens_servico",
  consultar_vendas: "vendas",
  listar_clientes: "clientes",
  listar_fornecedores: "fornecedores",
  listar_produtos_estoque: "itens_estoque",
  consultar_notas_fiscais: "nota_fiscal_emitida",
  consultar_financeiro: "financeiro",
};

export interface FileRoute {
  action: "gerar_relatorio";
  args: Record<string, unknown>;
}

/**
 * Se a mensagem pede PDF/CSV, a ação certa é gerar o arquivo — mesmo que o
 * modelo tenha escolhido a consulta em texto ou esquecido o formato. A fonte
 * vem da mensagem, da ação escolhida ou do pedido anterior no histórico.
 * Sem fonte identificável, devolve null e quem chama pergunta em vez de
 * gerar o relatório errado (o padrão antigo era vendas em silêncio).
 */
export function routeFileRequest(
  message: string,
  history: HistoryMessage[],
  classification: Classification,
): FileRoute | "perguntar_fonte" | null {
  const formato = detectRequestedFileFormat(message);
  if (!formato) return null;
  if (classification.action === "gerar_relatorio" && classification.args.formato === formato) {
    return null; // já está certo, não mexe
  }
  const textos = [message, ...[...history].reverse().filter((h) => h.role === "user").map((h) => h.content)];
  let fonte: string | null = null;
  for (const texto of textos) {
    const normalizado = normalizeText(texto);
    const achada = FONTE_KEYWORDS.find(([re]) => re.test(normalizado));
    if (achada) { fonte = achada[1]; break; }
  }
  if (!fonte && classification.action && CONSULTA_PARA_FONTE[classification.action]) {
    fonte = CONSULTA_PARA_FONTE[classification.action];
  }
  if (!fonte && typeof classification.args.fonte === "string") {
    fonte = classification.args.fonte;
  }
  if (!fonte) return "perguntar_fonte";
  const args: Record<string, unknown> = { fonte, formato };
  // Filtros que o modelo já tinha extraído para o relatório são preservados.
  if (classification.action === "gerar_relatorio") {
    for (const campo of ["filtro_campo", "filtro_operador", "filtro_valor", "data_inicio", "data_fim", "limite"]) {
      if (classification.args[campo] !== undefined) args[campo] = classification.args[campo];
    }
  }
  return { action: "gerar_relatorio", args };
}

/**
 * Chips e pedidos curtos e inequívocos de consulta executam direto, sem
 * gastar o modelo nem arriscar "não consegui entender" para o texto que o
 * próprio chat sugeriu. Só consultas; mutação nunca entra aqui.
 */
export function routeDeterministicConsult(
  message: string,
): { action: string; args: Record<string, unknown> } | null {
  const text = normalizeText(String(message || "")).replace(/[.!?]+$/g, "").trim();
  if (detectRequestedFileFormat(message)) return null; // arquivo é outra rota
  if (/^(consultar|ver|listar|mostrar)?\s*(as\s+)?contas a receber( vencidas)?$/.test(text)) {
    return { action: "consultar_contas_receber", args: text.includes("vencidas") ? { vencidas: true } : {} };
  }
  if (/^(consultar|ver|listar|mostrar)?\s*(as\s+)?contas a pagar( vencidas)?$/.test(text)) {
    return { action: "consultar_contas_pagar", args: text.includes("vencidas") ? { vencidas: true } : {} };
  }
  if (/^(consultar|ver|mostrar)?\s*indicadores( da empresa| da oficina)?$/.test(text)) {
    return { action: "consultar_indicadores", args: {} };
  }
  if (/^(listar|consultar|ver|mostrar)\s+(os\s+)?clientes$/.test(text)) {
    return { action: "listar_clientes", args: {} };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Prompt e catálogo
// ---------------------------------------------------------------------------

export interface CatalogField {
  name: string;
  type: string;
  required?: boolean;
  enum?: string[];
  description?: string;
}

export interface CatalogAction {
  name: string;
  description?: string;
  requiresConfirmation: boolean;
  fields: CatalogField[];
}

/** Catálogo legível para o modelo: descrição, obrigatoriedade e enums válidos. */
export function buildActionCatalog(actions: CatalogAction[]): string {
  return actions
    .map((a) => {
      const kind = a.requiresConfirmation ? "alteração (exige confirmação)" : "consulta";
      const fields = a.fields.length
        ? a.fields
            .map((f) => {
              const parts = [f.name, f.type, f.required ? "obrigatório" : "opcional"];
              if (f.enum?.length) parts.push(`valores: ${f.enum.join("|")}`);
              if (f.description) parts.push(f.description);
              return parts.join(", ");
            })
            .join("; ")
        : "sem campos";
      return `- ${a.name} [${kind}]${a.description ? ` — ${a.description}` : ""}\n  campos: ${fields}`;
    })
    .join("\n");
}

export interface PromptContext {
  todayBr: string;
  companyName?: string | null;
  segments?: string[];
  plan?: string | null;
  userName?: string | null;
  userRole?: string | null;
  allowedPermissions?: string[];
  screen?: ScreenContext | null;
  catalog: string;
}

/**
 * Prompt do sistema com contexto real da empresa/usuário/tela. Segmento só
 * entra se a empresa configurou — nada de segmento fixo para todo tenant.
 */
export function buildSystemPrompt(ctx: PromptContext): string {
  const lines: string[] = [
    "Você é o LivreOS Copiloto, assistente operacional do ERP LivreOS.",
    "Sua tarefa é classificar a intenção do usuário e extrair parâmetros estruturados, usando o histórico da conversa e o contexto da tela.",
    "",
    `Hoje é ${ctx.todayBr} (fuso America/Sao_Paulo).`,
  ];
  if (ctx.companyName) lines.push(`Empresa: ${ctx.companyName}.`);
  if (ctx.segments?.length) lines.push(`Segmentos de atuação da empresa: ${ctx.segments.join(", ")}.`);
  if (ctx.plan) lines.push(`Plano da empresa: ${ctx.plan}.`);
  if (ctx.userName || ctx.userRole) {
    lines.push(`Usuário: ${[ctx.userName, ctx.userRole && `papel ${ctx.userRole}`].filter(Boolean).join(", ")}.`);
  }
  if (ctx.allowedPermissions?.length) {
    lines.push(`Telas que este usuário pode acessar: ${ctx.allowedPermissions.join(", ")}. O catálogo abaixo já vem filtrado por essa permissão; se o pedido estiver fora dele, use action: null e explique sem citar permissão.`);
  }
  if (ctx.screen) {
    const record = ctx.screen.entity && ctx.screen.recordId
      ? ` Registro aberto na tela: ${ctx.screen.entity} com id ${ctx.screen.recordId} — use esse id quando o usuário falar "esta OS", "este cliente" etc.`
      : "";
    lines.push(`Tela atual do usuário: ${ctx.screen.route}.${record}`);
  }
  lines.push(
    "",
    "AÇÕES DISPONÍVEIS:",
    ctx.catalog,
    "",
    "Se o usuário estiver apenas perguntando ou consultando dados, escolha a ação de consulta apropriada.",
    "Se o usuário quiser executar uma ação que altera dados, escolha a ação de alteração apropriada. Toda alteração passa por prévia e confirmação do usuário; você nunca executa direto.",
    "Se não houver ação adequada, use action: null e responda em \"response\" sem inventar dados da empresa: você não tem os números, só as ações de consulta têm.",
    "",
    "Responda APENAS em JSON, sem texto fora dele, no formato:",
    '{"action": "nome_da_acao_ou_null", "args": {parametro: valor}, "confidence": 0.0-1.0, "alternatives": ["outra_acao_plausivel"], "response": "texto para o usuário em português"}',
    "",
    "Regras:",
    "- Nunca invente valores nem IDs. Para identificar cliente, OS, produto, conta ou outro registro, use o campo de referência (terminado em _ref) com o nome, número, telefone ou documento exatamente como o usuário falou; o sistema resolve para o registro certo e pergunta se houver mais de um. Campo terminado em _id só com id vindo do contexto da tela. Se um parâmetro não estiver na conversa, no histórico ou no contexto da tela, deixe-o fora de args.",
    "- confidence é sua certeza real na ação escolhida. Se estiver em dúvida entre duas ações, confidence abaixo de 0.6 e liste a outra em alternatives.",
    "- Use somente os valores de enum listados nos campos. Datas sempre em AAAA-MM-DD; período citado (\"este mês\", \"em novembro\", \"até o final de dezembro\") vira data_inicio/data_fim nas ações que aceitam; sem período citado, deixe as datas fora de args.",
    "- Em consultas, preencha os filtros que o usuário citou (busca por nome/texto, status, período, vencimento). Não liste tudo quando ele pediu algo específico.",
    "- Use os nomes exatos de campo da lista acima.",
    "- Relatório em PDF ou CSV você entrega aqui no chat: escolha gerar_relatorio com formato pdf ou csv quando pedirem arquivo, planilha ou download, inclusive contas a receber e contas a pagar (fonte contas_receber ou contas_pagar), e formato fora quando só quiserem ver os dados. Se pedirem o arquivo de algo que acabou de ser consultado, gere o arquivo dessa mesma fonte. Nunca mande o usuário para a tela Relatórios para baixar o que você consegue gerar aqui, e nunca prometa formato diferente do pedido.",
    "- Nunca invente causa de erro nem função que não existe. Se o histórico mostra um erro e o usuário pergunta o que foi, diga apenas que a consulta falhou e ofereça tentar de novo; se ele disser para tentar novamente, repita a ação anterior do histórico.",
    "- Na response, fale como funcionário da empresa, curto e direto. Nunca cite nome interno de ação, campo, tabela ou permissão, nunca use crase em volta de nome técnico e nunca use jargão como backend, frontend, payload ou status não 2xx.",
    "- Não mande o usuário para outra tela sem antes oferecer o que você já consegue fazer aqui. Se algo ainda não dá para fazer no chat, diga o limite em uma frase e ofereça o caminho mais próximo que existe.",
    "- Markdown simples é bem-vindo na response (negrito e listas curtas), sem tabela longa e sem código.",
    "- Responda SEMPRE em português do Brasil.",
  );
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Formatação de respostas de consulta (nunca JSON cru na tela)
// ---------------------------------------------------------------------------

type Row = Record<string, unknown>;

function isRow(value: unknown): value is Row {
  return isPlainObject(value);
}

export function formatMoney(value: unknown): string {
  const n = Number(value);
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number.isFinite(n) ? n : 0);
}

function formatDateBr(value: unknown): string {
  const iso = String(value ?? "").slice(0, 10);
  const [a, m, d] = iso.split("-");
  return a && m && d ? `${d}/${m}/${a}` : "";
}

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
};

export function statusLabel(value: unknown): string {
  const key = String(value ?? "").trim();
  if (!key) return "";
  if (STATUS_LABELS[key]) return STATUS_LABELS[key];
  const text = key.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const KEY_LABELS: Record<string, string> = {
  aguardando_aprovacao: "Aguardando aprovação",
  em_bancada: "Em bancada",
  entradas_hoje: "Entradas hoje",
  finalizadas_hoje: "Finalizadas hoje",
  os_abertas: "OS abertas",
  feed: "Movimentações recentes",
};

function humanKey(key: string): string {
  if (KEY_LABELS[key]) return KEY_LABELS[key];
  const text = key.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const MONEY_KEYS = /(valor|preco|saldo|total|fee|mensalidade|comissao|custo)/i;
const DATE_KEYS = /(data|vencimento|emitida|created|entrada|conclusao|trial|due)/i;
const SKIP_KEYS = new Set(["id", "organization_id", "cliente_id", "tecnico_id", "fornecedor_id", "ordem_servico_id", "user_id", "chave_acesso", "protocolo"]);

/** Resumo legível de um objeto qualquer, sem despejar JSON. */
export function summarizeObject(obj: Row, maxLines = 20): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    if (lines.length >= maxLines) break;
    if (value === null || value === undefined || value === "" || SKIP_KEYS.has(key)) continue;
    if (Array.isArray(value)) {
      lines.push(`- ${humanKey(key)}: ${value.length} item(ns)`);
      for (const item of value.slice(0, 10)) {
        if (isRow(item)) lines.push(`  - ${summarizeObject(item, 6).replace(/\n/g, "; ")}`);
        else lines.push(`  - ${String(item)}`);
      }
      continue;
    }
    if (isRow(value)) {
      lines.push(`- ${humanKey(key)}:`);
      lines.push(summarizeObject(value, 10));
      continue;
    }
    let shown: string;
    if (typeof value === "boolean") shown = value ? "sim" : "não";
    else if (typeof value === "number" && MONEY_KEYS.test(key)) shown = formatMoney(value);
    else if (DATE_KEYS.test(key) && formatDateBr(value)) shown = formatDateBr(value);
    else if (key === "status" || key.endsWith("_status") || key === "tipo") shown = statusLabel(value);
    else shown = String(value);
    lines.push(`- ${humanKey(key)}: ${shown}`);
  }
  return lines.join("\n");
}

function formatComissoes(dados: Row): string {
  const inicio = formatDateBr(dados.periodo_inicio);
  const fim = formatDateBr(dados.periodo_fim);
  const periodo = inicio && fim ? `de ${inicio} a ${fim}` : "do período atual";
  const tecnicos = Array.isArray(dados.tecnicos) ? dados.tecnicos.filter(isRow) : [];
  if (tecnicos.length === 0) return `Não encontrei comissões ${periodo}.`;
  const linhas = tecnicos.map((t) => {
    const partes = [`- **${String(t.nome || "Técnico")}**`];
    const qtdOs = Number(t.os_count) || 0;
    const qtdVendas = Number(t.vendas_count) || 0;
    const detalhes = [qtdOs ? `${qtdOs} OS` : "", qtdVendas ? `${qtdVendas} venda(s)` : ""].filter(Boolean).join(", ");
    partes.push(`concluído ${periodo}: ${formatMoney(t.comissao_liquida)}${detalhes ? ` (${detalhes})` : ""}`);
    if (Number(t.impostos_retidos) > 0) partes.push(`impostos retidos: ${formatMoney(t.impostos_retidos)}`);
    if (Number(t.comissao_pendente) > 0) partes.push(`em aberto (a receber): ${formatMoney(t.comissao_pendente)}`);
    return partes.join(" — ");
  });
  return [
    `**Comissões ${periodo}**`,
    "",
    ...linhas,
    "",
    `Total concluído no período: **${formatMoney(dados.total_liquido)}** · Em aberto (a receber): **${formatMoney(dados.total_pendente)}**`,
  ].join("\n");
}

/** Relatório da RPC gerar_relatorio: rótulo, total e primeiras linhas legíveis. */
function formatRelatorio(dados: Row, arquivo?: Row): string {
  const rotulo = typeof dados.rotulo === "string" && dados.rotulo ? dados.rotulo : "Relatório";
  const linhas = Array.isArray(dados.linhas) ? dados.linhas.filter(isRow) : [];
  const total = typeof dados.total_linhas === "number" ? dados.total_linhas : linhas.length;
  if (arquivo && typeof arquivo.formato === "string") {
    const formatoLabel = arquivo.formato === "pdf" ? "PDF" : "CSV";
    const noArquivo = typeof arquivo.linhas === "number" ? arquivo.linhas : linhas.length;
    const parcial = arquivo.limitado && total > noArquivo
      ? ` Atenção: o arquivo traz as primeiras ${noArquivo} de ${total} linhas encontradas; reduza o período ou o filtro para ver o restante${arquivo.formato === "pdf" ? ", ou peça em CSV, que cabe mais linhas" : ""}.`
      : "";
    return `Relatório de ${rotulo} pronto em ${formatoLabel} — ${noArquivo} registro(s) no arquivo. Baixe no cartão abaixo; o link vale por 15 minutos.${parcial}`;
  }
  if (total === 0) return `Relatório de ${rotulo}: nenhum registro no período.`;
  const colunas = Array.isArray(dados.colunas) ? dados.colunas.filter(isRow) : [];
  const shown = linhas.slice(0, 10).map((linha) => {
    const partes = colunas
      .map((col) => {
        const nome = String(col.nome || "");
        const valor = linha[nome];
        if (valor === null || valor === undefined || valor === "") return "";
        const tipo = String(col.tipo || "");
        const texto = tipo === "numero" && MONEY_KEYS.test(nome)
          ? formatMoney(valor)
          : tipo === "data" && formatDateBr(valor)
            ? formatDateBr(valor)
            : typeof valor === "boolean"
              ? (valor ? "sim" : "não")
              : String(valor);
        return `${String(col.rotulo || humanKey(nome))}: ${texto}`;
      })
      .filter(Boolean);
    return "- " + (partes.join(" · ") || summarizeObject(linha, 6).replace(/\n/g, "; "));
  });
  const extra = total > shown.length
    ? `\n\n... e mais ${total - shown.length} registro(s). Posso refinar o período ou o filtro, ou gerar esse relatório em PDF ou CSV para baixar aqui.`
    : "";
  return `**Relatório de ${rotulo}** — ${total} registro(s)\n\n${shown.join("\n")}${extra}`;
}

function formatRecordLine(r: Row): string {
  const partes: string[] = [];
  const titulo = r.nome || r.descricao || r.titulo || r.numero || r.cliente_nome || r.codigo;
  if (titulo) partes.push(`**${String(titulo)}**`);
  if (r.codigo && r.descricao) partes.push(`código ${String(r.codigo)}`);
  if (r.telefone) partes.push(`Tel: ${String(r.telefone)}`);
  if (r.email) partes.push(String(r.email));
  if (r.cidade) partes.push(String(r.cidade) + (r.estado ? `/${String(r.estado)}` : ""));
  if (r.valor_total != null) partes.push(`Total: ${formatMoney(r.valor_total)}`);
  else if (r.valor_final != null) partes.push(`Valor: ${formatMoney(r.valor_final)}`);
  else if (r.valor != null) partes.push(`Valor: ${formatMoney(r.valor)}`);
  else if (r.preco != null) partes.push(`Preço: ${formatMoney(r.preco)}`);
  else if (r.preco_venda != null) partes.push(`Preço: ${formatMoney(r.preco_venda)}`);
  if (r.saldo != null && Number(r.saldo) !== Number(r.valor ?? r.saldo)) partes.push(`Saldo: ${formatMoney(r.saldo)}`);
  if (r.quantidade != null) partes.push(`Qtd: ${String(r.quantidade)}`);
  const venc = formatDateBr(r.vencimento ?? r.data_vencimento);
  if (venc) partes.push(`Vence: ${venc}`);
  const status = statusLabel(r.status ?? r.status_pagamento);
  if (status) partes.push(`Status: ${status}`);
  return "- " + (partes.filter(Boolean).join(" · ") || "Registro sem descrição");
}


/** Indicadores um por linha, português correto, sem despejar o feed cru. */
function formatIndicadores(dados: Row): string {
  const ordem: [string, string][] = [
    ["em_bancada", "Em bancada"],
    ["aguardando_aprovacao", "Aguardando aprovação"],
    ["entradas_hoje", "Entradas hoje"],
    ["finalizadas_hoje", "Finalizadas hoje"],
  ];
  const linhas: string[] = [];
  const usados = new Set<string>();
  for (const [chave, rotulo] of ordem) {
    if (dados[chave] !== undefined && dados[chave] !== null) {
      linhas.push(`- ${rotulo}: **${String(dados[chave])}**`);
      usados.add(chave);
    }
  }
  for (const [chave, valor] of Object.entries(dados)) {
    if (usados.has(chave) || valor === null || valor === undefined || valor === "") continue;
    if (Array.isArray(valor)) {
      if (valor.length) linhas.push(`- ${humanKey(chave)}: **${valor.length}**`);
      continue;
    }
    if (isRow(valor)) continue;
    const mostrado = typeof valor === "number" && MONEY_KEYS.test(chave)
      ? formatMoney(valor)
      : typeof valor === "boolean" ? (valor ? "sim" : "não") : String(valor);
    linhas.push(`- ${humanKey(chave)}: **${mostrado}**`);
  }
  if (!linhas.length) return "Não encontrei indicadores para mostrar agora.";
  return ["**Indicadores da empresa**", "", ...linhas].join("\n");
}

function contaLine(r: Row, hoje: string): string {
  const titulo = String(r.descricao || r.cliente_nome || "Conta");
  const saldo = r.saldo != null ? Number(r.saldo) : Number(r.valor ?? 0);
  const vencIso = String(r.vencimento ?? r.data_vencimento ?? "").slice(0, 10);
  const venc = formatDateBr(vencIso);
  const partes = [`**${titulo}**`, `saldo ${formatMoney(saldo)}`];
  if (venc) partes.push(`vence ${venc}`);
  if (r.status === "aberto" && vencIso && vencIso < hoje) partes.push("**vencida**");
  else if (r.status && r.status !== "aberto") partes.push(statusLabel(r.status).toLowerCase());
  return `- ${partes.join(" · ")}`;
}

/**
 * Contas a receber/pagar organizadas: título, total em aberto, vencidas em
 * destaque e um item por linha. Canceladas e quitadas não entram por padrão
 * (o executor filtra); se o usuário pediu um status, o título diz qual.
 */
function formatContas(result: Row, receber: boolean): string {
  const registros = Array.isArray(result.registros) ? result.registros.filter(isRow) : [];
  const total = typeof result.total === "number" ? result.total : registros.length;
  const filtroStatus = typeof result.filtro_status === "string" ? result.filtro_status : null;
  const resumo = isRow(result.resumo) ? result.resumo : null;
  const hoje = resumo && typeof resumo.hoje === "string"
    ? resumo.hoje
    : new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const nome = receber ? "Contas a receber" : "Contas a pagar";
  if (total === 0) {
    return filtroStatus && filtroStatus !== (receber ? "aberto" : "pendente")
      ? `Não encontrei ${nome.toLowerCase()} com situação "${statusLabel(filtroStatus).toLowerCase()}".`
      : `Nenhuma conta ${receber ? "a receber" : "a pagar"} em aberto.`;
  }
  const titulo = filtroStatus && filtroStatus !== (receber ? "aberto" : "pendente")
    ? `**${nome} — ${statusLabel(filtroStatus).toLowerCase()}** (${total})`
    : `**${nome} em aberto** (${total})`;
  const linhas = [titulo, ""];
  if (resumo && (!filtroStatus || filtroStatus === (receber ? "aberto" : "pendente"))) {
    linhas.push(`- Total em aberto: **${formatMoney(resumo.total_aberto)}**`);
    if (Number(resumo.qtd_vencidas) > 0) {
      linhas.push(`- Vencidas: **${String(resumo.qtd_vencidas)}** (${formatMoney(resumo.total_vencido)})`);
    }
    linhas.push("");
  }
  const shown = registros.slice(0, 20);
  const vencidas = shown.filter((r) => {
    const vencIso = String(r.vencimento ?? r.data_vencimento ?? "").slice(0, 10);
    return (r.status === "aberto" || r.status === "pendente") && vencIso && vencIso < hoje;
  });
  const resto = shown.filter((r) => !vencidas.includes(r));
  if (vencidas.length && resto.length) {
    linhas.push("**Vencidas**", ...vencidas.map((r) => contaLine(r, hoje)), "", "**A vencer**", ...resto.map((r) => contaLine(r, hoje)));
  } else {
    linhas.push(...shown.map((r) => contaLine(r, hoje)));
  }
  if (total > shown.length) {
    linhas.push("", `... e mais ${total - shown.length} conta(s). Peça em PDF ou CSV para ver todas, ou refine por cliente ou vencimento.`);
  }
  return linhas.join("\n");
}

const ENTITY_LABELS: Record<string, string> = {
  clientes: "cliente(s)",
  cliente: "cliente",
  fornecedores: "fornecedor(es)",
  produtos_estoque: "produto(s) em estoque",
  servicos: "serviço(s)",
  ordens_servico: "ordem(ns) de serviço",
  vendas: "venda(s)",
  compras: "pedido(s) de compra",
  contas_receber: "conta(s) a receber",
  contas_pagar: "conta(s) a pagar",
  financeiro: "lançamento(s) financeiro(s)",
  usuarios: "usuário(s)",
  notas_fiscais: "nota(s) fiscal(is)",
};

/** Resposta de consulta em português legível. Nunca devolve JSON cru. */
export function formatQueryAnswer(actionName: string, result: unknown): string {
  if (!isRow(result)) return "Não encontrei dados para essa consulta.";

  if (actionName === "calcular_comissoes" && isRow(result.dados)) {
    return formatComissoes(result.dados);
  }

  if (result.entidade === "relatorio" && isRow(result.dados)) {
    return formatRelatorio(result.dados, isRow(result.arquivo) ? result.arquivo : undefined);
  }

  if (result.entidade === "contas_receber" || result.entidade === "contas_pagar") {
    return formatContas(result, result.entidade === "contas_receber");
  }

  if (result.entidade === "indicadores" && isRow(result.dados)) {
    return formatIndicadores(result.dados);
  }

  if (Array.isArray(result.registros)) {
    const registros = result.registros.filter(isRow);
    const total = typeof result.total === "number" ? result.total : registros.length;
    if (total === 0) return "Não encontrei registros para essa consulta.";
    const label = ENTITY_LABELS[String(result.entidade || "")] || "registro(s)";
    const shown = registros.slice(0, 20);
    const linhas = shown.map(formatRecordLine);
    const extra = total > shown.length ? `\n\n... e mais ${total - shown.length} item(ns). Refine a busca para ver os demais.` : "";
    return `Encontrei **${total} ${label}**:\n\n${linhas.join("\n")}${extra}`;
  }

  if (result.entidade === "cliente") {
    if (!result.encontrado || !isRow(result.registro)) return "Não encontrei esse cliente nesta empresa.";
    return `**Cliente encontrado**\n\n${summarizeObject(result.registro)}`;
  }

  if (result.entidade === "plano" && isRow(result.organizacao)) {
    const org = result.organizacao;
    const linhas = [
      `Empresa: ${String(org.name || "—")}`,
      `Plano: ${String(org.plan || "—")}`,
      `Status: ${statusLabel(org.status) || "—"}`,
    ];
    if (org.subscription_status) linhas.push(`Assinatura: ${statusLabel(org.subscription_status)}`);
    if (org.monthly_fee != null) linhas.push(`Mensalidade: ${formatMoney(org.monthly_fee)}`);
    if (org.max_users != null) linhas.push(`Limite de usuários: ${String(org.max_users)}`);
    if (org.max_os_per_month != null) linhas.push(`Limite de OS por mês: ${String(org.max_os_per_month)}`);
    const trial = formatDateBr(org.trial_ends_at);
    if (trial) linhas.push(`Teste até: ${trial}`);
    const due = formatDateBr(org.next_due_date);
    if (due) linhas.push(`Próximo vencimento: ${due}`);
    return linhas.join("\n");
  }

  if (isRow(result.dados)) {
    const corpo = summarizeObject(result.dados);
    return corpo ? `**Relatório**\n\n${corpo}` : "Não encontrei dados para essa consulta.";
  }

  const corpo = summarizeObject(result);
  return corpo || "Não encontrei dados para essa consulta.";
}

// ---------------------------------------------------------------------------
// Auditoria (sem dado pessoal: sem mensagem, sem args, só metadados)
// ---------------------------------------------------------------------------

export interface AuditMeta {
  confidence?: number | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  messageLength?: number | null;
  historyLength?: number | null;
  screenRoute?: string | null;
  migratedModel?: boolean;
}

export function auditDetails(extra: Record<string, unknown>, meta: AuditMeta): Record<string, unknown> {
  const details: Record<string, unknown> = { ...extra };
  if (meta.confidence != null) details.confidence = meta.confidence;
  if (meta.messageLength != null) details.message_length = meta.messageLength;
  if (meta.historyLength != null) details.history_length = meta.historyLength;
  if (meta.screenRoute) details.screen_route = meta.screenRoute;
  if (meta.migratedModel) details.model_migrated_to_nemotron = true;
  return details;
}
