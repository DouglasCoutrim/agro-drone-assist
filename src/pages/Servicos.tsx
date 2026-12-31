import { useState, useEffect, useCallback } from "react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Wrench, Plus, Loader2, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Tables } from "@/integrations/supabase/types";
import { useOrganization } from "@/hooks/useOrganization";
import { useConfirm } from "@/hooks/useConfirm";
import { useAuth } from "@/hooks/useAuth";
import { CsvImportExport, parseNumberBR, emptyToNull } from "@/components/CsvImportExport";
import { RecordList } from "@/components/record-list";
import { useUrlState } from "@/hooks/useUrlState";
import type { RecordColumn } from "@/lib/record-list.types";
import { downloadCsv, searchVariants } from "@/lib/ux20";

type Servico = Tables<"servicos">;

const SERVICOS_CSV_COLUMNS = ["descricao", "preco", "tempo_estimado"];

const formatCurrency = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

const COLUNAS: RecordColumn<Servico>[] = [
  {
    key: "descricao",
    label: "Descrição",
    sortable: true,
    render: (s) => <p className="text-sm font-medium truncate">{s.descricao}</p>,
  },
  {
    key: "preco",
    label: "Preço",
    align: "right",
    sortable: true,
    render: (s) => <span className="text-sm font-mono text-primary">{formatCurrency(s.preco)}</span>,
  },
  {
    key: "tempo_estimado",
    label: "Tempo estimado",
    render: (s) =>
      s.tempo_estimado ? (
        <span className="text-sm text-muted-foreground flex items-center gap-1">
          <Clock className="h-3 w-3" /> {s.tempo_estimado}
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">—</span>
      ),
  },
  {
    key: "nivel_minimo",
    label: "Nível",
    align: "center",
    render: (s) => (
      <span className="text-sm font-mono text-muted-foreground">Nível {s.nivel_minimo}</span>
    ),
  },
];

export default function Servicos() {
  const { organization } = useOrganization();
  const { isAdmin } = useAuth();
  const confirm = useConfirm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Servico | null>(null);
  const [formLoading, setFormLoading] = useState(false);

  const [formData, setFormData] = useState({
    descricao: "",
    preco: 0,
    tempo_estimado: "",
    nivel_minimo: 1,
    desconto_maximo_percentual: 0,
  });

  // --- Estado de listagem via URL ---
  const {
    page,
    pageSize,
    sort,
    sortDir,
    search,
    setPage,
    setPageSize,
    setSort,
    setSearch,
    filters,
    setFilters,
    clearFilters,
  } = useUrlState({
    route: "/servicos",
    defaults: {
      page: 1,
      pageSize: 10,
      sort: "descricao",
      sortDir: "asc",
      search: "",
      filters: {},
    },
  });

  // --- Dados ---
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [servicos, setServicos] = useState<Servico[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<Error | null>(null);

  const fetchServicos = useCallback(async () => {
    if (!organization?.id) return;
    setLoading(true);
    setLoadError(null);
    try {
      let query = supabase
        .from("servicos")
        .select("*", { count: "exact" })
        .eq("organization_id", organization.id);

      if (search) {
        const variants = searchVariants(search);
        query = query.or(variants.map((v) => `descricao.ilike.%${v}%`).join(","));
      }
      if (typeof filters.preco_min === "number") query = query.gte("preco", filters.preco_min);
      if (typeof filters.preco_max === "number") query = query.lte("preco", filters.preco_max);

      // Ordenação
      const sortField = sort || "descricao";
      const sortDirection = sortDir || "asc";
      query = query.order(sortField, { ascending: sortDirection === "asc" });

      // Paginação server-side
      const inicio = (page - 1) * pageSize;
      const { data, error, count } = await query.range(inicio, inicio + pageSize - 1);
      if (error) throw error;
      setServicos((data || []) as Servico[]);
      setTotal(count || 0);
    } catch (error) {
      setLoadError(error instanceof Error ? error : new Error("Erro ao carregar serviços"));
    } finally {
      setLoading(false);
    }
  }, [organization?.id, page, pageSize, sort, sortDir, search, filters]);

  useEffect(() => {
    fetchServicos();
  }, [fetchServicos]);

  // --- Formulário ---
  const resetForm = () => {
    setFormData({
      descricao: "",
      preco: 0,
      tempo_estimado: "",
      nivel_minimo: 1,
      desconto_maximo_percentual: 0,
    });
    setEditing(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.descricao.trim()) {
      toast.error("Informe a descrição do serviço");
      return;
    }
    setFormLoading(true);
    try {
      if (!editing) {
        // Impede que uma peça/produto já existente no estoque vire serviço.
        const { data: jaNoEstoque } = await supabase
          .from("itens_estoque")
          .select("id, descricao")
          .eq("organization_id", organization?.id || "")
          .ilike("descricao", formData.descricao.trim())
          .limit(1);
        if (jaNoEstoque?.length) {
          toast.error("Esse item já existe no estoque.", {
            description:
              "Cadastre/reutilize como peça na OS ou no orçamento, em vez de criar um serviço.",
          });
          return;
        }
      }
      const payload = {
        descricao: formData.descricao.trim(),
        preco: Number(formData.preco) || 0,
        tempo_estimado: formData.tempo_estimado.trim() || null,
        nivel_minimo: Number(formData.nivel_minimo) || 1,
        desconto_maximo_percentual: Math.min(
          Math.max(Number(formData.desconto_maximo_percentual) || 0, 0),
          100
        ),
      };
      if (editing) {
        const { error } = await supabase
          .from("servicos")
          .update(payload)
          .eq("id", editing.id);
        if (error) throw error;
        toast.success("Serviço atualizado!");
      } else {
        const { error } = await supabase
          .from("servicos")
          .insert({ ...payload, organization_id: organization?.id } as any);
        if (error) throw error;
        toast.success("Serviço criado!");
      }
      setDialogOpen(false);
      resetForm();
      fetchServicos();
    } catch (e: any) {
      toast.error("Erro ao salvar: " + (e.message || e));
    } finally {
      setFormLoading(false);
    }
  };

  const handleEdit = (s: Servico) => {
    setEditing(s);
    setFormData({
      descricao: s.descricao,
      preco: s.preco,
      tempo_estimado: s.tempo_estimado || "",
      nivel_minimo: (s as any).nivel_minimo || 1,
      desconto_maximo_percentual: Number((s as any).desconto_maximo_percentual) || 0,
    });
    setDialogOpen(true);
  };

  const handleDelete = async (s: Servico) => {
    const ok = await confirm({
      title: `Excluir "${s.descricao}"?`,
      description: "Esta ação não pode ser desfeita.",
      variant: "destructive",
      confirmText: "Excluir",
    });
    if (!ok) return;
    try {
      const { error } = await supabase.from("servicos").delete().eq("id", s.id);
      if (error) throw error;
      toast.success("Serviço excluído.");
      fetchServicos();
    } catch (e: any) {
      toast.error("Erro ao excluir: " + (e.message || e));
    }
  };

  const rowActions = [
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
      confirmationTitle: "Excluir serviço",
      confirmationDescription: (s: Servico) => `Deseja excluir o serviço "${s.descricao}"? Esta ação não pode ser desfeita.`,
    },
  ];

  return (
    <MainLayout>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <PageHeader
            dataTour="servicos-page"
            title="Serviços"
            subtitle="Catálogo de serviços oferecidos"
          />
          <div className="flex items-center gap-2">
            <CsvImportExport
              tableName="servicos"
              organizationId={organization?.id}
              exportColumns={SERVICOS_CSV_COLUMNS}
              templateColumns={SERVICOS_CSV_COLUMNS}
              filename="servicos"
              onImported={fetchServicos}
              transformRow={(row) => {
                const descricao = (row.descricao || "").trim();
                if (!descricao) return null;
                return {
                  descricao,
                  preco: parseNumberBR(row.preco),
                  tempo_estimado: emptyToNull(row.tempo_estimado),
                };
              }}
            />
            <Dialog
              open={dialogOpen}
              onOpenChange={(open) => {
                setDialogOpen(open);
                if (!open) resetForm();
              }}
            >
              <DialogTrigger asChild>
                <Button data-tour="servicos-novo" size="sm" className="gradient-primary">
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Novo Serviço
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-md">
                <DialogHeader className="shrink-0">
                  <DialogTitle className="text-base">
                    {editing ? "Editar Serviço" : "Novo Serviço"}
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Preencha os dados do serviço
                  </DialogDescription>
                </DialogHeader>
                <div className="flex-1 overflow-y-auto p-4 pb-24">
                  <form id="servico-form" onSubmit={handleSubmit} className="space-y-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Descrição *</Label>
                      <Input
                        data-tour="servico-descricao"
                        value={formData.descricao}
                        onChange={(e) =>
                          setFormData({ ...formData, descricao: e.target.value })
                        }
                        required
                        className="h-9"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs">Preço (R$)</Label>
                        <Input
                          data-tour="servico-preco"
                          type="number"
                          step="0.01"
                          min={0}
                          value={formData.preco}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              preco: Number(e.target.value),
                            })
                          }
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Tempo estimado</Label>
                        <Input
                          placeholder="ex: 1h30"
                          value={formData.tempo_estimado}
                          onChange={(e) =>
                            setFormData({
                              ...formData,
                              tempo_estimado: e.target.value,
                            })
                          }
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs">Nível técnico exigido</Label>
                        <select
                          className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                          value={formData.nivel_minimo}
                          onChange={(e) =>
                            setFormData({ ...formData, nivel_minimo: Number(e.target.value) })
                          }
                        >
                          <option value={1}>Nível 1 – Ajudante Técnico</option>
                          <option value={2}>Nível 2 – Técnico</option>
                          <option value={3}>Nível 3 – Técnico Especialista</option>
                        </select>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Desconto máximo (%)</Label>
                      <Input
                        type="number"
                        step="0.1"
                        min={0}
                        max={100}
                        value={formData.desconto_maximo_percentual}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            desconto_maximo_percentual: Math.min(
                              Math.max(Number(e.target.value) || 0, 0),
                              100
                            ),
                          })
                        }
                        className="h-9"
                        disabled={!isAdmin}
                      />
                      <p className="text-xs text-muted-foreground">
                        {isAdmin
                          ? "Teto de desconto que pode ser aplicado a este serviço em orçamentos e OS. Deixe 0 para liberar o desconto até 100%."
                          : "Somente administradores podem alterar o desconto máximo."}
                      </p>
                    </div>
                  </form>
                </div>
                <DialogFooter>
                  <div className="flex justify-end gap-2 w-full p-4">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDialogOpen(false)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="submit"
                      form="servico-form"
                      size="sm"
                      className="gradient-primary"
                      disabled={formLoading}
                    >
                      {formLoading && (
                        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      )}
                      {editing ? "Salvar" : "Criar"}
                    </Button>
                  </div>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <RecordList<Servico>
          title="Serviços"
          subtitle="Catálogo de serviços oferecidos"
          items={servicos}
          total={total}
          loading={loading}
          error={loadError}
          onErrorRetry={fetchServicos}
          hasPermission={true}
          columns={COLUNAS}
          getRowId={(s) => s.id}
          getRowLabel={(s) => s.descricao}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          sort={sort}
          sortDir={sortDir}
          onSortChange={setSort}
          search={search}
          onSearchChange={setSearch}
          filters={filters}
          onFilterChange={setFilters}
          onClearFilters={clearFilters}
          filterDefs={[
            { key: "preco_min", label: "Preço mínimo", type: "number" },
            { key: "preco_max", label: "Preço máximo", type: "number" },
          ]}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
          bulkActions={[{
            label: "Exportar selecionados",
            onClick: (items) => downloadCsv("servicos-selecionados", SERVICOS_CSV_COLUMNS, items.map((s) => [s.descricao, s.preco, s.tempo_estimado])),
          }]}
          rowActions={rowActions}
          mobileCard={(servico) => (
            <div className="min-w-0">
              <div className="flex items-start justify-between gap-3">
                <h3 className="min-w-0 break-words text-base font-bold leading-snug">{servico.descricao}</h3>
                <p className="shrink-0 text-base font-bold tabular-nums text-primary">{formatCurrency(servico.preco)}</p>
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                {servico.tempo_estimado && (
                  <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{servico.tempo_estimado}</span>
                )}
                <span>Nível {servico.nivel_minimo}</span>
              </p>
            </div>
          )}
          emptyMessage={search ? "Nenhum serviço encontrado" : "Nenhum serviço cadastrado"}
          emptyAction={{
            label: "Cadastrar serviço",
            onClick: () => setDialogOpen(true),
          }}
          emptyIcon={<Wrench className="h-8 w-8" />}
          toastOnError={false}
        />
      </div>
    </MainLayout>
  );
}
