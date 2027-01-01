import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NumberInput } from "@/components/ui/number-input";
import { SmartSelect } from "@/components/ui/smart-select";
import { Loader2, Download, MessageCircle, Save, Layers, Receipt } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { gerarDocumentoPadrao } from "@/lib/pdf-padrao";
import { SERVICO_NCM } from "@/lib/venda-servico";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useOrganization } from "@/hooks/useOrganization";
import { useEmpresaConfig } from "@/hooks/useEmpresaConfig";
import { OsStatusBadge } from "@/components/os/OsStatusBadge";
import { formatCurrency, formatDate, getErrorMessage, todayDateInput } from "@/lib/formatters";
import { descontoEfetivoOS, totalItensOS, valorCobradoOS, valoresDoGrupoOS } from "@/lib/os-valor";
import {
  ConsolidadoGrupo, GroupedStoredItem, generateOrcamentoConsolidadoPDF, grupoSubtotal,
  loadImageAsDataUrl, shareConsolidadoPDF,
} from "@/lib/orcamento-consolidado-pdf";

const TIPO: Record<string, string> = {
  drone_agricola: "Drone Agrícola", drone_convencional: "Drone", controle: "Controle Remoto", bateria: "Bateria", outro: "Outro",
};
const CLOSED = ["entregue", "cancelada", "finalizada"];
const FORMAS = [
  { value: "dinheiro", label: "Dinheiro" }, { value: "pix", label: "PIX" },
  { value: "debito", label: "Débito" }, { value: "credito", label: "Crédito" },
];

interface OSRow {
  id: string; numero: string; status: string; tipo_equipamento: string; marca: string | null;
  modelo_equipamento: string | null; numero_serie: string | null; descricao_problema: string;
  diagnostico: string | null; valor_orcamento: number | null; valor_final: number | null;
  desconto: number; data_entrada: string;
}

const equipLabel = (o: OSRow) =>
  [TIPO[o.tipo_equipamento] || o.tipo_equipamento, o.marca, o.modelo_equipamento, o.numero_serie ? `S/N ${o.numero_serie}` : ""]
    .filter(Boolean).join(" · ");

export function AgruparOSDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { organization } = useOrganization();
  const { config: empresa } = useEmpresaConfig();
  const [clientes, setClientes] = useState<{ id: string; nome: string; telefone: string }[]>([]);
    const [clienteId, setClienteId] = useState("");
        const [showClosed, setShowClosed] = useState(false);
        const [showOpen, setShowOpen] = useState(false);
        const [osList, setOsList] = useState<OSRow[]>([]);
        const [selected, setSelected] = useState<Set<string>>(new Set());
        const [itemsByOS, setItemsByOS] = useState<Record<string, any[]>>({});
        const [loadingOS, setLoadingOS] = useState(false);
        const [loadingClientes, setLoadingClientes] = useState(true);
        const [desconto, setDesconto] = useState(0);
        const [validade, setValidade] = useState(todayDateInput(new Date(Date.now() + 15 * 86400000)));
        const [observacao, setObservacao] = useState("");
        const [busy, setBusy] = useState(false);
        const [forma, setForma] = useState("dinheiro");
  const { user } = useAuth();

  useEffect(() => {
    if (!open || !organization?.id) return;
    setLoadingClientes(true);
    supabase.from("clientes").select("id, nome, telefone").eq("organization_id", organization.id).order("nome")
      .then(({ data }) => { setClientes((data as any) || []); setLoadingClientes(false); });
  }, [open, organization?.id]);

  useEffect(() => {
    if (!clienteId || !organization?.id) { setOsList([]); setSelected(new Set()); return; }
    setLoadingOS(true);
    (async () => {
      try {
        const { data, error } = await supabase.from("ordens_servico")
          .select("id, numero, status, tipo_equipamento, marca, modelo_equipamento, numero_serie, descricao_problema, diagnostico, valor_orcamento, valor_final, desconto, data_entrada")
          .eq("organization_id", organization.id).eq("cliente_id", clienteId).order("data_entrada", { ascending: true });
        if (error) throw error;
        const list = (data as any as OSRow[]) || [];
        setOsList(list);
        const ids = list.map(o => o.id);
        const map: Record<string, any[]> = {};
        if (ids.length) {
          const { data: its, error: e2 } = await supabase.from("itens_os")
            .select("ordem_servico_id, tipo, descricao, quantidade, valor_unitario, valor_total, created_at")
            .in("ordem_servico_id", ids).order("created_at");
          if (e2) throw e2;
          for (const it of its || []) (map[(it as any).ordem_servico_id] ||= []).push(it);
        }
        setItemsByOS(map);
        setSelected(new Set());
      } catch (e) { toast.error("Erro ao carregar OS: " + getErrorMessage(e)); }
      finally { setLoadingOS(false); }
    })();
  }, [clienteId, organization?.id]);

  const visible = useMemo(() => {
        let list = osList;
        if (showClosed && !showOpen) {
          list = list.filter(o => CLOSED.includes(o.status));
        } else if (showOpen && !showClosed) {
          list = list.filter(o => !CLOSED.includes(o.status));
        } else if (showOpen && showClosed) {
          // Both filters selected, show all
        } else {
          // No filter selected, show nothing
          list = [];
        }
        return list;
      }, [osList, showClosed, showOpen]);
  const cliente = clientes.find(c => c.id === clienteId);

  const grupos: ConsolidadoGrupo[] = useMemo(() => osList.filter(o => selected.has(o.id)).map(o => {
      // Total do orçamento = soma dos valores finais das OS, não soma de itens.
      // Usa valor_final da OS (ou valor_orcamento se valor_final for nulo/zero).
      const valorFinalOS = Number(o.valor_final ?? o.valor_orcamento ?? 0);
      const descontoOS = Number(o.desconto ?? 0);
      // Itens são opcionais para exibição; o valor usado é o da OS.
      const its = itemsByOS[o.id] || [];
      const itensDisplay = its.length > 0
        ? its.map((i) => ({
            tipo: i.tipo || "servico",
            descricao: i.descricao || "Item",
            quantidade: Number(i.quantidade) || 1,
            valor_unitario: Number(i.valor_unitario) || 0,
            valor_total: Number(i.valor_total) || 0,
          }))
        : [];
      return { os_numero: o.numero, equipamento: equipLabel(o), defeito: o.descricao_problema, diagnostico: o.diagnostico || undefined, itens: itensDisplay, desconto: descontoOS, _id: o.id, valorBase: valorFinalOS } as any;
    }), [osList, selected, itemsByOS]);

  const subtotal = grupos.reduce((s, g) => s + (Number(g.valorBase) || 0), 0);
    const descontoOs = grupos.reduce((s, g) => s + (Number(g.desconto) || 0), 0);
    const subtotalBruto = subtotal;
    const total = Math.max(0, subtotal - desconto);

  const toggle = (id: string) => setSelected(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const buildDoc = async (numero?: string) => generateOrcamentoConsolidadoPDF({
    numero,
    data: new Date().toLocaleDateString("pt-BR"),
    validade: formatDate(validade),
    cliente: { nome: cliente?.nome || "Cliente", telefone: cliente?.telefone },
    empresa: { nome: empresa.nome_empresa, telefone: empresa.telefone, cnpj: empresa.cnpj, endereco: empresa.endereco, logoDataUrl: await loadImageAsDataUrl(empresa.logo_url) },
    grupos, desconto, observacao, termos: empresa.termos_servico,
  });
  const fileName = () => `orcamento-consolidado-${(cliente?.nome || "cliente").replace(/\s+/g, "-").toLowerCase()}.pdf`;

  const guard = () => { if (!cliente || grupos.length === 0) { toast.error("Selecione o cliente e ao menos uma OS."); return false; } return true; };

  const handleDownload = async () => { if (!guard()) return; setBusy(true); try { (await buildDoc()).save(fileName()); } finally { setBusy(false); } };
  const handleShare = async () => {
    if (!guard()) return;
    setBusy(true);
    try {
      const msg = `Olá *${cliente!.nome}*! 👋\n\nSegue o orçamento consolidado da *${empresa.nome_empresa}* referente a ${grupos.length} ordem(ns) de serviço (${grupos.map(g => g.os_numero).join(", ")}).\n\n💰 *Total: ${formatCurrency(total)}*\n📅 Válido até: ${formatDate(validade)}`;
      await shareConsolidadoPDF(await buildDoc(), fileName(), msg, cliente!.telefone);
    } catch (e) { toast.error("Erro ao compartilhar: " + getErrorMessage(e)); } finally { setBusy(false); }
  };
  const handleSave = async () => {
    if (!guard() || !organization?.id) return;
    setBusy(true);
    try {
      const itens: GroupedStoredItem[] = grupos.flatMap((g: any) => g.itens.map((i: any) => ({
        ...i, ordem_servico_id: g._id, os_numero: g.os_numero, os_equipamento: g.equipamento, os_defeito: g.defeito, os_diagnostico: g.diagnostico,
        os_desconto: Number(g.desconto) || 0,
      })));
      const { error } = await supabase.from("orcamentos").insert({
        organization_id: organization.id, cliente_id: clienteId,
        equipamento: `Agrupado: ${grupos.map(g => g.os_numero).join(", ")}`,
        descricao: observacao || `Orçamento consolidado de ${grupos.length} OS`,
        valor: total, desconto, validade, status: "pendente", itens: itens as any,
      } as any);
      if (error) throw error;
      toast.success("Orçamento agrupado salvo em Orçamentos.");
    } catch (e) { toast.error("Erro ao salvar: " + getErrorMessage(e)); } finally { setBusy(false); }
  };

  // Registra a venda das OS agrupadas (peças + serviços) e gera o recibo. Peças já saíram do estoque na OS.
  const handleVenda = async () => {
    if (!guard() || !organization?.id || !user) return;
    setBusy(true);
    try {
      const { data: last } = await supabase.from("vendas").select("numero").eq("organization_id", organization.id)
        .order("criado_em", { ascending: false }).limit(1).maybeSingle();
      const m = last?.numero?.match(/(\d+)$/);
      const numero = `VND-${String(m ? parseInt(m[1]) + 1 : 1).padStart(5, "0")}`;
      const linhas = grupos.flatMap((g: any) => g.itens.map((i: any) => ({ ...i, os_numero: g.os_numero })));
      const { data: venda, error } = await supabase.from("vendas").insert({
        organization_id: organization.id, numero, data_venda: todayDateInput(),
        cliente_id: clienteId, cliente_nome: cliente!.nome, forma_pagamento: forma, status_pagamento: "pago",
        valor_produtos: subtotalBruto, valor_desconto: Math.round((desconto + descontoOs) * 100) / 100,
        valor_impostos: 0, valor_total: total, vendido_por: user.id,
        obs: `Venda do orçamento agrupado (${grupos.map(g => g.os_numero).join(", ")}) — recibo, sem nota fiscal`,
        nfe_dados: { emitir_nota: false, origem: "orcamento_agrupado" },
      } as any).select().single();
      if (error) throw error;
      const { error: e2 } = await supabase.from("venda_itens").insert(linhas.map((i: any) => ({
        venda_id: venda.id, produto_id: null, nome_produto: `${i.descricao} (${i.os_numero})`,
        ncm: i.tipo === "servico" ? SERVICO_NCM : null, cfop: null,
        quantidade: i.quantidade, preco_unitario: i.valor_unitario, valor_total: i.valor_total,
      })) as any);
      if (e2) { await supabase.from("vendas").delete().eq("id", venda.id); throw e2; }

      const doc = gerarDocumentoPadrao({
        titulo: "Recibo de Venda", numero,
        linhasCabecalho: [`Emissão: ${new Date().toLocaleString("pt-BR")}`, `OS: ${grupos.map(g => g.os_numero).join(", ")}`, "Documento sem valor fiscal"],
        empresa: { nome: empresa.nome_empresa, cnpj: empresa.cnpj, telefone: empresa.telefone, endereco: empresa.endereco, logoDataUrl: await loadImageAsDataUrl(empresa.logo_url) },
        parte: { rotulo: "Cliente", nome: cliente!.nome, detalhes: [cliente!.telefone ? `Telefone: ${cliente!.telefone}` : ""] },
        tabela: {
          titulo: "Itens",
          colunas: [{ titulo: "Descrição" }, { titulo: "Tipo", largura: 20 }, { titulo: "Qtd", largura: 14, alinhar: "right" }, { titulo: "Unit.", largura: 26, alinhar: "right" }, { titulo: "Total", largura: 28, alinhar: "right" }],
          linhas: linhas.map((i: any) => [`${i.descricao} (${i.os_numero})`, i.tipo === "servico" ? "Serviço" : "Peça", String(i.quantidade), formatCurrency(i.valor_unitario), formatCurrency(i.valor_total)]),
        },
        totais: [
          { rotulo: "Subtotal", valor: subtotal },
          ...(descontoOs > 0 ? [{ rotulo: "Desconto das OS", valor: descontoOs, negativo: true }] : []),
          ...(desconto > 0 ? [{ rotulo: "Desconto do orçamento", valor: desconto, negativo: true }] : []),
          { rotulo: "TOTAL PAGO", valor: total, destaque: true },
        ],
        observacao: `Forma de pagamento: ${FORMAS.find(f => f.value === forma)?.label}`,
        assinaturas: [empresa.nome_empresa || "Empresa", cliente!.nome],
      } as any);
      doc.save(`recibo-${numero}.pdf`);
      toast.success(`Venda ${numero} registrada e recibo gerado.`);
    } catch (e) { toast.error("Erro ao registrar a venda: " + getErrorMessage(e)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] min-h-[60vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Layers className="h-5 w-5 text-primary" />Agrupar OS em orçamento</DialogTitle>
          <DialogDescription>Escolha o cliente e as ordens de serviço que entram no orçamento único.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Cliente</Label>
            <SmartSelect options={clientes.map(c => ({ id: c.id, label: c.nome, sublabel: c.telefone }))} value={clienteId} onSelect={(o) => setClienteId(o.id)} onClear={() => setClienteId("")} placeholder={loadingClientes ? "Carregando clientes…" : "Buscar cliente..."} />
          </div>

          <div className="space-y-2">
            <Label>Filtrar OS</Label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={showOpen} onCheckedChange={(v) => setShowOpen(!!v)} />
                <span>Em aberto na loja</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <Checkbox checked={showClosed} onCheckedChange={(v) => setShowClosed(!!v)} />
                <span>Já entregues e finalizadas</span>
              </label>
            </div>
          </div>

          {clienteId && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Ordens de serviço</Label>
              </div>
              {loadingOS ? <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
                : visible.length === 0 ? <p className="text-sm text-muted-foreground py-4 text-center">Nenhuma OS encontrada para este cliente.</p>
                : (
                  <div className="space-y-2">
                    {visible.map(o => {
                      const its = itemsByOS[o.id] || [];
                      const descontoOS = descontoEfetivoOS(o, totalItensOS(its));
                      const val = valorCobradoOS(o, totalItensOS(its));
                      return (
                        <label key={o.id} className="flex items-start gap-3 rounded-lg border border-border p-3 cursor-pointer hover:bg-muted/40">
                          <Checkbox checked={selected.has(o.id)} onCheckedChange={() => toggle(o.id)} className="mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-sm font-semibold">{o.numero}</span>
                              <span className="font-mono text-sm font-semibold text-primary">{formatCurrency(val)}</span>
                            </div>
                            <p className="text-xs text-muted-foreground truncate">{equipLabel(o)}</p>
                            <div className="flex items-center gap-2 mt-1">
                              <OsStatusBadge status={o.status} className="px-2 py-0.5 text-[10px]" />
                              <span className="text-[10px] text-muted-foreground">{formatDate(o.data_entrada)} · {its.length} item(ns)</span>
                            </div>
                            {its.length > 0 && (
                              <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground">
                                {its.map((i, idx) => <li key={idx} className="flex justify-between gap-2"><span className="truncate">{i.quantidade}× {i.descricao}</span><span className="font-mono">{formatCurrency(i.valor_total)}</span></li>)}
                                {descontoOS > 0 && (
                                  <li className="flex justify-between gap-2 text-destructive">
                                    <span>Desconto da OS</span><span className="font-mono">-{formatCurrency(descontoOS)}</span>
                                  </li>
                                )}
                              </ul>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
            </div>
          )}

          {grupos.length > 0 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5"><Label>Desconto geral (R$)</Label><NumberInput value={desconto} onChange={(v) => setDesconto(v || 0)} /></div>
                <div className="space-y-1.5"><Label>Validade</Label><Input type="date" value={validade} onChange={e => setValidade(e.target.value)} /></div>
              </div>
              <div className="space-y-1.5"><Label>Observação para o cliente</Label><Textarea rows={2} value={observacao} onChange={e => setObservacao(e.target.value)} placeholder="Ex.: condições de pagamento, prazo de execução..." /></div>

              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1 text-sm">
                {grupos.map(g => <div key={g.os_numero} className="flex justify-between"><span>{g.os_numero}</span><span className="font-mono">{formatCurrency(grupoSubtotal(g))}</span></div>)}
                {descontoOs > 0 && (
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>Descontos das OS já aplicados acima</span><span className="font-mono">- {formatCurrency(descontoOs)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-border pt-1"><span>Subtotal</span><span className="font-mono">{formatCurrency(subtotal)}</span></div>
                {desconto > 0 && <div className="flex justify-between"><span>Desconto</span><span className="font-mono">- {formatCurrency(desconto)}</span></div>}
                <div className="flex justify-between font-bold text-base"><span>TOTAL</span><span className="font-mono text-primary">{formatCurrency(total)}</span></div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:items-end rounded-lg border border-border p-3">
                <div className="space-y-1.5 flex-1"><Label>Forma de pagamento</Label>
                  <Select value={forma} onValueChange={setForma}><SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{FORMAS.map(f => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent></Select>
                </div>
                <Button onClick={handleVenda} disabled={busy}><Receipt className="h-4 w-4 mr-1.5" />Efetuar venda e emitir recibo</Button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:justify-end">
                <Button variant="outline" onClick={handleSave} disabled={busy}><Save className="h-4 w-4 mr-1.5" />Salvar orçamento</Button>
                <Button variant="outline" onClick={handleDownload} disabled={busy}><Download className="h-4 w-4 mr-1.5" />Baixar PDF</Button>
                <Button onClick={handleShare} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> : <MessageCircle className="h-4 w-4 mr-1.5" />}Enviar por WhatsApp</Button>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
