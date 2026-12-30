import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { copilotHabilitado, podeHabilitarCopilot } from "../_shared/copilot-gate.ts";
import { NEMOTRON_MODEL, resolveCopilotModel } from "../_shared/copilot-core.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function cryptoKey() {
  const secret = Deno.env.get("AI_AGENT_ENCRYPTION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw new Error("Chave de criptografia do agente não configurada");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encrypt(value: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cryptoKey(), new TextEncoder().encode(value));
  const bytes = new Uint8Array(encrypted);
  const output = new Uint8Array(iv.length + bytes.length);
  output.set(iv); output.set(bytes, iv.length);
  return btoa(String.fromCharCode(...output));
}

async function getOrg(admin: any, userId: string) {
  const { data: profile, error: profileError } = await admin.from("profiles").select("organization_id").eq("id", userId).maybeSingle();
  if (profileError || !profile?.organization_id) throw new Error("Usuário não vinculado a uma empresa");
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  if (!role) throw new Error("Somente administradores podem configurar o agente");
  return profile.organization_id as string;
}

async function testKey(apiKey: string, model: string) {
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": "https://livreos.net", "X-Title": "LivreOS Copiloto" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "Responda apenas: OK" }], max_tokens: 8 }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "O OpenRouter recusou a conexão");
  return payload;
}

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
    const organizationId = await getOrg(admin, user.id);
    const body = await req.json();
    const action = body?.action || "get";

    if (action === "get") {
      const { data, error } = await admin
        .from("ai_agent_settings")
        .select("provider,key_hint,model,enabled,last_tested_at,last_error,updated_at,encrypted_api_key")
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (error) throw error;
      const configured = Boolean(data?.encrypted_api_key);
      const resolved = resolveCopilotModel(data?.model);
      return json({
        settings: {
          provider: data?.provider || "openrouter",
          key_hint: configured ? data?.key_hint : null,
          // Sempre Nemotron; modelo anterior diferente migra com aviso.
          model: resolved.model,
          model_anterior: resolved.migrated ? resolved.configured : null,
          aviso_modelo: resolved.warning,
          enabled: copilotHabilitado(data),
          configured,
          last_tested_at: data?.last_tested_at || null,
          last_error: data?.last_error || null,
          updated_at: data?.updated_at || null,
        },
      });
    }
    if (action === "remove") {
      const { error } = await admin.from("ai_agent_settings").delete().eq("organization_id", organizationId);
      if (error) throw error;
      return json({ ok: true, enabled: false, configured: false });
    }
    if (action === "set_enabled") {
      const desired = Boolean(body?.enabled);
      const { data: existing, error: existingError } = await admin
        .from("ai_agent_settings")
        .select("id,encrypted_api_key")
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (existingError) throw existingError;
      if (desired && !podeHabilitarCopilot(existing)) {
        return json({ error: "Configure e salve a chave da API antes de habilitar o Copiloto." }, 400);
      }
      if (!existing) return json({ ok: true, enabled: false });
      const { error } = await admin
        .from("ai_agent_settings")
        .update({ enabled: desired, updated_at: new Date().toISOString() })
        .eq("organization_id", organizationId);
      if (error) throw error;
      return json({ ok: true, enabled: desired });
    }
    if (action === "save" || action === "test") {
      const apiKey = String(body?.api_key || "").trim();
      // Modelo é sempre o Nemotron, independente do que o cliente enviar.
      const requested = String(body?.model || "").trim().slice(0, 200);
      const model = NEMOTRON_MODEL;
      const avisoModelo = requested && requested !== NEMOTRON_MODEL
        ? `O modelo do Copiloto é sempre o Nemotron (${NEMOTRON_MODEL}); "${requested}" não foi salvo.`
        : null;
      if (apiKey.length < 20) return json({ error: "Informe uma chave OpenRouter válida." }, 400);
      const result = await testKey(apiKey, model);
      const encrypted = await encrypt(apiKey);
      const hint = `${apiKey.slice(0, 10)}…${apiKey.slice(-4)}`;
      // A chave é validada e salva, mas o Copiloto continua desabilitado até o
      // administrador ativar explicitamente (só permitido com a chave configurada).
      const { data: existing } = await admin
        .from("ai_agent_settings")
        .select("enabled")
        .eq("organization_id", organizationId)
        .maybeSingle();
      const enabled = Boolean(existing?.enabled);
      const { error } = await admin.from("ai_agent_settings").upsert({
        organization_id: organizationId,
        provider: "openrouter",
        encrypted_api_key: encrypted,
        key_hint: hint,
        model,
        enabled,
        last_tested_at: new Date().toISOString(),
        last_error: null,
      }, { onConflict: "organization_id" });
      if (error) throw error;
      return json({ ok: true, tested: true, model, aviso_modelo: avisoModelo, enabled, configured: true, key_hint: hint, response_id: result?.id || null });
    }
    return json({ error: "Ação desconhecida" }, 400);
  } catch (error) {
    console.error("[ai-agent-config]", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível configurar o agente" }, 500);
  }
});
