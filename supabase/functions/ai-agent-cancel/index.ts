import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { getUserOrg } from "../_shared/actions.ts";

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

    const body = await req.json();
    const { action_id, motivo } = body;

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

    // Não pode cancelar ação já executada ou cancelada
    if (pending.status === "executed") {
      return json({ error: "Não é possível cancelar uma ação já executada" }, 409);
    }
    if (pending.status === "cancelled") {
      return json({ error: "Ação já foi cancelada" }, 409);
    }
    if (pending.status === "expired") {
      return json({ error: "Ação já expirou" }, 409);
    }
    if (pending.status === "failed") {
      return json({ error: "Ação já falhou" }, 409);
    }
    if (pending.status === "executing") {
      return json({ error: "Ação está em execução e não pode ser cancelada" }, 409);
    }

    // Cancelar a ação
    await admin
      .from("ai_agent_pending_actions")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", action_id);

    // Auditoria
    await admin.from("ai_agent_audit").insert({
      organization_id: orgId,
      user_id: user.id,
      action: pending.action_name,
      model: "agent-cancel",
      status: "success",
      details: {
        pending_action_id: action_id,
        idempotency_key: pending.idempotency_key,
        risk_level: pending.risk_level,
        motivo: motivo || null,
      },
    });

    return json({
      ok: true,
      status: "cancelled",
      action_id,
      action_name: pending.action_name,
      message: "Ação cancelada com sucesso.",
    });
  } catch (error: any) {
    console.error("[ai-agent-cancel]", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível cancelar a ação" }, 500);
  }
});