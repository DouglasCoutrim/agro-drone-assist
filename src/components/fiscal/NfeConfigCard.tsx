import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CheckCircle2, FileCheck, KeyRound, Loader2, Save, Sprout, Stethoscope, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import { useViaCep } from "@/hooks/useViaCep";
import { toast } from "sonner";
import { EstadoErro } from "@/components/listagem/EstadoErro";

type Cfg = {
  habilitado: boolean;
  ambiente: "homologacao" | "producao";
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  inscricao_estadual: string;
  inscricao_municipal: string;
  regime_tributario: number;
  logradouro: string;
  numero: string;
  complemento: string;
  bairro: string;
  municipio: string;
  codigo_municipio: string;
  uf: string;
  cep: string;
  telefone: string;
  serie: number;
  natureza_operacao: string;
  informacoes_complementares: string;
  nfse_habilitado: boolean;
  nfse_item_lista_servico: string;
  nfse_codigo_tributario_municipio: string;
  nfse_codigo_cnae: string;
  nfse_aliquota: number | string;
  nfse_iss_retido: boolean;
  nfse_natureza_operacao: string;
  nfse_discriminacao_padrao: string;
  nfse_codigo_nbs: string;
  nfse_codigo_indop: string;
  nfse_ibs_cbs_class_trib: string;
  nfse_ibs_cbs_cst: string;
  mei: boolean;
  nfse_padrao: string;
  nfse_codigo_tributacao_nacional: string;
  nfse_regime_especial_tributacao: string;
  nfse_serie_dps: number | string;
};

const EMPTY: Cfg = {
  habilitado: false, ambiente: "homologacao",
  razao_social: "", nome_fantasia: "", cnpj: "", inscricao_estadual: "", inscricao_municipal: "",
  regime_tributario: 1, logradouro: "", numero: "", complemento: "", bairro: "", municipio: "",
  codigo_municipio: "", uf: "", cep: "", telefone: "", serie: 1, natureza_operacao: "Venda de mercadoria",
  informacoes_complementares: "",
  nfse_habilitado: false, nfse_item_lista_servico: "", nfse_codigo_tributario_municipio: "", nfse_codigo_cnae: "",
  nfse_aliquota: 0, nfse_iss_retido: false, nfse_natureza_operacao: "1", nfse_discriminacao_padrao: "",
  nfse_codigo_nbs: "115021000", nfse_codigo_indop: "100301", nfse_ibs_cbs_class_trib: "000001", nfse_ibs_cbs_cst: "000",
  mei: false, nfse_padrao: "nacional",
  nfse_codigo_tributacao_nacional: "", nfse_regime_especial_tributacao: "0", nfse_serie_dps: 1,
};

type AmbienteToken = "homologacao" | "producao";
type TokenInfo = { configurado: boolean; ultimos4: string | null };

const TOKENS_VAZIOS: Record<AmbienteToken, TokenInfo> = {
  homologacao: { configurado: false, ultimos4: null },
  producao: { configurado: false, ultimos4: null },
};

/**
 * Colunas lidas da view `nfe_config_publica` — a configuração fiscal sem os tokens da
 * Focus (esses ficam no Vault e só o servidor lê). O `proximo_numero` e o `id` ficam
 * de fora de propósito: não são do formulário.
 */
const COLUNAS_PUBLICAS = [
  "habilitado", "ambiente", "razao_social", "nome_fantasia", "cnpj", "inscricao_estadual",
  "inscricao_municipal", "regime_tributario", "logradouro", "numero", "complemento", "bairro",
  "municipio", "codigo_municipio", "uf", "cep", "telefone", "serie", "natureza_operacao",
  "informacoes_complementares", "nfse_habilitado", "nfse_item_lista_servico",
  "nfse_codigo_tributario_municipio", "nfse_codigo_cnae", "nfse_aliquota", "nfse_iss_retido",
  "nfse_natureza_operacao", "nfse_discriminacao_padrao", "nfse_codigo_nbs", "nfse_codigo_indop",
  "nfse_ibs_cbs_class_trib", "nfse_ibs_cbs_cst", "mei", "nfse_padrao",
  "nfse_codigo_tributacao_nacional", "nfse_regime_especial_tributacao", "nfse_serie_dps",
  "token_ultimos4_hom", "token_ultimos4_prod", "token_hom_configurado", "token_prod_configurado",
].join(", ");

function F({ label, k, cfg, set, ajuda, ...rest }: { label: string; k: keyof Cfg; cfg: Cfg; set: (k: keyof Cfg, v: any) => void; ajuda?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input value={String(cfg[k] ?? "")} onChange={(e) => set(k, e.target.value)} {...rest} />
      {ajuda && <p className="text-xs text-muted-foreground">{ajuda}</p>}
    </div>
  );
}

export function NfeConfigCard() {
  const { organization, loading: orgLoading, error: orgError } = useOrganization();
  const { fetchCep, loading: cepLoading } = useViaCep();
  const [cfg, setCfg] = useState<Cfg>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  const [saving, setSaving] = useState(false);
  const [tokens, setTokens] = useState<Record<AmbienteToken, TokenInfo>>(TOKENS_VAZIOS);
  const [tokenNovo, setTokenNovo] = useState<Record<AmbienteToken, string>>({ homologacao: "", producao: "" });
  const [salvandoToken, setSalvandoToken] = useState<AmbienteToken | null>(null);

  useEffect(() => {
    if (orgLoading) return;
    if (!organization?.id) {
      setLoadError(orgError ?? "Não foi possível identificar a empresa desta conta.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    (async () => {
      // A view ainda não está em types.ts (gerado a partir do banco), por isso o cast.
      const { data, error } = await (supabase.from as any)("nfe_config_publica")
        .select(COLUNAS_PUBLICAS)
        .eq("organization_id", organization.id)
        .maybeSingle();
      if (error) {
        console.error("Erro ao carregar a configuração fiscal:", error);
        // Erro de leitura não abre formulário vazio editável: salvar por
        // cima apagaria a configuração fiscal que continua no banco.
        setLoadError("Não foi possível carregar a configuração fiscal. Ela não foi apagada; tente novamente antes de editar ou salvar.");
        setLoading(false);
        return;
      }
      if (data) {
        const { token_ultimos4_hom, token_ultimos4_prod, token_hom_configurado, token_prod_configurado, ...fiscal } = data as Record<string, unknown>;
        const clean = Object.fromEntries(Object.entries(fiscal).map(([k, v]) => [k, v ?? ""]));
        setCfg({ ...EMPTY, ...(clean as any) });
        setTokens({
          homologacao: { configurado: Boolean(token_hom_configurado), ultimos4: (token_ultimos4_hom as string) ?? null },
          producao: { configurado: Boolean(token_prod_configurado), ultimos4: (token_ultimos4_prod as string) ?? null },
        });
      }
      setLoading(false);
    })();
  }, [organization?.id, orgLoading, orgError, tentativa]);

  /**
   * Troca do token da Focus. O valor vai para a Edge Function `nfe-token`, que valida na
   * Focus antes de gravar no Vault — o token não volta para a tela, só os 4 últimos dígitos.
   */
  const salvarToken = async (ambiente: AmbienteToken) => {
    const token = tokenNovo[ambiente].trim();
    if (token.length < 8) return;
    setSalvandoToken(ambiente);
    const { data, error } = await supabase.functions.invoke("nfe-token", {
      body: { action: "salvar", ambiente, token },
    });
    setSalvandoToken(null);
    if (error || !data?.success) {
      let msg = data?.error || error?.message || "Não foi possível salvar o token.";
      try { const b = await (error as any)?.context?.json?.(); msg = b?.error || msg; } catch { /* mantém a mensagem original */ }
      toast.error("Token não salvo", { description: msg, duration: 10000 });
      return;
    }
    setTokenNovo((t) => ({ ...t, [ambiente]: "" }));
    setTokens((t) => ({ ...t, [ambiente]: { configurado: true, ultimos4: data?.ultimos4 ?? token.slice(-4) } }));
    toast.success("Token salvo no servidor");
  };

  const set = <K extends keyof Cfg>(k: K, v: Cfg[K]) => setCfg((c) => ({ ...c, [k]: v }));

  const aplicarPresetPulverizacaoAgricola = () => {
    setCfg((c) => ({
      ...c,
      nfse_item_lista_servico: "07.16",
      // 1401 é o código municipal normalmente associado ao item 14.01;
      // não pode ser carregado junto com o item rural 07.16.
      nfse_codigo_tributario_municipio: "",
      nfse_codigo_nbs: "1.1901.10.00",
    }));
    toast.success("Correlação fiscal aplicada", {
      description: "Pulverização agrícola: LC 116 07.16 + NBS 1.1901.10.00. Confirme o cTribNac com o contador e salve a configuração.",
    });
  };

  const onCep = async (cep: string) => {
    set("cep", cep);
    const r = await fetchCep(cep);
    if (r) setCfg((c) => ({ ...c, logradouro: r.logradouro || c.logradouro, bairro: r.bairro || c.bairro, municipio: r.localidade, uf: r.uf, codigo_municipio: r.ibge || c.codigo_municipio }));
  };

  const [diagnosing, setDiagnosing] = useState(false);
  const [diag, setDiag] = useState<{ ok: boolean; texto: string }[] | null>(null);
  const diagnosticar = async () => {
    setDiagnosing(true);
    const { data, error } = await supabase.functions.invoke("emitir-nfe-venda", { body: { action: "diagnosticar" } });
    setDiagnosing(false);
    if (error && !data) { toast.error("Não foi possível testar: " + error.message); return; }
    setDiag(data?.itens || []);
  };

  const save = async () => {
    if (!organization?.id) return;
    if (cfg.habilitado && cfg.cnpj.replace(/\D/g, "").length !== 14) return toast.error("Informe um CNPJ válido do emitente");
    if (cfg.nfse_habilitado && String(cfg.nfse_codigo_tributacao_nacional || "").replace(/\D/g, "").length !== 6) {
      return toast.error("Informe o código de tributação nacional (cTribNac) com 6 dígitos para ativar a NFS-e");
    }
    setSaving(true);
    const payload: Record<string, unknown> = { ...cfg, organization_id: organization.id };
    for (const k of Object.keys(payload)) if (payload[k] === "") payload[k] = null;
    payload.serie = Number(cfg.serie) || 1;
    payload.regime_tributario = Number(cfg.regime_tributario);
    payload.nfse_aliquota = Number(cfg.nfse_aliquota) || 0;
    payload.nfse_natureza_operacao = cfg.nfse_natureza_operacao || "1";
    payload.natureza_operacao = cfg.natureza_operacao || "Venda de mercadoria";
    payload.nfse_padrao = "nacional";
    payload.nfse_serie_dps = Number(cfg.nfse_serie_dps) || 1;
    payload.nfse_regime_especial_tributacao = cfg.nfse_regime_especial_tributacao || "0";
    payload.nfse_codigo_tributacao_nacional = String(cfg.nfse_codigo_tributacao_nacional || "").replace(/\D/g, "") || null;
    const { error } = await supabase.from("nfe_config").upsert(payload as any, { onConflict: "organization_id" });
    setSaving(false);
    if (error) toast.error("Erro ao salvar configuração fiscal: " + error.message);
    else toast.success("Configuração fiscal salva");
  };

  if (loading || orgLoading) return null;
  if (loadError) return (
    <Card className="max-w-2xl"><CardContent className="pt-6">
      <EstadoErro mensagem={loadError} aoTentarNovamente={() => setTentativa((t) => t + 1)} />
    </CardContent></Card>
  );


  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2"><FileCheck className="h-5 w-5 text-primary" /> Nota Fiscal (NF-e)</CardTitle>
          <Badge variant={cfg.ambiente === "producao" ? "default" : "secondary"}>
            {cfg.ambiente === "producao" ? "Produção" : "Homologação (testes)"}
          </Badge>
        </div>
        <CardDescription>Dados do emitente e integração com a Focus NFe para emitir notas de venda de produtos.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between rounded-lg border p-3">
          <div>
            <p className="font-medium text-sm">Emissão de NF-e ativada</p>
            <p className="text-xs text-muted-foreground">Libera o botão "Emitir NF-e" nas vendas.</p>
          </div>
          <Switch checked={cfg.habilitado} onCheckedChange={(v) => set("habilitado", v)} />
        </div>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Integração Focus NFe</h3>
          <div className="space-y-1.5">
            <Label>Ambiente</Label>
            <p className="text-xs text-muted-foreground">Homologação é só para testar, sem valor fiscal. Produção emite nota de verdade.</p>
            <Select value={cfg.ambiente} onValueChange={(v) => set("ambiente", v as Cfg["ambiente"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="homologacao">Homologação — testes sem valor fiscal</SelectItem>
                <SelectItem value="producao">Produção — notas com valor fiscal</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["homologacao", "producao"] as AmbienteToken[]).map((amb) => (
              <div key={amb} className="space-y-1.5 rounded-lg border p-3">
                <Label>Token de {amb === "producao" ? "produção" : "homologação"}</Label>
                <p className="text-xs text-muted-foreground">
                  {tokens[amb].configurado
                    ? `Token configurado, terminando em ${tokens[amb].ultimos4 ?? "----"}`
                    : "Nenhum token cadastrado ainda"}
                </p>
                <Input
                  type="password"
                  autoComplete="off"
                  placeholder={tokens[amb].configurado ? "Cole o novo token para substituir" : "Cole o token da Focus"}
                  value={tokenNovo[amb]}
                  onChange={(e) => setTokenNovo((t) => ({ ...t, [amb]: e.target.value }))}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  disabled={salvandoToken === amb || tokenNovo[amb].trim().length < 8}
                  onClick={() => salvarToken(amb)}
                >
                  {salvandoToken === amb
                    ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    : <KeyRound className="mr-1.5 h-3.5 w-3.5" />}
                  {tokens[amb].configurado ? "Substituir token" : "Salvar token"}
                </Button>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            O token fica guardado no servidor e não volta mais para a tela: só o começo do texto é mostrado.
            O certificado digital A1 deve ser enviado diretamente no painel da Focus.
          </p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Emitente</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <F cfg={cfg} set={set} label="Razão social" k="razao_social" />
            <F cfg={cfg} set={set} label="Nome fantasia" k="nome_fantasia" />
            <F cfg={cfg} set={set} label="CNPJ" k="cnpj" inputMode="numeric" />
            <F cfg={cfg} set={set} label="Inscrição estadual" k="inscricao_estadual" />
            <F cfg={cfg} set={set} label="Inscrição municipal" k="inscricao_municipal" />
            <div className="space-y-1.5">
              <Label>Regime tributário</Label>
              <p className="text-xs text-muted-foreground">Como a empresa paga imposto hoje. Na dúvida, confirme com o contador.</p>
              <Select value={String(cfg.regime_tributario)} onValueChange={(v) => set("regime_tributario", Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 — Simples Nacional</SelectItem>
                  <SelectItem value="2">2 — Simples Nacional (excesso de sublimite)</SelectItem>
                  <SelectItem value="3">3 — Regime Normal</SelectItem>
                </SelectContent>
              </Select>
            <div className="flex items-center justify-between rounded-lg border p-3 sm:col-span-2">
              <div>
                <p className="font-medium text-sm">Empresa é MEI</p>
                <p className="text-xs text-muted-foreground">Microempreendedor Individual: ISS fica 0% (pago no DAS) e a NFS-e é emitida pelo Emissor Nacional.</p>
              </div>
              <Switch checked={cfg.mei} onCheckedChange={(v) => setCfg((c) => ({ ...c, mei: v, ...(v ? { nfse_aliquota: 0, regime_tributario: 1 } : {}) }))} />
            </div>
          </div>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Endereço do emitente</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>CEP {cepLoading && <Loader2 className="inline h-3 w-3 animate-spin" />}</Label>
              <Input value={cfg.cep} onChange={(e) => set("cep", e.target.value)} onBlur={(e) => onCep(e.target.value)} inputMode="numeric" />
            </div>
            <div className="sm:col-span-2"><F cfg={cfg} set={set} label="Logradouro" k="logradouro" /></div>
            <F cfg={cfg} set={set} label="Número" k="numero" />
            <F cfg={cfg} set={set} label="Complemento" k="complemento" />
            <F cfg={cfg} set={set} label="Bairro" k="bairro" />
            <F cfg={cfg} set={set} label="Município" k="municipio" />
            <F cfg={cfg} set={set} label="UF" k="uf" maxLength={2} />
            <F cfg={cfg} set={set} label="Código IBGE" k="codigo_municipio" ajuda="Código da cidade na tabela do IBGE. Preenche sozinho ao buscar o CEP." inputMode="numeric" />
            <F cfg={cfg} set={set} label="Telefone" k="telefone" />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Padrões da nota</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <F cfg={cfg} set={set} label="Série" k="serie" ajuda="Número da série das notas. Só mude se o contador pedir." type="number" min={1} />
            <div className="sm:col-span-2"><F cfg={cfg} set={set} label="Natureza da operação" k="natureza_operacao" ajuda="Texto curto que aparece na nota, ex.: Venda de mercadoria." /></div>
          </div>
          <div className="space-y-1.5">
            <Label>Informações complementares (saem em todas as notas)</Label>
            <Textarea rows={3} value={cfg.informacoes_complementares} onChange={(e) => set("informacoes_complementares", e.target.value)}
              placeholder="Ex.: Documento emitido por ME ou EPP optante pelo Simples Nacional." />
          </div>
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <p className="font-medium text-sm">Emissão de NFS-e (serviços) ativada</p>
              <p className="text-xs text-muted-foreground">Libera a emissão de nota de serviço a partir das ordens de serviço. Usa o mesmo token e certificado da Focus.</p>
            </div>
            <Switch checked={cfg.nfse_habilitado} onCheckedChange={(v) => set("nfse_habilitado", v)} />
          </div>
          <div className="space-y-1.5">
            <Label>Emissor da NFS-e</Label>
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs text-muted-foreground">
              A NFS-e é emitida pelo <strong>Emissor Nacional (Portal Nacional / DPS)</strong> via Focus NFe.
              A emissão pelo webservice da prefeitura não é mais utilizada para novas notas.
            </div>
          </div>
          <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2">
            <div className="flex items-start gap-2">
              <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="space-y-1">
                <p className="text-sm font-medium">Pulverização agrícola com drones</p>
                <p className="text-xs text-muted-foreground">
                  Use a correlação rural <strong>07.16 + 1.1901.10.00</strong> e confirme o código de
                  tributação nacional (cTribNac, 6 dígitos) com o contador. O preset não substitui
                  essa definição.
                </p>
              </div>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={aplicarPresetPulverizacaoAgricola}>
              Aplicar correlação agrícola
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <F cfg={cfg} set={set} label="Código de tributação nacional (cTribNac) *" k="nfse_codigo_tributacao_nacional" ajuda="Código nacional do serviço, com 6 dígitos. Confirme com o contador: sem ele a NFS-e não emite." inputMode="numeric" placeholder="6 dígitos — ex.: 071601" />
            <F cfg={cfg} set={set} label="Item da lista de serviço (LC 116)" k="nfse_item_lista_servico" ajuda="Item da lista nacional de serviços que combina com o que você faz. O contador confirma." placeholder="Ex.: 07.16 (correlação)" />
            <F cfg={cfg} set={set} label="Código de tributação municipal (cTribMun)" k="nfse_codigo_tributario_municipio" ajuda="Código da prefeitura, quando ela exige. Se não souber, deixe vazio e pergunte ao contador." placeholder="3 dígitos (opcional)" />
            <F cfg={cfg} set={set} label="Série da DPS" k="nfse_serie_dps" type="number" min={1} max={49999} />
            <F cfg={cfg} set={set} label="CNAE" k="nfse_codigo_cnae" ajuda="Atividade principal da empresa, a mesma do cartão CNPJ." inputMode="numeric" />
            <F cfg={cfg} set={set} label="Código NBS" k="nfse_codigo_nbs" ajuda="Classificação nacional do serviço. Só preencha com o código que o contador passar." inputMode="numeric" placeholder="Ex.: 1.1901.10.00" />
            <F cfg={cfg} set={set} label="Indicador da operação (INDOP)" k="nfse_codigo_indop" ajuda="Indica onde o serviço foi prestado para fins de imposto. Preencha só com orientação do contador." inputMode="numeric" placeholder="Ex.: 100301" />
            <F cfg={cfg} set={set} label="Classificação tributária IBS/CBS" k="nfse_ibs_cbs_class_trib" ajuda="Código da reforma tributária (IBS/CBS). Se o contador ainda não passou, deixe como está." inputMode="numeric" placeholder="Ex.: 000001" />
            <F cfg={cfg} set={set} label="CST IBS/CBS" k="nfse_ibs_cbs_cst" ajuda="Situação tributária do IBS/CBS. Se o contador ainda não passou, deixe como está." inputMode="numeric" placeholder="Ex.: 000" />
            <div className="space-y-1.5">
              <Label>Regime especial de tributação</Label>
              <Select value={cfg.nfse_regime_especial_tributacao} onValueChange={(v) => set("nfse_regime_especial_tributacao", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0 — Nenhum</SelectItem>
                  <SelectItem value="1">1 — Ato Cooperado (Cooperativa)</SelectItem>
                  <SelectItem value="2">2 — Estimativa</SelectItem>
                  <SelectItem value="3">3 — Microempresa Municipal</SelectItem>
                  <SelectItem value="4">4 — Notário ou Registrador</SelectItem>
                  <SelectItem value="5">5 — Profissional Autônomo</SelectItem>
                  <SelectItem value="6">6 — Sociedade de Profissionais</SelectItem>
                  <SelectItem value="9">9 — Outros</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Tributação do ISSQN</Label>
              <Select value={cfg.nfse_natureza_operacao} onValueChange={(v) => set("nfse_natureza_operacao", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">1 — Operação tributável</SelectItem>
                  <SelectItem value="2">2 — Imunidade</SelectItem>
                  <SelectItem value="3">3 — Exportação de serviço</SelectItem>
                  <SelectItem value="4">4 — Não incidência</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <F cfg={cfg} set={set} label="Alíquota ISS (%) — estimativa local" k="nfse_aliquota" type="number" step="0.01" min={0} />
            <div className="flex items-center justify-between rounded-lg border p-3">
              <Label>ISS retido pelo tomador</Label>
              <Switch checked={cfg.nfse_iss_retido} onCheckedChange={(v) => set("nfse_iss_retido", v)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Discriminação padrão do serviço (opcional)</Label>
            <Textarea rows={2} maxLength={1000} value={cfg.nfse_discriminacao_padrao} onChange={(e) => set("nfse_discriminacao_padrao", e.target.value)}
              placeholder="Se vazio, usa os serviços lançados na OS. Limite de 1000 caracteres na NFS-e Nacional." />
          </div>
        </section>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={save} disabled={saving} className="w-full sm:w-auto">
            {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
            Salvar configuração fiscal
          </Button>
          <Button variant="outline" onClick={diagnosticar} disabled={diagnosing} className="w-full sm:w-auto">
            {diagnosing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Stethoscope className="mr-2 h-4 w-4" />}
            Testar conexão e diagnosticar
          </Button>
        </div>
        {diag && (
          <ul className="space-y-1.5 rounded-lg border p-3 text-sm">
            {diag.map((d, i) => (
              <li key={i} className="flex items-start gap-2">
                {d.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />}
                <span>{d.texto}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
