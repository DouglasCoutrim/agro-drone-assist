type CopilotActionAdmin = {
  from: (table: string) => {
    update: (payload: Record<string, unknown>) => {
      eq: (column: string, value: string) => unknown;
    };
    insert: (payload: Record<string, unknown>) => unknown;
  };
};

type CopilotActionExecutionParams = {
  admin: CopilotActionAdmin;
  actionId: string;
  actionName: string;
  risk: string;
  idempotencyKey: string;
  orgId: string;
  userId: string;
  execute: () => Promise<unknown>;
};

const GENERIC_ERROR = "Não consegui concluir esta ação agora. Confira os dados e tente novamente.";

const INTERNAL_ERROR_PATTERNS = [
  /\bis not defined\b/i,
  /\b(?:ReferenceError|TypeError|SyntaxError|RangeError)\b/,
  /\bCannot (?:read|set|access)\b/i,
  /\bEdge Function\b/i,
  /\bnon-2xx\b/i,
  /\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b/,
  /\bat\s+\S+\s+\(.+:\d+:\d+\)/,
];

/**
 * Mensagem segura para o usuário: preserva erro de negócio em português e
 * troca erro interno/inglês por orientação clara, sem nome de variável.
 */
export function copilotActionErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.trim() : String(error ?? "").trim();
  if (!message) return GENERIC_ERROR;
  if (INTERNAL_ERROR_PATTERNS.some((pattern) => pattern.test(message))) return GENERIC_ERROR;

  const looksPortuguese =
    /[áàâãéêíóôõúç]/i.test(message) ||
    /^(?:não|nao|informe|selecione|cliente|técnico|tecnico|fornecedor|conta|registro|esse|essa|um|uma|os)\b/i.test(message);
  return looksPortuguese ? message : GENERIC_ERROR;
}

async function bestEffort(label: string, operation: unknown) {
  try {
    await operation;
  } catch (error) {
    // Depois que a ação executou, auditoria/resposta não pode transformar
    // sucesso em falha nem induzir o usuário a repetir a mutação.
    console.error(`[ai-agent-action] ${label}`, error);
  }
}

/**
 * Executa uma ação já confirmada e registra o desfecho.
 *
 * A duração é calculada uma única vez e usada com o mesmo valor na auditoria
 * e na resposta (`duration_ms`). Antes, a resposta usava a forma abreviada
 * `duration_ms`, variável inexistente: a OS era criada e auditada, mas o
 * usuário recebia erro em inglês como se nada tivesse acontecido.
 */
export async function executeConfirmedCopilotAction(params: CopilotActionExecutionParams) {
  const startTime = Date.now();

  try {
    const result = await params.execute();
    const durationMs = Date.now() - startTime;
    const now = new Date().toISOString();

    await bestEffort(
      "marcar ação executada",
      params.admin
        .from("ai_agent_pending_actions")
        .update({ status: "executed", executed_at: now, updated_at: now })
        .eq("id", params.actionId),
    );
    await bestEffort(
      "gravar auditoria de sucesso",
      params.admin.from("ai_agent_audit").insert({
        organization_id: params.orgId,
        user_id: params.userId,
        action: params.actionName,
        model: "agent-action",
        status: "success",
        details: {
          pending_action_id: params.actionId,
          idempotency_key: params.idempotencyKey,
          risk_level: params.risk,
          duration_ms: durationMs,
          origem: "copiloto",
          result_summary:
            typeof result === "object" && result !== null
              ? { id: (result as Record<string, unknown>).id ?? null, entidade: (result as Record<string, unknown>).entidade ?? null }
              : null,
        },
      }),
    );

    return {
      status: 200,
      body: {
        ok: true,
        status: "executed",
        action_id: params.actionId,
        result,
        duration_ms: durationMs,
      },
    };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    const errorMessage = copilotActionErrorMessage(error);
    console.error("[ai-agent-action] execução falhou", error);

    await bestEffort(
      "marcar ação como falha",
      params.admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: errorMessage, updated_at: new Date().toISOString() })
        .eq("id", params.actionId),
    );
    await bestEffort(
      "gravar auditoria de erro",
      params.admin.from("ai_agent_audit").insert({
        organization_id: params.orgId,
        user_id: params.userId,
        action: params.actionName,
        model: "agent-action",
        status: "error",
        details: {
          pending_action_id: params.actionId,
          idempotency_key: params.idempotencyKey,
          risk_level: params.risk,
          duration_ms: durationMs,
          origem: "copiloto",
          error: errorMessage,
        },
      }),
    );

    return {
      status: 500,
      body: { error: errorMessage, status: "failed", action_id: params.actionId },
    };
  }
}
