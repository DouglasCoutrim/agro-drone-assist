import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { copilotHabilitado } from "../_shared/copilot-gate.ts";
import { verificarAcessoUsuario } from "../_shared/user-access.ts";
import {
  getAction,
  validateArgs,
  hashPayload,
  getUserOrg,
  checkPermission,
  checkPlanLimit,
} from "../_shared/actions.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);

    const url = Deno.env.get("SUPABASE_URL")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;

    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida" }, 401);

    const admin = createClient(url, service);
    const orgId = await getUserOrg(admin, user.id);

    const { data: agentSettings } = await admin
      .from("ai_agent_settings")
      .select("enabled,encrypted_api_key")
      .eq("organization_id", orgId)
      .maybeSingle();
    if (!copilotHabilitado(agentSettings)) {
      return json({ error: "O LivreOS Copiloto não está habilitado nesta empresa." }, 403);
    }

    // Executar ação do Copiloto é escrita operacional: empresa bloqueada,
    // cancelada ou com trial vencido não executa, mesmo com ação confirmada.
    const acesso = await verificarAcessoUsuario(admin, user.id, orgId, {
      allowedRoles: ["admin", "tecnico", "consulta"],
    });
    if (!acesso.allowed) return json({ error: acesso.message }, 403);

    const body = await req.json();
    const { action_id, action_name } = body;

    if (!action_id || !action_name) {
      return json({ error: "action_id e action_name são obrigatórios" }, 400);
    }

    // A ação pendente precisa pertencer à organização e ao usuário da sessão.
    const { data: pending, error: pendingError } = await admin
      .from("ai_agent_pending_actions")
      .select("*")
      .eq("id", action_id)
      .eq("organization_id", orgId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (pendingError || !pending) {
      return json({ error: "Ação pendente não encontrada" }, 404);
    }

    if (new Date(pending.expires_at) < new Date()) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: "Ação expirada. Não pode ser executada." }, 410);
    }

    if (pending.status === "executed") {
      return json({ error: "Ação já foi executada anteriormente" }, 409);
    }
    if (pending.status === "cancelled") return json({ error: "Ação foi cancelada" }, 409);
    if (pending.status === "failed") return json({ error: "Ação falhou anteriormente" }, 409);
    if (pending.status === "expired") return json({ error: "Ação expirada" }, 410);
    if (pending.status !== "confirmed") {
      return json({ error: "Ação não está confirmada para execução" }, 409);
    }

    // Idempotência: nunca executa duas vezes a mesma chave.
    const { data: existingExecuted } = await admin
      .from("ai_agent_pending_actions")
      .select("id")
      .eq("organization_id", orgId)
      .eq("idempotency_key", pending.idempotency_key)
      .eq("status", "executed")
      .maybeSingle();
    if (existingExecuted && existingExecuted.id !== action_id) {
      return json({ error: "Esta ação já foi executada (idempotência)", id: existingExecuted.id }, 409);
    }

    const actionDef = getAction(action_name);
    if (!actionDef) return json({ error: `Ação desconhecida: ${action_name}` }, 400);
    if (pending.action_name !== action_name) {
      return json({ error: "Nome da ação não confere com a ação pendente" }, 400);
    }

    const hasPerm = await checkPermission(admin, user.id, actionDef.permission);
    if (!hasPerm) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: "Permissão insuficiente", updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: `Permissão necessária: ${actionDef.permission}` }, 403);
    }

    const planOk = await checkPlanLimit(admin, orgId);
    if (!planOk.ok) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: planOk.message, updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: planOk.message }, 403);
    }

    const validation = validateArgs(actionDef.schema, pending.payload);
    if (!validation.ok) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: validation.error, updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: validation.error }, 400);
    }

    // Hash de integridade: o payload não pode ter mudado depois da prévia.
    const currentHash = await hashPayload(pending.payload);
    if (currentHash !== pending.payload_hash) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: "Payload foi alterado após a confirmação", updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: "Payload foi alterado após a confirmação. A ação foi rejeitada por segurança." }, 400);
    }

    // Claim atômico: só sai de "confirmed" uma única vez, mesmo com requisições concorrentes.
    const { data: claimed } = await admin
      .from("ai_agent_pending_actions")
      .update({ status: "executing", updated_at: new Date().toISOString() })
      .eq("id", action_id)
      .eq("status", "confirmed")
      .select("id")
      .maybeSingle();

    if (!claimed) {
      return json({ error: "Ação já está em execução ou foi finalizada" }, 409);
    }

    const ctx = { admin, caller, orgId, userId: user.id };
    const startTime = Date.now();

    try {
      const result = await actionDef.execute(validation.data, ctx);
      const durationMs = Date.now() - startTime;

      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "executed", executed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", action_id);

      await admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action: action_name,
        model: "agent-action",
        status: "success",
        details: {
          pending_action_id: action_id,
          idempotency_key: pending.idempotency_key,
          risk_level: actionDef.risk,
          duration_ms: durationMs,
          result_summary: typeof result === "object" && result !== null
            ? { id: (result as any).id ?? null, entidade: (result as any).entidade ?? null }
            : null,
        },
      });

      return json({ ok: true, status: "executed", action_id, result, duration_ms });
    } catch (execError: any) {
      const durationMs = Date.now() - startTime;
      const errorMessage = execError instanceof Error ? execError.message : String(execError);

      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: errorMessage, updated_at: new Date().toISOString() })
        .eq("id", action_id);

      await admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action: action_name,
        model: "agent-action",
        status: "error",
        details: {
          pending_action_id: action_id,
          idempotency_key: pending.idempotency_key,
          risk_level: actionDef.risk,
          duration_ms: durationMs,
          error: errorMessage,
        },
      });

      return json({ error: errorMessage, status: "failed", action_id }, 500);
    }
  } catch (error: any) {
    console.error("[ai-agent-action]", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível executar a ação" }, 500);
  }
});
