import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
async function keyFromSecret() {
  const secret = Deno.env.get("AI_AGENT_ENCRYPTION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret) throw new Error("Chave de criptografia do agente não configurada");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["decrypt"]);
}
async function decrypt(value: string) {
  const raw = Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await keyFromSecret(), raw.slice(12));
  return new TextDecoder().decode(plain);
}
async function identity(admin: any, userId: string) {
  const { data: profile, error } = await admin.from("profiles").select("organization_id,nome").eq("id", userId).maybeSingle();
  if (error || !profile?.organization_id) throw new Error("Usuário não vinculado a uma empresa");
  return profile;
}
async function report(admin: any, orgId: string, args: any) {
  const start = String(args?.data_inicio || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().slice(0, 10));
  const end = String(args?.data_fim || new Date().toISOString().slice(0, 10));
  const [os, vendas, financeiro, perfis] = await Promise.all([
    admin.from("ordens_servico").select("id,numero,status,valor_total,commission_total,created_at,tecnico_id").eq("organization_id", orgId).gte("created_at", `${start}T00:00:00`).lte("created_at", `${end}T23:59:59`).limit(5000),
    admin.from("vendas").select("id,numero,valor_total,data_venda,status_pagamento").eq("organization_id", orgId).gte("data_venda", start).lte("data_venda", end).limit(5000),
    admin.from("financeiro").select("id,tipo,valor,data_transacao,descricao").eq("organization_id", orgId).gte("data_transacao", start).lte("data_transacao", end).limit(5000),
    admin.from("profiles").select("id,nome").eq("organization_id", orgId),
  ]);
  for (const result of [os, vendas, financeiro, perfis]) if (result.error) throw result.error;
  const osRows = os.data || [], vendaRows = vendas.data || [], financeiroRows = financeiro.data || [], profileRows = perfis.data || [];
  const names = new Map(profileRows.map((p: any) => [p.id, p.nome || "Sem técnico"]));
  const porTecnico = new Map<string, number>();
  for (const row of osRows) { const key = names.get(row.tecnico_id) || "Sem técnico"; porTecnico.set(key, (porTecnico.get(key) || 0) + Number(row.commission_total || 0)); }
  const totalOs = osRows.reduce((n: number, r: any) => n + Number(r.valor_total || 0), 0);
  const totalComissao = osRows.reduce((n: number, r: any) => n + Number(r.commission_total || 0), 0);
  const totalVendas = vendaRows.reduce((n: number, r: any) => n + Number(r.valor_total || 0), 0);
  const receitasFinanceiras = financeiroRows.filter((r: any) => r.tipo === "receita").reduce((n: number, r: any) => n + Number(r.valor || 0), 0);
  return { periodo: { data_inicio: start, data_fim: end }, indicadores: { ordens_servico: osRows.length, valor_os: totalOs, vendas: vendaRows.length, valor_vendas: totalVendas, comissoes: totalComissao, receitas_financeiras: receitasFinanceiras }, comissoes_por_tecnico: [...porTecnico.entries()].map(([tecnico, valor]) => ({ tecnico, valor })), observacoes: "Valores calculados a partir dos registros da empresa no período solicitado. Receitas financeiras correspondem aos lançamentos do módulo Financeiro no período." };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "Não autorizado" }, 401);
    const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida" }, 401);
    const admin = createClient(url, service), profile = await identity(admin, user.id);
    const { data: settings } = await admin.from("ai_agent_settings").select("encrypted_api_key,model,enabled").eq("organization_id", profile.organization_id).maybeSingle();
    if (!settings?.enabled || !settings.encrypted_api_key) return json({ error: "O administrador ainda não configurou a chave do agente desta empresa." }, 400);
    const body = await req.json(), message = String(body?.message || "").trim();
    if (!message || message.length > 4000) return json({ error: "Envie uma solicitação entre 1 e 4.000 caracteres." }, 400);
    const apiKey = await decrypt(settings.encrypted_api_key);
    const tools = [{ type: "function", function: { name: "gerar_relatorio_empresa", description: "Gera resumo de OS, vendas, contas em aberto e comissões por período. Use quando o usuário pedir relatório, análise ou comissão.", parameters: { type: "object", properties: { data_inicio: { type: "string", description: "Data inicial YYYY-MM-DD" }, data_fim: { type: "string", description: "Data final YYYY-MM-DD" } }, additionalProperties: false } } }];
    const messages: any[] = [{ role: "system", content: "Você é o LivreOS Copiloto. Responda em português brasileiro. Nunca invente números. Quando precisar de dados financeiros, OS, vendas ou comissões, use a ferramenta gerar_relatorio_empresa. Explique o período e diferencie dados calculados de sugestões. Não emita notas, não exclua dados e não faça cobranças nesta versão." }, { role: "user", content: message }];
    let response = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": "https://livreos.net", "X-Title": "LivreOS Copiloto" }, body: JSON.stringify({ model: settings.model, messages, tools, tool_choice: "auto", temperature: 0.2, max_tokens: 1200 }) });
    let payload = await response.json();
    if (!response.ok) throw new Error(payload?.error?.message || "Falha ao consultar o modelo");
    const choice = payload?.choices?.[0]?.message;
    let reportData: any = null;
    if (choice?.tool_calls?.length) {
      messages.push(choice);
      for (const call of choice.tool_calls) {
        if (call.function?.name !== "gerar_relatorio_empresa") continue;
        reportData = await report(admin, profile.organization_id, JSON.parse(call.function.arguments || "{}"));
        messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(reportData) });
      }
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", { method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": "https://livreos.net", "X-Title": "LivreOS Copiloto" }, body: JSON.stringify({ model: settings.model, messages, temperature: 0.2, max_tokens: 1600 }) });
      payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message || "Falha ao resumir o relatório");
    }
    const answer = payload?.choices?.[0]?.message?.content || "Não consegui concluir a análise.";
    await admin.from("ai_agent_audit").insert({ organization_id: profile.organization_id, user_id: user.id, action: reportData ? "gerar_relatorio_empresa" : "conversa", model: settings.model, status: "success", input_tokens: payload?.usage?.prompt_tokens || null, output_tokens: payload?.usage?.completion_tokens || null, details: { has_report: Boolean(reportData) } });
    return json({ answer, report: reportData, model: settings.model });
  } catch (error) {
    console.error("livreos-agent", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível executar o agente" }, 500);
  }
});
