import { useState, useEffect, useMemo, useCallback } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { DollarSign, TrendingUp, TrendingDown, Plus, Wallet, Receipt, Loader2, Edit, Trash2, Search, MessageCircle, ClipboardList, CreditCard, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Tables, Enums } from "@/integrations/supabase/types";
import { useAuth } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { useOrganization } from "@/hooks/useOrganization";
import { formatCurrency, formatDate, parseDate, todayDateInput } from "@/lib/formatters";
import { somarReceitas, somarDespesas, somarComissoes } from "@/lib/financeiro-helpers";
import { CobrancaClienteDialog } from "@/components/financeiro/CobrancaClienteDialog";
import { cancelarRecebimentoFinanceiro, fetchOsComValores, registrarRecebimentoOS, OsCobranca } from "@/lib/os-billing";
import { PremiumCard } from "@/components/premium/PremiumCard";
import { KpiCard } from "@/components/premium/KpiCard";
import { PremiumTable } from "@/components/premium/PremiumTable";
import { PageHeader } from "@/components/layout/PageHeader";
import { SearchableInput } from "@/components/ui/searchable-input";
import { EstadoErro } from "@/components/listagem/EstadoErro";
import { FieldError, ProgressiveSection, fieldErrorProps } from "@/components/ui/ux-feedback";
import { validatePositiveNumber, validateRequiredText } from "@/lib/ux-feedback";

type Transacao = Tables<"financeiro">;


export default function Financeiro() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const { organization } = useOrganization();
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTransacao, setEditingTransacao] = useState<Transacao | null>(null);
  const [viewingTransacao, setViewingTransacao] = useState<Transacao | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [cobrancaOpen, setCobrancaOpen] = useState(false);
  const [cobrancaCliente, setCobrancaCliente] = useState<string | undefined>(undefined);
  const [osAbertas, setOsAbertas] = useState<OsCobranca[]>([]);
  const [erroOS, setErroOS] = useState(false);
  const [loadingOS, setLoadingOS] = useState(true);
  const [categorias, setCategorias] = useState<string[]>([]);
  const [receberOS, setReceberOS] = useState<OsCobranca | null>(null);
  const [receberValor, setReceberValor] = useState(0);
  const [receberForma, setReceberForma] = useState("pix");
  const [receberLoading, setReceberLoading] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const [formData, setFormData] = useState({
    tipo: "receita" as Enums<"tipo_transacao">,
    descricao: "", valor: 0, categoria: "",
    data_transacao: todayDateInput(), observacoes: ""
  });

  const fieldErrors = {
    descricao: validateRequiredText(formData.descricao, "a descrição"),
    valor: validatePositiveNumber(formData.valor, "o valor"),
    data_transacao: formData.data_transacao ? undefined : "Informe a data do lançamento.",
  };
  const showError = (field: keyof typeof fieldErrors) => touched[field] ? fieldErrors[field] : undefined;

  const carregarOSAbertas = useCallback(async () => {
    if (!organization?.id) return;
    setLoadingOS(true);
    setErroOS(false);
    try {
      const list = await fetchOsComValores(organization.id);
      setOsAbertas(list.filter(o => o.saldo > 0.005 && o.valor > 0));
    } catch (err) {
      console.error("Erro ao carregar OS em aberto:", err);
      toast.error("Não foi possível carregar as ordens de serviço em aberto. Tente novamente.");
      setErroOS(true);
      setOsAbertas([]);
    } finally {
      setLoadingOS(false);
    }
  }, [organization?.id]);

  useEffect(() => {
      if (!organization?.id) return;
      fetchTransacoes();
      carregarOSAbertas();
      fetchCategorias();
    }, [organization?.id, carregarOSAbertas]);
  
    const fetchCategorias = async () => {
      if (!organization?.id) return;
      try {
        const { data, error } = await supabase.from('financeiro').select('categoria').eq('organization_id', organization.id).not('categoria', 'is', null);
        if (error) throw error;
        const uniqueCategories = [...new Set(data.map(item => item.categoria).filter(Boolean))].sort();
        setCategorias(uniqueCategories);
      } catch {
        // Fallback to some default categories if DB query fails
        setCategorias(["Serviços", "Geral"]);
      }
    };


  const fetchTransacoes = async () => {
    if (!organization?.id) return;
    try {
      const { data, error } = await (supabase.from('financeiro') as any).select('*').eq('organization_id', organization.id).is('estornado_em', null).order('data_transacao', { ascending: false });
      if (error) throw error;
      setTransacoes(data || []);
    } catch {
      toast.error('Erro ao carregar transações');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ descricao: true, valor: true, data_transacao: true });
    if (Object.values(fieldErrors).some(Boolean)) { toast.error('Confira os campos destacados no formulário.'); return; }
    if (!user) { toast.error('Usuário não autenticado'); return; }
    setFormLoading(true);
    try {
      const transacaoData = { ...formData, usuario_id: user.id, organization_id: organization?.id, observacoes: formData.observacoes || null, categoria: formData.categoria || null };
      if (editingTransacao) {
        const { error } = await supabase.from('financeiro').update(transacaoData).eq('id', editingTransacao.id);
        if (error) throw error;
        toast.success('Transação atualizada!');
      } else {
        const { error } = await supabase.from('financeiro').insert(transacaoData);
        if (error) throw error;
        toast.success('Transação criada!');
      }
      setDialogOpen(false);
      resetForm();
      fetchTransacoes();
    } catch (error: any) {
      toast.error('Erro ao salvar: ' + (error?.message || 'Tente novamente'));
    } finally {
      setFormLoading(false);
    }
  };

  const handleEdit = (transacao: Transacao) => {
    setEditingTransacao(transacao);
    setFormData({
      tipo: transacao.tipo, descricao: transacao.descricao, valor: transacao.valor,
      categoria: transacao.categoria || "", data_transacao: transacao.data_transacao.split('T')[0],
      observacoes: transacao.observacoes || ""
    });
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const transacao = transacoes.find((item) => item.id === id) as (Transacao & { origem_recebimento_os?: string; origem_conta_receber_id?: string | null }) | undefined;
    const recebimento = transacao?.origem_recebimento_os === 'recebimento_os' || !!transacao?.origem_conta_receber_id;
    if (!await confirm({
      title: recebimento ? 'Estornar recebimento' : 'Excluir transação',
      description: recebimento ? 'O lançamento sairá dos totais do Financeiro e a conta/OS será recalculada. O histórico permanecerá auditável.' : 'Esta ação não pode ser desfeita.',
      variant: 'destructive', confirmText: recebimento ? 'Estornar' : 'Excluir'
    })) return;
    try {
      if (recebimento) {
        await cancelarRecebimentoFinanceiro(id, 'Estorno solicitado na tela Financeiro');
        toast.success('Recebimento estornado!');
      } else {
        const { error } = await supabase.from('financeiro').delete().eq('id', id);
        if (error) throw error;
        toast.success('Transação excluída!');
      }
      fetchTransacoes();
    } catch (error: any) {
      toast.error('Erro ao excluir: ' + (error?.message || 'Tente novamente'));
    }
  };

  const resetForm = () => {
    setFormData({ tipo: "receita", descricao: "", valor: 0, categoria: "", data_transacao: todayDateInput(), observacoes: "" });
    setEditingTransacao(null);
    setTouched({});
  };


  const { receitaMensal, despesaMensal, comissoesMensal, lucroLiquido } = useMemo(() => {
    const startOfMonth = new Date(); startOfMonth.setDate(1); startOfMonth.setHours(0,0,0,0);
    const thisMonth = transacoes.filter(t => parseDate(t.data_transacao) >= startOfMonth);
    const r = somarReceitas(thisMonth);
    const d = somarDespesas(thisMonth);
    const c = somarComissoes(thisMonth);
    return { receitaMensal: r, despesaMensal: d, comissoesMensal: c, lucroLiquido: r - d };
  }, [transacoes]);

  const getTipoConfig = (tipo: string) => {
    const config: Record<string, { label: string; color: string; badgeVariant: "default" | "secondary" | "outline" | "destructive" }> = {
      'receita': { label: 'Receita', color: 'text-success', badgeVariant: 'default' },
      'despesa': { label: 'Despesa', color: 'text-destructive', badgeVariant: 'destructive' },
      'salario': { label: 'Salário', color: 'text-warning', badgeVariant: 'secondary' },
      'comissao': { label: 'Comissão', color: 'text-primary', badgeVariant: 'outline' }
    };
    return config[tipo] || { label: tipo, color: 'text-foreground', badgeVariant: 'outline' as const };
  };

  const filteredTransacoes = useMemo(() => {
    const term = searchTerm.toLowerCase();
    return transacoes.filter(t =>
      t.descricao.toLowerCase().includes(term) ||
      t.categoria?.toLowerCase().includes(term) ||
      t.observacoes?.toLowerCase().includes(term)
    );
  }, [transacoes, searchTerm]);

  const totalAReceber = useMemo(() => osAbertas.reduce((s, o) => s + (o.saldo ?? o.valor), 0), [osAbertas]);

  const abrirCobranca = (clienteId?: string) => { setCobrancaCliente(clienteId); setCobrancaOpen(true); };


  const abrirReceber = (os: OsCobranca) => {
    setReceberOS(os);
    setReceberValor(os.saldo ?? os.valor);
    setReceberForma("pix");
  };

  const confirmarReceber = async () => {
    if (!receberOS) return;
    const valor = Number(receberValor) || 0;
    if (valor <= 0) { toast.error("Informe um valor válido"); return; }
    setReceberLoading(true);
    try {
      const res = await registrarRecebimentoOS({ osId: receberOS.id, valor, formaPagamento: receberForma });
      if (res.saldo > 0.005) {
        toast.success("Recebimento parcial registrado", { description: `Saldo em aberto: ${formatCurrency(res.saldo)}.` });
      } else {
        toast.success("Saldo quitado!");
      }
      setReceberOS(null);
      fetchTransacoes();
      carregarOSAbertas();
    } catch (err: any) {
      toast.error(err?.message || "Erro ao registrar recebimento");
    } finally {
      setReceberLoading(false);
    }
  };

  return (
    <MainLayout>
      <div className="space-y-4" data-tour="financeiro-page">
        {/* Header */}
        <PageHeader
          eyebrow="Financeiro"
          title="Financeiro"
          actions={
            <div className="flex gap-2 w-full sm:w-auto">
                <Button data-tour="financeiro-cobrar" size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={() => abrirCobranca()}>
                  <MessageCircle className="mr-1.5 h-3.5 w-3.5" />Cobrar Cliente
                </Button>
                <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
                  <DialogTrigger asChild>
                    <Button data-tour="financeiro-nova" size="sm" className="gradient-primary shadow-soft"><Plus className="mr-1.5 h-3.5 w-3.5" />Nova Transação</Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-lg">
                    <DialogHeader className="shrink-0">
                      <DialogTitle className="text-base">{editingTransacao ? 'Editar Transação' : 'Nova Transação'}</DialogTitle>
                      <DialogDescription className="text-xs">Registre uma nova transação financeira</DialogDescription>
                    </DialogHeader>
                    <div className="flex-1 overflow-y-auto p-4 pb-24">
                      <form id="transacao-form" onSubmit={handleSubmit} className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs">Tipo *</Label>
                            <Select value={formData.tipo} onValueChange={(value: Enums<"tipo_transacao">) => setFormData({ ...formData, tipo: value })}>
                              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="receita">Receita</SelectItem>
                                <SelectItem value="despesa">Despesa</SelectItem>
                                <SelectItem value="salario">Salário</SelectItem>
                                <SelectItem value="comissao">Comissão</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1.5" onBlur={() => setTouched((prev) => ({ ...prev, valor: true }))}><Label className="text-xs">Valor (R$) *</Label><NumberInput step="0.01" className="h-9" value={formData.valor} onChange={(v) => setFormData({ ...formData, valor: v })} placeholder="0,00" required /><FieldError error={showError("valor")} /></div>
                          <div className="sm:col-span-2 space-y-1.5">
                            <Label className="text-xs">Descrição *</Label>
                            <Input className="h-9 w-full" value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} onBlur={() => setTouched((prev) => ({ ...prev, descricao: true }))} placeholder="Descreva livremente o lançamento" required {...fieldErrorProps(showError("descricao"), "financeiro-descricao-erro")} /><FieldError id="financeiro-descricao-erro" error={showError("descricao")} />
                          </div>
                          <div className="space-y-1.5"><Label className="text-xs">Categoria</Label><SearchableInput value={formData.categoria} onChange={(v) => setFormData({ ...formData, categoria: v })} suggestions={categorias} placeholder="Ex: Serviços, Estoque" onAddNew={(v) => { setFormData({ ...formData, categoria: v }); }} addNewLabel="Cadastrar nova" /></div>
                          <div className="space-y-1.5"><Label className="text-xs">Data *</Label><Input type="date" className="h-9" value={formData.data_transacao} onChange={(e) => setFormData({ ...formData, data_transacao: e.target.value })} onBlur={() => setTouched((prev) => ({ ...prev, data_transacao: true }))} required {...fieldErrorProps(showError("data_transacao"), "financeiro-data-erro")} /><FieldError id="financeiro-data-erro" error={showError("data_transacao")} /></div>
                          <div className="sm:col-span-2"><ProgressiveSection title="Observações" description="Opcional: abra para anotar detalhes do lançamento." defaultOpen={Boolean(formData.observacoes)}><Textarea value={formData.observacoes} onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })} rows={2} /></ProgressiveSection></div>
                        </div>
                      </form>
                    </div>
                    <DialogFooter>
                      <div className="flex justify-end gap-2 w-full p-4">
                        <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                        <Button type="submit" form="transacao-form" size="sm" className="gradient-primary" disabled={formLoading}>
                          {formLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{editingTransacao ? 'Salvar' : 'Criar'}
                        </Button>
                      </div>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
          }
        />

        <PainelOrdenavel tela="financeiro">

        {/* KPI Cards */}
        <div data-bloco="indicadores" data-rotulo="Indicadores" className="grid gap-3 grid-cols-2 lg:grid-cols-5">
          <KpiCard
            label="Receita do Mês"
            value={formatCurrency(receitaMensal)}
            trend="neste mês"
            icon={TrendingUp}
            color="green"
            delay={0}
            loading={loading}
          />
          <KpiCard
            label="Despesas do Mês"
            value={formatCurrency(despesaMensal)}
            trend="neste mês"
            icon={TrendingDown}
            color="red"
            delay={100}
            loading={loading}
          />
          <KpiCard
            label="Lucro Líquido"
            value={formatCurrency(lucroLiquido)}
            trend="neste mês"
            icon={Wallet}
            color={lucroLiquido >= 0 ? "green" : "red"}
            delay={200}
            loading={loading}
          />
          <KpiCard
            label="Comissões do Mês"
            value={formatCurrency(comissoesMensal)}
            trend="neste mês"
            icon={DollarSign}
            color="yellow"
            delay={300}
            loading={loading}
          />
          <KpiCard
            label="A Receber (OS)"
            value={formatCurrency(totalAReceber)}
            trend="saldo em aberto"
            icon={ClipboardList}
            color="blue"
            onClick={() => abrirCobranca()}
            delay={400}
            loading={loadingOS}
          />
        </div>

        {/* OS em aberto para cobrança */}
        {erroOS && (
          <PremiumCard delay={100} rotulo="OS em aberto para cobrança">
            <EstadoErro mensagem="Não foi possível carregar as ordens de serviço em aberto." aoTentarNovamente={carregarOSAbertas} />
          </PremiumCard>
        )}
        {osAbertas.length > 0 && (
          <div data-tour="financeiro-os-abertas">
          <PremiumCard delay={100} rotulo="OS aguardando pagamento">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <ClipboardList className="h-4 w-4 text-primary" />
                <span className="font-semibold">OS aguardando pagamento</span>
              </div>
              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => abrirCobranca()}>Cobrar em lote</Button>
            </div>
            <div className="space-y-2 p-0">
              {osAbertas.slice(0, 6).map(os => (
                <div key={os.id} className="flex items-center justify-between gap-2 p-3 border-b border-border/50 last:border-0 hover:bg-muted/30 transition-colors">
                  <div className="min-w-0">
                    <p className="text-sm font-medium truncate">{os.cliente_nome}</p>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      #{os.numero} · {os.equipamento}
                      {os.totalPago > 0 && <span> · pago {formatCurrency(os.totalPago)}</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold text-amber-600">{formatCurrency(os.saldo)}</span>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => abrirReceber(os)}>
                      <CreditCard className="mr-1 h-3 w-3" />Receber
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => abrirCobranca(os.cliente_id)}>
                      <MessageCircle className="mr-1 h-3 w-3" />Cobrar
                    </Button>
                  </div>
                </div>
              ))}
              {osAbertas.length > 6 && (
                <p className="text-[11px] text-muted-foreground text-center py-2">+{osAbertas.length - 6} outras OS em aberto</p>
              )}
            </div>
          </PremiumCard>
          </div>
        )}

        {/* Search */}
        <div data-bloco="busca" data-rotulo="Buscar transações">
        <PremiumCard delay={200}>
          <div className="p-4 border-b border-border">
            <div className="relative max-w-xs">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Filtrar por descrição, categoria..." aria-label="Filtrar lançamentos nesta lista" className="pl-9 h-9 text-xs bg-muted/30 border-border/50" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>
          </div>
        </PremiumCard>
        </div>

        {/* Transações Table */}
        <div data-bloco="transacoes" data-rotulo="Transações recentes">
        <PremiumCard delay={300}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Receipt className="h-4 w-4 text-primary" />
              <span className="font-semibold">Transações Recentes</span>
            </div>
          </div>
          <div className="p-0">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : filteredTransacoes.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Receipt className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p className="text-sm">{searchTerm ? 'Nenhuma transação encontrada' : 'Nenhuma transação cadastrada'}</p>
              </div>
            ) : (
              <PremiumTable
                columns={[
                  { key: 'data', label: 'Data', align: 'left' },
                  { key: 'descricao', label: 'Descrição', align: 'left' },
                  { key: 'categoria', label: 'Categoria', align: 'center' },
                  { key: 'tipo', label: 'Tipo', align: 'center' },
                  { key: 'valor', label: 'Valor', align: 'right' },
                  { key: 'actions', label: '', align: 'right' },
                ]}
                data={filteredTransacoes}
                rowKey={(row) => row.id}
                loading={loading}
                emptyMessage={searchTerm ? 'Nenhuma transação encontrada' : 'Nenhuma transação cadastrada'}
                emptyIcon={<Receipt className="h-8 w-8" />}
                emptyAction={{ label: "Nova Transação", onClick: () => { setDialogOpen(true); } }}
                striped
                hoverable
                animateRows
                renderCell={(row, columnKey) => {
                  const tipoConfig = getTipoConfig(row.tipo);
                  switch (columnKey) {
                    case 'data':
                      return <span className="text-sm font-mono text-muted-foreground">{formatDate(row.data_transacao)}</span>;
                    case 'descricao':
                      return <span className="text-sm font-medium truncate max-w-[250px]">{row.descricao}</span>;
                    case 'categoria':
                      return row.categoria ? (
                        <Badge variant="secondary" className="text-[10px] h-5">{row.categoria}</Badge>
                      ) : (
                        <span className="text-[11px] text-muted-foreground">-</span>
                      );
                    case 'tipo':
                      return <Badge variant={tipoConfig.badgeVariant} className="text-[10px] h-5">{tipoConfig.label}</Badge>;
                    case 'valor':
                      return (
                        <span className={`text-sm font-bold ${tipoConfig.color}`}>
                          {row.tipo === 'receita' ? '+' : '-'}{formatCurrency(row.valor)}
                        </span>
                      );
                    case 'actions':
                      return (
                        <div className="flex items-center justify-end gap-1">
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={(e) => { e.stopPropagation(); handleEdit(row); }}>
                            <Pencil className="mr-1 h-[18px] w-[18px]" />Editar
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-destructive" onClick={(e) => { e.stopPropagation(); handleDelete(row.id); }}>
                            <Trash2 className="mr-1 h-[18px] w-[18px] text-destructive" />Excluir
                          </Button>
                        </div>
                      );
                    default:
                      return null;
                  }
                }}
                onRowClick={(row) => setViewingTransacao(row)}
              />
            )}
          </div>
        </PremiumCard>
        </div>
        </PainelOrdenavel>

        {/* View Transaction Dialog */}
        <Dialog open={!!viewingTransacao} onOpenChange={(open) => { if (!open) setViewingTransacao(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader className="shrink-0"><DialogTitle className="text-base">Detalhes da Transação</DialogTitle></DialogHeader>
            {viewingTransacao && (
              <>
                <div className="flex-1 overflow-y-auto p-4 pb-24">
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Descrição</p><p className="font-bold text-lg">{viewingTransacao.descricao}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Tipo</p><Badge variant={getTipoConfig(viewingTransacao.tipo).badgeVariant}>{getTipoConfig(viewingTransacao.tipo).label}</Badge></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor</p><p className={`font-bold text-lg ${getTipoConfig(viewingTransacao.tipo).color}`}>{formatCurrency(viewingTransacao.valor)}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Categoria</p><p className="text-sm font-medium">{viewingTransacao.categoria || "-"}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Data</p><p className="text-sm font-medium">{formatDate(viewingTransacao.data_transacao)}</p></div>
                      {viewingTransacao.observacoes && <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Observações</p><p className="text-sm">{viewingTransacao.observacoes}</p></div>}
                    </div>
                  </div>
                </div>
                <Separator />
                <DialogFooter>
                  <div className="flex gap-2 justify-end w-full p-4">
                    <Button variant="outline" size="sm" onClick={() => { handleEdit(viewingTransacao); setViewingTransacao(null); }}>
                      <Pencil className="mr-1.5 h-[18px] w-[18px]" />Editar
                    </Button>
                  </div>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        <Dialog open={!!receberOS} onOpenChange={(open) => { if (!open) setReceberOS(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Receber saldo</DialogTitle>
              <DialogDescription>{receberOS ? `OS #${receberOS.numero} — ${receberOS.cliente_nome}` : ""}</DialogDescription>
            </DialogHeader>
            {receberOS && (
              <div className="space-y-3 py-2">
                <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm space-y-1">
                  <div className="flex justify-between"><span className="text-muted-foreground">Total da OS</span><span className="font-semibold">{formatCurrency(receberOS.valor)}</span></div>
                  {receberOS.totalPago > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Já recebido</span><span>{formatCurrency(receberOS.totalPago)}</span></div>}
                  <div className="flex justify-between border-t pt-1"><span className="text-muted-foreground">Em aberto</span><span className="font-semibold">{formatCurrency(receberOS.saldo)}</span></div>
                </div>
                <div>
                  <Label>Valor recebido (R$)</Label>
                  <NumberInput value={receberValor} onChange={(v) => setReceberValor(v)} />
                </div>
                <div>
                  <Label>Forma de pagamento</Label>
                  <Select value={receberForma} onValueChange={setReceberForma}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dinheiro">Dinheiro</SelectItem>
                      <SelectItem value="pix">PIX</SelectItem>
                      <SelectItem value="cartao_credito">Cartão de Crédito</SelectItem>
                      <SelectItem value="cartao_debito">Cartão de Débito</SelectItem>
                      <SelectItem value="transferencia">Transferência</SelectItem>
                      <SelectItem value="boleto">Boleto</SelectItem>
                      <SelectItem value="outro">Outro</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setReceberOS(null)} disabled={receberLoading}>Cancelar</Button>
              <Button onClick={confirmarReceber} disabled={receberLoading} className="gradient-primary">
                {receberLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CreditCard className="h-4 w-4 mr-2" />}
                Confirmar recebimento
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <CobrancaClienteDialog open={cobrancaOpen} onOpenChange={setCobrancaOpen} clienteIdInicial={cobrancaCliente} />
      </div>
    </MainLayout>
  );
}
