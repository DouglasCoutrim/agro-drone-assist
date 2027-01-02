import { useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Save, Trash2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { COPILOT_ENABLED_QUERY_KEY } from "@/hooks/useCopilotEnabled";
import { useOrganization } from "@/hooks/useOrganization";
import { EstadoErro } from "@/components/listagem/EstadoErro";
import copilotMascot from "@/assets/copilot-mascot.gif";

export function AiAgentConfigCard() {
  const queryClient = useQueryClient();
  const { loading: orgLoading } = useOrganization();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [model, setModel] = useState("nvidia/nemotron-3-ultra-550b-a55b:free");
  const [avisoModelo, setAvisoModelo] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testedAt, setTestedAt] = useState<string | null>(null);

  const refreshCopilotVisibility = () => queryClient.invalidateQueries({ queryKey: COPILOT_ENABLED_QUERY_KEY });

  const load = async () => {
    setLoading(true);
    setLoadError(null);
    const { data, error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "get" } });
    if (error || data?.error) setLoadError("Não foi possível carregar a configuração do Copiloto. Ela não foi apagada; tente novamente antes de editar.");
    else {
      setModel(data.settings?.model || "nvidia/nemotron-3-ultra-550b-a55b:free");
      setAvisoModelo(data.settings?.aviso_modelo || null);
      setHint(data.settings?.key_hint || null);
      setConfigured(Boolean(data.settings?.configured));
      setEnabled(Boolean(data.settings?.enabled));
      setTestedAt(data.settings?.last_tested_at || null);
    }
    setLoading(false);
  };
  useEffect(() => { if (!orgLoading) load(); }, [orgLoading]);

  const save = async () => {
    if (!key.trim()) { toast.error("Informe a chave da empresa para testar e salvar."); return; }
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "save", api_key: key.trim(), model } });
    setBusy(false);
    if (error || data?.error) {
      toast.error(data?.error || error?.message || "Não foi possível validar a chave");
      return;
    }
    setKey("");
    if (data.model) setModel(data.model);
    setAvisoModelo(data.aviso_modelo || null);
    setHint(data.key_hint || "chave salva e protegida");
    setConfigured(true);
    setEnabled(Boolean(data.enabled));
    setTestedAt(new Date().toISOString());
    await refreshCopilotVisibility();
    toast.success(data.enabled
      ? "Chave atualizada. O Copiloto continua habilitado."
      : "Chave salva e validada. Ative o Copiloto para exibi-lo no sistema.");
  };

  const toggleEnabled = async (next: boolean) => {
    if (next && !configured) {
      toast.error("Configure e salve a chave da API antes de habilitar o Copiloto.");
      return;
    }
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "set_enabled", enabled: next } });
    setBusy(false);
    if (error || data?.error) {
      toast.error(data?.error || error?.message || "Não foi possível alterar a habilitação do Copiloto");
      return;
    }
    setEnabled(Boolean(data.enabled));
    await refreshCopilotVisibility();
    toast.success(data.enabled
      ? "Copiloto habilitado. O menu, o botão flutuante e a página ficaram disponíveis."
      : "Copiloto desabilitado. O acesso ficou oculto no sistema.");
  };

  const remove = async () => {
    if (!window.confirm("Remover a configuração de IA desta empresa? O Copiloto também será desabilitado.")) return;
    setBusy(true);
    const { error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "remove" } });
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      setHint(null);
      setTestedAt(null);
      setConfigured(false);
      setEnabled(false);
      await refreshCopilotVisibility();
      toast.success("Configuração removida e Copiloto desabilitado.");
    }
  };

  return (
    <Card className="shadow-soft max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><img src={copilotMascot} alt="" className="h-7 w-7 object-contain" />LivreOS Copiloto</CardTitle>
        <p className="text-sm text-muted-foreground">
          Uma chave OpenRouter por empresa. A chave fica criptografada no servidor e nunca é exibida completa.
          O Copiloto só aparece no sistema depois de habilitado aqui e só pode ser habilitado com a chave configurada.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading || orgLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : loadError ? (
          <EstadoErro mensagem={loadError} aoTentarNovamente={load} />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {configured
                ? <Badge variant="secondary"><CheckCircle2 className="mr-1 h-3 w-3" />Chave configurada</Badge>
                : <Badge variant="outline">Chave não configurada</Badge>}
              {enabled
                ? <Badge><CheckCircle2 className="mr-1 h-3 w-3" />Habilitado</Badge>
                : <Badge variant="outline">Desabilitado</Badge>}
              {testedAt && <span className="text-xs text-muted-foreground">Teste realizado</span>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-model">Modelo OpenRouter</Label>
              <Input id="ai-model" value={model} readOnly aria-readonly="true" />
              <p className="text-xs text-muted-foreground">O Copiloto usa sempre o Nemotron, sem sorteio de modelo a cada mensagem.</p>
              {avisoModelo && <p className="text-xs text-amber-600 dark:text-amber-400" role="status">{avisoModelo}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="ai-key">Chave da API da empresa</Label>
              <div className="flex gap-2">
                <Input
                  id="ai-key"
                  type={show ? "text" : "password"}
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder={hint || "sk-or-v1-..."}
                  autoComplete="off"
                />
                <Button type="button" variant="outline" size="icon" onClick={() => setShow((v) => !v)} aria-label={show ? "Ocultar chave" : "Mostrar chave"}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button onClick={save} disabled={busy || !key.trim()}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Testar e salvar chave
              </Button>
              {configured && (
                <Button variant="outline" onClick={remove} disabled={busy}>
                  <Trash2 className="mr-2 h-4 w-4 text-destructive" />Remover chave
                </Button>
              )}
            </div>

            <div className="flex items-start justify-between gap-3 rounded-lg border p-3">
              <div className="space-y-1">
                <Label htmlFor="ai-enabled" className="text-sm font-medium">Habilitar LivreOS Copiloto</Label>
                <p className="text-xs text-muted-foreground">
                  {configured
                    ? "Enquanto desabilitado, o Copiloto não aparece no menu, no botão flutuante nem pode ser aberto pela página."
                    : "Salve a chave da API acima para liberar a habilitação do Copiloto."}
                </p>
              </div>
              <Switch
                id="ai-enabled"
                checked={enabled}
                onCheckedChange={toggleEnabled}
                disabled={busy || !configured}
              />
            </div>

            <p className="text-xs text-muted-foreground"><KeyRound className="mr-1 inline h-3 w-3" />O consumo é feito na conta OpenRouter da sua empresa.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
