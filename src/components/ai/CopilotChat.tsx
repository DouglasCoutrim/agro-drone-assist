import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Loader2, Send, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { AgentActionPreview } from "@/components/ai/AgentActionPreview";
import { AgentConfirmationDialog } from "@/components/ai/AgentConfirmationDialog";
import { AgentMissingFields } from "@/components/ai/AgentMissingFields";
import { AgentActionResult } from "@/components/ai/AgentActionResult";
import { AgentActionError } from "@/components/ai/AgentActionError";
import { getAction, type ActionDefinition } from "@/lib/ai-agent-actions";
import copilotMascot from "@/assets/copilot-mascot.gif";
import { getCopilotMessages, setCopilotMessages, getCopilotScreenRecord } from "@/lib/copilot-chat";
import { functionErrorMessage } from "@/lib/function-error";

type Message = { role: "user" | "assistant"; content: string };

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
  pendingActionId: string | null;
  actionName: string | null;
  action: ActionDefinition | null;
  preview: any;
  actionResult: { status: "executed" | "failed"; result?: any; error?: string } | null;
  actionError: string | null;
  missingFieldsArgs: Record<string, any> | null;
  clarifyOptions: { action: string; description: string }[] | null;
}

const SUGGESTIONS = [
  "Liste os clientes da empresa",
  "Crie um cliente novo",
  "Abra uma ordem de serviço",
  "Registre um recebimento de OS",
  "Consulte contas a receber",
  "Consulte os indicadores da empresa",
];

/**
 * Conteúdo do chat do LivreOS Copiloto (mensagens, prévia/confirmação de ações e entrada).
 * Usado dentro da janelinha flutuante; ocupa 100% do contêiner (`h-full`).
 */
export function CopilotChat({ className }: { className?: string }) {
  const [state, setState] = useState<CopilotState>({
    view: "chat",
    messages: getCopilotMessages().length ? getCopilotMessages() : [
      {
        role: "assistant",
        content:
          "Olá! Sou o LivreOS Copiloto. Posso consultar dados da empresa e preparar ações como cadastrar cliente ou abrir uma OS. Nenhuma alteração é feita sem sua confirmação explícita. O que você deseja fazer?",
      },
    ],
    text: "",
    busy: false,
    pendingActionId: null,
    actionName: null,
    action: null,
    preview: null,
    actionResult: null,
    actionError: null,
    missingFieldsArgs: null,
    clarifyOptions: null,
  });
  const location = useLocation();
  const avisoModeloMostrado = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Histórico sobrevive a fechar a janela e trocar de tela (store global).
  useEffect(() => {
    setCopilotMessages(state.messages);
  }, [state.messages]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages, state.busy, state.view]);

  const applyAgentResponse = useCallback((data: any) => {
    if (data?.aviso_modelo && !avisoModeloMostrado.current) {
      avisoModeloMostrado.current = true;
      setState((s) => ({ ...s, messages: [...s.messages, { role: "assistant", content: data.aviso_modelo }] }));
    }
    if (!data) {
      setState((s) => ({ ...s, busy: false, view: "error", actionError: "Resposta vazia do agente." }));
      return;
    }

    if (data.type === "esclarecimento") {
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        clarifyOptions: Array.isArray(data.options) && data.options.length ? data.options : null,
        messages: [...s.messages, { role: "assistant", content: data.answer || "Pode reformular o pedido?" }],
      }));
      return;
    }

    if (data.type === "conversa" || data.type === "consulta") {
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        messages: [...s.messages, { role: "assistant", content: data.answer || "Concluído." }],
      }));
      return;
    }

    if (data.type === "dados_faltantes") {
      const action = getAction(data.action);
      setState((s) => ({
        ...s,
        busy: false,
        view: "missing_fields",
        actionName: data.action,
        action,
        missingFieldsArgs: data.args_parcialmente_preenchidos || {},
        messages: [
          ...s.messages,
          { role: "assistant", content: data.message || `Para continuar com "${data.action}", preciso de algumas informações.` },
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
        pendingActionId: data.action_id,
        actionName: data.action_name,
        action,
        preview: data.preview,
        messages: [
          ...s.messages,
          { role: "assistant", content: data.message || `Ação "${data.action_name}" preparada. Confirme para executar.` },
        ],
      }));
      return;
    }

    setState((s) => ({
      ...s,
      busy: false,
      view: "error",
      actionError: data.error || "Resposta inesperada do agente.",
    }));
  }, []);

  const send = useCallback(async (overrideText?: string) => {
    const message = (overrideText ?? state.text).trim();
    if (!message || state.busy) return;

    // Histórico (sem a saudação inicial) e contexto da tela atual.
    const history = state.messages.slice(1).slice(-10).map((m) => ({ role: m.role, content: m.content }));
    const params = new URLSearchParams(location.search);
    const osId = params.get("os");
    const published = getCopilotScreenRecord();
    const screen = {
      route: location.pathname,
      entity: published?.entity ?? (osId ? "ordem_servico" : null),
      record_id: published?.recordId ?? osId,
    };

    setState((s) => ({
      ...s,
      text: "",
      busy: true,
      view: "chat",
      clarifyOptions: null,
      messages: [...s.messages, { role: "user", content: message }],
      actionError: null,
      actionResult: null,
      pendingActionId: null,
      actionName: null,
      action: null,
      preview: null,
    }));

    try {
      const { data, error } = await supabase.functions.invoke("livreos-agent", { body: { message, history, screen } });
      if (error || data?.error) {
        const errMsg = data?.error || (await functionErrorMessage(error, "Não consegui processar sua solicitação. Tente novamente."));
        setState((s) => ({
          ...s,
          busy: false,
          view: "error",
          actionError: errMsg,
          messages: [...s.messages, { role: "assistant", content: errMsg }],
        }));
        return;
      }
      applyAgentResponse(data);
    } catch (err: any) {
      const errMsg = await functionErrorMessage(err, "Erro inesperado ao processar a solicitação.");
      setState((s) => ({
        ...s,
        busy: false,
        view: "error",
        actionError: errMsg,
        messages: [...s.messages, { role: "assistant", content: errMsg }],
      }));
    }
  }, [state.text, state.busy, state.messages, location.pathname, location.search, applyAgentResponse]);

  // Preencher campos faltantes e continuar (sem chamar o modelo novamente)
  const handleMissingFieldsComplete = useCallback(
    async (validatedArgs: Record<string, any>) => {
      const actionName = state.actionName;
      if (!actionName) return;

      setState((s) => ({ ...s, busy: true, view: "chat" }));

      try {
        const payload: Record<string, any> = { action_name: actionName, action_args: validatedArgs };
        const { data, error } = await supabase.functions.invoke("livreos-agent", { body: payload });
        if (error || data?.error) {
          const errMsg = data?.error || (await functionErrorMessage(error, "Erro ao processar os dados preenchidos."));
          setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg }));
          return;
        }
        applyAgentResponse(data);
      } catch (err: any) {
        const errMsg = await functionErrorMessage(err, "Erro inesperado ao processar os dados preenchidos.");
        setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg }));
      }
    },
    [state.actionName, state.missingFieldsArgs, applyAgentResponse],
  );

  const handleConfirmAction = useCallback(() => {
    setState((s) => ({ ...s, view: "confirming" }));
  }, []);

  // Confirmar: chama ai-agent-confirm (valida risco/payload) e depois ai-agent-action
  const handleExecuteConfirmation = useCallback(
    async (typedConfirmation?: string) => {
      const actionId = state.pendingActionId;
      const actionName = state.actionName;
      const action = state.action;
      if (!actionId || !actionName) return;

      setState((s) => ({ ...s, busy: true, view: "executing" }));

      try {
        const { data: confirmData, error: confirmError } = await supabase.functions.invoke("ai-agent-confirm", {
          body: { action_id: actionId, typed_confirmation: typedConfirmation },
        });

        if (confirmError || confirmData?.error) {
          const errMsg = confirmData?.error || (await functionErrorMessage(confirmError, "Erro ao confirmar a ação"));
          setState((s) => ({ ...s, busy: false, view: "error", actionError: errMsg }));
          return;
        }

        const { data: execData, error: execError } = await supabase.functions.invoke("ai-agent-action", {
          body: { action_id: actionId, action_name: actionName },
        });

        if (execError || execData?.error) {
          const errMsg = execData?.error || (await functionErrorMessage(execError, "Erro ao executar"));
          setState((s) => ({
            ...s,
            busy: false,
            view: "result",
            action,
            actionResult: { status: "failed", error: errMsg },
            messages: [...s.messages, { role: "assistant", content: `❌ Falha ao executar "${actionName}".` }],
          }));
          return;
        }

        setState((s) => ({
          ...s,
          busy: false,
          view: "result",
          action,
          actionResult: { status: "executed", result: execData.result },
          messages: [...s.messages, { role: "assistant", content: `✅ Ação "${actionName}" executada com sucesso.` }],
        }));
      } catch (err: any) {
        const errMsg = await functionErrorMessage(err, "Erro inesperado");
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

    setState((s) => ({ ...s, busy: true }));

    try {
      const { error } = await supabase.functions.invoke("livreos-agent", { body: { cancel_action: actionId } });
      if (error) toast.error(await functionErrorMessage(error, "Erro ao cancelar"));
      setState((s) => ({
        ...s,
        busy: false,
        view: "chat",
        pendingActionId: null,
        actionName: null,
        action: null,
        preview: null,
        messages: [...s.messages, { role: "assistant", content: "Ação cancelada." }],
      }));
    } catch (err: any) {
      toast.error(await functionErrorMessage(err, "Erro ao cancelar"));
      setState((s) => ({ ...s, busy: false, view: "chat" }));
    }
  }, [state.pendingActionId]);

  // Editar: cancela a ação pendente e devolve o texto para o campo de entrada
  const handleEditAction = useCallback(async () => {
    const actionId = state.pendingActionId;
    const lastUser = [...state.messages].reverse().find((m) => m.role === "user");
    if (actionId) {
      try {
        await supabase.functions.invoke("livreos-agent", { body: { cancel_action: actionId } });
      } catch {
        // ignorar falha de cancelamento ao editar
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
      messages: [...s.messages, { role: "assistant", content: "Ação descartada. Edite sua solicitação abaixo e envie novamente." }],
    }));
    inputRef.current?.focus();
  }, [state.pendingActionId, state.messages]);

  const handleRetry = useCallback(() => {
    setState((s) => ({ ...s, view: "chat", actionError: null, actionResult: null }));
  }, []);

  const handleReset = useCallback(() => {
    setState((s) => ({
      ...s,
      view: "chat",
      actionError: null,
      actionResult: null,
      pendingActionId: null,
      actionName: null,
      action: null,
      preview: null,
    }));
  }, []);

  const showSuggestions = state.messages.length === 1 && state.view === "chat" && !state.busy;

  return (
    <div className={className ?? "flex h-full min-h-0 flex-col"}>
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3"
      >
        {state.messages.map((m, index) => (
          <div key={index} className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${
                m.role === "user" ? "bg-primary text-primary-foreground" : "border bg-background"
              }`}
            >
              <div className="mb-1 flex items-center gap-1 text-[10px] opacity-70">
                {m.role === "user" ? (
                  <User className="h-3 w-3" />
                ) : (
                  <img src={copilotMascot} alt="" className="h-4 w-4 object-contain" />
                )}
                {m.role === "user" ? "Você" : "Copiloto"}
              </div>
              {m.content}
            </div>
          </div>
        ))}

        {showSuggestions && (
          <div className="space-y-2 pt-1">
            <p className="text-xs text-muted-foreground">Sugestões:</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <Button key={s} variant="outline" size="sm" className="h-auto whitespace-normal py-1 text-left text-xs" onClick={() => send(s)}>
                  {s}
                </Button>
              ))}
            </div>
          </div>
        )}

        {state.clarifyOptions && state.view === "chat" && !state.busy && (
          <div className="flex flex-wrap gap-2 pt-1">
            {state.clarifyOptions.map((opt) => (
              <Button
                key={opt.action}
                variant="outline"
                size="sm"
                className="h-auto min-h-[44px] whitespace-normal py-1 text-left text-xs"
                onClick={() => send(`Quero: ${opt.description}`)}
              >
                {opt.description}
              </Button>
            ))}
          </div>
        )}

        {state.busy && state.view === "chat" && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Processando...
          </div>
        )}
      </div>

      <div className="min-h-0 max-h-[60%] space-y-3 overflow-y-auto border-t p-3 empty:hidden">
        {/* Missing fields form */}
        {state.view === "missing_fields" && state.action && state.missingFieldsArgs !== null && (
          <AgentMissingFields
            action={state.action}
            args={state.missingFieldsArgs}
            onComplete={handleMissingFieldsComplete}
          />
        )}

        {/* Action preview */}
        {state.view === "action_preview" && state.preview && state.action && (
          <AgentActionPreview
            preview={state.preview}
            action={state.action}
            onConfirm={handleConfirmAction}
            onEdit={handleEditAction}
            onCancel={handleCancelAction}
          />
        )}

        {/* Confirmation dialog */}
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

        {/* Action result */}
        {state.view === "result" && state.actionResult && state.action && (
          <AgentActionResult
            status={state.actionResult.status}
            result={state.actionResult.result}
            error={state.actionResult.error}
            action={state.action}
            onRetry={handleRetry}
            onReset={handleReset}
          />
        )}

        {/* Error */}
        {state.view === "error" && state.actionError && (
          <AgentActionError
            title="Erro ao processar solicitação"
            message={state.actionError}
            onRetry={handleRetry}
            onDismiss={handleReset}
          />
        )}
      </div>

      <div className="space-y-2 border-t p-3">
        <div className="flex items-end gap-2">
          <Textarea
            ref={inputRef}
            value={state.text}
            onChange={(e) => setState((s) => ({ ...s, text: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send();
              }
            }}
            placeholder="Ex.: crie um cliente para João Silva com telefone (11) 99999-9999"
            rows={2}
            disabled={state.busy}
            className="min-h-[44px] resize-none text-sm"
          />
          <Button onClick={() => send()} disabled={state.busy || !state.text.trim()} size="icon" aria-label="Enviar mensagem">
            {state.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>
        </div>
        <p className="text-[11px] text-muted-foreground">
          Operações que alteram dados exigem sua confirmação. Ações críticas pedem digitar CONFIRMAR.
        </p>
      </div>
    </div>
  );
}
