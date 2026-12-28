import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
import { copilotHabilitado } from "../_shared/copilot-gate.ts";
import {
  getAction,
  listActions,
  validateArgs,
  hashPayload,
  getUserOrg,
  checkPermission,
  checkPlanLimit,
} from "../_shared/actions.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface Classification {
  action: string | null;
  args: any;
  confidence: number;
  response: string | null;
}

/**
 * Classifica a intenção do usuário usando OpenRouter.
 * Retorna a ação e os parâmetros extraídos (ou action=null para conversa/consulta livre).
 */
async function classifyIntent(
  apiKey: string,
  model: string,
  message: string,
  actionCatalog: string,
): Promise<Classification> {
  const hojeBr = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const systemPrompt = `Você é o LivreOS Copiloto, um assistente operacional para uma empresa de assistência técnica de drones e equipamentos agrícolas.

Sua tarefa é classificar a intenção do usuário e extrair parâmetros estruturados.

Hoje é ${hojeBr} (fuso America/Sao_Paulo).

AÇÕES DISPONÍVEIS (chave | campos):
${actionCatalog}

Se o usuário estiver apenas perguntando ou consultando dados, escolha a ação de consulta apropriada
(ex.: listar_clientes, consultar_ordens_servico, consultar_contas_receber, etc.).
Se o usuário quiser executar uma ação que altera dados, escolha a ação de mutação apropriada.
Se não houver ação adequada, use action: null e responda em "response".

Responda APENAS em JSON no formato:
{"action": "nome_da_acao_ou_null", "args": {parametro: valor}, "confidence": 0.0-1.0, "response": "texto para o usuário em português"}

Regras:
- Nunca invente valores. Se não souber um parâmetro, coloque null e liste o nome do campo em "response".
- Faça UMA pergunta por vez quando houver dados faltantes.
- Datas vão sempre em AAAA-MM-DD. Quando o usuário citar um período (ex.: "este mês", "em novembro", "até o final de dezembro"), preencha data_inicio e/ou data_fim nas ações que aceitam esses campos (ex.: calcular_comissoes, gerar_relatorio). Interprete o ano corrente quando só o mês for citado: "até o final de dezembro" = do primeiro dia do mês corrente até 31/12 do ano corrente; "em dezembro" = 01/12 a 31/12. Se o usuário não citar período algum, deixe as datas fora de args para o relatório usar o mês corrente.
- Para criar cliente: nome e telefone são obrigatórios.
- Para criar OS: cliente_id e descricao_problema são obrigatórios (o cliente precisa ser identificado pelo ID).
- Para registrar recebimento: os_id e valor são obrigatórios.
- Para criar venda: itens (JSON) é obrigatório.
- Para criar conta a receber: descricao e valor.
- Para criar conta a pagar: descricao, categoria, valor e data_vencimento.
- Para criar produto: codigo e descricao.
- Para criar serviço: descricao e preco.
- Para criar orçamento: cliente_id, descricao e valor.
- Para criar pedido de compra: titulo.
- Para excluir registro: tabela e registro_id.
- Use os nomes exatos de campo da lista acima.
- Responda SEMPRE em português do Brasil.
`;

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://livreos.net",
      "X-Title": "LivreOS Copiloto",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: message },
      ],
      temperature: 0.1,
      max_tokens: 1200,
    }),
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload?.error?.message || "Falha ao consultar o modelo");
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content || "{}";
  const cleaned = content.replace(/```json/gi, "").replace(/```/g, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    return {
      action: typeof parsed.action === "string" && parsed.action.trim() ? parsed.action.trim() : null,
      args: parsed.args && typeof parsed.args === "object" ? parsed.args : {},
      confidence: Number(parsed.confidence) || 0,
      response: typeof parsed.response === "string" ? parsed.response : null,
    };
  } catch {
    return { action: null, args: {}, confidence: 0, response: cleaned || null };
  }
}

function pickKnown(schema: Record<string, any>, args: any): Record<string, any> {
  const out: Record<string, any> = {};
  for (const key of Object.keys(schema)) {
    if (args && args[key] !== undefined && args[key] !== null && args[key] !== "") {
      out[key] = args[key];
    }
  }
  return out;
}

function missingRequired(schema: Record<string, any>, args: any): string[] {
  const missing: string[] = [];
  for (const [field, rules] of Object.entries(schema)) {
    const anyRule = rules as any;
    if (anyRule.required && (args[field] === undefined || args[field] === null || args[field] === "")) {
      missing.push(field);
    }
  }
  return missing;
}

function formatQueryAnswer(actionName: string, result: any): string {
  if (!result) return "Não encontrei dados para essa consulta.";
  if (actionName === "calcular_comissoes" && result.dados) {
    const d = result.dados;
    const dinheiro = (v: any) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v) || 0);
    const dataBr = (v: any) => {
      const iso = String(v || "").slice(0, 10);
      const [a, m, dia] = iso.split("-");
      return a && m && dia ? `${dia}/${m}/${a}` : "";
    };
    const inicio = dataBr(d.periodo_inicio);
    const fim = dataBr(d.periodo_fim);
    const periodo = inicio && fim ? `de ${inicio} a ${fim}` : "do período atual";
    const tecnicos = Array.isArray(d.tecnicos) ? d.tecnicos : [];
    if (tecnicos.length === 0) return `Não encontrei comissões ${periodo}.`;
    const linhas = tecnicos.map((t: any) => {
      const partes: string[] = [`• ${t.nome || "Técnico"}`];
      const qtdOs = Number(t.os_count) || 0;
      const qtdVendas = Number(t.vendas_count) || 0;
      const detalhes = [qtdOs ? `${qtdOs} OS` : "", qtdVendas ? `${qtdVendas} venda(s)` : ""].filter(Boolean).join(", ");
      partes.push(`concluído ${periodo}: ${dinheiro(t.comissao_liquida)}${detalhes ? ` (${detalhes})` : ""}`);
      if (Number(t.impostos_retidos) > 0) partes.push(`impostos retidos: ${dinheiro(t.impostos_retidos)}`);
      if (Number(t.comissao_pendente) > 0) partes.push(`em aberto (a receber): ${dinheiro(t.comissao_pendente)}`);
      return partes.join(" — ");
    });
    return [
      `Comissões ${periodo}:`,
      ...linhas,
      `Total concluído no período: ${dinheiro(d.total_liquido)} — Em aberto (a receber): ${dinheiro(d.total_pendente)}`,
    ].join("\n");
  }
  if (Array.isArray(result.registros)) {
    const total = result.total ?? result.registros.length;
    if (total === 0) return "Não encontrei registros para essa consulta.";
    const linhas = result.registros.slice(0, 20).map((r: any) => {
      const partes = [r.nome || r.descricao || r.numero || r.cliente_nome || r.id];
      if (r.telefone) partes.push(`Tel: ${r.telefone}`);
      if (r.email) partes.push(r.email);
      if (r.valor_total != null) partes.push(`Total: ${r.valor_total}`);
      if (r.valor != null) partes.push(`Valor: ${r.valor}`);
      if (r.status) partes.push(`Status: ${r.status}`);
      if (r.quantidade != null) partes.push(`Qtd: ${r.quantidade}`);
      return "• " + partes.filter(Boolean).join(" — ");
    });
    const extra = result.registros.length > 20 ? `\n... e mais ${result.registros.length - 20} itens.` : "";
    return `Encontrei ${total} registro(s) para "${actionName}":\n${linhas.join("\n")}${extra}`;
  }
  const texto = JSON.stringify(result);
  return texto.length > 4000 ? texto.slice(0, 4000) + "..." : texto;
}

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
      comissoes: osRows.reduce((n: number, r: any) => n + Number(row.commission_total || 0), 0),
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

    const url = Deno.env.get("SUPABASE_URL")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;

    const caller = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: "Sessão inválida" }, 401);

    const admin = createClient(url, service);
    const orgId = await getUserOrg(admin, user.id);
    const ctx = { admin, caller, orgId, userId: user.id };

    const body = await req.json();
    const { message, action_name, action_args, cancel_action } = body;

    // --- CANCELAR AÇÃO PENDENTE ---
    if (cancel_action) {
      const { data: pending } = await admin
        .from("ai_agent_pending_actions")
        .select("*")
        .eq("id", cancel_action)
        .eq("organization_id", orgId)
        .eq("user_id", user.id)
        .maybeSingle();
      if (!pending) return json({ error: "Ação não encontrada" }, 404);
      if (pending.status === "executed") return json({ error: "Não é possível cancelar ação já executada" }, 409);
      if (pending.status === "executing") return json({ error: "Ação está em execução e não pode ser cancelada" }, 409);
      if (pending.status === "cancelled") return json({ error: "Ação já foi cancelada" }, 409);
      await admin
        .from("ai_agent_pending_actions")
        .update({ status: "cancelled", cancelled_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq("id", cancel_action);
      await admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action: pending.action_name,
        model: "agent-cancel",
        status: "success",
        details: { pending_action_id: cancel_action, motivo: "Cancelado pelo usuário via chat" },
      });
      return json({ ok: true, status: "cancelled", action_id: cancel_action, message: "Ação cancelada." });
    }

    const settings = (await admin
      .from("ai_agent_settings")
      .select("encrypted_api_key, model, enabled")
      .eq("organization_id", orgId)
      .maybeSingle()).data;

    const hasContinuation = Boolean(action_name && action_args);

    // O Copiloto só funciona com chave configurada e habilitação explícita na empresa.
    if (!copilotHabilitado(settings)) {
      return json({
        error: "O LivreOS Copiloto não está habilitado nesta empresa. Configure a chave da API e ative o Copiloto em Empresa e fiscal.",
        type: "nao_habilitado",
      }, 403);
    }

    if (!hasContinuation && (!message || typeof message !== "string" || message.length > 4000)) {
      return json({ error: "Envie uma solicitação entre 1 e 4.000 caracteres." }, 400);
    }

    const startTime = Date.now();
    let chosenAction: string | null = null;
    let rawArgs: any = {};
    let llmResponse: string | null = null;
    const model = settings?.model || "openrouter/free";

    if (hasContinuation) {
      // Continuação após preenchimento de dados faltantes (não chama o modelo).
      chosenAction = action_name;
      rawArgs = action_args;
    } else {
      // Descriptografar chave da OpenRouter
      const secret = Deno.env.get("AI_AGENT_ENCRYPTION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!secret) throw new Error("Chave de criptografia do agente não configurada");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
      const cryptoKey = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["decrypt"]);
      const raw = Uint8Array.from(atob(settings!.encrypted_api_key), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, cryptoKey, raw.slice(12));
      const apiKey = new TextDecoder().decode(plain);

      const actionCatalog = listActions()
        .map((a) => `- ${a.name} | ${Object.keys(a.schema).join(", ") || "(sem campos)"}`)
        .join("\n");

      let classification: Classification;
      try {
        classification = await classifyIntent(apiKey, model, message, actionCatalog);
      } catch (llmError: any) {
        await admin.from("ai_agent_audit").insert({
          organization_id: orgId,
          user_id: user.id,
          action: "classificacao",
          model,
          status: "error",
          details: { error: llmError instanceof Error ? llmError.message : String(llmError) },
        });
        return json({ error: llmError instanceof Error ? llmError.message : "Falha ao consultar o modelo" }, 502);
      }

      chosenAction = classification.action;
      rawArgs = classification.args;
      llmResponse = classification.response;

      if (!chosenAction) {
        const answer = llmResponse || "Não entendi sua solicitação. Pode reformular?";
        await admin.from("ai_agent_audit").insert({
          organization_id: orgId,
          user_id: user.id,
          action: "conversa",
          model,
          status: "success",
          details: { message_length: message.length },
        });
        return json({ type: "conversa", answer, model });
      }
    }

    const actionDef = getAction(chosenAction);
    if (!actionDef) {
      return json({ error: `Ação não reconhecida: ${chosenAction}` }, 400);
    }

    // Permissão real no banco (nunca confia no frontend)
    const hasPerm = await checkPermission(admin, user.id, actionDef.permission);
    if (!hasPerm) {
      await admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action: chosenAction,
        model,
        status: "blocked",
        details: { motivo: "Sem permissão", permission: actionDef.permission },
      });
      return json({
        error: `Você não tem permissão para executar esta ação (${actionDef.permission}).`,
        type: "permissao_negada",
        permission: actionDef.permission,
      }, 403);
    }

    // Limite/bloqueio da organização
    const planOk = await checkPlanLimit(admin, orgId);
    if (!planOk.ok) {
      return json({ error: planOk.message, type: "plano_bloqueado" }, 403);
    }

    // Sanitiza argumentos: só aceita campos do schema
    const sanitized = pickKnown(actionDef.schema, rawArgs);

    const validation = validateArgs(actionDef.schema, sanitized);
    if (!validation.ok) {
      return json({ error: (validation as any).error, type: "validacao" }, 400);
    }
    const args = (validation as any).data;

    const missing = missingRequired(actionDef.schema, args);
    if (missing.length > 0) {
      return json({
        type: "dados_faltantes",
        action: chosenAction,
        missing,
        message: llmResponse || `Para continuar com "${chosenAction}", preciso preencher: ${missing.join(", ")}.`,
        args_parcialmente_preenchidos: args,
      });
    }

    // --- CONSULTA (sem confirmação): executa e responde ---
    if (!actionDef.requiresConfirmation) {
      try {
        const result = await actionDef.execute(args, ctx);
        const durationMs = Date.now() - startTime;
        const answer = formatQueryAnswer(chosenAction, result);
        await admin.from("ai_agent_audit").insert({
          organization_id: orgId,
          user_id: user.id,
          action: chosenAction,
          model,
          status: "success",
          details: { tipo: "consulta", duration_ms: durationMs },
        });
        return json({ type: "consulta", action: chosenAction, answer, data: result, model });
      } catch (queryError: any) {
        const msg = queryError instanceof Error ? queryError.message : String(queryError);
        await admin.from("ai_agent_audit").insert({
          organization_id: orgId,
          user_id: user.id,
          action: chosenAction,
          model,
          status: "error",
          details: { error: msg },
        });
        return json({ error: msg, type: "consulta_erro" }, 400);
      }
    }

    // --- MUTAÇÃO: gera preview e cria ação pendente ---
    let previewData: { summary: Record<string, any>; warnings: string[] };
    try {
      previewData = await actionDef.preview(args, ctx);
    } catch (previewError: any) {
      return json({
        error: previewError instanceof Error ? previewError.message : "Erro ao gerar prévia",
        type: "previa_erro",
      }, 400);
    }

    const idempotencyKey = crypto.randomUUID();
    const payloadHash = await hashPayload(args);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { data: pendingAction, error: insertError } = await admin
      .from("ai_agent_pending_actions")
      .insert({
        organization_id: orgId,
        user_id: user.id,
        action_name: chosenAction,
        payload: args,
        payload_hash: payloadHash,
        preview: previewData,
        risk_level: actionDef.risk,
        status: "awaiting_confirmation",
        idempotency_key: idempotencyKey,
        expires_at: expiresAt,
      })
      .select()
      .single();

    if (insertError) throw insertError;

    const preview = {
      type: "action_preview",
      action_id: pendingAction.id,
      action_name: chosenAction,
      risk_level: actionDef.risk,
      requires_confirmation: Boolean(actionDef.requiresConfirmation),
      requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
      expires_at: expiresAt,
      summary: previewData.summary || {},
      warnings: previewData.warnings || [],
      available_actions: ["confirm", "edit", "cancel"],
    };

    const durationMs = Date.now() - startTime;
    await admin.from("ai_agent_audit").insert({
      organization_id: orgId,
      user_id: user.id,
      action: chosenAction,
      model,
      status: "success",
      details: {
        pending_action_id: pendingAction.id,
        idempotency_key: idempotencyKey,
        risk_level: actionDef.risk,
        duration_ms: durationMs,
        preview: previewData,
      },
    });

    return json({
      ok: true,
      type: "acao_preparada",
      action_id: pendingAction.id,
      action_name: chosenAction,
      risk_level: actionDef.risk,
      requires_confirmation: Boolean(actionDef.requiresConfirmation),
      requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
      expires_at: expiresAt,
      preview,
      message: llmResponse || `Ação "${chosenAction}" preparada. Confirme para executar.`,
    });
  } catch (error: any) {
    console.error("[livreos-agent]", error);
    return json({ error: error instanceof Error ? error.message : "Não foi possível processar a solicitação" }, 500);
  }
});
