import { useCallback, useState } from "react";
import { Bot, Loader2, Send, Sparkles, User } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { useCopilotEnabled } from "@/hooks/useCopilotEnabled";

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
}

export default function LivreOSCopiloto() {
  const copilotEnabled = useCopilotEnabled();
  const [state, setState] = useState<CopilotState>({
    view: "chat",
    messages: [
      {
        role: "assistant",
        content:
          "Olá! Sou o LivreOS Copiloto. Posso ajudar você a consultar dados, criar clientes, ordens de serviço, vendas, receber pagamentos e muito mais. Nenhuma alteração é feita sem sua confirmação explícita. O que você deseja fazer?",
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
  });

  const suggestions = [
    "Liste os clientes da empresa",
    "Crie um cliente novo",
    "Abra uma ordem de serviço",
    "Registre um recebimento de OS",
    "Consulte contas a receber",
    "Consulte os indicadores da empresa",
  ];

  const applyAgentResponse = useCallback((data: any) => {
    if (!data) {
      setState((s) => ({ ...s, busy: false, view: "error", actionError: "Resposta vazia do agente." }));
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

  const send = useCallback(async () => {
    const message = state.text.trim();
    if (!message || state.busy) return;

    setState((s) => ({
      ...s,
      text: "",
      busy: true,
      view: "chat",
      messages: [...s.messages, { role: "user", content: message }],
      actionError: null,
      actionResult: null,
      pendingActionId: null,
      actionName: null,
      action: null,
      preview: null,
    }));

    try {
      const { data, error } = await supabase.functions.invoke("livreos-agent", { body: { message } });
      if (error || data?.error) {
        const errMsg = data?.error || error?.message || "Não consegui processar sua solicitação.";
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
      const errMsg = err?.message || "Erro inesperado ao processar a solicitação.";
      setState((s) => ({
        ...s,
        busy: false,
        view: "error",
        actionError: errMsg,
        messages: [...s.messages, { role: "assistant", content: errMsg }],
      }));
    }
  }, [state.text, state.busy, applyAgentResponse]);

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
          setState((s) => ({
            ...s,
            busy: false,
            view: "error",
            actionError: data?.error || error?.message || "Erro ao processar os dados preenchidos.",
          }));
          return;
        }
        applyAgentResponse(data);
      } catch (err: any) {
        setState((s) => ({
          ...s,
          busy: false,
          view: "error",
          actionError: err?.message || "Erro inesperado ao processar os dados preenchidos.",
        }));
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
          setState((s) => ({
            ...s,
            busy: false,
            view: "error",
            actionError: confirmData?.error || confirmError?.message || "Erro ao confirmar a ação",
          }));
          return;
        }

        const { data: execData, error: execError } = await supabase.functions.invoke("ai-agent-action", {
          body: { action_id: actionId, action_name: actionName },
        });

        if (execError || execData?.error) {
          setState((s) => ({
            ...s,
            busy: false,
            view: "result",
            action,
            actionResult: { status: "failed", error: execData?.error || execError?.message || "Erro ao executar" },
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
        setState((s) => ({
          ...s,
          busy: false,
          view: "result",
          action,
          actionResult: { status: "failed", error: err?.message || "Erro inesperado" },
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
      if (error) toast.error(error.message);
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
      toast.error(err?.message || "Erro ao cancelar");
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

  if (!copilotEnabled) {
    return (
      <MainLayout>
        <div className="space-y-6">
          <PageHeader title="LivreOS Copiloto" subtitle="Assistente da empresa" />
          <Card className="shadow-soft max-w-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-primary" />
                Copiloto não habilitado
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>O LivreOS Copiloto está desabilitado para esta empresa.</p>
              <p>
                Um administrador precisa configurar a chave da API e ativar o Copiloto em{" "}
                <strong>Empresa e fiscal → LivreOS Copiloto</strong>.
              </p>
            </CardContent>
          </Card>
        </div>
      </MainLayout>
    );
  }

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="LivreOS Copiloto"
          subtitle="Converse com os dados da sua empresa e execute operações com confirmação segura"
        />

        <div className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
          {/* Chat principal */}
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-primary" />
                Assistente da empresa
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {/* Área de mensagens */}
              <div className="min-h-[400px] max-h-[60vh] space-y-3 overflow-y-auto rounded-lg border bg-muted/20 p-4">
                {state.messages.map((m, index) => (
                  <div key={index} className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                        m.role === "user" ? "bg-primary text-primary-foreground" : "border bg-background"
                      }`}
                    >
                      <div className="mb-1 flex items-center gap-1 text-[10px] opacity-70">
                        {m.role === "user" ? <User className="h-3 w-3" /> : <Sparkles className="h-3 w-3" />}
                        {m.role === "user" ? "Você" : "Copiloto"}
                      </div>
                      {m.content}
                    </div>
                  </div>
                ))}
                {state.busy && state.view === "chat" && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Processando...
                  </div>
                )}
              </div>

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

              {/* Input */}
              <div className="flex gap-2">
                <Textarea
                  value={state.text}
                  onChange={(e) => setState((s) => ({ ...s, text: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  placeholder="Ex.: crie um cliente para João Silva com telefone (11) 99999-9999"
                  rows={3}
                  disabled={state.busy}
                />
                <Button onClick={send} disabled={state.busy || !state.text.trim()}>
                  {state.busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                Todas as operações que alteram dados requerem sua confirmação explícita antes de serem executadas.
              </p>
            </CardContent>
          </Card>

          {/* Painel lateral: sugestões */}
          <Card className="shadow-soft">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Sugestões
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Clique em uma sugestão para começar:</p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <Button key={s} variant="outline" size="sm" onClick={() => setState((st) => ({ ...st, text: s }))}>
                    {s}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Operações críticas (ex.: cancelamentos e exclusões) exigem confirmação reforçada digitando CONFIRMAR.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </MainLayout>
  );
}
