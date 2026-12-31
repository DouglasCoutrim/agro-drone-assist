import { useCallback, useEffect, useMemo, useState } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { AlertTriangle, Download, FileText, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import { formatCurrency, todayDateInput } from "@/lib/formatters";
import { FiscalHeader, NotaStatusBadge, fiscalErrorMessage } from "@/components/fiscal/fiscalShared";
import { contarNotas, documentoExibicao, notaComErro, notaCorrespondeBusca } from "@/lib/ux-indicadores";
import { toast } from "sonner";
import { EstadoErro } from "@/components/listagem/EstadoErro";

const TIPOS: Record<string, string> = {
  venda: "NF-e de venda", devolucao_venda: "Devolução de venda", devolucao_compra: "Devolução de compra", nfse: "NFS-e", nfe: "NF-e",
};

function tipoNota(n: any): string {
  if (n.tipo === "nfse") return "nfse";
  if (n.tipo_operacao) return n.tipo_operacao;
  if (n.venda_id) return "venda";
  if (String(n.referencia || "").includes("-devcompra-")) return "devolucao_compra";
  return "nfe";
}

const hoje = todayDateInput();
const inicioMes = `${hoje.slice(0, 7)}-01`;

export default function NotasFiscais() {
  const { organization } = useOrganization();
  const [notas, setNotas] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [tipo, setTipo] = useState("todos");
  const [status, setStatus] = useState("todos");
  const [de, setDe] = useState(inicioMes);
  const [ate, setAte] = useState(hoje);
  const [sel, setSel] = useState<any>(null);
  const [busca, setBusca] = useState("");
  const [atualizandoId, setAtualizandoId] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    if (!organization?.id) return;
    setLoading(true);
    setErro(false);
    try {
      const { data, error } = await supabase.from("nota_fiscal_emitida").select("*").eq("organization_id", organization.id)
        .gte("created_at", `${de}T00:00:00`).lte("created_at", `${ate}T23:59:59`).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      setNotas(data || []);
    } catch (err) {
      console.error("Erro ao carregar notas fiscais:", err);
      toast.error("Não foi possível carregar as notas fiscais.");
      setErro(true);
      setNotas([]);
    } finally {
      setLoading(false);
    }
  }, [organization?.id, de, ate]);

  useEffect(() => { carregar(); }, [carregar]);

  const contadores = useMemo(() => contarNotas(notas), [notas]);
  const lista = useMemo(() => notas.filter((n) =>
    (tipo === "todos" || tipoNota(n) === tipo)
    && (status === "todos" || (status === "erro" ? notaComErro(n) : n.status === status))
    && notaCorrespondeBusca(n, busca)
  ), [notas, tipo, status, busca]);

  // "Reenviar" no sentido seguro: reconsultar a situação na Focus (ação
  // "consultar" já suportada pelas funções de emissão). Reemitir nota
  // rejeitada não tem suporte genérico no backend, então não há botão disso.
  const atualizarStatus = async (n: { id: string }) => {
    const t = tipoNota(n);
    const funcao = t === "nfse" ? "emitir-nfse-os"
      : t === "devolucao_venda" ? "emitir-devolucao-venda"
      : t === "devolucao_compra" ? "emitir-devolucao-compra"
      : "emitir-nfe-venda";
    setAtualizandoId(n.id);
    try {
      const { data, error } = await supabase.functions.invoke(funcao, { body: { action: "consultar", nf_id: n.id } });
      if (error || data?.error) {
        toast.error(await fiscalErrorMessage(error, data, "Não foi possível atualizar a situação da nota."));
        return;
      }
      toast.success("Situação da nota atualizada.");
      await carregar();
    } finally {
      setAtualizandoId(null);
    }
  };

  const acoesNota = (n: { id: string; xml_url?: string | null; pdf_url?: string | null; status: string }) => (
    <div className="flex flex-wrap gap-1" onClick={(e) => e.stopPropagation()}>
      {n.xml_url && <Button size="sm" variant="ghost" className="min-h-11 px-2 text-xs sm:min-h-11" asChild><a href={n.xml_url} target="_blank" rel="noreferrer"><Download className="mr-1.5 h-[18px] w-[18px]" />XML</a></Button>}
      {n.pdf_url && <Button size="sm" variant="ghost" className="min-h-11 px-2 text-xs sm:min-h-11" asChild><a href={n.pdf_url} target="_blank" rel="noreferrer"><FileText className="mr-1 h-4 w-4" />Baixar DANFE</a></Button>}
      {(n.status === "processando" || notaComErro(n)) && (
        <Button size="sm" variant="ghost" className="min-h-11 px-2 text-xs sm:min-h-11" disabled={atualizandoId === n.id} onClick={() => atualizarStatus(n)}>
          {atualizandoId === n.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />}Atualizar status
        </Button>
      )}
    </div>
  );

  return (
    <MainLayout>
      <div className="space-y-4 py-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <FiscalHeader titulo="Notas Fiscais" operacao="Todas as notas emitidas" />
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" asChild><Link to="/fiscal/nfse">Nova NFS-e</Link></Button>
            <Button size="sm" className="gradient-primary shadow-soft" asChild><Link to="/fiscal/nfe/venda"><Plus className="mr-1.5 h-3.5 w-3.5" />Emitir NF-e de venda</Link></Button>
          </div>
        </div>

        <PainelOrdenavel tela="notas-fiscais">

        <div data-bloco="filtros" data-rotulo="Filtros">
        <Card>
          <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1.5 lg:col-span-2"><Label>Buscar</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder="Número, cliente, CPF/CNPJ ou chave" value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div></div>
            <div className="space-y-1.5"><Label>Tipo</Label>
              <Select value={tipo} onValueChange={setTipo}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="todos">Todos</SelectItem>{Object.entries(TIPOS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label>Status</Label>
              <Select value={status} onValueChange={setStatus}><SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos</SelectItem>
                  <SelectItem value="erro">Com erro (rejeitada/denegada)</SelectItem>
                  {["processando", "autorizado", "rejeitado", "cancelado"].map((s) => <SelectItem key={s} value={s}><NotaStatusBadge status={s} /></SelectItem>)}
                </SelectContent>
              </Select></div>
            <div className="space-y-1.5"><Label>De</Label><Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>Até</Label><Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></div>
          </CardContent>
        </Card>
        </div>

        <div className="flex flex-wrap gap-2" aria-label="Resumo de notas que exigem atenção">
          <Button type="button" size="sm" variant={status === "erro" ? "destructive" : "ghost"} onClick={() => setStatus(status === "erro" ? "todos" : "erro")}>
            <AlertTriangle className="mr-1.5 h-4 w-4" />Com erro: {contadores.comErro}
          </Button>
          <Button type="button" size="sm" variant={status === "processando" ? "secondary" : "ghost"} onClick={() => setStatus(status === "processando" ? "todos" : "processando")}>
            <Loader2 className="mr-1.5 h-4 w-4" />Processando: {contadores.processando}
          </Button>
          <span className="self-center text-sm text-muted-foreground">{lista.length} nota(s) na lista</span>
        </div>

        <div data-bloco="lista" data-rotulo="Notas emitidas">
        <Card>
          <CardContent className="p-0">
            {loading ? <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : erro ? (
              <EstadoErro mensagem="Não foi possível carregar as notas fiscais." aoTentarNovamente={carregar} />
            ) : (
              <>
              <ul className="space-y-3 p-3 md:hidden" aria-label="Notas em cartões">
                {lista.map((n) => (
                  <li key={n.id} className="rounded-2xl border border-emerald-950/[0.08] bg-white p-4 shadow-[0_1px_2px_rgba(3,20,15,0.04),0_18px_44px_-34px_rgba(3,20,15,0.45)]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold tabular-nums text-primary">{TIPOS[tipoNota(n)]}{n.numero ? ` ${n.numero}` : ""}</p>
                        <h3 className="mt-1 break-words text-base font-bold leading-snug">{n.cliente_nome || "Cliente não informado"}</h3>
                      </div>
                      <p className="shrink-0 text-base font-bold tabular-nums">{formatCurrency(Number(n.valor_total || 0))}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                      <NotaStatusBadge status={n.status} />
                      <span>{new Date(n.created_at).toLocaleDateString("pt-BR")}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border/70 pt-2">
                      <Button type="button" size="sm" className="min-h-11 flex-1 gradient-primary sm:min-h-11" onClick={() => setSel(n)}>Ver detalhes</Button>
                      {acoesNota(n)}
                    </div>
                  </li>
                ))}
                {!lista.length && <li className="p-6 text-center text-sm text-muted-foreground">{busca || status !== "todos" || tipo !== "todos" ? "Nenhuma nota encontrada com esses filtros." : "Nenhuma nota no período."}</li>}
              </ul>
              <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-muted/50 text-xs text-muted-foreground">
                  <tr><th className="p-3 text-left">Número</th><th className="p-3 text-left">Tipo</th><th className="p-3 text-left">Cliente / fornecedor</th><th className="p-3 text-left">Data</th><th className="p-3 text-right">Valor</th><th className="p-3 text-left">Status</th><th className="p-3 text-right">Ações</th></tr>
                </thead>
                <tbody>
                  {lista.map((n) => (
                    <tr key={n.id} className="border-t cursor-pointer hover:bg-muted/40" onClick={() => setSel(n)}>
                      <td className="p-3 font-mono">{n.numero || "-"}</td>
                      <td className="p-3">{TIPOS[tipoNota(n)]}</td>
                      <td className="p-3">{n.cliente_nome || "-"}</td>
                      <td className="p-3">{new Date(n.created_at).toLocaleDateString("pt-BR")}</td>
                      <td className="p-3 text-right">{formatCurrency(Number(n.valor_total || 0))}</td>
                      <td className="p-3"><NotaStatusBadge status={n.status} /></td>
                      <td className="p-3"><div className="flex justify-end">{acoesNota(n)}</div></td>
                    </tr>
                  ))}
                  {!lista.length && <tr><td colSpan={7} className="p-6 text-center text-muted-foreground">{busca || status !== "todos" || tipo !== "todos" ? "Nenhuma nota encontrada com esses filtros." : "Nenhuma nota no período."}</td></tr>}
                </tbody>
              </table>
              </div>
              </>
            )}
          </CardContent>
        </Card>
        </div>
        </PainelOrdenavel>
      </div>

      <Sheet open={!!sel} onOpenChange={(o) => !o && setSel(null)}>
        <SheetContent className="overflow-y-auto">
          {sel && (<>
            <SheetHeader><SheetTitle>{TIPOS[tipoNota(sel)]} {sel.numero || ""}</SheetTitle></SheetHeader>
            <div className="mt-4 space-y-3 text-sm">
              <NotaStatusBadge status={sel.status} />
              <p><span className="text-muted-foreground">Cliente / fornecedor: </span>{sel.cliente_nome || "-"}</p>
              <p><span className="text-muted-foreground">CPF/CNPJ: </span>{documentoExibicao(sel.cliente_cpf_cnpj)}</p>
              <p><span className="text-muted-foreground">Valor: </span>{formatCurrency(Number(sel.valor_total || 0))}</p>
              <p><span className="text-muted-foreground">Ambiente: </span>{sel.ambiente === "producao" ? "Produção" : "Homologação"}</p>
              {sel.chave_acesso && <p className="font-mono text-xs break-all"><span className="text-muted-foreground font-sans">Chave: </span>{sel.chave_acesso}</p>}
              {sel.protocolo && <p><span className="text-muted-foreground">Protocolo: </span>{sel.protocolo}</p>}
              {sel.motivo_rejeicao && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-destructive">{sel.motivo_rejeicao}</p>}
              <div className="flex gap-2">
                {sel.xml_url && <Button size="sm" variant="outline" asChild><a href={sel.xml_url} target="_blank" rel="noreferrer"><Download className="mr-1.5 h-[18px] w-[18px]" />Baixar XML</a></Button>}
                {sel.pdf_url && <Button size="sm" variant="outline" asChild><a href={sel.pdf_url} target="_blank" rel="noreferrer"><FileText className="mr-1 h-4 w-4" />Baixar DANFE</a></Button>}
              </div>
            </div>
          </>)}
        </SheetContent>
      </Sheet>
    </MainLayout>
  );
}
