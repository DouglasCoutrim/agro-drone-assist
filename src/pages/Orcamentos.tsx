import { useState, useEffect, useMemo } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { Button } from "@/components/ui/button";
import { ActionIconButton, ActionIconGroup } from "@/components/ui/action-icon-button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { Plus, FileText, Loader2, ArrowRight, Search, Send, Download, AlertCircle, Pencil } from "lucide-react";
import { CatalogAutocomplete } from "@/components/ui/catalog-autocomplete";
import { OSItemsSection, OSItem } from "@/components/os/OSItemsSection";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Tables } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { useEmpresaConfig } from "@/hooks/useEmpresaConfig";
import { useTeamMembers } from "@/hooks/useTeamMembers";
import { generateOrcamentoPDF, shareOrcamentoViaWhatsApp } from "@/lib/orcamento-pdf";
import { generateOrcamentoConsolidadoPDF, groupsFromStoredItems, isGroupedOrcamento, loadImageAsDataUrl, shareConsolidadoPDF } from "@/lib/orcamento-consolidado-pdf";
import { formatCurrency, formatDate, getErrorMessage, todayDateInput } from "@/lib/formatters";
import { PayButton } from "@/components/PayButton";
import { useConfirm } from "@/hooks/useConfirm";
import { PremiumCard, PremiumCardContent } from "@/components/premium/PremiumCard";
import { PageHeader } from "@/components/layout/PageHeader";
import { KpiCard } from "@/components/premium/KpiCard";
import { PremiumTable } from "@/components/premium/PremiumTable";
import { canConvertOrcamento } from "@/lib/orcamento-conversion";
import { FieldError, FormBlockProgress, FormErrorSummary, ProgressiveSection, fieldErrorProps } from "@/components/ui/ux-feedback";
import { focusFirstError, validateNonNegativeNumber, validateRequiredText } from "@/lib/ux-feedback";

type Cliente = Tables<"clientes">;

interface Orcamento {
  id: string;
  cliente_id: string;
  equipamento: string;
  descricao: string;
  valor: number;
  desconto?: number;
  itens?: OSItem[] | any;
  validade: string;
  status: string;
  ordem_servico_id: string | null;
  created_at: string;
  clientes?: { nome: string; telefone?: string } | null;
}

export default function Orcamentos() {
  const { user, isAdmin, isTecnico } = useAuth();
  const { config: empresa } = useEmpresaConfig();
  const { vendedores } = useTeamMembers();
  const [orcamentos, setOrcamentos] = useState<Orcamento[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingOrc, setEditingOrc] = useState<Orcamento | null>(null);
  const [viewingOrc, setViewingOrc] = useState<Orcamento | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [convertId, setConvertId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [orgId, setOrgId] = useState<string | null>(null);
  const confirm = useConfirm();

  const [formData, setFormData] = useState({
    cliente_id: "",
    equipamento: "",
    descricao: "",
    desconto: 0,
    validade: todayDateInput(new Date(Date.now() + 30 * 86400000)),
    vendedor_id: "",
  });
  const [items, setItems] = useState<OSItem[]>([]);
  const fieldErrors = {
    cliente_id: formData.cliente_id ? undefined : "Selecione o cliente do orçamento.",
    equipamento: validateRequiredText(formData.equipamento, "o equipamento"),
    validade: formData.validade ? undefined : "Informe até quando o orçamento vale.",
    desconto: validateNonNegativeNumber(formData.desconto, "O desconto"),
  };
  const showError = (field: keyof typeof fieldErrors) => touched[field] || submitAttempted ? fieldErrors[field] : undefined;
  const orcamentoFieldIds = {
    cliente_id: "orcamento-cliente", equipamento: "orcamento-equipamento",
    desconto: "orcamento-desconto", validade: "orcamento-validade",
  } as const;
  const orcamentoFieldOrder = ["cliente_id", "equipamento", "desconto", "validade"] as const;
  const orcamentoBlocks = [
    { label: "Cliente e equipamento", fields: ["cliente_id", "equipamento"] },
    { label: "Itens", fields: [] },
    { label: "Desconto e validade", fields: ["desconto", "validade"] },
  ] as const;

  const subtotal = useMemo(() => items.reduce((s, i) => s + i.valor_total, 0), [items]);
  const total = Math.max(0, subtotal - (formData.desconto || 0));

  useEffect(() => {
    (async () => {
      if (!user) return;
      const { data: profile } = await supabase.from("profiles").select("organization_id").eq("id", user.id).single();
      setOrgId(profile?.organization_id || null);
    })();
  }, [user]);

  useEffect(() => { if (orgId) fetchData(); }, [orgId]);

  const fetchData = async () => {
    setLoadError(null);
    try {
      const [orcRes, cliRes] = await Promise.all([
        supabase.from("orcamentos").select("*, clientes(nome, telefone)").eq("organization_id", orgId!).order("created_at", { ascending: false }),
        supabase.from("clientes").select("*").eq("organization_id", orgId!).order("nome"),
      ]);
      if (orcRes.error) throw orcRes.error;
      if (cliRes.error) throw cliRes.error;
      setOrcamentos((orcRes.data || []) as any);
      setClientes(cliRes.data || []);
    } catch (error) { setLoadError(new Error("Erro ao carregar orçamentos: " + getErrorMessage(error))); } finally { setLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ cliente_id: true, equipamento: true, validade: true, desconto: true });
    setSubmitAttempted(true);
    if (Object.values(fieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(fieldErrors, orcamentoFieldIds, orcamentoFieldOrder));
      return;
    }
    setFormLoading(true);
    try {
      const payload: any = {
        cliente_id: formData.cliente_id,
        equipamento: formData.equipamento,
        descricao: formData.descricao,
        valor: total,
        desconto: formData.desconto || 0,
        itens: items as any,
        validade: formData.validade,
        organization_id: orgId,
        vendedor_id: formData.vendedor_id || null,
      };
      if (editingOrc) {
        const { error } = await supabase.from("orcamentos").update(payload).eq("id", editingOrc.id);
        if (error) throw error;
        toast.success("Orçamento atualizado!");
      } else {
        const { error } = await supabase.from("orcamentos").insert(payload);
        if (error) throw error;
        toast.success("Orçamento criado!");
      }
      setDialogOpen(false); resetForm(); fetchData();
    } catch (err: any) { toast.error("Erro: " + err.message); } finally { setFormLoading(false); }
  };

  const handleEdit = (orc: Orcamento) => {
    setEditingOrc(orc);
    setFormData({
      cliente_id: orc.cliente_id, equipamento: orc.equipamento,
      descricao: orc.descricao, desconto: Number(orc.desconto || 0),
      validade: orc.validade?.split("T")[0] || "",
      vendedor_id: (orc as any).vendedor_id || "",
    });
    setItems(Array.isArray(orc.itens) ? (orc.itens as OSItem[]) : []);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const orc = orcamentos.find((o) => o.id === id);
    const nome = orc ? `${orc.equipamento || 'orçamento'}${orc.descricao ? ` — ${orc.descricao}` : ''}` : 'este orçamento';
    if (!await confirm({ title: 'Excluir orçamento?', description: `"${nome}" será apagado permanentemente. Esta ação não pode ser desfeita.`, variant: 'destructive', confirmText: 'Excluir orçamento' })) return;
    try {
      const { error } = await supabase.from("orcamentos").delete().eq("id", id);
      if (error) throw error;
      toast.success("Orçamento excluído!"); fetchData();
    } catch (err: any) { toast.error("Erro: " + err.message); }
  };

  const handleConvertToOS = async (orc: Orcamento) => {
    if (!user) return;
    if (!canConvertOrcamento(orc)) {
      toast.error("Este orçamento já está vinculado a ordens de serviço e não pode criar uma nova OS.");
      return;
    }
    setFormLoading(true);
    try {
      // RPC transacional: OS + itens + status do orçamento numa transação só,
      // com trava contra reconversão. Nada de OS sem itens por erro ignorado.
      const { error } = await (supabase.rpc as unknown as (fn: string, args: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }>)("converter_orcamento_em_os", {
        _orcamento_id: orc.id,
        _tecnico_id: isAdmin || isTecnico ? user.id : null,
      });
      if (error) throw error;
      toast.success("Orçamento convertido em OS aprovada!");
      setConvertId(null); setViewingOrc(null); fetchData();
    } catch (err: any) { toast.error("Erro ao converter: " + err.message); } finally { setFormLoading(false); }
  };

  const buildPdfData = async (orc: Orcamento) => {
    const orcItems: OSItem[] = Array.isArray(orc.itens) ? (orc.itens as any) : [];
    const sub = orcItems.reduce((s, i) => s + i.valor_total, 0);
    const desc = Number(orc.desconto || 0);
    return {
      cliente: orc.clientes?.nome || "Cliente",
      cliente_telefone: orc.clientes?.telefone,
      equipamento: orc.equipamento,
      descricao: orc.descricao,
      itens: orcItems.map(i => ({
        tipo: i.tipo, descricao: i.descricao,
        quantidade: i.quantidade, valor_unitario: i.valor_unitario, valor_total: i.valor_total,
      })),
      subtotal: sub > 0 ? sub : Number(orc.valor),
      desconto: desc,
      total: Number(orc.valor),
      validade: formatDate(orc.validade),
      empresa: {
        nome: empresa.nome_empresa, telefone: empresa.telefone,
        cnpj: empresa.cnpj, endereco: empresa.endereco,
        logoDataUrl: await loadImageAsDataUrl(empresa.logo_url),
      },
      termos: empresa.termos_servico,
    };
  };

  const buildGroupedDoc = async (orc: Orcamento) => generateOrcamentoConsolidadoPDF({
    data: new Date(orc.created_at).toLocaleDateString("pt-BR"),
    validade: formatDate(orc.validade),
    cliente: { nome: orc.clientes?.nome || "Cliente", telefone: orc.clientes?.telefone },
    empresa: { nome: empresa.nome_empresa, telefone: empresa.telefone, cnpj: empresa.cnpj, endereco: empresa.endereco, logoDataUrl: await loadImageAsDataUrl(empresa.logo_url) },
    grupos: groupsFromStoredItems(orc.itens as any),
    desconto: Number(orc.desconto || 0),
    observacao: orc.descricao?.startsWith("Orçamento consolidado de") ? undefined : orc.descricao,
    termos: empresa.termos_servico,
  });
  const groupedName = (orc: Orcamento) => `orcamento-consolidado-${(orc.clientes?.nome || "cliente").replace(/\s+/g, "-").toLowerCase()}.pdf`;

  const handleDownloadPdf = async (orc: Orcamento) => {
    if (isGroupedOrcamento(orc.itens)) { (await buildGroupedDoc(orc)).save(groupedName(orc)); return; }
    const doc = generateOrcamentoPDF(await buildPdfData(orc));
    doc.save(`orcamento-${(orc.clientes?.nome || "cliente").replace(/\s+/g, "-").toLowerCase()}.pdf`);
  };

  const handleSendWhatsApp = async (orc: Orcamento) => {
    const phone = orc.clientes?.telefone;
    if (!phone) { toast.error("Cliente não tem telefone cadastrado"); return; }
    try {
      if (isGroupedOrcamento(orc.itens)) {
        await shareConsolidadoPDF(await buildGroupedDoc(orc), groupedName(orc), `Olá *${orc.clientes?.nome}*! Segue o orçamento consolidado da *${empresa.nome_empresa}*.\n\n💰 *Total: ${formatCurrency(Number(orc.valor))}*`, phone);
        toast.success("Compartilhamento iniciado!");
        return;
      }
      await shareOrcamentoViaWhatsApp(await buildPdfData(orc), phone);
      toast.success("Compartilhamento iniciado!");
    } catch (err: any) {
      toast.error("Erro ao compartilhar: " + (err?.message || ""));
    }
  };

  const resetForm = () => {
    setFormData({ cliente_id: "", equipamento: "", descricao: "", desconto: 0, validade: todayDateInput(new Date(Date.now() + 30 * 86400000)), vendedor_id: "" });
    setItems([]);
    setEditingOrc(null);
    setTouched({});
    setSubmitAttempted(false);
  };

  const filteredOrcamentos = orcamentos.filter(o =>
    o.clientes?.nome?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    o.equipamento.toLowerCase().includes(searchTerm.toLowerCase()) ||
    o.descricao.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const statusConfig: Record<string, { label: string; variant: "default" | "secondary" | "outline" | "destructive" }> = {
    pendente: { label: "Pendente", variant: "secondary" },
    aprovado: { label: "Aprovado", variant: "default" },
    convertido: { label: "Convertido em OS", variant: "default" },
    recusado: { label: "Recusado", variant: "destructive" },
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          title="Orçamentos"
          subtitle="Orçamentos rápidos com peças, serviços e desconto"
          actions={
              <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
                <DialogTrigger asChild>
                  <Button data-tour="orcamentos-novo" className="gradient-primary shadow-medium">
                    <Plus className="mr-2 h-4 w-4" />Novo Orçamento
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-2xl">
                  <DialogHeader className="shrink-0">
                    <DialogTitle>{editingOrc ? "Editar Orçamento" : "Novo Orçamento"}</DialogTitle>
                    <DialogDescription>Preencha os dados do orçamento</DialogDescription>
                  </DialogHeader>
                  <div className="flex-1 overflow-y-auto p-4 pb-24">
                    <form id="orcamento-form" noValidate onSubmit={handleSubmit} className="space-y-4">
                      <FormBlockProgress blocks={orcamentoBlocks} errors={fieldErrors} touched={touched} />
                      {submitAttempted ? <FormErrorSummary errors={fieldErrors} idByField={orcamentoFieldIds} order={orcamentoFieldOrder} /> : null}
                      <div className="space-y-2">
                        <Label htmlFor="orcamento-cliente">Cliente *</Label>
                        <Select value={formData.cliente_id} onValueChange={(v) => { setFormData({ ...formData, cliente_id: v }); setTouched((prev) => ({ ...prev, cliente_id: true })); }}>
                          <SelectTrigger id="orcamento-cliente" {...fieldErrorProps(showError("cliente_id"), "orcamento-cliente-erro")}><SelectValue placeholder="Selecione um cliente" /></SelectTrigger>
                          <SelectContent>{clientes.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
                        </Select>
                        <FieldError id="orcamento-cliente-erro" error={showError("cliente_id")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="orcamento-equipamento">Equipamento / Objeto *</Label>
                        <CatalogAutocomplete
                          id="orcamento-equipamento"
                          error={showError("equipamento")}
                          onBlur={() => setTouched((prev) => ({ ...prev, equipamento: true }))}
                          value={formData.equipamento}
                          onChange={(v) => setFormData({ ...formData, equipamento: v })}
                          onSelect={(item) => setFormData(f => ({ ...f, equipamento: item.descricao }))}
                          placeholder="Buscar ou digitar..."
                          source="produtos"
                          mode="text"
                          allowCreate={false}
                          required
                        />
                                              </div>
                      <ProgressiveSection title="Detalhes do orçamento" description="Opcional: vendedor responsável e observações." defaultOpen={Boolean(formData.vendedor_id || formData.descricao)}>
                      <div className="space-y-2">
                        <Label>Vendedor Responsável</Label>
                        <Select value={formData.vendedor_id} onValueChange={(v) => setFormData({ ...formData, vendedor_id: v })}>
                          <SelectTrigger><SelectValue placeholder="Selecionar vendedor..." /></SelectTrigger>
                          <SelectContent>{vendedores.map(v => <SelectItem key={v.id} value={v.id}>{v.nome}</SelectItem>)}</SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label>Descrição</Label>
                        <Textarea value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} rows={2} placeholder="Observações gerais do orçamento..." />
                      </div>
                      </ProgressiveSection>

                      <Separator />

                      {/* Items: products + services */}
                      <div className="space-y-3">
                        <Label className="text-sm font-bold">Itens e Serviços</Label>
                        <OSItemsSection
                          items={items}
                          onChange={setItems}
                          organizationId={orgId}
                        />
                      </div>

                      <Separator />

                      {/* Totals + discount */}
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="orcamento-desconto">Desconto (R$)</Label>
                          <NumberInput
                            id="orcamento-desconto"
                            step="0.01" min="0"
                            onBlur={() => setTouched((prev) => ({ ...prev, desconto: true }))}
                            {...fieldErrorProps(showError("desconto"), "orcamento-desconto-erro")}
                            value={formData.desconto}
                            onChange={(v) => setFormData({ ...formData, desconto: v })}
                            placeholder="0,00"
                          />
                          <FieldError id="orcamento-desconto-erro" error={showError("desconto")} />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="orcamento-validade">Validade *</Label>
                          <Input id="orcamento-validade" type="date" value={formData.validade} onChange={(e) => setFormData({ ...formData, validade: e.target.value })} onBlur={() => setTouched((prev) => ({ ...prev, validade: true }))} required {...fieldErrorProps(showError("validade"), "orcamento-validade-erro")} /><FieldError id="orcamento-validade-erro" error={showError("validade")} />
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1 text-sm border-t pt-3">
                        <p>Subtotal: <span className="font-semibold">{formatCurrency(subtotal)}</span></p>
                        {formData.desconto > 0 && <p className="text-destructive">Desconto: - {formatCurrency(formData.desconto)}</p>}
                        <p className="text-lg font-bold">Total: <span className="text-primary">{formatCurrency(total)}</span></p>
                      </div>
                    </form>
                  </div>
                  <DialogFooter>
                    <div className="flex justify-end gap-2 w-full p-4">
                      <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                      <Button type="submit" form="orcamento-form" className="gradient-primary" disabled={formLoading}>
                        {formLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{editingOrc ? "Salvar" : "Criar"}
                      </Button>
                    </div>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
          }
        />

        <PainelOrdenavel tela="orcamentos">

        {/* Stats */}
        <div data-bloco="indicadores" data-rotulo="Indicadores" className="grid gap-4 sm:max-w-xs">
          <KpiCard
            label="Pendentes"
            value={orcamentos.filter(o => o.status === "pendente").length}
            trend="aguardando retorno do cliente"
            icon={AlertCircle}
            color="yellow"
            delay={100}
          />
        </div>

        {/* List */}
        <div data-bloco="lista" data-rotulo="Lista de orçamentos">
        <PremiumCard bordered={true} delay={200}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
            <p className="text-sm text-muted-foreground">{filteredOrcamentos.length} orçamento{filteredOrcamentos.length !== 1 ? 's' : ''} encontrado{filteredOrcamentos.length !== 1 ? 's' : ''}</p>
            <div className="relative w-full max-w-xs">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Filtrar por cliente, equipamento..." aria-label="Filtrar orçamentos nesta lista"
                className="pl-10 min-h-11 text-base md:h-9 md:min-h-0 md:text-xs"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>
          <PremiumCardContent>
              <PremiumTable
                columns={[
                  { key: "cliente", label: "Cliente", width: "w-[200px]", mobileRole: "summary" },
                  { key: "equipamento", label: "Equipamento", width: "w-[200px]" },
                  { key: "status", label: "Status", width: "w-[150px]", mobileRole: "summary" },
                  { key: "validade", label: "Validade", width: "w-[120px]" },
                  { key: "valor", label: "Valor", width: "w-[120px]", align: "right", mobileRole: "summary" },
                  { key: "actions", label: "Ações", width: "w-[160px]", align: "center", mobileRole: "action" },
                ]}
                data={filteredOrcamentos}
                renderCell={(item, columnKey) => {
                  const sc = statusConfig[item.status] || { label: item.status, variant: "outline" as const };
                  switch (columnKey) {
                    case "cliente":
                      return (
                        <div className="min-w-0">
                          <p className="font-medium truncate">{item.clientes?.nome || "Cliente"}</p>
                          <p className="text-xs text-muted-foreground truncate">{item.equipamento}</p>
                        </div>
                      );
                    case "equipamento":
                      return isGroupedOrcamento(item.itens)
                        ? <Badge variant="outline">Agrupado · {new Set((item.itens as any[]).map((i: any) => i.os_numero)).size} OS</Badge>
                        : <span className="text-sm text-gray-700">{item.equipamento}</span>;
                    case "status":
                      return <Badge variant={sc.variant}>{sc.label}</Badge>;
                    case "validade":
                      return <span className="text-sm text-gray-700">{formatDate(item.validade)}</span>;
                    case "valor":
                      return <span className="text-sm font-semibold text-primary">{formatCurrency(item.valor)}</span>;
                    case "actions":
                      return (
                        <ActionIconGroup className="justify-center">
                          <ActionIconButton kind="whatsapp" label="Enviar WhatsApp" onClick={(e) => { e.stopPropagation(); handleSendWhatsApp(item); }} />
                          <ActionIconButton kind="ver" label="Visualizar" onClick={(e) => { e.stopPropagation(); setViewingOrc(item); }} />
                          <ActionIconButton kind="editar" onClick={(e) => { e.stopPropagation(); handleEdit(item); }} />
                          <ActionIconButton kind="excluir" onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }} />
                        </ActionIconGroup>
                      );
                    default:
                      return null;
                  }
                }}
                onRowClick={(item) => setViewingOrc(item)}
                loading={loading}
                error={loadError}
                onRetry={fetchData}
                filtered={Boolean(searchTerm)}
                onClearFilters={() => setSearchTerm("")}
                resetKey={searchTerm}
                emptyMessage={searchTerm ? "Nenhum orçamento encontrado" : "Nenhum orçamento cadastrado"}
                emptyIcon={<FileText className="h-8 w-8 text-gray-400" />}
                emptyAction={{
                  label: "Criar primeiro orçamento",
                  onClick: () => setDialogOpen(true)
                }}
                hoverable={true}
                striped={true}
                animateRows={true}
              />
          </PremiumCardContent>
        </PremiumCard>
        </div>
        </PainelOrdenavel>

        {/* View Dialog */}
        <Dialog open={!!viewingOrc} onOpenChange={(open) => { if (!open) setViewingOrc(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader className="shrink-0"><DialogTitle>Detalhes do Orçamento</DialogTitle></DialogHeader>
            <div className="flex-1 overflow-y-auto p-4 pb-24">
              {viewingOrc && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div><p className="text-xs text-muted-foreground">Cliente</p><p className="font-medium">{viewingOrc.clientes?.nome || "-"}</p></div>
                    <div><p className="text-xs text-muted-foreground">Equipamento</p><p className="font-medium">{viewingOrc.equipamento}</p></div>
                    {viewingOrc.descricao && <div className="col-span-2"><p className="text-xs text-muted-foreground">Descrição</p><p className="text-sm">{viewingOrc.descricao}</p></div>}
                    <div><p className="text-xs text-muted-foreground">Total</p><p className="font-bold text-primary text-lg">{formatCurrency(viewingOrc.valor)}</p></div>
                    <div><p className="text-xs text-muted-foreground">Validade</p><p className="font-medium">{formatDate(viewingOrc.validade)}</p></div>
                  </div>

                  {Array.isArray(viewingOrc.itens) && viewingOrc.itens.length > 0 && (
                    <>
                      <Separator />
                      <div className="space-y-2">
                        <p className="text-xs font-bold uppercase text-muted-foreground">Itens</p>
                        {(viewingOrc.itens as OSItem[]).map((it, idx) => (
                          <div key={idx} className="flex justify-between text-sm border-b pb-1">
                            <span className="truncate flex-1">{it.tipo === "servico" ? "🔧 " : "📦 "}{it.descricao} × {it.quantidade}</span>
                            <span className="font-semibold">{formatCurrency(it.valor_total)}</span>
                          </div>
                        ))}
                        {Number(viewingOrc.desconto || 0) > 0 && (
                          <div className="flex justify-between text-sm text-destructive">
                            <span>Desconto</span>
                            <span>- {formatCurrency(Number(viewingOrc.desconto))}</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}

                  <Separator />
                  <div className="flex gap-2 justify-end flex-wrap">
                    <Button variant="outline" onClick={() => handleDownloadPdf(viewingOrc)}>
                      <Download className="mr-2 h-4 w-4" />PDF
                    </Button>
                    <Button variant="default" className="gap-2 bg-success hover:bg-success/90" onClick={() => handleSendWhatsApp(viewingOrc)}>
                      <Send className="h-4 w-4" />Enviar WhatsApp
                    </Button>
                    <PayButton
                      cliente_id={viewingOrc.cliente_id}
                      valor={Number(viewingOrc.valor) - Number(viewingOrc.desconto || 0)}
                      descricao={`Orçamento ${viewingOrc.equipamento || ''}`.trim()}
                      orcamento_id={viewingOrc.id}
                    />
                    {canConvertOrcamento(viewingOrc) && (
                      <AlertDialog open={convertId === viewingOrc.id} onOpenChange={(open) => setConvertId(open ? viewingOrc.id : null)}>
                        <Button variant="default" className="gradient-primary gap-2" onClick={() => setConvertId(viewingOrc.id)}>
                          <ArrowRight className="h-4 w-4" />Converter em OS
                        </Button>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Converter em Ordem de Serviço?</AlertDialogTitle>
                            <AlertDialogDescription>
                              Uma nova OS será criada com status "Aprovado" usando os dados deste orçamento.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancelar</AlertDialogCancel>
                            <AlertDialogAction onClick={() => handleConvertToOS(viewingOrc)} disabled={formLoading}>
                              {formLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    )}
                    <Button variant="outline" onClick={() => { handleEdit(viewingOrc); setViewingOrc(null); }}>
                      <Pencil className="mr-2 h-[18px] w-[18px]" />Editar
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <DialogFooter>
              <div className="flex justify-end gap-2 w-full p-4">
                <Button variant="outline" onClick={() => setViewingOrc(null)}>Fechar</Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
