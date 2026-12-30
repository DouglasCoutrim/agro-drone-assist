import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { jsPDF } from "https://esm.sh/jspdf@4.2.1";
import { corsHeaders } from "../_shared/cors.ts";
import { copilotHabilitado } from "../_shared/copilot-gate.ts";
import {
  getAction,
  listActions,
  validateArgs,
  hashPayload,
  getUserOrg,
  deriveIdempotencyKey,
  pendingReuseDecision,
  DELETE_TABLE_KIND,
  type EntityFieldSpec,
} from "../_shared/actions.ts";
import {
  loadCopilotAccessContext,
  decideCopilotAccess,
} from "../_shared/copilot-access.ts";
import {
  resolveActionEntities,
  resolveSaleItems,
} from "../_shared/copilot-entities.ts";
import {
  resolveCopilotModel,
  parseClassification,
  needsClarification,
  sanitizeHistory,
  sanitizeScreenContext,
  buildActionCatalog,
  buildSystemPrompt,
  formatQueryAnswer,
  routeDeterministicConsult,
  routeFileRequest,
  auditDetails,
  errorMessage,
  type Classification,
  type HistoryMessage,
  type ScreenContext,
} from "../_shared/copilot-core.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

interface ClassifyOutcome {
  classification: Classification | null;
  /** Erro de contrato: responder pedindo reformulação, nunca texto cru. */
  contractError: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
}

/**
 * Classifica a intenção usando o Nemotron (sempre) no OpenRouter, com
 * histórico, contexto da empresa/usuário/tela e catálogo filtrado por
 * permissão. A saída é validada contra o contrato antes de qualquer uso.
 */
async function classifyIntent(
  apiKey: string,
  model: string,
  message: string,
  history: HistoryMessage[],
  systemPrompt: string,
  validActions: ReadonlySet<string>,
): Promise<ClassifyOutcome> {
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
        ...history,
        { role: "user", content: message },
      ],
      temperature: 0.1,
      max_tokens: 1200,
      response_format: { type: "json_object" },
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Falha ao consultar o modelo");
  }

  const usage = payload?.usage ?? {};
  const inputTokens = typeof usage.prompt_tokens === "number" ? usage.prompt_tokens : null;
  const outputTokens = typeof usage.completion_tokens === "number" ? usage.completion_tokens : null;
  const content = payload?.choices?.[0]?.message?.content || "";
  const parsed = parseClassification(content, validActions);
  if (!parsed.ok) {
    return { classification: null, contractError: parsed.error, inputTokens, outputTokens };
  }
  return { classification: parsed.classification, contractError: null, inputTokens, outputTokens };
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

/** Aceita número/booleano vindos como texto do modelo; a validação continua rígida depois. */
function coerceArgs(schema: Record<string, { type: string }>, args: Record<string, unknown>): Record<string, unknown> {
  const out = { ...args };
  for (const [field, rules] of Object.entries(schema)) {
    const value = out[field];
    if (typeof value !== "string") continue;
    if (rules.type === "number") {
      const n = Number(value.replace(/\./g, "").replace(",", ".").replace(/[^0-9.-]/g, ""));
      if (Number.isFinite(n) && value.trim()) out[field] = n;
    } else if (rules.type === "boolean") {
      if (["true", "sim", "1"].includes(value.trim().toLowerCase())) out[field] = true;
      else if (["false", "nao", "não", "0"].includes(value.trim().toLowerCase())) out[field] = false;
    }
  }
  return out;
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
    // Permissão igual à da tela: papel + telas bloqueadas + empresa + plano.
    const accessCtx = await loadCopilotAccessContext(admin, user.id, orgId);
    const ctx = { admin, caller, orgId, userId: user.id, roles: accessCtx.roles, reportPdfCtor: jsPDF };

    const body = await req.json();
    const { message, action_name, action_args, cancel_action, history: rawHistory, screen: rawScreen } = body;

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
    // Sempre Nemotron; modelo salvo diferente migra com aviso na resposta.
    const resolved = resolveCopilotModel(settings?.model);
    const model = resolved.model;
    const history = sanitizeHistory(rawHistory);
    const screen: ScreenContext | null = sanitizeScreenContext(rawScreen);
    let confidence: number | null = null;
    let inputTokens: number | null = null;
    let outputTokens: number | null = null;
    const meta = () => ({
      confidence,
      inputTokens,
      outputTokens,
      messageLength: typeof message === "string" ? message.length : null,
      historyLength: history.length,
      screenRoute: screen?.route ?? null,
      migratedModel: resolved.migrated,
    });
    const audit = (action: string, status: string, details: Record<string, unknown>) =>
      admin.from("ai_agent_audit").insert({
        organization_id: orgId,
        user_id: user.id,
        action,
        model,
        status,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        details: auditDetails(details, meta()),
      });

    const deterministic = !hasContinuation && typeof message === "string"
      ? routeDeterministicConsult(message)
      : null;
    if (hasContinuation) {
      // Continuação após preenchimento de dados faltantes (não chama o modelo).
      chosenAction = action_name;
      rawArgs = action_args;
    } else if (deterministic) {
      // Chip/consulta inequívoca: executa direto, sem gastar o modelo.
      // Permissão igual à tela continua validada abaixo.
      chosenAction = deterministic.action;
      rawArgs = deterministic.args;
      confidence = 1;
    } else {
      // Descriptografar chave da OpenRouter
      const secret = Deno.env.get("AI_AGENT_ENCRYPTION_KEY") || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
      if (!secret) throw new Error("Chave de criptografia do agente não configurada");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
      const cryptoKey = await crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["decrypt"]);
      const raw = Uint8Array.from(atob(settings!.encrypted_api_key), (c) => c.charCodeAt(0));
      const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, cryptoKey, raw.slice(12));
      const apiKey = new TextDecoder().decode(plain);

      // Contexto real: empresa, segmento configurado, plano, usuário, papel
      // e catálogo só com o que este usuário pode executar.
      const [orgRes, profileRes] = await Promise.all([
        admin.from("organizations").select("name, plan, settings").eq("id", orgId).maybeSingle(),
        admin.from("profiles").select("nome").eq("id", user.id).maybeSingle(),
      ]);
      const org = orgRes.data as { name?: string; plan?: string; settings?: { segmentos?: unknown } } | null;
      const segments = Array.isArray(org?.settings?.segmentos)
        ? org.settings.segmentos.filter((x: unknown) => typeof x === "string").slice(0, 10)
        : [];
      const allowedActions = listActions().filter((a) => decideCopilotAccess(accessCtx, a.access).allowed);
      const validActions = new Set(allowedActions.map((a) => a.name));
      const catalog = buildActionCatalog(
        allowedActions.map((a) => ({
          name: a.name,
          description: a.description,
          requiresConfirmation: a.requiresConfirmation,
          fields: Object.entries(a.schema).map(([name, rules]) => ({
            name,
            type: rules.type,
            required: Boolean(rules.required),
            enum: rules.enum,
            description: rules.description,
          })),
        })),
      );
      const systemPrompt = buildSystemPrompt({
        todayBr: new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }),
        companyName: org?.name ?? null,
        segments,
        plan: org?.plan ?? null,
        userName: (profileRes.data as { nome?: string } | null)?.nome ?? null,
        userRole: accessCtx.roles[0] ?? null,
        allowedPermissions: [...new Set(allowedActions.map((a) => a.access.href))],
        screen,
        catalog,
      });

      let outcome: ClassifyOutcome;
      try {
        outcome = await classifyIntent(apiKey, model, message, history, systemPrompt, validActions);
      } catch (llmError: any) {
        const llmMsg = errorMessage(llmError, "Falha ao consultar o modelo");
        await audit("classificacao", "error", { error: llmMsg });
        return json({ error: llmMsg, model, aviso_modelo: resolved.warning }, 502);
      }
      inputTokens = outcome.inputTokens;
      outputTokens = outcome.outputTokens;

      if (!outcome.classification) {
        // Fora do contrato: pede reformulação, nunca despeja texto cru.
        await audit("classificacao", "error", { error: `contrato: ${outcome.contractError}` });
        return json({
          type: "esclarecimento",
          answer: "Não consegui entender com segurança. Pode reformular o pedido, dizendo o que quer consultar ou fazer?",
          model,
          aviso_modelo: resolved.warning,
        });
      }

      const classification = outcome.classification;
      confidence = classification.confidence;
      chosenAction = classification.action;
      rawArgs = classification.args;
      llmResponse = classification.response;

      // Pedido explícito de PDF/CSV nunca volta como texto: se o modelo
      // escolheu a consulta ou esqueceu o formato, o servidor corrige a
      // rota para gerar o arquivo da fonte pedida (2026-12-30).
      const fileRoute = routeFileRequest(message, history, classification);
      if (fileRoute === "perguntar_fonte") {
        await audit("gerar_relatorio", "blocked", { motivo: "arquivo sem fonte identificada", origem: "copiloto" });
        return json({
          type: "esclarecimento",
          answer: "Gero o arquivo aqui no chat. De qual relatório você quer: contas a receber, contas a pagar, vendas, ordens de serviço, clientes ou estoque?",
          model,
          aviso_modelo: resolved.warning,
        });
      }
      if (fileRoute) {
        chosenAction = fileRoute.action;
        rawArgs = fileRoute.args;
        confidence = Math.max(confidence ?? 0, 0.9);
      }

      if (!chosenAction) {
        const answer = llmResponse || "Não entendi sua solicitação. Pode reformular?";
        await audit("conversa", "success", {});
        return json({ type: "conversa", answer, model, aviso_modelo: resolved.warning });
      }

      if (!fileRoute && needsClarification(classification)) {
        const options = [chosenAction, ...classification.alternatives]
          .map((name) => getAction(name))
          .filter((a): a is NonNullable<typeof a> => Boolean(a))
          .map((a) => ({ action: a.name, description: a.description || a.name }));
        await audit(chosenAction, "blocked", { motivo: "confiança baixa, esclarecimento pedido", alternatives: classification.alternatives });
        return json({
          type: "esclarecimento",
          answer: llmResponse || "Quero confirmar antes de agir: qual destas você quis dizer?",
          options,
          model,
          aviso_modelo: resolved.warning,
        });
      }
    }

    const actionDef = getAction(chosenAction);
    if (!actionDef) {
      return json({ error: "Não reconheci esse pedido. Pode reformular?" }, 400);
    }

    // Permissão igual à da tela, revalidada no servidor (nunca confia no front).
    const accessDecision = decideCopilotAccess(accessCtx, actionDef.access);
    if (!accessDecision.allowed) {
      await audit(chosenAction, "blocked", { motivo: accessDecision.reason, origem: "copiloto" });
      return json({ error: accessDecision.message, type: "permissao_negada" }, 403);
    }

    // Sanitiza argumentos: só aceita campos do schema
    const sanitized = coerceArgs(actionDef.schema, pickKnown(actionDef.schema, rawArgs));

    // Resolução de entidade sem UUID: nome/número/telefone/documento ou
    // registro aberto na tela viram id interno; ambiguidade pergunta em
    // botões, nunca chute. Excluir resolve pelo tipo de registro escolhido.
    const entityFields: EntityFieldSpec[] = chosenAction === "excluir_registro" && sanitized.tabela
      ? [{
          field: "registro_id",
          refField: "registro_ref",
          kind: DELETE_TABLE_KIND[String(sanitized.tabela)] ?? "cliente",
          required: true,
          label: "Registro",
        }]
      : (actionDef.entityFields ?? []);
    const resolution = await resolveActionEntities(admin, orgId, entityFields, sanitized, screen);
    if (resolution.status === "ambiguous") {
      await audit(chosenAction, "blocked", { motivo: "entidade_ambigua", campo: resolution.field, origem: "copiloto" });
      return json({
        type: "desambiguacao",
        action: chosenAction,
        field: resolution.field,
        label: resolution.label,
        candidates: resolution.candidates,
        args: resolution.args,
        answer: `Encontrei mais de um registro para ${resolution.label.toLowerCase()}. Qual deles é?`,
        model,
        aviso_modelo: resolved.warning,
      });
    }
    if (resolution.status === "not_found") {
      await audit(chosenAction, "blocked", { motivo: "entidade_nao_encontrada", origem: "copiloto" });
      return json({
        type: "nao_encontrado",
        answer: `Não encontrei ${resolution.label.toLowerCase()} "${resolution.ref}" nesta empresa. Confira o nome ou número, ou cadastre antes de continuar. Nada foi alterado.`,
        model,
        aviso_modelo: resolved.warning,
      });
    }
    const resolvedArgs: Record<string, any> =
      resolution.status === "ok" ? { ...resolution.args } : { ...sanitized };

    // Itens de venda falados pelo nome resolvem para o catálogo.
    if (chosenAction === "criar_venda" && typeof resolvedArgs.itens === "string" && resolvedArgs.itens.trim()) {
      let itensParsed: any[] = [];
      try {
        const parsed = JSON.parse(resolvedArgs.itens);
        if (Array.isArray(parsed)) itensParsed = parsed;
      } catch {
        itensParsed = [];
      }
      if (itensParsed.length) {
        const itensRes = await resolveSaleItems(admin, orgId, itensParsed);
        if (itensRes.status === "ambiguous") {
          await audit(chosenAction, "blocked", { motivo: "item_ambiguo", origem: "copiloto" });
          return json({
            type: "desambiguacao",
            action: chosenAction,
            field: itensRes.idField,
            item_index: itensRes.itemIndex,
            label: itensRes.label,
            candidates: itensRes.candidates,
            args: resolvedArgs,
            answer: `Encontrei mais de um item parecido com "${itensRes.label}". Qual deles entra na venda?`,
            model,
            aviso_modelo: resolved.warning,
          });
        }
        resolvedArgs.itens = JSON.stringify(itensRes.itens);
      }
    }

    const missing = missingRequired(actionDef.schema, resolvedArgs);
    const missingLabels = resolution.status === "missing" ? resolution.labels : [];
    if (missing.length > 0 || missingLabels.length > 0) {
      const missingFields = [
        ...entityFields
          .filter((f) => missingLabels.includes(f.label))
          .map((f) => f.refField),
        ...missing,
      ];
      await audit(chosenAction, "blocked", { motivo: "dados_faltantes", campos: missingFields, origem: "copiloto" });
      return json({
        type: "dados_faltantes",
        action: chosenAction,
        missing: missingFields,
        message: llmResponse || "Para continuar, preciso de algumas informações.",
        args_parcialmente_preenchidos: resolvedArgs,
        model,
        aviso_modelo: resolved.warning,
      });
    }

    // Relatório por fonte respeita a tela da fonte (a RPC já barra por papel):
    // quem tem Financeiro bloqueado não lê relatório financeiro pelo chat.
    if (chosenAction === "gerar_relatorio") {
      const fonteHref: Record<string, string> = {
        financeiro: "/financeiro",
        vendas: "/vendas",
        nota_fiscal_emitida: "/fiscal/notas",
        itens_estoque: "/estoque",
        movimentacoes_estoque: "/estoque",
        ordens_servico: "/ordens-servico",
        clientes: "/clientes",
        fornecedores: "/fornecedores",
        contas_receber: "/contas-receber",
        contas_pagar: "/contas-pagar",
      };
      const href = fonteHref[String(resolvedArgs.fonte || "vendas")];
      if (href) {
        const fonteDecision = decideCopilotAccess(accessCtx, {
          href,
          roles: resolvedArgs.fonte === "contas_receber" || resolvedArgs.fonte === "contas_pagar"
            ? ["admin", "tecnico"]
            : ["admin", "tecnico", "consulta"],
          operation: "leitura",
          ...(resolvedArgs.fonte === "financeiro" ? { planFeature: "relatorios_financeiros" as const } : {}),
          ...(resolvedArgs.fonte === "contas_receber" ? { planFeature: "contas_receber" as const } : {}),
          ...(resolvedArgs.fonte === "contas_pagar" ? { planFeature: "contas_pagar" as const } : {}),
        });
        if (!fonteDecision.allowed) {
          await audit(chosenAction, "blocked", { motivo: fonteDecision.reason, fonte: resolvedArgs.fonte, origem: "copiloto" });
          return json({ error: fonteDecision.message, type: "permissao_negada" }, 403);
        }
      }
    }

    const validation = validateArgs(actionDef.schema, resolvedArgs);
    if (!validation.ok) {
      return json({ error: validation.error, type: "validacao" }, 400);
    }
    const args = validation.data;

    // --- CONSULTA (sem confirmação): executa e responde ---
    if (!actionDef.requiresConfirmation) {
      try {
        const result = await actionDef.execute(args, ctx);
        const durationMs = Date.now() - startTime;
        const answer = formatQueryAnswer(chosenAction, result);
        const arquivoMeta = result && typeof result === "object" && "arquivo" in result
          ? (result as { arquivo?: { formato?: string; tamanho_bytes?: number; linhas?: number; limitado?: boolean } }).arquivo
          : undefined;
        await audit(chosenAction, "success", {
          tipo: "consulta",
          duration_ms: durationMs,
          total: result && typeof result === "object" && "total" in result ? (result as { total?: unknown }).total ?? null : null,
          // Arquivo: só metadados, nunca URL assinada nem caminho no bucket.
          ...(arquivoMeta ? { arquivo_formato: arquivoMeta.formato, arquivo_tamanho_bytes: arquivoMeta.tamanho_bytes, arquivo_linhas: arquivoMeta.linhas, arquivo_limitado: arquivoMeta.limitado, origem: "copiloto" } : {}),
        });
        return json({ type: "consulta", action: chosenAction, answer, data: result, model, aviso_modelo: resolved.warning });
      } catch (queryError: any) {
        const msg = errorMessage(queryError, "Não consegui fazer essa consulta.");
        await audit(chosenAction, "error", { error: msg });
        return json({ error: msg, type: "consulta_erro" }, 400);
      }
    }

    // Limite do plano igual ao da tela: OS por mês.
    if (chosenAction === "criar_ordem_servico" && accessCtx.maxOsPerMonth && accessCtx.isVip !== true) {
      const inicioMes = new Date();
      inicioMes.setDate(1);
      inicioMes.setHours(0, 0, 0, 0);
      const { count } = await admin
        .from("ordens_servico")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", orgId)
        .gte("created_at", inicioMes.toISOString());
      if ((count ?? 0) >= accessCtx.maxOsPerMonth) {
        await audit(chosenAction, "blocked", { motivo: "limite_os_mes", origem: "copiloto" });
        return json({
          error: `Você atingiu o limite de ${accessCtx.maxOsPerMonth} ordens de serviço deste mês no seu plano. Faça upgrade na tela Assinatura para abrir novas OS.`,
          type: "plano_bloqueado",
        }, 403);
      }
    }

    // --- MUTAÇÃO: gera preview e cria ação pendente ---
    let previewData: { summary: Record<string, any>; warnings: string[] };
    try {
      previewData = await actionDef.preview(args, ctx);
    } catch (previewError: any) {
      return json({
        error: errorMessage(previewError, "Erro ao gerar prévia"),
        type: "previa_erro",
      }, 400);
    }

    // Idempotência derivada: mesmo pedido no mesmo dia reaproveita a
    // pendente existente em vez de criar outra executável.
    const idempotencyKey = await deriveIdempotencyKey(orgId, user.id, chosenAction, args);
    const payloadHash = await hashPayload(args);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    const { data: existingPending } = await admin
      .from("ai_agent_pending_actions")
      .select("*")
      .eq("organization_id", orgId)
      .eq("user_id", user.id)
      .eq("idempotency_key", idempotencyKey)
      .in("status", ["awaiting_confirmation", "confirmed", "executing", "executed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const reuse = pendingReuseDecision(
      existingPending && new Date(existingPending.expires_at) > new Date() ? existingPending : null,
    );
    if (existingPending && reuse === "already_executed") {
      await audit(chosenAction, "blocked", { motivo: "ja_executada_idempotencia", origem: "copiloto" });
      return json({
        type: "ja_executada",
        answer: "Esse pedido idêntico já foi executado hoje. Se você quer fazer de novo de propósito, mude algum dado ou peça novamente amanhã — assim eu não duplico lançamento por engano.",
        model,
        aviso_modelo: resolved.warning,
      });
    }
    if (existingPending && reuse === "in_progress") {
      return json({
        type: "ja_em_andamento",
        answer: "Esse pedido idêntico já foi confirmado e está em andamento. Aguarde concluir antes de pedir de novo.",
        model,
        aviso_modelo: resolved.warning,
      });
    }

    let pendingAction = reuse === "reuse_preview" ? existingPending : null;
    if (!pendingAction) {
      const { data: inserted, error: insertError } = await admin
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
      if (insertError) {
        // Corrida entre dois pedidos iguais: o índice único barra o segundo
        // e ele reaproveita a pendente que venceu.
        const { data: raced } = await admin
          .from("ai_agent_pending_actions")
          .select("*")
          .eq("organization_id", orgId)
          .eq("user_id", user.id)
          .eq("idempotency_key", idempotencyKey)
          .in("status", ["awaiting_confirmation", "confirmed", "executing"])
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!raced) throw insertError;
        pendingAction = raced;
      } else {
        pendingAction = inserted;
      }
    }
    const effectivePreview = pendingAction.preview ?? previewData;
    const effectiveExpires = pendingAction.expires_at ?? expiresAt;

    const preview = {
      type: "action_preview",
      action_id: pendingAction.id,
      action_name: chosenAction,
      risk_level: actionDef.risk,
      requires_confirmation: Boolean(actionDef.requiresConfirmation),
      requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
      expires_at: effectiveExpires,
      summary: effectivePreview.summary || {},
      warnings: effectivePreview.warnings || [],
      available_actions: ["confirm", "edit", "cancel"],
    };

    const durationMs = Date.now() - startTime;
    await audit(chosenAction, "success", {
      pending_action_id: pendingAction.id,
      idempotency_key: idempotencyKey,
      payload_hash: payloadHash,
      risk_level: actionDef.risk,
      duration_ms: durationMs,
      origem: "copiloto",
      reaproveitada: reuse === "reuse_preview",
    });

    return json({
      ok: true,
      type: "acao_preparada",
      action_id: pendingAction.id,
      action_name: chosenAction,
      risk_level: actionDef.risk,
      requires_confirmation: Boolean(actionDef.requiresConfirmation),
      requires_typed_confirmation: Boolean(actionDef.requiresTypedConfirmation),
      expires_at: effectiveExpires,
      preview,
      model,
      aviso_modelo: resolved.warning,
      message: llmResponse || "Preparei a ação. Confira a prévia antes de confirmar.",
    });
  } catch (error: any) {
    console.error("[livreos-agent]", error);
    return json({ error: errorMessage(error, "Não foi possível processar a solicitação") }, 500);
  }
});
