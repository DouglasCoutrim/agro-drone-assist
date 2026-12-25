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

function periodFromMessage(message: string) {
  const today = new Date();
  const end = today.toISOString().slice(0, 10);
  const start = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
  const dates = [...message.matchAll(/(\d{4}-\d{2}-\d{2})/g)].map((match) => match[1]);
  return { data_inicio: dates[0] || start, data_fim: dates[1] || dates[0] || end };
}

function requestIntents(message: string) {
  const text = message.toLocaleLowerCase("pt-BR");
  return {
    users: /(usuári|usuários|utilizadores|equipe|funcionários|funcionarios|membros|pessoas).*(ativo|ativos|cadastrad|sistema|empresa)|ativo.*usuári|usuári.*ativo/.test(text),
    accounts: /(conta|contas|receber|recebimento|inadimpl|em aberto|em atraso|vencid)/.test(text),
    report: /(relatório|relatorio|resumo|analis|indicador|vendas|ordens? de serviço|\bos\b|comiss|financeir|faturamento|receita)/.test(text),
  };
}

async function companyReport(admin: any, orgId: string, period: { data_inicio: string; data_fim: string }, includeAccounts: boolean) {
  const [os, vendas, financeiro, perfis] = await Promise.all([
    admin.from("ordens_servico").select("id,numero,status,valor_total,commission_total,created_at,tecnico_id").eq("organization_id", orgId).gte("created_at", `${period.data_inicio}T00:00:00`).lte("created_at", `${period.data_fim}T23:59:59`).limit(5000),
    admin.from("vendas").select("id,numero,valor_total,data_venda,status_pagamento").eq("organization_id", orgId).gte("data_venda", period.data_inicio).lte("data_venda", period.data_fim).limit(5000),
    admin.from("financeiro").select("id,tipo,valor,data_transacao,descricao").eq("organization_id", orgId).gte("data_transacao", period.data_inicio).lte("data_transacao", period.data_fim).limit(5000),
    admin.from("profiles").select("id,nome,email").eq("organization_id", orgId).limit(5000),
  ]);
  for (const result of [os, vendas, financeiro, perfis]) if (result.error) throw result.error;

  const osRows = os.data || [], vendaRows = vendas.data || [], financeiroRows = financeiro.data || [], profileRows = perfis.data || [];
  const names = new Map(profileRows.map((p: any) => [p.id, p.nome || "Sem técnico"]));
  const porTecnico = new Map<string, number>();
  for (const row of osRows) {
    const key = names.get(row.tecnico_id) || "Sem técnico";
    porTecnico.set(key, (porTecnico.get(key) || 0) + Number(row.commission_total || 0));
  }

  const result: any = {
    periodo: period,
    indicadores: {
      ordens_servico: osRows.length,
      valor_os: osRows.reduce((n: number, r: any) => n + Number(r.valor_total || 0), 0),
      vendas: vendaRows.length,
      valor_vendas: vendaRows.reduce((n: number, r: any) => n + Number(r.valor_total || 0), 0),
      comissoes: osRows.reduce((n: number, r: any) => n + Number(r.commission_total || 0), 0),
      receitas_financeiras: financeiroRows.filter((r: any) => r.tipo === "receita").reduce((n: number, r: any) => n + Number(r.valor || 0), 0),
    },
    comissoes_por_tecnico: [...porTecnico.entries()].map(([tecnico, valor]) => ({ tecnico, valor })),
    observacoes: "Valores calculados diretamente dos registros da empresa no período solicitado.",
  };

  if (includeAccounts) {
    const { data: contas, error } = await admin.from("contas_receber").select("id,descricao,valor,valor_recebido,saldo,vencimento,status,cliente_id").eq("organization_id", orgId).eq("status", "aberto").order("vencimento", { ascending: true }).limit(5000);
    if (error) throw error;
    const openAccounts = (contas || []).filter((row: any) => Number(row.saldo ?? Number(row.valor || 0) - Number(row.valor_recebido || 0)) > 0.004);
    result.contas_abertas = {
      quantidade: openAccounts.length,
      saldo_total: openAccounts.reduce((n: number, r: any) => n + Number(r.saldo ?? Number(r.valor || 0) - Number(r.valor_recebido || 0)), 0),
      contas: openAccounts.map((r: any) => ({ descricao: r.descricao || "Conta sem descrição", valor: Number(r.valor || 0), valor_recebido: Number(r.valor_recebido || 0), saldo: Number(r.saldo ?? Number(r.valor || 0) - Number(r.valor_recebido || 0)), vencimento: r.vencimento })),
    };
  }
  return result;
}

async function activeUsers(admin: any, orgId: string) {
  const { data: profiles, error: profilesError } = await admin.from("profiles").select("id,nome,email,telefone,created_at").eq("organization_id", orgId).order("nome", { ascending: true }).limit(5000);
  if (profilesError) throw profilesError;
  const ids = (profiles || []).map((profile: any) => profile.id);
  const { data: roles, error: rolesError } = ids.length ? await admin.from("user_roles").select("user_id,role").in("user_id", ids) : { data: [], error: null };
  if (rolesError) throw rolesError;
  const rolesByUser = new Map<string, string[]>();
  for (const role of roles || []) rolesByUser.set(role.user_id, [...(rolesByUser.get(role.user_id) || []), role.role]);
  return {
    quantidade: (profiles || []).length,
    usuarios: (profiles || []).map((profile: any) => ({ nome: profile.nome, email: profile.email, telefone: profile.telefone, perfis: rolesByUser.get(profile.id) || [] })),
  };
}

async function askModel(apiKey: string, model: string, message: string, data: any) {
  const context = data ? `\n\nDADOS REAIS CONSULTADOS DO BANCO DA EMPRESA (não invente nem altere):\n${JSON.stringify(data)}` : "";
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", "HTTP-Referer": "https://livreos.net", "X-Title": "LivreOS Copiloto" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: "Você é o LivreOS Copiloto, um assistente de ERP em português brasileiro. Responda de forma objetiva, útil e clara. Quando houver DADOS REAIS, use somente esses números; nunca invente dados. Não peça datas se o usuário não pediu um período: use o período informado nos dados. Se o pedido envolver algo ainda não disponível, explique honestamente o limite e sugira o que o sistema já consegue fazer. Formate valores em reais quando apropriado. Não execute exclusões, cobranças, emissão fiscal ou alterações críticas." },
        { role: "user", content: `${message}${context}` },
      ],
      temperature: 0.1,
      max_tokens: 1800,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error?.message || "Falha ao consultar o modelo");
  return payload?.choices?.[0]?.message?.content || "Não consegui concluir a análise.";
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
    const intents = requestIntents(message);
    const period = periodFromMessage(message);
    let reportData: any = null;
    if (intents.report || intents.accounts) reportData = await companyReport(admin, profile.organization_id, period, intents.accounts);
    if (intents.users) {
      const usersData = await activeUsers(admin, profile.organization_id);
      reportData = { ...(reportData || {}), usuarios_ativos: usersData };
    }

    const answer = await askModel(apiKey, settings.model, message, reportData);
    const action = intents.users ? "listar_usuarios" : intents.accounts ? "consultar_contas_abertas" : reportData ? "gerar_relatorio_empresa" : "conversa";
    await admin.from("ai_agent_audit").insert({ organization_id: profile.organization_id, user_id: user.id, action, model: settings.model, status: "success", details: { has_data: Boolean(reportData), intents } });
    return json({ answer, report: reportData, model: settings.model });
  } catch (error) {
    console.error("livreos-agent", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível executar o agente" }, 500);
  }
});
