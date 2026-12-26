import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "../_shared/cors.ts";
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
  const systemPrompt = `Você é o LivreOS Copiloto, um assistente operacional para uma empresa de assistência técnica de drones e equipamentos agrícolas.

Sua tarefa é classificar a intenção do usuário e extrair parâmetros estruturados.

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

    if (!hasContinuation && (!settings?.enabled || !settings.encrypted_api_key)) {
      return json({ error: "O administrador ainda não configurou a chave do agente desta empresa." }, 400);
    }

    if (!hasContinuation && (!message || typeof message !== "string" || message.length > 4000)) {
      return json({ error: "Envie uma solicitação entre 1 e 4.000 caracteres." }, 400);
    }

    const startTime = Date.now();
    let chosenAction: string | null = null;
    let rawArgs: any = {};
    let llmResponse: string | null = null;
    let model = settings?.model || "openrouter/free";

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
