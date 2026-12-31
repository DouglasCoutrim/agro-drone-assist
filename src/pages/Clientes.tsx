import { useState, useEffect, useMemo, useCallback } from "react";
import { publishCopilotScreenRecord } from "@/lib/copilot-chat";
import { validarClienteFiscal } from "@/lib/fiscal-validation";
import { MainLayout } from "@/components/layout/MainLayout";
import { PainelOrdenavel } from "@/components/layout/PainelOrdenavel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogSection, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Users, Search, Plus, Phone, Mail, MapPin, User, Building, Loader2, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Tables } from "@/integrations/supabase/types";
import { useViaCep } from "@/hooks/useViaCep";
import { UF_LIST } from "@/lib/constants";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCpfCnpj, formatCep, formatPhone, getErrorMessage } from "@/lib/formatters";
import { normalizarEmail, normalizarTexto } from "../../supabase/functions/_shared/postel";
import { documentoExibicao, telefoneExibicao } from "@/lib/ux-indicadores";
import { useOrganization } from "@/hooks/useOrganization";
import { useConfirm } from "@/hooks/useConfirm";
import { CsvImportExport, emptyToNull } from "@/components/CsvImportExport";
import { PremiumCard, KpiCard, AlertBox } from "@/components/premium";
import { PageHeader } from "@/components/layout/PageHeader";
import { RecordList } from "@/components/record-list";
import { useUrlState } from "@/hooks/useUrlState";
import type { RecordColumn } from "@/lib/record-list.types";
import { FieldError, FormBlockProgress, FormErrorSummary, ProgressiveSection, fieldErrorProps } from "@/components/ui/ux-feedback";
import { focusFirstError, validateCep, validateDocument, validateEmail, validatePhone, validateRequiredText, type FieldErrors } from "@/lib/ux-feedback";
import { downloadCsv, searchVariants } from "@/lib/ux20";
import { useAutosaveDraft, useUnsavedWarning } from "@/hooks/useUx20";

const CLIENTES_CSV_COLUMNS = ["nome", "telefone", "email", "cpf_cnpj", "endereco", "cidade", "estado", "cep", "observacoes"];

type Cliente = Tables<"clientes">;

const COLUNAS: RecordColumn<Cliente>[] = [
  {
    key: "tipo",
    label: "Tipo",
    width: "w-[50px]",
    align: "center",
    render: (c) => (
      <div className="p-1 rounded-full bg-primary/10 flex items-center justify-center">
        {c.cpf_cnpj && c.cpf_cnpj.replace(/\D/g, "").length > 11 ? (
          <Building className="h-3.5 w-3.5 text-primary" />
        ) : (
          <User className="h-3.5 w-3.5 text-primary" />
        )}
      </div>
    ),
  },
  {
    key: "nome",
    label: "Nome",
    sortable: true,
    render: (c) => (
      <div>
        <p className="font-medium text-sm truncate" title={c.nome}>{c.nome}</p>
        <p className="text-xs text-muted-foreground truncate max-w-xs">{c.endereco || "Sem endereço"}</p>
      </div>
    ),
  },
  {
    key: "telefone",
    label: "Telefone",
    render: (c) => <span className="whitespace-nowrap text-sm">{telefoneExibicao(c.telefone)}</span>,
  },
  {
    key: "cidade",
    label: "Cidade",
    sortable: true,
    render: (c) => <span className="text-sm text-muted-foreground">{c.cidade || "-"}</span>,
  },
  {
    key: "documento",
    label: "CPF/CNPJ",
    render: (c) => <span className="whitespace-nowrap text-sm font-mono text-muted-foreground">{documentoExibicao(c.cpf_cnpj)}</span>,
  },
  {
    key: "actions",
    label: "",
    width: "w-[90px]",
    align: "right",
    render: () => null, // renderizado via rowActions
  },
];

export default function Clientes() {
  const { organization } = useOrganization();
  const confirm = useConfirm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingCliente, setEditingCliente] = useState<Cliente | null>(null);
  const [viewingCliente, setViewingCliente] = useState<Cliente | null>(null);
  // Registro aberto vira contexto do Copiloto ("este cliente").
  useEffect(() => {
    publishCopilotScreenRecord(viewingCliente ? { entity: "cliente", recordId: viewingCliente.id } : null);
    return () => publishCopilotScreenRecord(null);
  }, [viewingCliente]);
  const [formLoading, setFormLoading] = useState(false);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const [formData, setFormData] = useState({
    nome: "", telefone: "", email: "", cpf_cnpj: "",
    endereco: "", cidade: "", estado: "", cep: "", observacoes: "",
    numero: "", complemento: "", bairro: "", codigo_municipio: "", indicador_ie: 9, inscricao_estadual: "",
  });

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const isFormDirty = useMemo(
    () => !!editingCliente || Object.values(formData).some(value => String(value || "").trim() !== ""),
    [editingCliente, formData]
  );

  const fieldErrors: FieldErrors<string> = {
    nome: validateRequiredText(formData.nome, "o nome", 3),
    telefone: validatePhone(formData.telefone, true),
    email: validateEmail(formData.email),
    cpf_cnpj: validateDocument(formData.cpf_cnpj),
    cep: validateCep(formData.cep),
    codigo_municipio: formData.codigo_municipio && formData.codigo_municipio.length !== 7 ? "Código IBGE tem 7 números." : undefined,
    inscricao_estadual: formData.indicador_ie === 1 && !formData.inscricao_estadual.trim() ? "Informe a inscrição estadual do contribuinte." : undefined,
  };
  const showError = (field: string) => touched[field] || submitAttempted ? fieldErrors[field] : undefined;
  const clienteFieldIds = {
    nome: "cliente-nome", telefone: "cliente-telefone", email: "cliente-email",
    cpf_cnpj: "cliente-documento", cep: "cliente-cep",
    codigo_municipio: "cliente-codigo-municipio", inscricao_estadual: "cliente-inscricao-estadual",
  } as const;
  const clienteFieldOrder = ["nome", "telefone", "email", "cpf_cnpj", "cep", "codigo_municipio", "inscricao_estadual"] as const;
  const clienteBlocks = [
    { label: "Dados do cliente", fields: ["nome", "telefone", "email", "cpf_cnpj"] },
    { label: "Endereço", fields: ["cep", "codigo_municipio"] },
    { label: "Nota fiscal", fields: ["inscricao_estadual"] },
  ] as const;
  const markTouched = (field: string) => setTouched((prev) => ({ ...prev, [field]: true }));

  // --- Estado de listagem via URL ---
  const {
    page, pageSize, sort, sortDir, search,
    setPage, setPageSize, setSort, setSearch,
    filters, setFilters, clearFilters,
  } = useUrlState({
    route: "/clientes",
    defaults: {
      page: 1, pageSize: 10, sort: "nome", sortDir: "asc", search: "", filters: {},
    },
  });

  // --- Dados ---
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);

  const fetchClientes = useCallback(async () => {
    if (!organization?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      let query = supabase
        .from("clientes")
        .select("*", { count: "exact" })
        .eq("organization_id", organization.id);

      if (search) {
        const variants = searchVariants(search);
        const fields = ["nome", "telefone", "cpf_cnpj", "email", "cidade"];
        query = query.or(variants.flatMap((v) => fields.map((f) => `${f}.ilike.%${v}%`)).join(","));
      }
      if (filters.estado) query = query.eq("estado", String(filters.estado).toUpperCase());
      if (filters.cidade) query = query.ilike("cidade", `%${String(filters.cidade)}%`);
      if (filters.com_documento === true) query = query.not("cpf_cnpj", "is", null).neq("cpf_cnpj", "");
      if (filters.com_documento === false) query = query.or("cpf_cnpj.is.null,cpf_cnpj.eq.");

      const sortField = sort || "nome";
      const sortDirection = sortDir || "asc";
      query = query.order(sortField, { ascending: sortDirection === "asc" });

      const inicio = (page - 1) * pageSize;
      const { data, error, count } = await query.range(inicio, inicio + pageSize - 1);
      if (error) throw error;
      setClientes((data || []) as Cliente[]);
      setTotal(count || 0);
    } catch (error) {
      setLoadError(new Error("Erro ao carregar clientes: " + getErrorMessage(error)));
    } finally {
      setLoading(false);
    }
  }, [organization?.id, page, pageSize, sort, sortDir, search, filters]);

  useEffect(() => {
    fetchClientes();
  }, [fetchClientes]);

  const { fetchCep, loading: cepLoading } = useViaCep();

  // Stats para KpiCard: totais reais da empresa, não os da página/busca.
  const [stats, setStats] = useState({ total: 0, comDocumento: 0 });
  const [statsLoading, setStatsLoading] = useState(true);
  const fetchStats = useCallback(async () => {
    if (!organization?.id) return;
    setStatsLoading(true);
    try {
      const [totalRes, docRes] = await Promise.all([
        supabase.from("clientes").select("id", { count: "exact", head: true }).eq("organization_id", organization.id),
        supabase.from("clientes").select("id", { count: "exact", head: true }).eq("organization_id", organization.id).not("cpf_cnpj", "is", null).neq("cpf_cnpj", ""),
      ]);
      if (totalRes.error) throw totalRes.error;
      if (docRes.error) throw docRes.error;
      setStats({ total: totalRes.count || 0, comDocumento: docRes.count || 0 });
    } catch {
      toast.error("Erro ao carregar os indicadores de clientes");
    } finally {
      setStatsLoading(false);
    }
  }, [organization?.id]);
  useEffect(() => { fetchStats(); }, [fetchStats]);
  const totalClientes = stats.total;
  const withDocCount = stats.comDocumento;

  const checkDuplicate = async (cpfCnpj: string) => {
    if (!cpfCnpj || cpfCnpj.replace(/\D/g, "").length < 11) { setDuplicateWarning(null); return; }
    const { data } = await supabase.from("clientes").select("id, nome").eq("cpf_cnpj", cpfCnpj).maybeSingle();
    if (data && data.id !== editingCliente?.id) {
      setDuplicateWarning(`Cliente já cadastrado: ${data.nome}`);
    } else {
      setDuplicateWarning(null);
    }
  };

  const draft = useAutosaveDraft(`livreos:rascunho-cliente:${organization?.id ?? "sem-org"}`, formData, dialogOpen && !editingCliente);
  useUnsavedWarning(dialogOpen && isFormDirty && !formLoading);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ nome: true, telefone: true, email: true, cpf_cnpj: true, cep: true, codigo_municipio: true, inscricao_estadual: true });
    setSubmitAttempted(true);
    if (Object.values(fieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(fieldErrors, clienteFieldIds, clienteFieldOrder));
      return;
    }
    const faltando = validarClienteFiscal(formData as any);
    if (faltando.length) { toast.error("Preencha os dados exigidos pela nota fiscal", { description: faltando.join(" • "), duration: 10000 }); return; }

    setFormLoading(true);
    try {
      if (editingCliente) {
        const { error } = await supabase.from("clientes").update(formData).eq("id", editingCliente.id);
        if (error) throw error;
        toast.success("Cliente atualizado!");
      } else {
        const { data, error } = await supabase.from("clientes").insert({ ...formData, organization_id: organization?.id } as any).select("id").single();
        if (error) throw error;
        toast.success("Cliente criado!");
      }
      draft.clear(); setDialogOpen(false); resetForm(); fetchClientes(); fetchStats();
    } catch (error: any) { toast.error(getErrorMessage(error)); } finally { setFormLoading(false); }
  };

  const handleEdit = (cliente: Cliente) => {
    setEditingCliente(cliente);
    setFormData({
      nome: cliente.nome, telefone: cliente.telefone, email: cliente.email || "",
      cpf_cnpj: cliente.cpf_cnpj || "", endereco: cliente.endereco || "",
      cidade: cliente.cidade || "", estado: cliente.estado || "",
      cep: cliente.cep || "", observacoes: cliente.observacoes || "",
      numero: (cliente as any).numero || "", complemento: (cliente as any).complemento || "",
      bairro: (cliente as any).bairro || "", codigo_municipio: (cliente as any).codigo_municipio || "",
      indicador_ie: (cliente as any).indicador_ie ?? 9, inscricao_estadual: (cliente as any).inscricao_estadual || "",
    });
    setDuplicateWarning(null);
    setTouched({});
    setSubmitAttempted(false);
    setDialogOpen(true);
  };

  const handleDelete = async (cliente: Cliente) => {
    try {
      const { count: osCount } = await supabase
        .from("ordens_servico")
        .select("id", { count: "exact", head: true })
        .eq("cliente_id", cliente.id);
      const impacto = osCount && osCount > 0
        ? `Este cliente possui ${osCount} Ordem(ns) de Serviço vinculada(s). `
        : "";
      const ok = await confirm({
        title: `⚠️ Deletar ${cliente.nome}?`,
        description: `Atenção: ${impacto}Deletar este cliente irá apagar permanentemente todas as Ordens de Serviço, itens, históricos e anexos vinculados a ele. Esta ação não pode ser desfeita. Deseja continuar?`,
        variant: "destructive",
        confirmText: "Sim, deletar tudo",
        cancelText: "Cancelar",
      });
      if (!ok) return;
      const { error } = await supabase.from("clientes").delete().eq("id", cliente.id);
      if (error) throw error;
      toast.success("Cliente e dados vinculados excluídos.");
      fetchClientes(); fetchStats();
    } catch (error: any) { toast.error(getErrorMessage(error)); }
  };

  const handleView = (cliente: Cliente) => {
    setViewingCliente(cliente);
  };

  const resetForm = () => {
    setFormData({ nome: "", telefone: "", email: "", cpf_cnpj: "", endereco: "", cidade: "", estado: "", cep: "", observacoes: "", numero: "", complemento: "", bairro: "", codigo_municipio: "", indicador_ie: 9, inscricao_estadual: "" });
    setEditingCliente(null);
    setDuplicateWarning(null);
    setTouched({});
    setSubmitAttempted(false);
  };

  const requestCloseDialog = async () => {
    if (formLoading) return;
    if (isFormDirty) {
      const ok = await confirm({
        title: "Descartar cadastro?",
        description: "Existem dados preenchidos neste formulário. Se fechar agora, as alterações não salvas serão perdidas.",
        confirmText: "Descartar",
        cancelText: "Continuar editando",
        variant: "destructive",
      });
      if (!ok) return;
    }
    setDialogOpen(false);
    resetForm();
  };

  const handleDialogOpenChange = (open: boolean) => {
    if (open) {
      setDialogOpen(true);
      return;
    }
    void requestCloseDialog();
  };

  const rowActions = [
    {
      label: "Ver",
      kind: "ver" as const,
      onClick: handleView,
    },
    {
      label: "Editar",
      kind: "editar" as const,
      onClick: handleEdit,
    },
    {
      label: "Excluir",
      kind: "excluir" as const,
      variant: "destructive" as const,
      onClick: handleDelete,
      requiresConfirmation: true,
      confirmationTitle: "Excluir cliente",
      confirmationDescription: (c: Cliente) => `Deseja excluir o cliente "${c.nome}"? Esta ação não pode ser desfeita.`,
    },
  ];

  return (
    <MainLayout>
      <div className="space-y-4" data-tour="clientes-page">
        {/* Header */}
        <PageHeader
          eyebrow="Oficina"
          title="Clientes"
          actions={
            <div data-tour="clientes-csv" className="flex items-center gap-2">
              <CsvImportExport
                label="CSV"
                tableName="clientes"
                organizationId={organization?.id}
                exportColumns={CLIENTES_CSV_COLUMNS}
                templateColumns={CLIENTES_CSV_COLUMNS}
                filename="clientes"
                onImported={() => { fetchClientes(); fetchStats(); }}
                transformRow={(row) => {
                  const nome = normalizarTexto(row.nome);
                  const telefone = formatPhone(row.telefone || "");
                  if (!nome || !telefone) return null;
                  return {
                    nome,
                    telefone,
                    email: emptyToNull(normalizarEmail(row.email)),
                    cpf_cnpj: emptyToNull(row.cpf_cnpj ? formatCpfCnpj(row.cpf_cnpj) : ""),
                    endereco: emptyToNull(row.endereco),
                    cidade: emptyToNull(normalizarTexto(row.cidade)),
                    estado: emptyToNull(normalizarTexto(row.estado).toUpperCase()),
                    cep: emptyToNull(row.cep ? formatCep(row.cep) : ""),
                    observacoes: emptyToNull(row.observacoes),
                  };
                }}
              />
              <Dialog open={dialogOpen} onOpenChange={handleDialogOpenChange}>
                <DialogTrigger asChild>
                  <Button data-tour="clientes-novo" size="sm" className="gradient-primary"><Plus className="mr-1.5 h-3.5 w-3.5" />Novo Cliente</Button>
                </DialogTrigger>
                <DialogContent className="max-w-lg">
                  <DialogHeader className="shrink-0">
                    <DialogTitle>{editingCliente ? "Editar Cliente" : "Novo Cliente"}</DialogTitle>
                    <DialogDescription>Preencha os dados do cliente{draft.savedAt && !editingCliente ? " · rascunho salvo neste aparelho" : ""}</DialogDescription>
                  </DialogHeader>
                  <div className="flex-1 overflow-y-auto p-4 pb-24">
                    <form id="cliente-form" noValidate onSubmit={handleSubmit} className="space-y-5">
                      <FormBlockProgress blocks={clienteBlocks} errors={fieldErrors} touched={touched} />
                      {submitAttempted ? <FormErrorSummary errors={fieldErrors} idByField={clienteFieldIds} order={clienteFieldOrder} /> : null}
                      <DialogSection title="Dados do cliente" className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="cliente-nome" required>Nome</Label>
                        <Input id="cliente-nome" autoComplete="name" value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} onBlur={() => markTouched("nome")} placeholder="Nome completo ou razão social" required {...fieldErrorProps(showError("nome"), "cliente-nome-erro")} />
                        <FieldError id="cliente-nome-erro" error={showError("nome")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="cliente-telefone" required>Telefone</Label>
                        <Input id="cliente-telefone" type="tel" inputMode="tel" autoComplete="tel" value={formData.telefone} onChange={(e) => setFormData({ ...formData, telefone: formatPhone(e.target.value) })} onBlur={() => markTouched("telefone")} placeholder="(00) 00000-0000" required {...fieldErrorProps(showError("telefone"), "cliente-telefone-erro")} />
                        <FieldError id="cliente-telefone-erro" error={showError("telefone")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="cliente-email">E-mail</Label>
                        <Input id="cliente-email" type="email" inputMode="email" autoComplete="email" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} onBlur={() => markTouched("email")} placeholder="email@exemplo.com" {...fieldErrorProps(showError("email"), "cliente-email-erro")} />
                        <FieldError id="cliente-email-erro" error={showError("email")} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="cliente-documento">CPF/CNPJ</Label>
                        <Input id="cliente-documento" inputMode="numeric" autoComplete="off" value={formData.cpf_cnpj} onChange={(e) => { const val = formatCpfCnpj(e.target.value); setFormData({ ...formData, cpf_cnpj: val }); checkDuplicate(val); }} onBlur={() => markTouched("cpf_cnpj")} placeholder="000.000.000-00 ou 00.000.000/0000-00" {...fieldErrorProps(showError("cpf_cnpj"), "cliente-documento-erro")} />
                        {duplicateWarning && <p className="text-xs text-warning">{duplicateWarning}</p>}
                        <FieldError id="cliente-documento-erro" error={showError("cpf_cnpj")} />
                      </div>
                      </DialogSection>
                      <ProgressiveSection title="Endereço" errorCount={[showError("cep"), showError("codigo_municipio")].filter(Boolean).length} description="Opcional agora; abra para completar ou buscar pelo CEP." defaultOpen={Boolean(editingCliente && (formData.endereco || formData.cidade || formData.cep))}>
                      <div className="space-y-2">
                        <Label htmlFor="cliente-cep">CEP</Label>
                        <div className="flex gap-2">
                          <Input id="cliente-cep" inputMode="numeric" autoComplete="postal-code" value={formData.cep} onChange={(e) => { const v = formatCep(e.target.value); setFormData(f => ({ ...f, cep: v })); if (v.replace(/\D/g, "").length === 8) fetchCep(v).then(res => { if (res) setFormData(f => ({ ...f, endereco: res.logradouro || f.endereco, cidade: res.localidade || f.cidade, estado: res.uf || f.estado, bairro: res.bairro || f.bairro, codigo_municipio: res.ibge || f.codigo_municipio })); }); }} placeholder="00000-000" maxLength={9} onBlur={() => markTouched("cep")} {...fieldErrorProps(showError("cep"), "cliente-cep-erro")} />
                          <Button type="button" variant="outline" onClick={() => fetchCep(formData.cep).then(res => { if (res) { setFormData(f => ({ ...f, endereco: res.logradouro || f.endereco, cidade: res.localidade || f.cidade, estado: res.uf || f.estado, bairro: res.bairro || f.bairro, codigo_municipio: res.ibge || f.codigo_municipio })); } })} disabled={cepLoading || !formData.cep}>
                            {cepLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
                          </Button>
                        </div>
                        <FieldError id="cliente-cep-erro" error={showError("cep")} />
                      </div>
                      <div className="space-y-2">
                        <Label>Logradouro</Label>
                        <Input value={formData.endereco} onChange={(e) => setFormData({ ...formData, endereco: e.target.value })} placeholder="Rua, avenida..." />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label>Número</Label><Input value={formData.numero} onChange={(e) => setFormData({ ...formData, numero: e.target.value })} placeholder="S/N" /></div>
                        <div className="space-y-2"><Label>Complemento</Label><Input value={formData.complemento} onChange={(e) => setFormData({ ...formData, complemento: e.target.value })} /></div>
                      </div>
                      <div className="space-y-2"><Label>Bairro</Label><Input value={formData.bairro} onChange={(e) => setFormData({ ...formData, bairro: e.target.value })} /></div>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label>Cidade</Label><Input value={formData.cidade} onChange={(e) => setFormData({ ...formData, cidade: e.target.value })} placeholder="Cidade" /></div>
                        <div className="space-y-2"><Label>Estado</Label><Select value={formData.estado} onValueChange={(v) => setFormData({ ...formData, estado: v })}><SelectTrigger><SelectValue placeholder="UF" /></SelectTrigger><SelectContent>{UF_LIST.map(uf => <SelectItem key={uf} value={uf}>{uf}</SelectItem>)}</SelectContent></Select></div>
                      </div>
                      <div className="space-y-2"><Label htmlFor="cliente-codigo-municipio">Código IBGE do município</Label><Input id="cliente-codigo-municipio" value={formData.codigo_municipio} onChange={(e) => setFormData({ ...formData, codigo_municipio: e.target.value.replace(/\D/g, "").slice(0, 7) })} placeholder="Preenchido pelo CEP (7 dígitos)" inputMode="numeric" maxLength={7} onBlur={() => markTouched("codigo_municipio")} {...fieldErrorProps(showError("codigo_municipio"), "cliente-codigo-municipio-erro")} /><FieldError id="cliente-codigo-municipio-erro" error={showError("codigo_municipio")} /></div>
                      </ProgressiveSection>
                      <ProgressiveSection title="Dados para nota fiscal" errorCount={[showError("inscricao_estadual")].filter(Boolean).length} description="Abra quando o cliente pedir nota ou for contribuinte." defaultOpen={Boolean(formData.cpf_cnpj || formData.inscricao_estadual)} badge={formData.cpf_cnpj ? "Documento informado" : undefined}>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2"><Label>Contribuinte de ICMS?</Label><Select value={String(formData.indicador_ie)} onValueChange={(v) => setFormData({ ...formData, indicador_ie: Number(v) })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="9">Não contribuinte</SelectItem><SelectItem value="1">Contribuinte (com IE)</SelectItem><SelectItem value="2">Contribuinte isento</SelectItem></SelectContent></Select></div>
                        <div className="space-y-2"><Label htmlFor="cliente-inscricao-estadual">Inscrição estadual</Label><Input id="cliente-inscricao-estadual" value={formData.inscricao_estadual} onChange={(e) => setFormData({ ...formData, inscricao_estadual: e.target.value })} onBlur={() => markTouched("inscricao_estadual")} disabled={formData.indicador_ie !== 1} {...fieldErrorProps(showError("inscricao_estadual"), "cliente-inscricao-estadual-erro")} /><FieldError id="cliente-inscricao-estadual-erro" error={showError("inscricao_estadual")} /></div>
                      </div>
                      <div className="space-y-2"><Label>Observações</Label><Textarea value={formData.observacoes} onChange={(e) => setFormData({ ...formData, observacoes: e.target.value })} rows={3} placeholder="Observações gerais..." /></div>
                      </ProgressiveSection>
                    </form>
                  </div>
                  <DialogFooter>
                      <Button type="button" variant="outline" onClick={requestCloseDialog}>Cancelar</Button>
                      <Button type="submit" form="cliente-form" className="gradient-primary" loading={formLoading}>
                        {editingCliente ? "Salvar cliente" : "Criar cliente"}
                      </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
          }
        />

        <PainelOrdenavel tela="clientes">

        {/* KPIs */}
        <div data-bloco="indicadores" data-rotulo="Indicadores" className="grid gap-3 sm:max-w-xs">
          <KpiCard label="Sem CPF/CNPJ" value={Math.max(totalClientes - withDocCount, 0)} trend="toque para filtrar e completar o cadastro" color="orange" loading={statsLoading} onClick={() => setFilters({ ...filters, com_documento: false })} />
        </div>

        {/* Search + Table */}
        <div data-bloco="lista" data-rotulo="Buscar e listar clientes" data-tour="clientes-lista">
        <PremiumCard delay={100}>
          {(() => {
            const RecordListCliente = RecordList<Cliente>;
            return (
              <RecordListCliente
                searchPlaceholder="Filtrar por nome, telefone ou CPF/CNPJ..."
                items={clientes}
                total={total}
                loading={loading}
                error={loadError}
                onErrorRetry={fetchClientes}
                hasPermission={true}
                columns={COLUNAS}
                getRowId={(c) => c.id}
                getRowLabel={(c) => c.nome}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                sort={sort}
                sortDir={sortDir}
                onSortChange={setSort}
                search={search}
                onSearchChange={setSearch}
                debounceMs={120}
                filters={filters}
                onFilterChange={setFilters}
                onClearFilters={clearFilters}
                filterDefs={[
                  { key: "cidade", label: "Cidade", type: "text" },
                  { key: "estado", label: "UF", type: "text" },
                  { key: "com_documento", label: "Com CPF/CNPJ", type: "boolean" },
                ]}
                selectedIds={selectedIds}
                onSelectionChange={setSelectedIds}
                bulkActions={[{
                  label: "Exportar selecionados",
                  onClick: (items) => downloadCsv("clientes-selecionados", CLIENTES_CSV_COLUMNS, items.map((c) => [c.nome, c.telefone, c.email, c.cpf_cnpj, c.endereco, c.cidade, c.estado, c.cep, c.observacoes])),
                }]}
                rowActions={rowActions}
                mobilePrimaryAction={{ label: "Novo cliente", onClick: () => setDialogOpen(true) }}
                mobileCard={(cliente) => (
                  <div className="min-w-0">
                    <div className="flex items-start gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                        {cliente.cpf_cnpj && cliente.cpf_cnpj.replace(/\D/g, "").length > 11 ? <Building className="h-5 w-5" /> : <User className="h-5 w-5" />}
                      </span>
                      <div className="min-w-0">
                        <h3 className="break-words text-base font-bold leading-snug">{cliente.nome}</h3>
                        <p className="mt-0.5 text-sm text-muted-foreground">{[cliente.cidade, cliente.estado].filter(Boolean).join(" / ") || "Cidade não informada"}</p>
                      </div>
                    </div>
                    <dl className="mt-3 space-y-1.5 text-sm">
                      <div className="flex gap-2"><dt className="shrink-0 font-semibold">Telefone:</dt><dd className="min-w-0 break-words text-muted-foreground">{telefoneExibicao(cliente.telefone)}</dd></div>
                      <div className="flex gap-2"><dt className="shrink-0 font-semibold">CPF/CNPJ:</dt><dd className="min-w-0 break-all font-mono text-muted-foreground">{documentoExibicao(cliente.cpf_cnpj)}</dd></div>
                      {cliente.endereco && <div className="flex gap-2"><dt className="shrink-0 font-semibold">Endereço:</dt><dd className="min-w-0 break-words text-muted-foreground">{cliente.endereco}</dd></div>}
                    </dl>
                    {cliente.telefone && (
                      <a href={`tel:${cliente.telefone.replace(/[^+\d]/g, "")}`} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-primary active:scale-[0.98]">
                        <Phone className="h-4 w-4" /> Ligar para o cliente
                      </a>
                    )}
                  </div>
                )}
                emptyMessage={search ? "Nenhum cliente encontrado" : "Nenhum cliente cadastrado"}
                emptyAction={{
                  label: "Cadastrar primeiro cliente",
                  onClick: () => setDialogOpen(true),
                }}
                emptyIcon={<Users className="h-8 w-8" />}
                toastOnError={false}
              />
            );
          })()}
        </PremiumCard>
        </div>
        </PainelOrdenavel>

        {/* View Client Dialog */}
        <Dialog open={!!viewingCliente} onOpenChange={(open) => { if (!open) setViewingCliente(null); }}>
          <DialogContent className="max-w-lg">
            <DialogHeader className="shrink-0"><DialogTitle className="text-base">Detalhes do Cliente</DialogTitle></DialogHeader>
            <div className="flex-1 overflow-y-auto p-4 pb-24">
              {viewingCliente && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase">Nome</p><p className="font-medium">{viewingCliente.nome}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">Telefone</p><p className="text-sm">{telefoneExibicao(viewingCliente.telefone)}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">E-mail</p><p className="text-sm">{viewingCliente.email || "-"}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">CPF/CNPJ</p><p className="text-sm">{documentoExibicao(viewingCliente.cpf_cnpj)}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">CEP</p><p className="text-sm">{viewingCliente.cep || "-"}</p></div>
                    <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase">Endereço</p><p className="text-sm">{viewingCliente.endereco || "-"}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">Cidade</p><p className="text-sm">{viewingCliente.cidade || "-"}</p></div>
                    <div><p className="text-[10px] text-muted-foreground uppercase">Estado</p><p className="text-sm">{viewingCliente.estado || "-"}</p></div>
                    {viewingCliente.observacoes && <div className="col-span-2"><p className="text-[10px] text-muted-foreground uppercase">Observações</p><p className="text-sm">{viewingCliente.observacoes}</p></div>}
                  </div>
                  <Separator />
                  <div className="flex gap-2 justify-end">
                    <Button variant="outline" size="sm" onClick={() => { handleEdit(viewingCliente); setViewingCliente(null); }}>
                      <Pencil className="mr-1.5 h-[18px] w-[18px]" />Editar
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <DialogFooter>
              <div className="flex justify-end gap-2 w-full p-4">
                <Button variant="outline" onClick={() => setViewingCliente(null)}>Fechar</Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
