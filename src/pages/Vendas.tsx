import { SmartSelect } from "@/components/ui/smart-select";
import { useState, useEffect, useMemo, useRef } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

const FORM_TABS: [string, string][] = [["dados","Dados"],["destinatario","Destinatário"],["transporte","Transporte"],["produtos","Produtos"],["pagamento","Pagamento"],["obs","Observações"]];
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus, Package, DollarSign, CreditCard, FileText, Search,
  Trash2, Loader2, Eye, ChevronDown, Truck, User,
  FileCheck, XCircle, AlertTriangle, Download, RefreshCw, MessageCircle, Pencil, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useOrganization } from "@/hooks/useOrganization";
import { useAuth } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { useNavigate, useLocation } from "react-router-dom";
import { formatCep, formatCpfCnpj, formatCurrency, formatDate, formatPhone, parseDate, todayDateInput } from "@/lib/formatters";
import { FieldError, FormBlockProgress, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError, validateRequiredText } from "@/lib/ux-feedback";
import { limitarPercentualDesconto, calcularValorDesconto, calcularTotalComDesconto, tetoDesconto } from "@/lib/desconto";
import { PremiumCard, KpiCard, PremiumTable, AlertBox } from "@/components/premium";
import { useVendasData, Venda, VendaItem, NotaFiscalEmitida } from "@/hooks/useVendasData";


const FORMAS_PAGAMENTO = [
  { value: "dinheiro", label: "Dinheiro" },
  { value: "debito", label: "Débito" },
  { value: "credito", label: "Crédito" },
  { value: "pix", label: "PIX" },
  { value: "cheque", label: "Cheque" },
  { value: "boleto", label: "Boleto" },
];

const STATUS_PAGAMENTO = [
  { value: "pendente", label: "Pendente" },
  { value: "pago", label: "Pago" },
  { value: "parcial", label: "Parcial" },
];

export default function Vendas() {
  const { organization } = useOrganization();
  const { user } = useAuth();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const location = useLocation();
  const [produtos, setProdutos] = useState<any[]>([]);
  const [clientesList, setClientesList] = useState<any[]>([]);
  const [transportadorasList, setTransportadorasList] = useState<any[]>([]);
  useEffect(() => {
    if (!organization?.id) return;
    supabase.from("itens_estoque").select("id,codigo,descricao,preco_venda,ncm,cfop,quantidade,desconto_maximo_percentual").eq("organization_id", organization.id).eq("finalidade", "revenda").order("descricao").then(({ data }) => setProdutos(data || []));
    supabase.from("transportadoras").select("id,nome").eq("organization_id", organization.id).eq("ativo", true).order("nome").then(({ data }) => setTransportadorasList(data || []));
    supabase.from("clientes").select("*").eq("organization_id", organization.id).order("nome").then(({ data }) => setClientesList(data || []));
  }, [organization?.id]);
  const {
    vendas,
    ganhosTecnico,
    notasFiscais,
    loading,
    error,
    fetchData,
    createVenda,
    updateVenda,
    cancelarVenda,
    emitirNFeVenda,
    emitirNFSeOS,
    cancelarNotaFiscal,
  } = useVendasData();

  const [activeTab, setActiveTab] = useState<"vendas" | "ganhos" | "notas">(() => new URLSearchParams(window.location.search).get("tab") === "notas" ? "notas" : "vendas");
  const [nfAmbiente, setNfAmbiente] = useState<"producao" | "homologacao">("producao");
  const notasAmbiente = notasFiscais.filter((n) => (((n as any).ambiente || "producao") === nfAmbiente));
  const [searchTerm, setSearchTerm] = useState("");
  const [dialogOpen, setDialogOpen] = useState(() => new URLSearchParams(window.location.search).get("nova") === "1");
  const [editingVenda, setEditingVenda] = useState<Venda | null>(null);
  const [viewingVenda, setViewingVenda] = useState<Venda | null>(null);
  const [viewingNF, setViewingNF] = useState<NotaFiscalEmitida | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  // Marcado apenas pelo botão "Salvar e emitir Nota" (rodapé). O "Salvar" do
  // topo grava a venda e deixa a nota como "Emissão pendente".
  const emitirAoSalvarRef = useRef(false);

  // Form state para nova venda
  const [vendaFormData, setVendaFormData] = useState({
    cliente_id: "",
    cliente_nome: "",
    cliente_cpf_cnpj: "",
    cliente_email: "",
    data_venda: todayDateInput(),
    forma_pagamento: "pix",
    status_pagamento: "pendente",
    obs: "",
  });
  const NFE_DEFAULT = {
    emitir_nota: false,
    natureza_operacao: "Venda de mercadoria", finalidade: "1", tipo: "1", destacar_impostos: false,
    cfop: "", csosn: "102", consumidor_final: true, pessoa_fisica: false,
    inscricao_estadual: "", indicador_ie: "9", telefone: "", cep: "", logradouro: "", numero: "", bairro: "", cidade: "", uf: "",
    modalidade_frete: "9", por_transportadora: false, transportadora_id: "",
    tipo_pagamento: "0", parcelas: 1, intervalo_dias: 30, obs_complementares: "",
  };
  const [nfeDados, setNfeDados] = useState<typeof NFE_DEFAULT>(() =>
    new URLSearchParams(window.location.search).get("nfe") === "1"
      ? { ...NFE_DEFAULT, emitir_nota: true }
      : NFE_DEFAULT);
  const [formTab, setFormTab] = useState("dados");
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const nf = (k: keyof typeof NFE_DEFAULT, v: any) => setNfeDados((p) => ({ ...p, [k]: v }));

  const [itensForm, setItensForm] = useState<Array<{
    id: string;
    produto_id: string | null;
    nome_produto: string;
    ncm: string;
    cfop: string;
    quantidade: number;
    preco_unitario: number;
    valor_total: number;
    desconto_percentual: number;
    desconto_valor: number;
    desconto_maximo_percentual: number;
    icms_percentual: number | null;
    icms_valor: number | null;
    pis_cofins_valor: number | null;
    ipi_valor: number | null;
  }>>([]);
  const vendaFieldErrors = {
    cliente_nome: validateRequiredText(vendaFormData.cliente_nome, "o nome do cliente"),
    itens: itensForm.length === 0 ? "Adicione pelo menos um item à venda." : undefined,
  };
  const vendaFieldIds = { cliente_nome: "venda-cliente-nome", itens: "venda-adicionar-item" } as const;
  const vendaFieldOrder = ["cliente_nome", "itens"] as const;
  const vendaBlocks = [
    { label: "Dados", fields: [] },
    { label: "Destinatário", fields: ["cliente_nome"] },
    { label: "Transporte", fields: [] },
    { label: "Produtos", fields: ["itens"] },
    { label: "Pagamento", fields: [] },
    { label: "Observações", fields: [] },
  ] as const;
  const vendaTabErrors: Record<string, number> = {
    destinatario: vendaFieldErrors.cliente_nome ? 1 : 0,
    produtos: vendaFieldErrors.itens ? 1 : 0,
  };

  useEffect(() => {
    if (organization?.id) fetchData();
  }, [organization?.id, fetchData]);

  const resetVendaForm = () => {
    setVendaFormData({
      cliente_id: "", cliente_nome: "", cliente_cpf_cnpj: "", cliente_email: "",
      data_venda: todayDateInput(),
      forma_pagamento: "pix", status_pagamento: "pendente", obs: "",
    });
    setItensForm([]);
    setEditingVenda(null);
    setNfeDados(NFE_DEFAULT);
    setFormTab("dados");
    setSubmitAttempted(false);
  };

  const handleOpenNewVenda = () => {
    navigate("/pdv");
  };

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setActiveTab(q.get("tab") === "notas" ? "notas" : "vendas");
    resetVendaForm();
    if (q.get("nfe") === "1") setNfeDados({ ...NFE_DEFAULT, emitir_nota: true });
    setDialogOpen(q.get("nova") === "1");
    window.scrollTo(0, 0);
  }, [location.key, location.search]);

  const closeVendaForm = () => {
    setDialogOpen(false);
    resetVendaForm();
    navigate("/vendas", { replace: true });
  };

  const handleVoltarVenda = async () => {
    const temDados = itensForm.length > 0 || vendaFormData.cliente_nome.trim() !== "" || vendaFormData.obs.trim() !== "";
    if (temDados && !await confirm({
      title: "Descartar esta venda?",
      description: "Os dados digitados nesta tela serão perdidos. Continuar?",
      variant: "destructive",
      confirmText: "Descartar",
    })) return;
    closeVendaForm();
  };

  const handleEditVenda = (venda: Venda) => {
    setEditingVenda(venda);
    setNfeDados({ ...NFE_DEFAULT, ...(((venda as any).nfe_dados) || {}) });
    setFormTab("dados");
    setVendaFormData({
      cliente_id: venda.cliente_id || "",
      cliente_nome: venda.cliente_nome,
      cliente_cpf_cnpj: venda.cliente_cpf_cnpj || "",
      cliente_email: venda.cliente_email || "",
      data_venda: venda.data_venda,
      forma_pagamento: venda.forma_pagamento || "pix",
      status_pagamento: venda.status_pagamento,
      obs: venda.obs || "",
    });
    setItensForm((venda.itens || []).map((item) => ({
      id: item.id,
      produto_id: item.produto_id,
      nome_produto: item.nome_produto,
      ncm: item.ncm || "",
      cfop: item.cfop || "5102",
      quantidade: item.quantidade,
      preco_unitario: item.preco_unitario,
      valor_total: item.valor_total,
      desconto_percentual: item.desconto_percentual,
      desconto_valor: item.desconto_valor,
      desconto_maximo_percentual: Number(produtos.find((p) => p.id === item.produto_id)?.desconto_maximo_percentual) || 0,
      icms_percentual: item.icms_percentual,
      icms_valor: item.icms_valor,
      pis_cofins_valor: item.pis_cofins_valor,
      ipi_valor: item.ipi_valor,
    })));
    setDialogOpen(true);
  };

  const handleAddItem = () => {
    const newItem = {
      id: crypto.randomUUID(),
      produto_id: null,
      nome_produto: "",
      ncm: "",
      cfop: "5102",
      quantidade: 1,
      preco_unitario: 0,
      valor_total: 0,
      desconto_percentual: 0,
      desconto_valor: 0,
      desconto_maximo_percentual: 0,
      icms_percentual: null,
      icms_valor: null,
      pis_cofins_valor: null,
      ipi_valor: null,
    };
    setItensForm((prev) => [...prev, newItem]);
  };

  const handleRemoveItem = (index: number) => {
    setItensForm((prev) => prev.filter((_, i) => i !== index));
  };

  // Estoque não guarda fração de unidade: linha de catálogo usa quantidade inteira.
  const itemDeEstoque = (produtoId?: string | null) => !!produtoId && produtoId !== "manual";

  const handleItemChange = (index: number, field: string, value: any) => {
    setItensForm((prev) => {
      const updated = [...prev];
      const item = { ...updated[index], [field]: value };

      // Auto-preencher produto selecionado (inclui o teto de desconto definido pelo administrador)
      if (field === "produto_id" && value === "manual") { item.produto_id = null as any; item.desconto_maximo_percentual = 0; }
      if (field === "produto_id" && value && value !== "manual") {
        const prod = produtos.find((p) => p.id === value);
        if (prod) {
          item.nome_produto = prod.descricao;
          item.ncm = prod.ncm || "";
          item.cfop = prod.cfop || "5102";
          item.preco_unitario = prod.preco_venda;
          item.desconto_maximo_percentual = Number(prod.desconto_maximo_percentual) || 0;
        }
      }

      // O usuário informa o percentual; o valor em R$ é derivado e limitado ao teto do item.
      if (field === "desconto_percentual") {
        const { percentual, limitado } = limitarPercentualDesconto(Number(value) || 0, item.desconto_maximo_percentual);
        if (limitado) toast.warning(`Desconto máximo deste item: ${tetoDesconto(item.desconto_maximo_percentual)}%`);
        item.desconto_percentual = percentual;
      }

      if (["quantidade", "preco_unitario", "desconto_percentual", "produto_id"].includes(field)) {
        // O servidor recusa quantidade fracionada em item de estoque: arredonda aqui
        // para a tela nunca enviar um valor que será rejeitado.
        if (itemDeEstoque(item.produto_id)) {
          item.quantidade = Math.max(1, Math.round(Number(item.quantidade) || 1));
        }
        const percentual = limitarPercentualDesconto(item.desconto_percentual, item.desconto_maximo_percentual).percentual;
        item.desconto_percentual = percentual;
        item.desconto_valor = calcularValorDesconto(item.quantidade, item.preco_unitario, percentual);
        item.valor_total = calcularTotalComDesconto(item.quantidade, item.preco_unitario, percentual);
      }

      updated[index] = item;
      return updated;
    });
  };

  const handleSubmitVenda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current) return;
    const emitirAposSalvar = emitirAoSalvarRef.current;
    emitirAoSalvarRef.current = false;
    if (!organization?.id || !user) {
      toast.error("Sem permissão");
      return;
    }
    setSubmitAttempted(true);
    if (Object.values(vendaFieldErrors).some(Boolean)) {
      setFormTab(vendaFieldErrors.cliente_nome ? "destinatario" : "produtos");
      requestAnimationFrame(() => focusFirstError(vendaFieldErrors, vendaFieldIds, vendaFieldOrder));
      return;
    }

    isSubmittingRef.current = true;
    setFormLoading(true);
    try {
      // Calculate required totals for the sale
      const subtotal = itensForm.reduce((sum, item) => sum + (item.quantidade * item.preco_unitario), 0);
      const totalDescontos = itensForm.reduce((sum, item) => sum + item.desconto_valor, 0);
      const totalImpostos = itensForm.reduce((sum, item) => sum + 
        (item.icms_valor || 0) + (item.pis_cofins_valor || 0) + (item.ipi_valor || 0), 0);
      const valorTotal = itensForm.reduce((sum, item) => sum + item.valor_total, 0);
      
      // Build complete sale data with all required fields
      const completeVendaData = {
        ...vendaFormData,
        organization_id: organization!.id,
        numero: `VDA-${Date.now()}`, // Generate unique sale number
        valor_produtos: subtotal,
        valor_desconto: totalDescontos,
        valor_impostos: totalImpostos,
        valor_total: valorTotal,
        status_pagamento: vendaFormData.status_pagamento as Venda["status_pagamento"],
        forma_pagamento: vendaFormData.forma_pagamento as Venda["forma_pagamento"],
        cliente_id: vendaFormData.cliente_id || null,
        vendido_por: user!.id,
        nf_numero: editingVenda?.nf_numero ?? null, nf_chave: editingVenda?.nf_chave ?? null,
        nf_emitida_em: editingVenda?.nf_emitida_em ?? null, nf_provider: editingVenda?.nf_provider ?? null,
        nfe_dados: nfeDados,
      };

      let vendaSalva: Venda | null = null;
      if (editingVenda) {
        const { numero: _n, ...updates } = completeVendaData;
        vendaSalva = await updateVenda(editingVenda.id, updates, itensForm);
        toast.success("Venda atualizada!");
      } else {
        vendaSalva = await createVenda(completeVendaData, itensForm);
        toast.success("Venda criada com sucesso!");
      }
      closeVendaForm();
      if (nfeDados.emitir_nota && vendaSalva && !vendaSalva.nf_numero) {
        if (emitirAposSalvar) {
          await handleEmitirNFe(vendaSalva.id);
        } else {
          toast.info("Venda salva. Nota fiscal com emissão pendente.");
        }
      }
    } catch (err: any) {
      toast.error("Erro ao salvar venda: " + err.message);
    } finally {
      isSubmittingRef.current = false;
      setFormLoading(false);
    }
  };

  const handleCancelarVenda = async (id: string) => {
    if (!await confirm({ title: "Cancelar venda", description: "O estoque será estornado. Continuar?", variant: "destructive", confirmText: "Cancelar Venda" })) return;
    try {
      await cancelarVenda(id);
      toast.success("Venda cancelada e estoque estornado!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  };

  const handleEmitirNFe = async (vendaId: string) => {
    try {
      setFormLoading(true);
      await emitirNFeVenda(vendaId, "focusnfe");
      toast.success("NF-e enviada! Confira o status em Notas Fiscais.");
    } catch (err: any) {
      let msg = err.message;
      try {
        const body = await err.context?.json?.();
        if (body?.problemas?.length) msg = body.problemas.join("\n");
        else if (body?.error) msg = body.error;
      } catch { /* ignore */ }
      toast.error("NF-e não emitida", { description: msg, duration: 12000 });
    } finally {
      setFormLoading(false);
    }
  };

  const handleReconsultarNF = async (nf: any) => {
    const fn = nf.tipo === "nfse" ? "emitir-nfse-os" : "emitir-nfe-venda";
    const { data, error } = await supabase.functions.invoke(fn, { body: { action: "consultar", nf_id: nf.id } });
    if (error && !data) { toast.error("Erro ao consultar: " + error.message); return; }
    const st = data?.nf?.status;
    toast[st === "autorizado" ? "success" : "info"](st === "autorizado" ? "Nota autorizada!" : st === "processando" ? "A nota ainda está em processamento." : `Situação: ${st}${data?.nf?.motivo_rejeicao ? " — " + data.nf.motivo_rejeicao : ""}`);
    fetchData();
  };

  const handleCancelarNF = async (nfId: string) => {
    const motivo = prompt("Justificativa do cancelamento (mínimo 15 caracteres):");
    if (!motivo) return;
    try {
      await cancelarNotaFiscal(nfId, motivo);
      toast.success("Nota fiscal cancelada!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  };

  // ==================== COMPUTED ====================
  const filteredVendas = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return vendas.filter((v) =>
      v.numero.toLowerCase().includes(term) ||
      v.cliente_nome.toLowerCase().includes(term) ||
      v.cliente_cpf_cnpj?.includes(term)
    );
  }, [vendas, searchTerm]);

  const vendasPendentes = useMemo(() => vendas.filter((v) => v.status_pagamento === "pendente").length, [vendas]);
  const valorTotalMes = useMemo(() => {
    const mesAtual = new Date().getMonth();
    const anoAtual = new Date().getFullYear();
    return vendas
      .filter((v) => {
        const d = parseDate(v.data_venda);
        return d.getMonth() === mesAtual && d.getFullYear() === anoAtual;
      })
      .reduce((acc, v) => acc + v.valor_total, 0);
  }, [vendas]);

  const statusConfig = (status: string) => {
    const map: Record<string, { label: string; variant: "default" | "destructive" | "secondary" | "outline"; icon: any }> = {
      pendente: { label: "Pendente", variant: "secondary", icon: AlertTriangle },
      pago: { label: "Pago", variant: "default", icon: FileCheck },
      parcial: { label: "Parcial", variant: "outline", icon: AlertTriangle },
      cancelado: { label: "Cancelado", variant: "destructive", icon: XCircle },
    };
    return map[status] || { label: status, variant: "outline", icon: AlertTriangle };
  };

  // ==================== RENDER ====================
  if (loading) return <MainLayout><div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div></MainLayout>;

  if (dialogOpen) return (
    <MainLayout>
            {/* Create/Edit Dialog */}
            <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h1 className="text-2xl font-bold">{editingVenda ? "Editar Venda / NF-e" : "Nova Venda / NF-e"}</h1>
                    <p className="text-sm text-muted-foreground">Vendas › {editingVenda ? "Editar" : "Nova"}</p>
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" className="min-h-11" onClick={handleVoltarVenda}>Voltar</Button>
                    <Button
                      type="submit"
                      form="venda-form"
                      className="min-h-11"
                      disabled={formLoading}
                      onClick={() => { emitirAoSalvarRef.current = false; }}
                      title="Salva a venda e deixa a nota como Emissão pendente"
                    >{formLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}</Button>
                  </div>
                </div>
                <Tabs value={formTab} onValueChange={setFormTab}>
                <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-full p-1">
                  {FORM_TABS.map(([v, l]) => <TabsTrigger key={v} value={v} className="min-h-11 rounded-full">{l}{submitAttempted && vendaTabErrors[v] ? ` (${vendaTabErrors[v]} para corrigir)` : ""}</TabsTrigger>)}
                </TabsList>
                <form noValidate onSubmit={handleSubmitVenda} id="venda-form" className="pt-4">
                  <div className="space-y-4">
                    <FormBlockProgress blocks={vendaBlocks} errors={vendaFieldErrors} touched={submitAttempted ? { cliente_nome: true, itens: true } : {}} />
                    {submitAttempted ? <FormErrorSummary errors={vendaFieldErrors} idByField={vendaFieldIds} order={vendaFieldOrder} /> : null}
                    <TabsContent value="dados" className="mt-0">
                    <section className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><FileText className="h-4 w-4 text-primary" />Dados da nota</h4>
                      <div className="flex items-center gap-3 rounded-lg border p-3">
                        <Switch checked={nfeDados.emitir_nota} onCheckedChange={(v) => nf("emitir_nota", v)} />
                        <Label>Emitir nota fiscal para esta venda</Label>
                      </div>
                      {nfeDados.emitir_nota && (
                      <>
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div className="md:col-span-3"><Label>Natureza da Operação</Label><Input value={nfeDados.natureza_operacao} onChange={(e) => nf("natureza_operacao", e.target.value)} /></div>
                        <div><Label>Finalidade</Label>
                          <Select value={nfeDados.finalidade} onValueChange={(v) => nf("finalidade", v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="1">Normal</SelectItem><SelectItem value="2">Complementar</SelectItem><SelectItem value="3">Ajuste</SelectItem><SelectItem value="4">Devolução</SelectItem></SelectContent>
                          </Select></div>
                        <div><Label>Tipo</Label>
                          <Select value={nfeDados.tipo} onValueChange={(v) => nf("tipo", v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent><SelectItem value="1">Saída</SelectItem><SelectItem value="0">Entrada</SelectItem></SelectContent>
                          </Select></div>
                        <div><Label>CFOP padrão</Label><Input placeholder="5102" value={nfeDados.cfop} onChange={(e) => nf("cfop", e.target.value.replace(/\D/g, "").slice(0, 4))} /></div>
                        <div><Label>CSOSN padrão</Label>
                          <Select value={nfeDados.csosn} onValueChange={(v) => nf("csosn", v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="101">101 - Tributada com crédito</SelectItem>
                              <SelectItem value="102">102 - Tributada sem crédito</SelectItem>
                              <SelectItem value="103">103 - Isenção por faixa de receita</SelectItem>
                              <SelectItem value="300">300 - Imune</SelectItem>
                              <SelectItem value="400">400 - Não tributada</SelectItem>
                              <SelectItem value="500">500 - ICMS cobrado por ST</SelectItem>
                              <SelectItem value="900">900 - Outros</SelectItem>
                            </SelectContent>
                          </Select></div>
                        <div className="flex items-center gap-3 md:col-span-2"><Switch checked={nfeDados.destacar_impostos} onCheckedChange={(v) => nf("destacar_impostos", v)} /><Label>Precisa destacar impostos?</Label></div>
                      </div>
                      <p className="text-xs text-muted-foreground">Número e série são reservados automaticamente na emissão.</p>
                      </>
                      )}
                    </section>
                    </TabsContent>
                    <TabsContent value="destinatario" className="mt-0">
                    <section id="sec-cliente" className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><User className="h-4 w-4 text-primary" />Destinatário</h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <Label htmlFor="venda-cliente-nome">Nome do Cliente *</Label>
                        <Select value={vendaFormData.cliente_id || ""} onValueChange={(v) => { const c = clientesList.find((x) => x.id === v); setVendaFormData({ ...vendaFormData, cliente_id: v, cliente_nome: c?.nome || "", cliente_cpf_cnpj: c?.cpf_cnpj || "", cliente_email: c?.email || "" }); if (c) setNfeDados((p) => ({ ...p, inscricao_estadual: c.inscricao_estadual || "", indicador_ie: c.indicador_ie || p.indicador_ie, telefone: c.telefone || c.whatsapp || "", cep: c.cep || "", logradouro: c.endereco || c.logradouro || "", numero: c.numero || "", bairro: c.bairro || "", cidade: c.cidade || "", uf: c.estado || c.uf || "", pessoa_fisica: (c.cpf_cnpj || "").replace(/\D/g, "").length === 11 })); }}>
                          <SelectTrigger><SelectValue placeholder="Selecione o cliente cadastrado" /></SelectTrigger>
                          <SelectContent>{clientesList.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}</SelectContent>
                        </Select>
                        <Input id="venda-cliente-nome" {...fieldKeyboardProps("name")} {...fieldErrorProps(submitAttempted ? vendaFieldErrors.cliente_nome : undefined, "venda-cliente-nome-erro")} value={vendaFormData.cliente_nome} onChange={(e) => setVendaFormData({...vendaFormData, cliente_nome: e.target.value})} required />
                        <FieldError id="venda-cliente-nome-erro" error={submitAttempted ? vendaFieldErrors.cliente_nome : undefined} />
                      </div>
                      <div>
                        <Label htmlFor="venda-cliente-documento">CPF/CNPJ</Label>
                        <Input id="venda-cliente-documento" {...fieldKeyboardProps("document")} value={vendaFormData.cliente_cpf_cnpj} onChange={(e) => setVendaFormData({...vendaFormData, cliente_cpf_cnpj: formatCpfCnpj(e.target.value)})} />
                      </div>
                      <div>
                        <Label htmlFor="venda-cliente-email">Email</Label>
                        <Input id="venda-cliente-email" type="email" {...fieldKeyboardProps("email")} value={vendaFormData.cliente_email} onChange={(e) => setVendaFormData({...vendaFormData, cliente_email: e.target.value})} />
                      </div>
                    </div>
                      {nfeDados.emitir_nota && (
                      <>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div><Label>Inscr. Estadual</Label><Input value={nfeDados.inscricao_estadual} onChange={(e) => nf("inscricao_estadual", e.target.value)} /></div>
                      <div><Label>Indicador IE</Label>
                        <Select value={nfeDados.indicador_ie} onValueChange={(v) => nf("indicador_ie", v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="1">Contribuinte ICMS</SelectItem><SelectItem value="2">Isento</SelectItem><SelectItem value="9">Não contribuinte</SelectItem></SelectContent>
                        </Select></div>
                      <div><Label htmlFor="venda-telefone">Telefone</Label><Input id="venda-telefone" type="tel" {...fieldKeyboardProps("phone")} value={nfeDados.telefone} onChange={(e) => nf("telefone", formatPhone(e.target.value))} /></div>
                      <div><Label htmlFor="venda-cep">CEP</Label><Input id="venda-cep" {...fieldKeyboardProps("cep")} value={nfeDados.cep} onChange={(e) => nf("cep", formatCep(e.target.value))} /></div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-6 gap-4">
                      <div className="md:col-span-3"><Label>Rua</Label><Input value={nfeDados.logradouro} onChange={(e) => nf("logradouro", e.target.value)} /></div>
                      <div><Label>Número</Label><Input value={nfeDados.numero} onChange={(e) => nf("numero", e.target.value)} /></div>
                      <div className="md:col-span-2"><Label>Bairro</Label><Input value={nfeDados.bairro} onChange={(e) => nf("bairro", e.target.value)} /></div>
                      <div className="md:col-span-4"><Label htmlFor="venda-cidade">Cidade</Label><Input id="venda-cidade" {...fieldKeyboardProps("city")} value={nfeDados.cidade} onChange={(e) => nf("cidade", e.target.value)} /></div>
                      <div className="md:col-span-2"><Label>Estado (UF)</Label><Input maxLength={2} value={nfeDados.uf} onChange={(e) => nf("uf", e.target.value.toUpperCase())} /></div>
                    </div>
                    <div className="flex flex-wrap gap-6">
                      <div className="flex items-center gap-3"><Switch checked={nfeDados.consumidor_final} onCheckedChange={(v) => nf("consumidor_final", v)} /><Label>Consumidor final?</Label></div>
                      <div className="flex items-center gap-3"><Switch checked={nfeDados.pessoa_fisica} onCheckedChange={(v) => nf("pessoa_fisica", v)} /><Label>Pessoa física?</Label></div>
                    </div>
                      </>
                      )}
                    </section>
                    </TabsContent>
                    <TabsContent value="produtos" className="mt-0">
                    <section id="sec-itens" className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><Package className="h-4 w-4 text-primary" />Produtos</h4>
                    {itensForm.length === 0 && <p className="text-muted-foreground text-center py-4">Nenhum item adicionado</p>}
                    <FieldError error={submitAttempted ? vendaFieldErrors.itens : undefined} />
                    <div className="space-y-2">
                      {itensForm.map((item, idx) => (
                        <div key={item.id} className="rounded-md border border-border/60 bg-card/50 px-2 py-1.5 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <div className="min-w-0 flex-1">
                              <SmartSelect
                                placeholder="Buscar produto..."
                                options={produtos.map((p) => ({ id: p.id, label: `${p.codigo ? p.codigo + " · " : ""}${p.descricao}`, sublabel: formatCurrency(p.preco_venda) }))}
                                value={item.produto_id || undefined}
                                onSelect={(o) => handleItemChange(idx, "produto_id", o.id)}
                                onClear={() => handleItemChange(idx, "produto_id", "manual")}
                              />
                            </div>
                            <Button type="button" variant="ghost" size="sm" aria-label={`Remover item ${idx + 1}`} className="h-11 min-h-11 shrink-0 px-2 text-xs text-destructive/80 hover:text-destructive md:h-6 md:min-h-0 md:px-1.5 md:text-[11px]" onClick={() => handleRemoveItem(idx)}><Trash2 className="mr-0.5 h-[18px] w-[18px] text-destructive" />Remover</Button>
                          </div>
                          <div className="grid grid-cols-2 items-center gap-2 md:grid-cols-[32%_14%_20%_14%_1fr] md:gap-1">
                            <Input value={item.nome_produto} onChange={(e) => handleItemChange(idx, "nome_produto", e.target.value)} placeholder="Nome do item" aria-label={`Nome do item ${idx + 1}`} className="col-span-2 h-11 w-full min-w-0 px-2 text-base md:col-span-1 md:h-7 md:px-1.5 md:text-[11px]" />
                            <NumberInput value={item.quantidade} onChange={(v) => handleItemChange(idx, "quantidade", itemDeEstoque(item.produto_id) ? Math.max(1, Math.round(v)) : v)} step={itemDeEstoque(item.produto_id) ? 1 : 0.001} min={itemDeEstoque(item.produto_id) ? 1 : 0.001} placeholder="Qtd" aria-label={`Quantidade do item ${idx + 1}`} className="h-11 w-full min-w-0 px-2 text-center text-base md:h-7 md:px-1.5 md:text-[11px]" />
                            {/* Preço editável para todos os itens (catálogo ou manual) */}
                                                        <NumberInput value={item.preco_unitario} onChange={(v) => handleItemChange(idx, "preco_unitario", v)} step={0.01} min={0} placeholder="Preço unit." title="Preço unitário" aria-label={`Preço unitário do item ${idx + 1}`} className="h-11 w-full min-w-0 px-2 text-right text-base md:h-7 md:px-1.5 md:text-[11px]" />
                            <NumberInput value={item.desconto_percentual} onChange={(v) => handleItemChange(idx, "desconto_percentual", v)} step={0.1} min={0} max={tetoDesconto(item.desconto_maximo_percentual)} placeholder="Desc %" title={`Desconto máximo: ${tetoDesconto(item.desconto_maximo_percentual)}%`} aria-label={`Desconto percentual do item ${idx + 1}`} className="h-11 w-full min-w-0 px-2 text-center text-base md:h-7 md:px-1.5 md:text-[11px]" />
                            <div className="flex h-11 min-w-0 items-center justify-end break-words px-1 text-right text-sm font-semibold text-primary md:h-7 md:text-[11px]">{formatCurrency(item.valor_total)}</div>
                          </div>
                          {item.desconto_valor > 0 && <p className="text-[10px] text-muted-foreground text-right">Desconto: - {formatCurrency(item.desconto_valor)} ({item.desconto_percentual}%)</p>}
                        </div>
                      ))}
                    </div>
                    <Button id="venda-adicionar-item" type="button" variant="outline" onClick={handleAddItem} className="min-h-11 w-fit"><Plus className="h-4 w-4 mr-2" />Adicionar Item</Button>
                    {itensForm.length > 0 && (
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-sm">
                        <div><p className="text-muted-foreground text-xs">Subtotal</p><p className="font-semibold">{formatCurrency(itensForm.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0))}</p></div>
                        <div><p className="text-muted-foreground text-xs">Descontos</p><p className="font-semibold text-destructive">-{formatCurrency(itensForm.reduce((s, i) => s + i.desconto_valor, 0))}</p></div>
                        <div className="text-right"><p className="text-muted-foreground text-xs">Total</p><p className="text-lg font-bold text-primary">{formatCurrency(itensForm.reduce((s, i) => s + i.valor_total, 0))}</p></div>
                      </div>
                    )}
                    </section>
                    </TabsContent>
                    <TabsContent value="transporte" className="mt-0">
                    <section className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><Truck className="h-4 w-4 text-primary" />Transporte</h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div><Label>Frete</Label>
                          <Select value={nfeDados.modalidade_frete} onValueChange={(v) => nf("modalidade_frete", v)}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="0">Por conta do emitente</SelectItem>
                              <SelectItem value="1">Por conta do destinatário</SelectItem>
                              <SelectItem value="2">Por conta de terceiros</SelectItem>
                              <SelectItem value="9">Sem frete</SelectItem>
                            </SelectContent>
                          </Select></div>
                        <div className="flex items-center gap-3 pt-6"><Switch checked={nfeDados.por_transportadora} onCheckedChange={(v) => nf("por_transportadora", v)} /><Label>Frete feito por transportadora?</Label></div>
                        {nfeDados.por_transportadora && <div className="md:col-span-2"><Label>Transportadora</Label>
                          <Select value={nfeDados.transportadora_id} onValueChange={(v) => nf("transportadora_id", v)}>
                            <SelectTrigger><SelectValue placeholder="Selecione a transportadora" /></SelectTrigger>
                            <SelectContent>{transportadorasList.map((t) => <SelectItem key={t.id} value={t.id}>{t.nome}</SelectItem>)}</SelectContent>
                          </Select></div>}
                      </div>
                    </section>
                    </TabsContent>
                    <TabsContent value="pagamento" className="mt-0">
                    <section id="sec-pagamento" className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><CreditCard className="h-4 w-4 text-primary" />Informações de Pagamento</h4>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div><Label>Tipo de Pagamento</Label>
                        <Select value={nfeDados.tipo_pagamento} onValueChange={(v) => nf("tipo_pagamento", v)}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent><SelectItem value="0">À vista</SelectItem><SelectItem value="1">A prazo</SelectItem></SelectContent>
                        </Select></div>
                      {nfeDados.tipo_pagamento === "1" && <>
                        <div><Label>Quantidade de parcelas</Label><NumberInput value={nfeDados.parcelas} onChange={(v) => nf("parcelas", Math.max(1, Math.round(v)))} min={1} step={1} /></div>
                        <div><Label>Intervalo entre parcelas (dias)</Label><NumberInput value={nfeDados.intervalo_dias} onChange={(v) => nf("intervalo_dias", Math.max(0, Math.round(v)))} min={0} step={1} /></div>
                      </>}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <Label>Data da Venda</Label>
                        <Input type="date" value={vendaFormData.data_venda} onChange={(e) => setVendaFormData({...vendaFormData, data_venda: e.target.value})} />
                      </div>
                      <div>
                        <Label>Forma de Pagamento</Label>
                        <Select value={vendaFormData.forma_pagamento} onValueChange={(v) => setVendaFormData({...vendaFormData, forma_pagamento: v})}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {FORMAS_PAGAMENTO.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label>Status Pagamento</Label>
                        <Select value={vendaFormData.status_pagamento} onValueChange={(v) => setVendaFormData({...vendaFormData, status_pagamento: v})}>
                          <SelectTrigger><SelectValue /></SelectTrigger>
                          <SelectContent>
                            {STATUS_PAGAMENTO.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    </section>
                    </TabsContent>
                    <TabsContent value="obs" className="mt-0">
                    <section id="sec-totais" className="rounded-xl border bg-card p-4 md:p-6 space-y-4 shadow-sm"><h4 className="font-semibold flex items-center gap-2"><FileText className="h-4 w-4 text-primary" />Informações sobre a nota</h4>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div><Label>Subtotal</Label><p className="text-xl font-bold">{formatCurrency(itensForm.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0))}</p></div>
                      <div><Label>Descontos</Label><p className="text-xl font-bold text-destructive">-{formatCurrency(itensForm.reduce((s, i) => s + i.desconto_valor, 0))}</p></div>
                      <div><Label>Impostos (est.)</Label><p className="text-xl font-bold">{formatCurrency(itensForm.reduce((s, i) => s + (i.icms_valor || 0) + (i.pis_cofins_valor || 0) + (i.ipi_valor || 0), 0))}</p></div>
                      <div><Label>Total</Label><p className="text-xl font-bold text-primary">{formatCurrency(itensForm.reduce((s, i) => s + i.valor_total, 0))}</p></div>
                    </div>
                    <div>
                      <Label>Observações internas</Label>
                      <Input value={vendaFormData.obs} onChange={(e) => setVendaFormData({...vendaFormData, obs: e.target.value})} />
                    </div>
                    <div>
                      <Label>Observações complementares (saem na nota)</Label>
                      <Textarea rows={3} value={nfeDados.obs_complementares} onChange={(e) => nf("obs_complementares", e.target.value)} />
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-primary/10 px-4 py-3"><span className="font-medium">Total da Nota</span><span className="text-lg font-bold text-primary">{formatCurrency(itensForm.reduce((s, i) => s + i.valor_total, 0))}</span></div>
                    </section>
                    </TabsContent>
                  </div>
                </form>
                <div className="flex justify-between pb-6">
                  <Button type="button" variant="outline" className="min-h-11" disabled={formTab === FORM_TABS[0][0]} onClick={() => setFormTab(FORM_TABS[Math.max(0, FORM_TABS.findIndex((t) => t[0] === formTab) - 1)][0])}>Anterior</Button>
                  {formTab !== FORM_TABS[FORM_TABS.length - 1][0]
                    ? <Button type="button" className="min-h-11" onClick={() => setFormTab(FORM_TABS[FORM_TABS.findIndex((t) => t[0] === formTab) + 1][0])}>Próxima</Button>
                    : <Button
                        type="submit"
                        form="venda-form"
                        disabled={formLoading}
                        onClick={() => { emitirAoSalvarRef.current = nfeDados.emitir_nota; }}
                        title={nfeDados.emitir_nota ? "Salva a venda e envia a nota para emissão" : "Salva a venda"}
                      >{formLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : nfeDados.emitir_nota ? "Salvar e emitir Nota" : "Salvar"}</Button>}
                </div>
                </Tabs>
              </div>
    </MainLayout>
  );

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          dataTour="vendas-page"
          eyebrow="Vendas"
          title="Vendas"
          actions={<Button data-tour="vendas-nova" className="gradient-primary shadow-soft" onClick={handleOpenNewVenda}><Plus className="h-4 w-4 mr-2" />Nova Venda</Button>}
        />

        <PainelOrdenavel tela="vendas">

        {/* KPIs */}
        <div data-bloco="indicadores" data-rotulo="Indicadores" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <KpiCard label="Vendas do Mês" value={formatCurrency(valorTotalMes)} icon={DollarSign} color="green" />
          <KpiCard label="Pendentes" value={vendasPendentes} trend={vendasPendentes > 0 ? "aguardando pagamento ou nota" : "nada pendente"} icon={AlertTriangle} color="orange" />
        </div>

        {/* Tabs */}
        <div data-bloco="conteudo" data-rotulo="Vendas, ganhos e notas fiscais">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="vendas"><Package className="h-4 w-4 mr-2" />Vendas</TabsTrigger>
            <TabsTrigger value="ganhos"><DollarSign className="h-4 w-4 mr-2" />Meus Ganhos</TabsTrigger>
            <TabsTrigger value="notas"><FileText className="h-4 w-4 mr-2" />Notas Fiscais</TabsTrigger>
          </TabsList>

          {/* VENDAS TAB */}
          <TabsContent value="vendas" className="mt-4">
            <div className="mb-4 flex gap-2">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Filtrar por venda, cliente, CPF/CNPJ..." aria-label="Filtrar vendas nesta lista"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 min-h-11 text-base md:text-sm"
                />
              </div>
            </div>

            <PremiumTable
              data={filteredVendas}
              columns={[
                { key: "numero", label: "Número", width: "w-[110px]" },
                { key: "data_venda", label: "Data", width: "w-[100px]" },
                { key: "cliente_nome", label: "Cliente", width: "flex-1", mobileRole: "summary" as const },
                { key: "valor_total", label: "Total", width: "w-[120px]", align: "right" as const, mobileRole: "summary" as const },
                { key: "forma_pagamento", label: "Pagamento", width: "w-[100px]" },
                { key: "status_pagamento", label: "Status", width: "w-[100px]", align: "center" as const, mobileRole: "summary" as const },
                { key: "nf_numero", label: "NF-e", width: "w-[100px]" },
                { key: "acoes", label: "Ações", width: "w-[300px]", mobileRole: "action" as const },
              ]}
              renderCell={(item, key) => {
                if (key === "data_venda") return <span>{formatDate(item.data_venda)}</span>;
                if (key === "valor_total") return <span className="font-bold text-green-700">{formatCurrency(item.valor_total)}</span>;
                if (key === "forma_pagamento") {
                  const f = FORMAS_PAGAMENTO.find((x) => x.value === item.forma_pagamento);
                  return <Badge variant="outline">{f?.label || item.forma_pagamento}</Badge>;
                }
                if (key === "status_pagamento") {
                  const cfg = statusConfig(item.status_pagamento);
                  return <Badge variant={cfg.variant} className="gap-1"><cfg.icon className="h-3 w-3" />{cfg.label}</Badge>;
                }
                if (key === "nf_numero") {
                  if (item.nf_numero) {
                    return (
                      <Badge variant="outline" className="bg-green-50 text-green-700 cursor-pointer" onClick={() => setViewingNF(notasFiscais.find((n) => n.venda_id === item.id)!)}>
                        <FileCheck className="h-3 w-3 mr-1" />{item.nf_numero}
                      </Badge>
                    );
                  }
                  if ((item as any).nfe_dados?.emitir_nota === true && item.status_pagamento !== "cancelado") {
                    return (
                      <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700 whitespace-nowrap">
                        <AlertTriangle className="h-3 w-3 mr-1" />Emissão pendente
                      </Badge>
                    );
                  }
                  return <span className="text-gray-400">—</span>;
                }
                if (key === "acoes") {
                  return (
                    <div className="flex gap-1 justify-end" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="sm" className="px-2 text-xs" onClick={() => setViewingVenda(item)}><Eye className="mr-1 h-[18px] w-[18px]" />Ver</Button>
                      <Button variant="ghost" size="sm" className="px-2 text-xs" onClick={() => handleEditVenda(item)}><Pencil className="mr-1 h-[18px] w-[18px]" />Editar</Button>
                      {!item.nf_numero && item.status_pagamento !== "cancelado" && (item as any).nfe_dados?.emitir_nota === true && (
                        <Button variant="ghost" size="sm" className="px-2 text-xs text-blue-600" onClick={() => handleEmitirNFe(item.id)}><FileText className="mr-1 h-4 w-4" />Emitir NF-e</Button>
                      )}
                      {item.nf_numero && item.status_pagamento !== "cancelado" && (
                        <Button variant="ghost" size="sm" className="px-2 text-xs text-red-600" onClick={() => handleCancelarNF(notasFiscais.find((n) => n.venda_id === item.id)!.id)}><Ban className="mr-1.5 h-[18px] w-[18px] text-destructive" />Cancelar NF</Button>
                      )}
                      {item.status_pagamento !== "cancelado" && (
                        <Button variant="ghost" size="sm" className="px-2 text-xs text-red-600" onClick={() => handleCancelarVenda(item.id)}><Ban className="mr-1.5 h-[18px] w-[18px] text-destructive" />Cancelar venda</Button>
                      )}
                    </div>
                  );
                }
                return item[key];
              }}
              emptyMessage={searchTerm ? "Nenhuma venda encontrada" : "Nenhuma venda cadastrada"}
              loading={loading}
              error={error}
              onRetry={fetchData}
              filtered={Boolean(searchTerm)}
              onClearFilters={() => setSearchTerm("")}
              resetKey={searchTerm}
            />

            {/* View Dialog */}
            <Dialog open={!!viewingVenda} onOpenChange={() => setViewingVenda(null)}>
              <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col">
                <DialogHeader className="shrink-0">
                  <DialogTitle>Venda {viewingVenda?.numero}</DialogTitle>
                  <DialogDescription>Data: {formatDate(viewingVenda?.data_venda)} | {formatCurrency(viewingVenda?.valor_total || 0)}</DialogDescription>
                </DialogHeader>
                <div className="flex-1 overflow-y-auto p-4 pb-24">
                  <div className="grid gap-4 py-4">
                    <div className="grid grid-cols-1 gap-4 break-words [overflow-wrap:anywhere] sm:grid-cols-2">
                      <div><Label>Cliente</Label><p>{viewingVenda?.cliente_nome}</p></div>
                      <div><Label>CPF/CNPJ</Label><p>{viewingVenda?.cliente_cpf_cnpj || "—"}</p></div>
                      <div><Label>Email</Label><p>{viewingVenda?.cliente_email || "—"}</p></div>
                      <div><Label>Pagamento</Label><p>{FORMAS_PAGAMENTO.find(f => f.value === viewingVenda?.forma_pagamento)?.label || viewingVenda?.forma_pagamento}</p></div>
                    </div>
                    <Separator />
                    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                      <div><Label>Produtos</Label><p className="text-xl font-bold">{formatCurrency(viewingVenda?.valor_produtos || 0)}</p></div>
                      <div><Label>Desconto</Label><p className="text-xl font-bold text-red-700">-{formatCurrency(viewingVenda?.valor_desconto || 0)}</p></div>
                      <div><Label>Impostos</Label><p className="text-xl font-bold">{formatCurrency(viewingVenda?.valor_impostos || 0)}</p></div>
                      <div><Label>Total</Label><p className="text-xl font-bold text-green-700">{formatCurrency(viewingVenda?.valor_total || 0)}</p></div>
                    </div>
                    <Separator />
                    <h4 className="font-semibold">Itens</h4>
                    <ul className="space-y-3 md:hidden" aria-label="Itens da venda em cartões" data-venda-itens-mobile="true">
                      {viewingVenda?.itens?.map((item) => (
                        <li key={item.id} className="rounded-lg border border-border/60 bg-card p-3 shadow-soft">
                          <p className="break-words font-medium [overflow-wrap:anywhere]">{item.nome_produto}</p>
                          <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                            <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Qtd</dt><dd className="mt-0.5 tabular-nums">{item.quantidade}</dd></div>
                            <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Unit.</dt><dd className="mt-0.5 tabular-nums">{formatCurrency(item.preco_unitario)}</dd></div>
                            <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Desc.</dt><dd className="mt-0.5 tabular-nums">{formatCurrency(item.desconto_valor)}</dd></div>
                            <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Total</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatCurrency(item.valor_total)}</dd></div>
                          </dl>
                        </li>
                      ))}
                      {!viewingVenda?.itens?.length && (
                        <li className="rounded-md border p-4 text-center text-sm text-muted-foreground">Nenhum item nesta venda.</li>
                      )}
                    </ul>
                    <div className="hidden overflow-x-auto md:block">
                      <table className="w-full text-sm">
                        <thead><tr className="border-b"><th className="text-left p-2">Produto</th><th className="text-right p-2">Qtd</th><th className="text-right p-2">Unit.</th><th className="text-right p-2">Desc.</th><th className="text-right p-2">Total</th></tr></thead>
                        <tbody>
                          {viewingVenda?.itens?.map((item) => (
                            <tr key={item.id} className="border-b">
                              <td className="p-2">{item.nome_produto}</td>
                              <td className="text-right p-2">{item.quantidade}</td>
                              <td className="text-right p-2">{formatCurrency(item.preco_unitario)}</td>
                              <td className="text-right p-2">{formatCurrency(item.desconto_valor)}</td>
                              <td className="text-right p-2 font-medium">{formatCurrency(item.valor_total)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {viewingVenda?.obs && (
                      <div><Label>Observações</Label><p>{viewingVenda?.obs}</p></div>
                    )}
                  </div>
                </div>
                <DialogFooter className="shrink-0">
                  <Button variant="outline" onClick={() => setViewingVenda(null)}>Fechar</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

          </TabsContent>

          {/* GANHOS TAB */}
          <TabsContent value="ganhos" className="mt-4">
            {ganhosTecnico.length === 0 && !error ? (
              <AlertBox type="info" title="Nenhum ganho registrado" items={[{ label: "", value: "Suas comissões sobre vendas aparecerão aqui" }]} />
            ) : (
              <PremiumTable
                data={ganhosTecnico}
                columns={[
                  { key: "created_at", label: "Data", width: "w-[100px]" },
                  { key: "venda_id", label: "Venda", width: "w-[120px]", mobileRole: "summary" as const },
                  { key: "valor_venda", label: "Valor Venda", width: "w-[120px]", align: "right" as const },
                  { key: "comissao_percentual", label: "% Comissão", width: "w-[100px]", align: "right" as const },
                  { key: "valor_comissao", label: "Sua Comissão", width: "w-[120px]", align: "right" as const, mobileRole: "summary" as const },
                  { key: "status", label: "Status", width: "w-[100px]", align: "center" as const, mobileRole: "summary" as const },
                ]}
                renderCell={(item, key) => {
                  if (key === "created_at") return <span>{formatDate(item.created_at)}</span>;
                  if (key === "venda_id") return <span className="font-mono text-sm">{item.venda_id.slice(0, 8)}...</span>;
                  if (key === "valor_venda") return <span>{formatCurrency(item.valor_venda || 0)}</span>;
                  if (key === "comissao_percentual") return <span className="font-medium">{item.comissao_percentual?.toFixed(1) || 0}%</span>;
                  if (key === "valor_comissao") return <span className="font-bold text-green-700">{formatCurrency(item.valor_comissao || 0)}</span>;
                  if (key === "status") {
                    const cfg = statusConfig(item.status);
                    return <Badge variant={cfg.variant} className="gap-1"><cfg.icon className="h-3 w-3" />{cfg.label}</Badge>;
                  }
                  return item[key];
                }}
                emptyMessage="Nenhum ganho"
                loading={loading}
                error={error}
                onRetry={fetchData}
                resetKey={activeTab}
              />
            )}
          </TabsContent>

          {/* NOTAS FISCAIS TAB */}
          <TabsContent value="notas" className="mt-4">
            <div className="mb-3 flex gap-2">
              <Button size="sm" variant={nfAmbiente === "producao" ? "secondary" : "ghost"} onClick={() => setNfAmbiente("producao")}>Produção</Button>
              <Button size="sm" variant={nfAmbiente === "homologacao" ? "secondary" : "ghost"} onClick={() => setNfAmbiente("homologacao")}>Homologação (testes)</Button>
            </div>
            {notasAmbiente.length === 0 && !error ? (
              <AlertBox type="info" title="Nenhuma nota fiscal" items={[{ label: "", value: nfAmbiente === "producao" ? "Notas de produção emitidas para vendas e OS aparecerão aqui" : "Nenhuma nota de teste" }]} />
            ) : (
              <PremiumTable
                data={notasAmbiente}
                columns={[
                  { key: "tipo", label: "Tipo", width: "w-[80px]", align: "center" as const },
                  { key: "numero", label: "Número", width: "w-[100px]" },
                  { key: "emitida_em", label: "Emissão", width: "w-[150px]" },
                  { key: "cliente_nome", label: "Cliente", width: "flex-1", mobileRole: "summary" as const },
                  { key: "valor_total", label: "Total", width: "w-[120px]", align: "right" as const, mobileRole: "summary" as const },
                  { key: "status", label: "Status", width: "w-[120px]", align: "center" as const, mobileRole: "summary" as const },
                  { key: "acoes", label: "Ações", width: "w-[340px]", mobileRole: "action" as const },
                ]}
                renderCell={(item, key) => {
                  if (key === "tipo") {
                    const colors = { nfe: "bg-blue-50 text-blue-700", nfse: "bg-green-50 text-green-700", nfce: "bg-purple-50 text-purple-700" };
                    return <Badge variant="outline" className={colors[item.tipo as keyof typeof colors] || "bg-gray-50 text-gray-700"}>{item.tipo.toUpperCase()}</Badge>;
                  }
                  if (key === "emitida_em") return <span>{formatDate(item.emitida_em)}</span>;
                  if (key === "valor_total") return <span className="font-bold">{formatCurrency(item.valor_total || 0)}</span>;
                  if (key === "status") {
                    const statusMap: Record<string, { label: string; variant: "default" | "destructive" | "secondary" | "outline" }> = {
                      autorizado: { label: "Autorizado", variant: "default" },
                      rejeitado: { label: "Rejeitado", variant: "destructive" },
                      cancelado: { label: "Cancelado", variant: "destructive" },
                      pendente: { label: "Pendente", variant: "secondary" },
                      processando: { label: "Processando", variant: "secondary" },
                      denegado: { label: "Denegado", variant: "destructive" },
                    };
                    const cfg = statusMap[item.status || "pendente"] || { label: item.status, variant: "outline" as const };
                    return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
                  }
                  if (key === "acoes") {
                    return (
                      <div className="flex gap-1 justify-end">
                        {item.xml_url && (
                          <a href={item.xml_url} target="_blank" rel="noreferrer">
                            <Button variant="ghost" size="sm" className="px-2 text-xs"><Download className="mr-1 h-4 w-4" />XML</Button>
                          </a>
                        )}
                        {item.pdf_url && (
                          <a href={item.pdf_url} target="_blank" rel="noreferrer">
                            <Button variant="ghost" size="sm" className="px-2 text-xs"><FileText className="mr-1 h-4 w-4" />DANFE</Button>
                          </a>
                        )}
                        {item.status === "processando" && (
                          <Button variant="ghost" size="sm" className="px-2 text-xs" onClick={() => handleReconsultarNF(item)}><RefreshCw className="mr-1 h-4 w-4" />Atualizar status</Button>
                        )}
                        {item.status === "autorizado" && item.pdf_url && (
                          <Button variant="ghost" size="sm" className="px-2 text-xs" onClick={() => {
                            const msg = `Olá ${item.cliente_nome || ""}! Segue sua nota fiscal nº ${item.numero || ""}:\n${item.pdf_url}${item.xml_url ? `\nXML: ${item.xml_url}` : ""}`;
                            window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, "_blank");
                          }}><MessageCircle className="mr-1 h-4 w-4" />WhatsApp</Button>
                        )}
                        {item.status === "autorizado" && (
                          <Button variant="ghost" size="sm" className="px-2 text-xs text-red-600" onClick={() => handleCancelarNF(item.id)}><Ban className="mr-1.5 h-[18px] w-[18px] text-destructive" />Cancelar nota</Button>
                        )}
                      </div>
                    );
                  }
                  return item[key];
                }}
                emptyMessage="Nenhuma nota fiscal"
                loading={loading}
                error={error}
                onRetry={fetchData}
                filtered={nfAmbiente !== "producao"}
                onClearFilters={() => setNfAmbiente("producao")}
                resetKey={nfAmbiente}
              />
            )}
          </TabsContent>
        </Tabs>
        </div>
        </PainelOrdenavel>

        {/* NF View Dialog */}
        <Dialog open={!!viewingNF} onOpenChange={() => setViewingNF(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader className="shrink-0">
              <DialogTitle>NF-e {viewingNF?.numero}</DialogTitle>
              <DialogDescription>Chave: {viewingNF?.chave_acesso}</DialogDescription>
            </DialogHeader>
            <div className="flex-1 overflow-y-auto p-4 pb-24">
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Tipo</Label><p>{viewingNF?.tipo?.toUpperCase()}</p></div>
                <div><Label>Status</Label><p>{viewingNF?.status}</p></div>
                <div><Label>Cliente</Label><p>{viewingNF?.cliente_nome}</p></div>
                <div><Label>Emissão</Label><p>{formatDate(viewingNF?.emitida_em)}</p></div>
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-4">
                <div><Label>Valor Total</Label><p className="text-xl font-bold">{formatCurrency(viewingNF?.valor_total || 0)}</p></div>
                <div><Label>Valor Líquido</Label><p className="text-xl font-bold">{formatCurrency(viewingNF?.valor_liquido || 0)}</p></div>
              </div>
              <Separator />
              <div className="flex gap-2">
                {viewingNF?.xml_url && (
                  <a href={viewingNF.xml_url} target="_blank" rel="noreferrer">
                    <Button variant="outline"><Download className="h-4 w-4 mr-2" />XML</Button>
                  </a>
                )}
                {viewingNF?.pdf_url && (
                  <a href={viewingNF.pdf_url} target="_blank" rel="noreferrer">
                    <Button variant="outline"><FileText className="h-4 w-4 mr-2" />DANFE/PDF</Button>
                  </a>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setViewingNF(null)}>Fechar</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
