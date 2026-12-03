import { useState, useEffect, useMemo } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { NumberInput } from "@/components/ui/number-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { TrendingUp, Wallet, Plus, Loader2, Edit, Search, CreditCard, AlertTriangle, CheckCircle2, RotateCcw, Ban, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useConfirm } from "@/hooks/useConfirm";
import { useOrganization } from "@/hooks/useOrganization";
import { formatCurrency, formatDate, getErrorMessage, todayDateInput } from "@/lib/formatters";
import { todayLocal, round2 } from "@/lib/date-utils";
import { cancelarRecebimentoConta, registrarRecebimentoContaAgrupada, registrarRecebimentoOS } from "@/lib/os-billing";
import { calcularKpisContasReceber, estaAtrasada, estaQuitada, saldoEmAberto } from "@/lib/contas-receber";
import { PremiumCard } from "@/components/premium/PremiumCard";
import { KpiCard } from "@/components/premium/KpiCard";
import { PremiumTable } from "@/components/premium/PremiumTable";
import { PageHeader } from "@/components/layout/PageHeader";

type ContaReceber = {
  id: string;
  organization_id: string;
  ordem_servico_id: string | null;
  cliente_id: string | null;
  descricao: string | null;
  equipamento: string | null;
  valor: number;
  valor_recebido: number;
  saldo: number;
  vencimento: string | null;
  condicoes_pagamento: string | null;
  status: string;
  observacoes: string | null;
  created_at: string;
};

type ContaReceberOS = {
  conta_id: string;
  ordem_servico_id: string;
  ordem: number;
  valor: number;
  valor_recebido: number;
};

type Cliente = { id: string; nome: string };

const FORMAS_RECEBIMENTO = [
  { value: "dinheiro", label: "Dinheiro" },
  { value: "pix", label: "PIX" },
  { value: "transferencia", label: "Transferência" },
  { value: "boleto", label: "Boleto" },
  { value: "cartao_credito", label: "Cartão de Crédito" },
  { value: "cartao_debito", label: "Cartão de Débito" },
  { value: "outro", label: "Outro" },
];

// A tabela contas_receber não está no types.ts gerado, então as consultas passam
// por `any` propositalmente (mesmo padrão de ContasPagar).
const contasTable = () => supabase.from("contas_receber" as any) as any;

const TOLERANCIA = 0.004;

export default function ContasReceber() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const { organization } = useOrganization();

  const hoje = useMemo(() => todayLocal(), []);
  const [contas, setContas] = useState<ContaReceber[]>([]);
  const [ordensPorConta, setOrdensPorConta] = useState<Record<string, ContaReceberOS[]>>({});
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [numeroOS, setNumeroOS] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("abertos");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ContaReceber | null>(null);
  const [formLoading, setFormLoading] = useState(false);
  const [viewing, setViewing] = useState<ContaReceber | null>(null);

  const [receberConta, setReceberConta] = useState<ContaReceber | null>(null);
  const [receberValor, setReceberValor] = useState(0);
  const [receberForma, setReceberForma] = useState("pix");
  const [receberObs, setReceberObs] = useState("");
  const [receberLoading, setReceberLoading] = useState(false);

  const [formData, setFormData] = useState({
    descricao: "",
    cliente_id: "",
    valor: 0,
    vencimento: todayDateInput(),
    condicoes_pagamento: "",
    equipamento: "",
    observacoes: "",
  });

  useEffect(() => {
    if (!organization?.id) return;
    fetchContas();
    fetchClientes();
    fetchOrdens();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organization?.id]);

  const fetchContas = async () => {
    if (!organization?.id) return;
    setLoading(true);
    try {
      const { data, error } = await contasTable()
        .select("*")
        .eq("organization_id", organization.id)
        .order("vencimento", { ascending: true, nullsFirst: false });
      if (error) throw error;
      setContas((data || []) as unknown as ContaReceber[]);

      const ids = (data || []).map((conta: ContaReceber) => conta.id);
      if (ids.length > 0) {
        const { data: vinculos, error: vinculosError } = await supabase
          .from("contas_receber_os" as any)
          .select("conta_id, ordem_servico_id, ordem, valor, valor_recebido")
          .in("conta_id", ids)
          .order("ordem", { ascending: true });
        if (!vinculosError) {
          const mapa: Record<string, ContaReceberOS[]> = {};
          ((vinculos || []) as ContaReceberOS[]).forEach((vinculo) => {
            (mapa[vinculo.conta_id] ||= []).push(vinculo);
          });
          setOrdensPorConta(mapa);
        }
      } else {
        setOrdensPorConta({});
      }
    } catch (error) {
      toast.error("Erro ao carregar contas a receber: " + getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  const fetchClientes = async () => {
    if (!organization?.id) return;
    const { data } = await supabase
      .from("clientes")
      .select("id, nome")
      .eq("organization_id", organization.id)
      .order("nome");
    setClientes((data || []) as Cliente[]);
  };

  const fetchOrdens = async () => {
    if (!organization?.id) return;
    const { data } = await supabase
      .from("ordens_servico")
      .select("id, numero")
      .eq("organization_id", organization.id);
    const mapa: Record<string, string> = {};
    (data || []).forEach((o: { id: string; numero: string }) => { mapa[o.id] = o.numero; });
    setNumeroOS(mapa);
  };

  const clienteNome = (id: string | null) => clientes.find((c) => c.id === id)?.nome || "";

  const numerosOSDaConta = (contaId: string) => (ordensPorConta[contaId] || [])
    .map((vinculo) => numeroOS[vinculo.ordem_servico_id])
    .filter(Boolean);

  const resetForm = () => {
    setFormData({
      descricao: "",
      cliente_id: "",
      valor: 0,
      vencimento: todayDateInput(),
      condicoes_pagamento: "",
      equipamento: "",
      observacoes: "",
    });
    setEditing(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.descricao.trim()) { toast.error("Preencha a descrição"); return; }
    if (!editing && (!formData.valor || formData.valor <= 0)) { toast.error("Informe um valor válido"); return; }
    if (!formData.vencimento) { toast.error("Informe o vencimento"); return; }
    if (!organization?.id || !user) { toast.error("Usuário não autenticado"); return; }
    setFormLoading(true);
    try {
      const payload: any = {
        descricao: formData.descricao.trim(),
        cliente_id: formData.cliente_id || null,
        vencimento: formData.vencimento,
        condicoes_pagamento: formData.condicoes_pagamento.trim() || null,
        equipamento: formData.equipamento.trim() || null,
        observacoes: formData.observacoes.trim() || null,
      };
      // O valor de uma conta ligada à OS vem da própria OS (fonte única): não é
      // editável aqui para não desalinhar o saldo do recebimento.
      const editingHasOS = !!editing && (
        !!editing.ordem_servico_id || (ordensPorConta[editing.id] || []).length > 0
      );
      if (!editingHasOS) payload.valor = formData.valor;

      if (editing) {
        const { error } = await contasTable().update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Conta atualizada!");
      } else {
        const { error } = await contasTable().insert({
          ...payload,
          organization_id: organization.id,
          valor: formData.valor,
          valor_recebido: 0,
          status: "aberto",
          created_by: user.id,
        });
        if (error) throw error;
        toast.success("Conta a receber cadastrada!");
      }
      setDialogOpen(false);
      resetForm();
      fetchContas();
    } catch (error) {
      toast.error("Erro ao salvar: " + getErrorMessage(error));
    } finally {
      setFormLoading(false);
    }
  };

  const handleEdit = (conta: ContaReceber) => {
    setEditing(conta);
    setFormData({
      descricao: conta.descricao || "",
      cliente_id: conta.cliente_id || "",
      valor: Number(conta.valor) || 0,
      vencimento: conta.vencimento?.split("T")[0] || todayDateInput(),
      condicoes_pagamento: conta.condicoes_pagamento || "",
      equipamento: conta.equipamento || "",
      observacoes: conta.observacoes || "",
    });
    setViewing(null);
    setDialogOpen(true);
  };

  const abrirReceber = (conta: ContaReceber) => {
    setReceberConta(conta);
    setReceberValor(Number(saldoEmAberto(conta)));
    setReceberForma("pix");
    setReceberObs("");
    setViewing(null);
  };

  const confirmarRecebimento = async () => {
    if (!receberConta || !organization?.id || !user) return;
    const valor = Number(receberValor) || 0;
    if (valor <= 0) { toast.error("Informe um valor válido"); return; }
    setReceberLoading(true);
    try {
      const ordensAgrupadas = ordensPorConta[receberConta.id] || [];
      if (receberConta.ordem_servico_id) {
        // Conta ligada à OS: o RPC lança a receita no financeiro e atualiza a conta,
        // usando o valor da OS como fonte única.
        const res = await registrarRecebimentoOS({
          osId: receberConta.ordem_servico_id,
          valor,
          formaPagamento: receberForma,
          equipamento: receberConta.equipamento || undefined,
          condicoesPagamento: receberConta.condicoes_pagamento || undefined,
          vencimento: receberConta.vencimento || null,
          observacoes: receberObs.trim() || undefined,
        });
        if (Number(res.saldo) > TOLERANCIA) {
          toast.success("Recebimento parcial registrado", { description: `Saldo em aberto: ${formatCurrency(Number(res.saldo))}.` });
        } else {
          toast.success("Conta quitada!");
        }
      } else if (ordensAgrupadas.length > 0) {
        const res = await registrarRecebimentoContaAgrupada({
          contaId: receberConta.id,
          valor,
          formaPagamento: receberForma,
          observacoes: receberObs.trim() || undefined,
        });
        if (Number(res.saldo) > TOLERANCIA) {
          toast.success("Recebimento parcial agrupado registrado", { description: `Saldo em aberto: ${formatCurrency(Number(res.saldo))}.` });
        } else {
          toast.success("Conta agrupada quitada!");
        }
      } else {
        // Conta avulsa (sem OS): lança a receita no financeiro e atualiza a conta.
        const relatorio = [
          `Recebimento: ${receberConta.descricao || "Conta a receber"}`,
          `Forma: ${FORMAS_RECEBIMENTO.find((f) => f.value === receberForma)?.label || receberForma}`,
          receberObs.trim(),
        ].filter(Boolean).join(" | ");

        const { error: finErr } = await (supabase.from("financeiro") as any).insert({
          organization_id: organization.id,
          usuario_id: user.id,
          tipo: "receita",
          categoria: "Recebimentos",
          descricao: `Recebimento: ${receberConta.descricao || "Conta a receber"}`,
          valor,
          data_transacao: todayLocal(),
          observacoes: relatorio,
          origem_conta_receber_id: receberConta.id,
        });
        if (finErr) throw finErr;

        const novoRecebido = round2((Number(receberConta.valor_recebido) || 0) + valor);
        const saldoRestante = round2((Number(receberConta.valor) || 0) - novoRecebido);
        const { error } = await contasTable()
          .update({ valor_recebido: novoRecebido, status: saldoRestante <= TOLERANCIA ? "quitado" : "aberto" })
          .eq("id", receberConta.id);
        if (error) throw error;

        if (saldoRestante > TOLERANCIA) {
          toast.success("Recebimento parcial registrado", { description: `Saldo em aberto: ${formatCurrency(saldoRestante)}.` });
        } else {
          toast.success("Conta quitada!");
        }
      }
      setReceberConta(null);
      fetchContas();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setReceberLoading(false);
    }
  };

  const cancelarConta = async (conta: ContaReceber) => {
    if (!await confirm({
      title: "Cancelar recebimento e conta",
      description: `Os recebimentos de "${conta.descricao || "Conta"}" serão estornados do Financeiro e a conta será cancelada. O histórico permanecerá auditável.`,
      confirmText: "Estornar e cancelar",
    })) return;
    try {
      await cancelarRecebimentoConta(conta.id, "Cancelamento solicitado na tela Contas a Receber");
      toast.success("Recebimento estornado e conta cancelada!");
      setViewing(null);
      fetchContas();
    } catch (error) {
      toast.error("Erro ao cancelar: " + getErrorMessage(error));
    }
  };

  const reabrirConta = async (conta: ContaReceber) => {
    if (!await confirm({
      title: "Reabrir conta",
      description: "A conta volta a contar como valor a receber.",
      confirmText: "Reabrir",
    })) return;
    try {
      const { error } = await contasTable().update({ status: "aberto" }).eq("id", conta.id);
      if (error) throw error;
      toast.success("Conta reaberta!");
      setViewing(null);
      fetchContas();
    } catch (error) {
      toast.error("Erro ao reabrir: " + getErrorMessage(error));
    }
  };

  const statusEfetivo = (conta: ContaReceber): "cancelado" | "quitado" | "atrasado" | "aberto" => {
    if (conta.status === "cancelado") return "cancelado";
    if (estaQuitada(conta)) return "quitado";
    return estaAtrasada(conta, hoje) ? "atrasado" : "aberto";
  };

  const kpis = useMemo(() => calcularKpisContasReceber(contas, hoje), [contas, hoje]);

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return contas.filter((c) => {
      const efetivo = statusEfetivo(c);
      if (statusFilter !== "todas") {
        if (statusFilter === "abertos" && (efetivo === "quitado" || efetivo === "cancelado")) return false;
        if (statusFilter !== "abertos" && efetivo !== statusFilter) return false;
      }
      if (!term) return true;
      return (
        (c.descricao || "").toLowerCase().includes(term) ||
        clienteNome(c.cliente_id).toLowerCase().includes(term) ||
        (numeroOS[c.ordem_servico_id || ""] || "").toLowerCase().includes(term) ||
        (ordensPorConta[c.id] || []).some((vinculo) => (numeroOS[vinculo.ordem_servico_id] || "").toLowerCase().includes(term))
      );
    });
  }, [contas, searchTerm, statusFilter, clientes, numeroOS, ordensPorConta, hoje]);

  const statusBadge = (efetivo: ReturnType<typeof statusEfetivo>) => {
    if (efetivo === "quitado") return <Badge className="text-[10px] h-5 bg-success/15 text-success border-success/30" variant="outline">Quitada</Badge>;
    if (efetivo === "atrasado") return <Badge variant="destructive" className="text-[10px] h-5">Atrasada</Badge>;
    if (efetivo === "cancelado") return <Badge variant="outline" className="text-[10px] h-5">Cancelada</Badge>;
    return <Badge variant="secondary" className="text-[10px] h-5">Em aberto</Badge>;
  };

  return (
    <MainLayout>
      <div className="space-y-4">
        <PageHeader
          dataTour="contas-receber-page"
          title="Contas a Receber"
          subtitle="Valores a receber de clientes, por vencimento"
          actions={
            <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
              <DialogTrigger asChild>
                <Button data-tour="contas-receber-nova" size="sm" className="gradient-primary shadow-soft w-full sm:w-auto"><Plus className="mr-1.5 h-3.5 w-3.5" />Nova Conta</Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
                <DialogHeader className="shrink-0">
                  <DialogTitle className="text-base">{editing ? "Editar Conta a Receber" : "Nova Conta a Receber"}</DialogTitle>
                  <DialogDescription className="text-xs">
                    {editing?.ordem_servico_id || (editing && (ordensPorConta[editing.id] || []).length > 0)
                      ? "Conta gerada por OS: o valor é definido pelo recebimento e não pode ser editado."
                      : "Cadastre um valor a receber com o vencimento"}
                  </DialogDescription>
                </DialogHeader>
                <div className="flex-1 overflow-y-auto p-4 pb-24">
                  <form id="conta-receber-form" onSubmit={handleSubmit} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2 space-y-1.5">
                        <Label className="text-xs">Descrição *</Label>
                        <Input className="h-9" value={formData.descricao} onChange={(e) => setFormData({ ...formData, descricao: e.target.value })} placeholder="Ex: Saldo da OS 123, venda a prazo" required />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Cliente</Label>
                        <Select value={formData.cliente_id || "nenhum"} onValueChange={(v) => setFormData({ ...formData, cliente_id: v === "nenhum" ? "" : v })}>
                          <SelectTrigger className="h-9"><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="nenhum">Sem cliente</SelectItem>
                            {clientes.map((c) => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Valor (R$) *</Label>
                        {editing?.ordem_servico_id || (editing && (ordensPorConta[editing.id] || []).length > 0) ? (
                          <div className="flex items-center gap-2 h-9 rounded-md border bg-muted/30 px-3 text-sm">
                            <Lock className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="tabular-nums">{formatCurrency(editing.valor)}</span>
                          </div>
                        ) : (
                          <NumberInput step="0.01" className="h-9" value={formData.valor} onChange={(v) => setFormData({ ...formData, valor: v })} placeholder="0,00" required />
                        )}
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Vencimento *</Label>
                        <Input type="date" className="h-9" value={formData.vencimento} onChange={(e) => setFormData({ ...formData, vencimento: e.target.value })} required />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Condições de pagamento</Label>
                        <Input className="h-9" value={formData.condicoes_pagamento} onChange={(e) => setFormData({ ...formData, condicoes_pagamento: e.target.value })} placeholder="Ex: 30/60 dias, pix" />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs">Equipamento</Label>
                        <Input className="h-9" value={formData.equipamento} onChange={(e) => setFormData({ ...formData, equipamento: e.target.value })} placeholder="Ex: Drone, controle" />
                      </div>
                      <div className="sm:col-span-2 space-y-1.5">
                        <Label className="text-xs">Observações</Label>
                        <Textarea value={formData.observacoes} onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })} rows={2} />
                      </div>
                    </div>
                  </form>
                </div>
                <DialogFooter className="shrink-0 border-t bg-background">
                  <div className="flex justify-end gap-2 w-full p-4">
                    <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                    <Button type="submit" form="conta-receber-form" size="sm" className="gradient-primary" disabled={formLoading}>
                      {formLoading && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}{editing ? "Salvar" : "Criar"}
                    </Button>
                  </div>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          }
        />

        <PainelOrdenavel tela="contas-receber">

          <div data-bloco="indicadores" data-rotulo="Indicadores" className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            <KpiCard label="A vencer" value={formatCurrency(kpis.aVencer)} trend="em aberto" icon={TrendingUp} color="blue" delay={0} />
            <KpiCard label="Atrasado" value={formatCurrency(kpis.atrasado)} trend="vencido" icon={AlertTriangle} color="red" delay={100} />
            <KpiCard label="Recebido" value={formatCurrency(kpis.recebido)} trend="já recebido" icon={CheckCircle2} color="green" delay={200} />
            <KpiCard label="Total em aberto" value={formatCurrency(kpis.totalAberto)} trend="a receber" icon={Wallet} color="orange" delay={300} />
          </div>

          <div data-bloco="filtros" data-rotulo="Busca e filtros">
            <PremiumCard delay={150}>
              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <div className="relative flex-1 max-w-xs">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input placeholder="Buscar descrição, cliente, OS..." className="pl-9 h-9 text-xs bg-muted/30 border-border/50" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
                </div>
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="h-9 w-full sm:w-48 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="abertos">Em aberto</SelectItem>
                    <SelectItem value="atrasado">Atrasadas</SelectItem>
                    <SelectItem value="quitado">Quitadas</SelectItem>
                    <SelectItem value="cancelado">Canceladas</SelectItem>
                    <SelectItem value="todas">Todas</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </PremiumCard>
          </div>

          <div data-bloco="contas" data-rotulo="Lista de contas">
            <PremiumCard delay={250} padding="sm">
              <div className="px-1 pb-3 flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-primary" />
                <span className="font-semibold">Contas</span>
                <span className="text-xs text-muted-foreground">({filtered.length})</span>
              </div>
              <PremiumTable
                columns={[
                  { key: "vencimento", label: "Vencimento", align: "left" },
                  { key: "descricao", label: "Descrição", align: "left" },
                  { key: "valor", label: "Valor", align: "right" },
                  { key: "recebido", label: "Recebido", align: "right" },
                  { key: "saldo", label: "Em aberto", align: "right" },
                  { key: "status", label: "Status", align: "center" },
                  { key: "actions", label: "", align: "right" },
                ]}
                data={filtered}
                rowKey={(row) => row.id}
                loading={loading}
                emptyMessage={searchTerm || statusFilter !== "abertos" ? "Nenhuma conta encontrada" : "Nenhuma conta a receber cadastrada"}
                emptyIcon={<TrendingUp className="h-8 w-8" />}
                emptyAction={{ label: "Nova Conta", onClick: () => setDialogOpen(true) }}
                striped
                hoverable
                animateRows
                renderCell={(row: ContaReceber, columnKey) => {
                  const efetivo = statusEfetivo(row);
                  const saldo = saldoEmAberto(row);
                  switch (columnKey) {
                    case "vencimento":
                      return <span className={`text-sm font-mono ${efetivo === "atrasado" ? "text-destructive font-semibold" : "text-muted-foreground"}`}>{formatDate(row.vencimento)}</span>;
                    case "descricao": {
                      const os = numeroOS[row.ordem_servico_id || ""];
                      const cliente = clienteNome(row.cliente_id);
                      const osAgrupadas = numerosOSDaConta(row.id);
                      const origem = osAgrupadas.length > 0
                        ? `${osAgrupadas.length} OS: ${osAgrupadas.join(", ")}`
                        : os ? `OS ${os}` : "Avulsa";
                      const sub = [cliente, origem].filter(Boolean).join(" · ");
                      return (
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate max-w-[260px]">{row.descricao || "Conta a receber"}</p>
                          {sub && <p className="text-[11px] text-muted-foreground truncate">{sub}</p>}
                        </div>
                      );
                    }
                    case "valor":
                      return <span className="text-sm font-semibold tabular-nums">{formatCurrency(row.valor)}</span>;
                    case "recebido":
                      return Number(row.valor_recebido) > 0
                        ? <span className="text-sm text-success tabular-nums">{formatCurrency(row.valor_recebido)}</span>
                        : <span className="text-[11px] text-muted-foreground">-</span>;
                    case "saldo":
                      return efetivo === "quitado"
                        ? <span className="text-sm text-success tabular-nums">Quitada</span>
                        : efetivo === "cancelado"
                          ? <span className="text-[11px] text-muted-foreground">-</span>
                          : <span className="text-sm font-bold text-amber-600 tabular-nums">{formatCurrency(saldo)}</span>;
                    case "status":
                      return statusBadge(efetivo);
                    case "actions":
                      return (
                        <div className="flex items-center justify-end gap-1">
                          {efetivo !== "quitado" && efetivo !== "cancelado" && (
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={(e) => { e.stopPropagation(); abrirReceber(row); }}>
                              <CreditCard className="mr-1 h-3 w-3" />Receber
                            </Button>
                          )}
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); handleEdit(row); }}>
                            <Edit className="h-3.5 w-3.5" />
                          </Button>
                          {efetivo === "cancelado" ? (
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); reabrirConta(row); }}>
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          ) : efetivo !== "quitado" && (
                            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); cancelarConta(row); }}>
                              <Ban className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                        </div>
                      );
                    default:
                      return null;
                  }
                }}
                onRowClick={(row: ContaReceber) => setViewing(row)}
              />
            </PremiumCard>
          </div>
        </PainelOrdenavel>

        {/* Detalhes */}
        <Dialog open={!!viewing} onOpenChange={(open) => { if (!open) setViewing(null); }}>
          <DialogContent className="max-w-lg max-h-[90vh] flex flex-col">
            <DialogHeader className="shrink-0"><DialogTitle className="text-base">Detalhes da Conta a Receber</DialogTitle></DialogHeader>
            {viewing && (() => {
              const efetivo = statusEfetivo(viewing);
              const os = numeroOS[viewing.ordem_servico_id || ""];
              const osAgrupadas = numerosOSDaConta(viewing.id);
              return (
                <>
                  <div className="flex-1 overflow-y-auto p-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Descrição</p><p className="font-bold text-lg">{viewing.descricao || "Conta a receber"}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Status</p>{statusBadge(efetivo)}</div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Valor</p><p className="font-bold text-lg">{formatCurrency(viewing.valor)}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Já recebido</p><p className="text-sm font-medium">{formatCurrency(viewing.valor_recebido ?? 0)}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Em aberto</p><p className={`text-sm font-bold ${efetivo === "quitado" || efetivo === "cancelado" ? "text-success" : "text-amber-600"}`}>{formatCurrency(efetivo === "quitado" || efetivo === "cancelado" ? 0 : saldoEmAberto(viewing))}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Vencimento</p><p className="text-sm font-medium">{formatDate(viewing.vencimento)}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Cliente</p><p className="text-sm font-medium">{clienteNome(viewing.cliente_id) || "-"}</p></div>
                      <div className={osAgrupadas.length > 0 ? "col-span-2" : undefined}><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Origem</p><p className="text-sm font-medium">{osAgrupadas.length > 0 ? `${osAgrupadas.length} OS: ${osAgrupadas.join(", ")}` : os ? `OS ${os}` : "Avulsa"}</p></div>
                      <div><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Equipamento</p><p className="text-sm font-medium">{viewing.equipamento || "-"}</p></div>
                      {viewing.condicoes_pagamento && <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Condições de pagamento</p><p className="text-sm font-medium">{viewing.condicoes_pagamento}</p></div>}
                      {viewing.observacoes && <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase tracking-wide">Observações</p><p className="text-sm whitespace-pre-wrap">{viewing.observacoes}</p></div>}
                    </div>
                  </div>
                  <DialogFooter className="shrink-0 border-t bg-background">
                    <div className="flex flex-wrap gap-2 justify-end w-full p-4">
                      {efetivo === "cancelado" ? (
                        <Button variant="outline" size="sm" onClick={() => reabrirConta(viewing)}>
                          <RotateCcw className="mr-1.5 h-3.5 w-3.5" />Reabrir
                        </Button>
                      ) : efetivo !== "quitado" && (
                        <Button variant="outline" size="sm" onClick={() => cancelarConta(viewing)}>
                          <Ban className="mr-1.5 h-3.5 w-3.5" />Cancelar conta
                        </Button>
                      )}
                      {efetivo !== "quitado" && efetivo !== "cancelado" && (
                        <Button size="sm" className="gradient-primary" onClick={() => abrirReceber(viewing)}>
                          <CreditCard className="mr-1.5 h-3.5 w-3.5" />Receber
                        </Button>
                      )}
                      <Button variant="outline" size="sm" onClick={() => handleEdit(viewing)}>
                        <Edit className="mr-1.5 h-3.5 w-3.5" />Editar
                      </Button>
                    </div>
                  </DialogFooter>
                </>
              );
            })()}
          </DialogContent>
        </Dialog>

        {/* Receber */}
        <Dialog open={!!receberConta} onOpenChange={(open) => { if (!open) setReceberConta(null); }}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Registrar recebimento</DialogTitle>
              <DialogDescription>{receberConta?.descricao || "Conta a receber"}</DialogDescription>
            </DialogHeader>
            {receberConta && (
              <div className="space-y-3 py-2">
                <div className="rounded-lg border bg-muted/30 px-3 py-2 text-sm space-y-1">
                  <div className="flex justify-between"><span className="text-muted-foreground">Valor da conta</span><span className="font-semibold">{formatCurrency(receberConta.valor)}</span></div>
                  {Number(receberConta.valor_recebido) > 0 && <div className="flex justify-between"><span className="text-muted-foreground">Já recebido</span><span>{formatCurrency(receberConta.valor_recebido)}</span></div>}
                  <div className="flex justify-between border-t pt-1"><span className="text-muted-foreground">Em aberto</span><span className="font-semibold">{formatCurrency(saldoEmAberto(receberConta))}</span></div>
                </div>
                <div>
                  <Label className="text-xs">Valor recebido (R$)</Label>
                  <NumberInput value={receberValor} onChange={(v) => setReceberValor(v)} />
                  <p className="text-[11px] text-muted-foreground mt-1">Pode ser parcial. A conta só fica "Quitada" quando zerar.</p>
                </div>
                <div>
                  <Label className="text-xs">Forma de recebimento</Label>
                  <Select value={receberForma} onValueChange={setReceberForma}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FORMAS_RECEBIMENTO.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Observação</Label>
                  <Textarea value={receberObs} onChange={(e) => setReceberObs(e.target.value)} rows={2} placeholder="Referência, nº do comprovante..." />
                </div>
              </div>
            )}
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={() => setReceberConta(null)} disabled={receberLoading}>Cancelar</Button>
              <Button onClick={confirmarRecebimento} disabled={receberLoading} className="gradient-primary">
                {receberLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CreditCard className="h-4 w-4 mr-2" />}
                Confirmar recebimento
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
