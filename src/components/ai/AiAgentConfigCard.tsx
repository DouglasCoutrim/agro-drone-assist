import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Save, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export function AiAgentConfigCard() {
  const [model, setModel] = useState("openrouter/free");
  const [key, setKey] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [testedAt, setTestedAt] = useState<string | null>(null);
  const load = async () => {
    const { data, error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "get" } });
    if (error || data?.error) toast.error(data?.error || error?.message || "Não foi possível carregar o agente");
    else { setModel(data.settings?.model || "openrouter/free"); setHint(data.settings?.key_hint || null); setTestedAt(data.settings?.last_tested_at || null); }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);
  const save = async () => {
    if (!key.trim()) { toast.error("Informe a chave da empresa para testar e salvar."); return; }
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "save", api_key: key.trim(), model: model.trim() } });
    setBusy(false);
    if (error || data?.error) toast.error(data?.error || error?.message || "Não foi possível validar a chave");
    else { setKey(""); setHint("chave salva e protegida"); setTestedAt(new Date().toISOString()); toast.success("Agente conectado à conta da empresa."); }
  };
  const remove = async () => { if (!window.confirm("Remover a configuração de IA desta empresa?")) return; setBusy(true); const { error } = await supabase.functions.invoke("ai-agent-config", { body: { action: "remove" } }); setBusy(false); if (error) toast.error(error.message); else { setHint(null); setTestedAt(null); toast.success("Configuração removida."); } };
  return <Card className="shadow-soft max-w-2xl"><CardHeader><CardTitle className="flex items-center gap-2"><Bot className="h-5 w-5 text-primary" />LivreOS Copiloto</CardTitle><p className="text-sm text-muted-foreground">Uma chave OpenRouter por empresa. A chave fica criptografada no servidor e nunca é exibida completa.</p></CardHeader><CardContent className="space-y-4">{loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><div className="flex items-center gap-2">{hint ? <Badge variant="secondary"><CheckCircle2 className="mr-1 h-3 w-3" />Configurado</Badge> : <Badge variant="outline">Não configurado</Badge>}{testedAt && <span className="text-xs text-muted-foreground">Teste realizado</span>}</div><div className="space-y-2"><Label htmlFor="ai-model">Modelo OpenRouter</Label><Input id="ai-model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="openrouter/free" /><p className="text-xs text-muted-foreground">Informe o identificador do modelo disponível na sua conta OpenRouter.</p></div><div className="space-y-2"><Label htmlFor="ai-key">Chave da API da empresa</Label><div className="flex gap-2"><Input id="ai-key" type={show ? "text" : "password"} value={key} onChange={(e) => setKey(e.target.value)} placeholder={hint || "sk-or-v1-..."} autoComplete="off" /><Button type="button" variant="outline" size="icon" onClick={() => setShow((v) => !v)} aria-label={show ? "Ocultar chave" : "Mostrar chave"}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</Button></div></div><div className="flex flex-wrap gap-2"><Button onClick={save} disabled={busy || !key.trim()}><Save className="mr-2 h-4 w-4" />{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Testar e salvar"}</Button>{hint && <Button variant="outline" onClick={remove} disabled={busy}><Trash2 className="mr-2 h-4 w-4" />Remover chave</Button>}</div><p className="text-xs text-muted-foreground"><KeyRound className="mr-1 inline h-3 w-3" />O consumo é feito na conta OpenRouter da sua empresa.</p></>}</CardContent></Card>;
}
