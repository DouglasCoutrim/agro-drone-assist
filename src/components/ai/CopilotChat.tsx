import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AgentActionPreview } from "@/components/ai/AgentActionPreview";
import { AgentConfirmationDialog } from "@/components/ai/AgentConfirmationDialog";
import { AgentMissingFields } from "@/components/ai/AgentMissingFields";
import { AgentActionResult } from "@/components/ai/AgentActionResult";
import { AgentActionError } from "@/components/ai/AgentActionError";
import { AgentFileCard } from "@/components/ai/AgentFileCard";
import { CopilotMessageContent } from "@/components/ai/CopilotMessageContent";
import { getAction, type ActionDefinition } from "@/lib/ai-agent-actions";
import copilotMascot from "@/assets/copilot-mascot.gif";
import { getCopilotMessages, setCopilotMessages, getCopilotScreenRecord, type CopilotFile } from "@/lib/copilot-chat";
import { functionErrorMessage } from "@/lib/function-error";
import {
  copilotBusyLabel,
  copilotContextLabel,
  copilotSuggestions,
  sanitizeCopilotText,
} from "@/lib/copilot-presentation";

type Message = { role: "user" | "assistant"; content: string; arquivo?: CopilotFile };

type ViewState =
  | "chat"
  | "missing_fields"
  | "action_preview"
  | "confirming"
  | "executing"
  | "result"
  | "error";

interface CopilotState {
  view: ViewState;
  messages: Message[];
  text: string;
  busy: boolean;
  busyLabel: string;
  lastFailedMessage: string | null;
  pendingActionId: string | null;
  actionName: string | null;
  action: ActionDefinition | null;
  preview: any;
  actionResult: { status: "executed" | "failed"; result?: any; error?: string } | null;
  actionError: string | null;
  missingFieldsArgs: Record<string, any> | null;
  clarifyOptions: { action: string; description: string }[] | null;
  disambiguation: {
    action: string;
    field: string;
    itemIndex?: number;
    args: Record<string, any>;
    candidates: { id: string; label: string; detail: string }[];
  } | null;
}

const GREETING =
  "Olá! Posso consultar dados da empresa e preparar ações para você. Antes de alterar qualquer coisa, mostro uma prévia para sua confirmação.";

/**
 * Conteúdo do chat do LivreOS Copiloto: cabeçalho com contexto, conversa,
 * cartões de prévia/resultado/erro no fluxo e entrada limpa.
 */
export function CopilotChat({
  className,
  onClose,
}: {
  className?: string;
  onClose?: () => void;
}) {
  const [state, setState] = useState<CopilotState>({
    view: "chat",
    messages: getCopilotMessages().length
      ? getCopilotMessages()
      : [{ role: "assistant", content: GREETING }],
    text: "",
    busy: false,
    busyLabel: copilotBusyLabel("chat"),
    lastFailedMessage: null,
    pendingActionId: null,
    actionName: null,
    action: null,
    preview: null,
    actionResult: null,
    actionError: null,
    missingFieldsArgs: null,
    clarifyOptions: null,
    disambiguation: null,
  });
  const location = useLocation();
  const avisoModeloMostrado = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const params = new URLSearchParams(location.search);
  const osId = params.get("os");
  const published = getCopilotScreenRecord();
  const screenEntity = published?.entity ?? (osId ? "ordem_servico" : null);
  const contextLabel = copilotContextLabel(location.pathname, screenEntity);
  const suggestions = copilotSuggestions(location.pathname, screenEntity);

  // Histórico sobrevive a fechar a janela e trocar de tela (store global).
  useEffect(() => {
    setCopilotMessages(state.messages);
  }, [state.messages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const frame = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [state.messages, state.busy, state.view, state.clarifyOptions, state.disambiguation]);

  // Entrada cresce até um teto e depois rola por dentro.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 44), 128)}px`;
  }, [state.text]);

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  const applyAgentResponse = useCallback((data: any) => {
    if (data?.aviso_modelo && !avisoModeloMostrado.current) {
      avisoModeloMostrado.current = true;
      setState((s) => ({
        ...s,
        messages: [...s.messages, { role: "assistant", content: sanitizeCopilotText(data.aviso_modelo) }],
      }));
    }
    if (!data) {
      setState((s) => ({
        ...s,
        busy: false,
        view: "error",
        actionError: "Não recebi resposta. Tente novamente.",
      }));
      return;
    }

    if (data.type === "esclarecimento") {
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        lastFailedMessage: null,
        clarifyOptions: Array.isArray(data.options) && data.options.length ? data.options : null,
        messages: [
          ...s.messages,
          { role: "assistant", content: data.answer || "Pode reformular o pedido?" },
        ],
      }));
      return;
    }

    if (data.type === "desambiguacao" && Array.isArray(data.candidates)) {
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        lastFailedMessage: null,
        clarifyOptions: null,
        disambiguation: {
          action: data.action,
          field: data.field,
          itemIndex: typeof data.item_index === "number" ? data.item_index : undefined,
          args: data.args ?? {},
          candidates: data.candidates,
        },
        messages: [
          ...s.messages,
          { role: "assistant", content: data.answer || "Encontrei mais de um registro parecido. Qual deles é?" },
        ],
      }));
      return;
    }

    if (["conversa", "consulta", "nao_encontrado", "ja_executada", "ja_em_andamento"].includes(data.type)) {
      const rawArquivo = data.data?.arquivo;
      const arquivo: CopilotFile | undefined =
        rawArquivo &&
        typeof rawArquivo.nome === "string" &&
        (rawArquivo.formato === "pdf" || rawArquivo.formato === "csv") &&
        typeof rawArquivo.url === "string" &&
        rawArquivo.url.startsWith("https://")
          ? rawArquivo
          : undefined;
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        lastFailedMessage: null,
        messages: [
          ...s.messages,
          { role: "assistant", content: data.answer || "Concluído.", ...(arquivo ? { arquivo } : {}) },
        ],
      }));
      return;
    }

    if (data.type === "dados_faltantes") {
      const action = getAction(data.action);
      setState((s) => ({
        ...s,
        busy: false,
        view: "missing_fields",
        lastFailedMessage: null,
        actionName: data.action,
        action,
        missingFieldsArgs: data.args_parcialmente_preenchidos || {},
        messages: [
          ...s.messages,
          {
            role: "assistant",
            content:
              data.message ||
              `Para ${action?.label.toLowerCase() || "continuar"}, preciso de algumas informações.`,
          },
        ],
      }));
      return;
    }

    if (data.type === "acao_preparada") {
      const action = getAction(data.action_name);
      setState((s) => ({
        ...s,
        busy: false,
        view: "action_preview",
        lastFailedMessage: null,
        pendingActionId: data.action_id,
        actionName: data.action_name,
        action,
        preview: data.preview,
        messages: [
          ...s.messages,
          {
            role: "assistant",
            content: data.message || "Preparei a ação. Confira a prévia antes de confirmar.",
          },
        ],
      }));
      return;
    }

    setState((s) => ({
      ...s,
      busy: false,
      view: "error",
      actionError: sanitizeCopilotText(data.error || "Não entendi a resposta. Tente novamente."),
    }));
  }, []);

  const send = useCallback(
    async (overrideText?: string, retry = false) => {
      const message = (overrideText ?? state.text).trim();
      if (!message || state.busy) return;

      const baseMessages =
        retry && state.actionError
          ? state.messages.filter(
              (m, index) =>
                !(index === state.messages.length - 1 && m.role === "assistant" && m.content === state.actionError),
            )
          : state.messages;
      const history = baseMessages
        .slice(1)
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content }));
      const screen = {
        route: location.pathname,
        entity: screenEntity,
        record_id: published?.recordId ?? osId,
      };

      setState((s) => ({
        ...s,
        text: "",
        busy: true,
        busyLabel: copilotBusyLabel("chat"),
        view: "chat",
        clarifyOptions: null,
        disambiguation: null,
        messages: retry ? baseMessages : [...s.messages, { role: "user", content: message }],
        actionError: null,
        actionResult: null,
        pendingActionId: null,
        actionName: null,
        action: null,
        preview: null,
      }));

      try {
        const { data, error } = await supabase.functions.invoke("livreos-agent", {
          body: { message, history, screen },
        });
        if (error || data?.error) {
          const errMsg = sanitizeCopilotText(
            data?.error ||
              (await functionErrorMessage(error, "Não consegui processar seu pedido. Tente novamente.")),
          );
          setState((s) => ({
            ...s,
            busy: false,
            view: "error",
            actionError: errMsg,
            lastFailedMessage: message,
          }));
          return;
        }
        applyAgentResponse(data);
      } catch (err: any) {
        const errMsg = sanitizeCopilotText(
          await functionErrorMessage(err, "Não consegui processar seu pedido. Tente novamente."),
        );
        setState((s) => ({
          ...s,
          busy: false,
          view: "error",
          actionError: errMsg,
          lastFailedMessage: message,
        }));
      }
    },
    [
      state.text,
      state.busy,
      state.messages,
      state.actionError,
      location.pathname,
      screenEntity,
      published?.recordId,
      osId,
      applyAgentResponse,
    ],
  );

  const handleMissingFieldsComplete = useCallback(
    async (validatedArgs: Record<string, any>) => {
      const actionName = state.actionName;
      if (!actionName) return;

      setState((s) => ({
        ...s,
        busy: true,
        busyLabel: copilotBusyLabel("missing_fields"),
        view: "chat",
      }));

      try {
        const payload: Record<string, any> = { action_name: actionName, action_args: validatedArgs };
        const { data, error } = await supabase.functions.invoke("livreos-agent", { body: payload });
        if (error || data?.error) {
          const errMsg = sanitizeCopilotText(
            data?.error || (await functionErrorMessage(error, "Não consegui usar os dados preenchidos.")),
          );
          setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg, lastFailedMessage: null }));
          return;
        }
        applyAgentResponse(data);
      } catch (err: any) {
        const errMsg = sanitizeCopilotText(
          await functionErrorMessage(err, "Não consegui usar os dados preenchidos."),
        );
        setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg, lastFailedMessage: null }));
      }
    },
    [state.actionName, applyAgentResponse],
  );

  const handleCandidateChoose = useCallback(
    async (candidate: { id: string; label: string; detail: string }) => {
      const dis = state.disambiguation;
      if (!dis || state.busy) return;
      const args: Record<string, any> = { ...dis.args };
      if (typeof dis.itemIndex === "number" && typeof args.itens === "string") {
        try {
          const itens = JSON.parse(args.itens);
          if (Array.isArray(itens) && itens[dis.itemIndex]) {
            itens[dis.itemIndex] = { ...itens[dis.itemIndex], [dis.field]: candidate.id, nome_produto: candidate.label };
            args.itens = JSON.stringify(itens);
          }
        } catch {
          /* itens inválidos são barrados pelo servidor */
        }
      } else {
        args[dis.field] = candidate.id;
      }
      setState((s) => ({
        ...s,
        busy: true,
        busyLabel: copilotBusyLabel("chat"),
        disambiguation: null,
        messages: [
          ...s.messages,
          { role: "user", content: candidate.detail ? `${candidate.label} (${candidate.detail})` : candidate.label },
        ],
      }));
      // Mesmo caminho dos campos faltantes: continuação sem passar pelo modelo.
      setState((s) => ({ ...s, actionName: dis.action }));
      try {
        const { data, error } = await supabase.functions.invoke("livreos-agent", {
          body: { action_name: dis.action, action_args: args },
        });
        if (error || data?.error) {
          const errMsg = sanitizeCopilotText(
            data?.error || (await functionErrorMessage(error, "Não consegui continuar com esse registro.")),
          );
          setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg, lastFailedMessage: null }));
          return;
        }
        applyAgentResponse(data);
      } catch (err: any) {
        const errMsg = sanitizeCopilotText(
          await functionErrorMessage(err, "Não consegui continuar com esse registro."),
        );
        setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg, lastFailedMessage: null }));
      }
    },
    [state.disambiguation, state.busy, applyAgentResponse],
  );

  const handleConfirmAction = useCallback(() => {
    setState((s) => ({ ...s, view: "confirming" }));
  }, []);

  const handleExecuteConfirmation = useCallback(
    async (typedConfirmation?: string) => {
      const actionId = state.pendingActionId;
      const actionName = state.actionName;
      const action = state.action;
      if (!actionId || !actionName) return;

      setState((s) => ({
        ...s,
        busy: true,
        busyLabel: copilotBusyLabel("executing", action?.label),
        view: "executing",
      }));

      try {
        const { data: confirmData, error: confirmError } = await supabase.functions.invoke("ai-agent-confirm", {
          body: { action_id: actionId, typed_confirmation: typedConfirmation },
        });

        if (confirmError || confirmData?.error) {
          const errMsg = sanitizeCopilotText(
            confirmData?.error || (await functionErrorMessage(confirmError, "Não consegui confirmar a ação.")),
          );
          setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg, lastFailedMessage: null }));
          return;
        }

        const { data: execData, error: execError } = await supabase.functions.invoke("ai-agent-action", {
          body: { action_id: actionId, action_name: actionName },
        });

        if (execError || execData?.error) {
          const errMsg = sanitizeCopilotText(
            execData?.error || (await functionErrorMessage(execError, "Não consegui concluir a ação.")),
          );
          setState((s) => ({
            ...s,
            busy: false,
            view: "result",
            action,
            actionResult: { status: "failed", error: errMsg },
          }));
          return;
        }

        setState((s) => ({
          ...s,
          busy: false,
          view: "result",
          action,
          actionResult: { status: "executed", result: execData.result },
        }));
      } catch (err: any) {
        const errMsg = sanitizeCopilotText(await functionErrorMessage(err, "Não consegui concluir a ação."));
        setState((s) => ({
          ...s,
          busy: false,
          view: "result",
          action,
          actionResult: { status: "failed", error: errMsg },
        }));
      }
    },
    [state.pendingActionId, state.actionName, state.action],
  );

  const handleCancelAction = useCallback(async () => {
    const actionId = state.pendingActionId;
    if (!actionId) return;

    setState((s) => ({ ...s, busy: true, busyLabel: "Cancelando…" }));

    try {
      const { error } = await supabase.functions.invoke("livreos-agent", { body: { cancel_action: actionId } });
      if (error) toast.error(sanitizeCopilotText(await functionErrorMessage(error, "Não consegui cancelar.")));
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        pendingActionId: null,
        actionName: null,
        action: null,
        preview: null,
        messages: [...s.messages, { role: "assistant", content: "Cancelei. Nada foi alterado." }],
      }));
    } catch (err: any) {
      toast.error(sanitizeCopilotText(await functionErrorMessage(err, "Não consegui cancelar.")));
      setState((s) => ({ ...s, busy: false, view: "chat" }));
    }
  }, [state.pendingActionId]);

  const handleEditAction = useCallback(async () => {
    const actionId = state.pendingActionId;
    const lastUser = [...state.messages].reverse().find((m) => m.role === "user");
    if (actionId) {
      try {
        await supabase.functions.invoke("livreos-agent", { body: { cancel_action: actionId } });
      } catch {
        // Falha ao descartar a prévia não impede editar o pedido.
      }
    }
    setState((s) => ({
      ...s,
      view: "chat",
      pendingActionId: null,
      actionName: null,
      action: null,
      preview: null,
      text: lastUser?.content || "",
      messages: [
        ...s.messages,
        { role: "assistant", content: "Descartei a prévia. Edite o pedido abaixo e envie novamente." },
      ],
    }));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [state.pendingActionId, state.messages]);

  const handleRetry = useCallback(() => {
    if (state.lastFailedMessage) {
      void send(state.lastFailedMessage, true);
      return;
    }
    setState((s) => ({ ...s, view: "chat", actionError: null, actionResult: null }));
  }, [state.lastFailedMessage, send]);

  const handleReset = useCallback(() => {
    setState((s) => ({
      ...s,
      view: "chat",
      actionError: null,
      actionResult: null,
      lastFailedMessage: null,
      pendingActionId: null,
      actionName: null,
      action: null,
      preview: null,
    }));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, []);

  const showInitialSuggestions = state.messages.length === 1 && state.view === "chat" && !state.busy;
  const showContextChips = state.messages.length > 1 && state.view === "chat" && !state.busy;

  return (
    <div className={className ?? "flex h-full min-h-0 flex-col"}>
      <header className="flex shrink-0 items-center gap-3 border-b border-emerald-950/10 bg-sidebar px-4 pb-3 pt-[calc(env(safe-area-inset-top)+0.75rem)] text-sidebar-foreground sm:pt-3">
        <img src={copilotMascot} alt="" className="h-9 w-9 shrink-0 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold leading-tight">Copiloto</p>
          <p className="truncate text-xs text-sidebar-foreground/70">{contextLabel}</p>
        </div>
        {onClose && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onClose}
            aria-label="Fechar chat do Copiloto"
            className="h-11 w-11 shrink-0 rounded-full text-sidebar-foreground/80 hover:bg-white/10 hover:text-sidebar-foreground"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        )}
      </header>

      <div
        ref={scrollRef}
        role="log"
        aria-label="Conversa com o Copiloto"
        aria-live="polite"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-muted/35 px-3 py-4 sm:px-4"
      >
        <div className="mx-auto flex w-full max-w-[680px] flex-col gap-3">
          {state.messages.map((message, index) => {
            const previous = state.messages[index - 1];
            const showAvatar = message.role === "assistant" && previous?.role !== "assistant";
            if (message.role === "user") {
              return (
                <div key={index} className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2.5 text-sm leading-relaxed text-primary-foreground shadow-sm sm:max-w-[78%]">
                    <CopilotMessageContent content={message.content} fromUser />
                  </div>
                </div>
              );
            }
            return (
              <div key={index} className="flex items-start gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center" aria-hidden="true">
                  {showAvatar && <img src={copilotMascot} alt="" className="h-7 w-7 object-contain" />}
                </span>
                <div className="min-w-0 max-w-[calc(100%-2.25rem)] sm:max-w-[86%]">
                  <div className="rounded-2xl rounded-tl-md border border-border/80 bg-card px-3.5 py-2.5 shadow-sm">
                    <CopilotMessageContent content={message.content} />
                  </div>
                  {message.arquivo && (
                    <div className="mt-2">
                      <AgentFileCard arquivo={message.arquivo} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}

          {showInitialSuggestions && (
            <div className="ml-9 grid gap-2 sm:grid-cols-2">
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start whitespace-normal rounded-xl bg-card px-3 py-2 text-left text-sm font-medium"
                  onClick={() => void send(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          )}

          {state.clarifyOptions && state.view === "chat" && !state.busy && (
            <div className="ml-9 grid gap-2">
              {state.clarifyOptions.map((option) => (
                <Button
                  key={option.action}
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start whitespace-normal rounded-xl bg-card px-3 py-2 text-left text-sm font-medium"
                  onClick={() => void send(`Quero: ${sanitizeCopilotText(option.description)}`)}
                >
                  {sanitizeCopilotText(option.description)}
                </Button>
              ))}
            </div>
          )}

          {state.disambiguation && state.view === "chat" && !state.busy && (
            <div className="ml-9 grid gap-2">
              {state.disambiguation.candidates.map((candidate) => (
                <Button
                  key={candidate.id}
                  type="button"
                  variant="outline"
                  className="min-h-11 justify-start whitespace-normal rounded-xl bg-card px-3 py-2 text-left text-sm font-medium"
                  onClick={() => void handleCandidateChoose(candidate)}
                >
                  <span>
                    {candidate.label}
                    {candidate.detail && (
                      <span className="block text-xs font-normal text-muted-foreground">{candidate.detail}</span>
                    )}
                  </span>
                </Button>
              ))}
            </div>
          )}

          {state.view === "missing_fields" && state.action && state.missingFieldsArgs !== null && (
            <div className="ml-0 sm:ml-9">
              <AgentMissingFields
                action={state.action}
                args={state.missingFieldsArgs}
                onComplete={handleMissingFieldsComplete}
              />
            </div>
          )}

          {state.view === "action_preview" && state.preview && state.action && (
            <div className="ml-0 sm:ml-9">
              <AgentActionPreview
                preview={state.preview}
                action={state.action}
                onConfirm={handleConfirmAction}
                onEdit={handleEditAction}
                onCancel={handleCancelAction}
              />
            </div>
          )}

          {state.view === "executing" && state.action && (
            <div className="ml-0 sm:ml-9">
              <AgentActionResult
                status="executing"
                action={state.action}
                onRetry={handleRetry}
                onReset={handleReset}
              />
            </div>
          )}

          {state.view === "result" && state.actionResult && state.action && (
            <div className="ml-0 sm:ml-9">
              <AgentActionResult
                status={state.actionResult.status}
                result={state.actionResult.result}
                error={state.actionResult.error}
                action={state.action}
                onRetry={handleReset}
                onReset={handleReset}
              />
            </div>
          )}

          {state.view === "error" && state.actionError && (
            <div className="ml-0 sm:ml-9">
              <AgentActionError
                title="Não consegui concluir"
                message={state.actionError}
                onRetry={handleRetry}
                onDismiss={handleReset}
                retryLabel={state.lastFailedMessage ? "Tentar novamente" : "Voltar ao chat"}
              />
            </div>
          )}

          {state.busy && state.view === "chat" && (
            <div className="flex items-center gap-2" role="status" aria-label={state.busyLabel}>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center" aria-hidden="true">
                <img src={copilotMascot} alt="" className="h-7 w-7 object-contain" />
              </span>
              <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-border/80 bg-card px-3.5 py-2.5 text-sm text-muted-foreground shadow-sm">
                <span className="flex gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary/70 motion-safe:animate-pulse" />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary/50 motion-safe:animate-pulse [animation-delay:150ms]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-primary/30 motion-safe:animate-pulse [animation-delay:300ms]" />
                </span>
                {state.busyLabel}
              </div>
            </div>
          )}
        </div>
      </div>

      {state.view === "confirming" && state.preview && state.action && (
        <AgentConfirmationDialog
          open
          onOpenChange={(open) => {
            if (!open) setState((s) => ({ ...s, view: "action_preview" }));
          }}
          preview={state.preview}
          action={state.action}
          onConfirm={handleExecuteConfirmation}
          onCancel={() => setState((s) => ({ ...s, view: "action_preview" }))}
        />
      )}

      <div className="shrink-0 border-t border-border/80 bg-background/95 px-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] pt-2 backdrop-blur sm:px-4 sm:pb-3">
        <div className="mx-auto w-full max-w-[680px]">
          {showContextChips && (
            <div
              aria-label="Pedidos rápidos"
              className="-mx-1 mb-2 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  className="min-h-11 shrink-0 rounded-full bg-card px-3.5 text-xs font-medium"
                  onClick={() => void send(suggestion)}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <Textarea
              ref={inputRef}
              value={state.text}
              onChange={(e) => setState((s) => ({ ...s, text: e.target.value }))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
              placeholder="Peça qualquer coisa…"
              aria-label="Mensagem para o Copiloto"
              rows={1}
              disabled={state.busy}
              className="max-h-32 min-h-11 resize-none rounded-2xl px-3.5 py-2.5 text-base leading-relaxed sm:text-sm"
            />
            <Button
              type="button"
              onClick={() => void send()}
              disabled={state.busy || !state.text.trim()}
              size="icon"
              aria-label="Enviar mensagem"
              className="h-11 w-11 shrink-0 rounded-full"
            >
              {state.busy ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-5 w-5" aria-hidden="true" />
              )}
            </Button>
          </div>
          <p className="mt-1.5 hidden text-[11px] text-muted-foreground sm:block">
            Enter envia · Shift + Enter quebra a linha
          </p>
        </div>
      </div>
    </div>
  );
}
