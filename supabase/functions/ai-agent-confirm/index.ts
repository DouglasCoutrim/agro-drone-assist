import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { copilotHabilitado } from "../_shared/copilot-gate.ts";
import { getAction, hashPayload, getUserOrg } from "../_shared/actions.ts";
import { loadCopilotAccessContext, decideCopilotAccess } from "../_shared/copilot-access.ts";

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

    const body = await req.json();
    const { action_id, typed_confirmation } = body;

    if (!action_id) {
      return json({ error: "action_id é obrigatório" }, 400);
    }

    // Buscar a ação pendente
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

    // Verificar expiração
    if (new Date(pending.expires_at) < new Date()) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: "Ação expirada. Não pode ser confirmada." }, 410);
    }

    // Confirmar duas vezes (duplo toque/retry) é idempotente: já confirmada
    // ou executada responde sucesso sem executar de novo.
    if (pending.status === "confirmed" || pending.status === "executing" || pending.status === "executed") {
      return json({
        ok: true,
        status: pending.status,
        action_id,
        action_name: pending.action_name,
        ja_confirmada: true,
        message: "Ação já confirmada.",
      });
    }
    if (pending.status !== "awaiting_confirmation") {
      return json({ error: "Esta ação não está mais aguardando confirmação." }, 409);
    }

    // Validar que a ação existe no catálogo
    const actionDef = getAction(pending.action_name);
    if (!actionDef) {
      return json({ error: "Não reconheci esta ação." }, 400);
    }

    // Para ações críticas, exigir confirmação digitada "CONFIRMAR"
    if (actionDef.requiresTypedConfirmation && typed_confirmation !== "CONFIRMAR") {
      return json({ error: "Esta ação crítica requer digitar CONFIRMAR para confirmar" }, 400);
    }

    // Revalidar permissão igual à da tela (papel, tela bloqueada, empresa, plano)
    const accessCtx = await loadCopilotAccessContext(admin, user.id, orgId);
    const accessDecision = decideCopilotAccess(accessCtx, actionDef.access);
    if (!accessDecision.allowed) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: accessDecision.message, updated_at: new Date().toISOString() })
        .eq("id", action_id);
      await admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action: pending.action_name,
        model: "agent-confirm",
        status: "blocked",
        details: { pending_action_id: action_id, motivo: accessDecision.reason, origem: "copiloto" },
      });
      return json({ error: accessDecision.message }, 403);
    }

    // Verificar hash do payload (não foi alterado entre a prévia e a confirmação)
    const currentHash = await hashPayload(pending.payload);
    if (currentHash !== pending.payload_hash) {
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "failed", error_message: "Payload foi alterado após a prévia", updated_at: new Date().toISOString() })
        .eq("id", action_id);
      return json({ error: "Payload foi alterado após a prévia. A ação foi rejeitada por segurança." }, 400);
    }

    // Confirmar a ação (atômico: só sai de awaiting_confirmation uma única vez)
    const { data: confirmedRow } = await admin
      .from("ai_agent_pending_actions")
      .update({
        status: "confirmed",
        confirmed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", action_id)
      .eq("status", "awaiting_confirmation")
      .select("id")
      .maybeSingle();

    if (!confirmedRow) {
      return json({ error: "Ação não pôde ser confirmada (já confirmada ou finalizada)" }, 409);
    }

    // Auditoria
    await admin.from("ai_agent_audit").insert({
      organization_id: orgId,
      user_id: user.id,
      action: pending.action_name,
      model: "agent-confirm",
      status: "success",
      details: {
        pending_action_id: action_id,
        idempotency_key: pending.idempotency_key,
        risk_level: actionDef.risk,
        requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
        origem: "copiloto",
      },
    });

    return json({
      ok: true,
      status: "confirmed",
      action_id,
      action_name: pending.action_name,
      risk_level: actionDef.risk,
      requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
      message: "Ação confirmada. Aguardando execução.",
    });
  } catch (error: any) {
    console.error("[ai-agent-confirm]", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível confirmar a ação" }, 500);
  }
});