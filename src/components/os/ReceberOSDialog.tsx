import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NumberInput } from "@/components/ui/number-input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, CreditCard, Search } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import { formatCurrency, formatDate, getErrorMessage } from "@/lib/formatters";
import { fetchOsComValores, registrarRecebimentoOS, type OsCobranca } from "@/lib/os-billing";

const TOLERANCIA = 0.005;

const FORMAS = [
  { value: "dinheiro", label: "Dinheiro" },
  { value: "pix", label: "PIX" },
  { value: "cartao_credito", label: "Cartão de Crédito" },
  { value: "cartao_debito", label: "Cartão de Débito" },
  { value: "transferencia", label: "Transferência" },
  { value: "boleto", label: "Boleto" },
  { value: "outro", label: "Outro" },
];

const round2 = (valor: number) => Math.round((Number(valor) || 0) * 100) / 100;

type Modo = "total" | "parcial";

/**
 * Distribui um valor recebido entre as OS selecionadas, em cascata (cada OS é quitada
 * pelo próprio saldo, na ordem recebida — mais antigas primeiro). A sobra fica na última.
 * O resultado sempre soma o valor informado (arredondado a 2 casas).
 */
function alocarValor(valor: number, contas: OsCobranca[]): Record<string, number> {
  let restante = round2(valor);
  const mapa: Record<string, number> = {};
  for (const conta of contas) {
    if (restante <= TOLERANCIA) { mapa[conta.id] = 0; continue; }
    const aplicado = round2(Math.min(round2(conta.saldo), restante));
    mapa[conta.id] = aplicado;
    restante = round2(restante - aplicado);
  }
  return mapa;
}

/**
 * Recebimento de OS, total ou parcial, em lote.
 *
 * Lista as OS com saldo em aberto (fonte: `fetchOsComValores`) e permite escolher uma ou
 * mais OS. No modo "total" cada OS é quitada pelo próprio saldo; no modo "parcial" o valor
 * informado é aplicado às OS selecionadas em cascata (mais antigas primeiro). Todo
 * lançamento passa pelo RPC `registrar_recebimento_os`, sempre por OS — é ele que lança a
 * receita no Financeiro e atualiza a conta a receber de cada uma.
 */
export function ReceberOSDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone?: () => void;
}) {
  const { organization } = useOrganization();
  const [osList, setOsList] = useState<OsCobranca[]>([]);
  const [loading, setLoading] = useState(false);
  const [busca, setBusca] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [modo, setModo] = useState<Modo>("total");
  const [parcialValor, setParcialValor] = useState(0);
  const [forma, setForma] = useState("pix");
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setSelected(new Set());
      setModo("total");
      setParcialValor(0);
      setForma("pix");
      setObs("");
      setBusca("");
    }
  }, [open]);

  useEffect(() => {
    if (!open || !organization?.id) return;
    let cancelado = false;
    setLoading(true);
    fetchOsComValores(organization.id)
      .then((lista) => {
        if (cancelado) return;
        setOsList(lista.filter((o) => o.valor > TOLERANCIA && o.saldo > TOLERANCIA));
      })
      .catch((e) => {
        if (!cancelado) toast.error("Erro ao carregar OS em aberto: " + getErrorMessage(e));
      })
      .finally(() => {
        if (!cancelado) setLoading(false);
      });
    return () => { cancelado = true; };
  }, [open, organization?.id]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return osList;
    return osList.filter((o) =>
      o.numero.toLowerCase().includes(termo) ||
      o.cliente_nome.toLowerCase().includes(termo) ||
      (o.equipamento || "").toLowerCase().includes(termo),
    );
  }, [osList, busca]);

  const selecionadas = useMemo(() => osList.filter((o) => selected.has(o.id)), [osList, selected]);
  const totalSelecionado = round2(selecionadas.reduce((s, o) => s + o.saldo, 0));

  /** Ordem da cascata: OS mais antigas primeiro (sem data de entrada vão para o fim). */
  const ordenadas = useMemo(() => {
    return [...selecionadas].sort((a, b) => {
      if (!a.data_entrada) return 1;
      if (!b.data_entrada) return -1;
      return a.data_entrada.localeCompare(b.data_entrada);
    });
  }, [selecionadas]);

  const chaveSelecao = useMemo(() => [...selected].sort().join("|"), [selected]);

  /** Só é possível agrupar OS do mesmo cliente: o cliente da primeira OS marcada trava a seleção. */
  const clienteSelecionado = selecionadas[0]?.cliente_id ?? null;

  /** Lista agrupada por cliente, para deixar visível o que pode ser marcado junto. */
  const grupos = useMemo(() => {
    const mapa = new Map<string, { cliente_id: string; nome: string; os: OsCobranca[] }>();
    for (const os of visiveis) {
      const grupo = mapa.get(os.cliente_id) || { cliente_id: os.cliente_id, nome: os.cliente_nome, os: [] };
      grupo.os.push(os);
      mapa.set(os.cliente_id, grupo);
    }
    return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  }, [visiveis]);

  // No modo parcial o valor começa cheio (soma dos saldos); o usuário diminui para deixar
  // saldo em aberto. Recalcula sempre que muda a seleção.
  useEffect(() => {
    if (modo === "parcial") setParcialValor(totalSelecionado);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, chaveSelecao]);

  const toggle = (os: OsCobranca) => {
    if (clienteSelecionado && os.cliente_id !== clienteSelecionado) {
      toast.error("Só é possível agrupar OS do mesmo cliente. Limpe a seleção para trocar de cliente.");
      return;
    }
    setSelected((prev) => {
      const proximo = new Set(prev);
      if (proximo.has(os.id)) proximo.delete(os.id);
      else proximo.add(os.id);
      return proximo;
    });
  };

  const valorParcial = round2(Number(parcialValor) || 0);
  const totalAReceber = modo === "total" ? totalSelecionado : valorParcial;
  const restanteGrupo = round2(totalSelecionado - valorParcial);
  const parcialExcede = modo === "parcial" && valorParcial > totalSelecionado + TOLERANCIA;

  // Quanto cada OS vai receber (só usado no modo parcial).
  const alocacao = useMemo(
    () => (modo === "parcial" ? alocarValor(valorParcial, ordenadas) : {}),
    [modo, valorParcial, ordenadas],
  );

  const podeConfirmar =
    !busy &&
    selecionadas.length > 0 &&
    totalAReceber > 0 &&
    (modo === "total" || !parcialExcede);

  const confirmar = async () => {
    if (selecionadas.length === 0) { toast.error("Selecione ao menos uma OS."); return; }
    if (modo === "parcial") {
      if (valorParcial <= 0) { toast.error("Informe um valor recebido maior que zero."); return; }
      if (parcialExcede) { toast.error(`O valor informado é maior que o saldo somado (${formatCurrency(totalSelecionado)}).`); return; }
    }

    setBusy(true);
        // Um único id de grupo para todas as OS recebidas juntas: é ele que agrupa as linhas
        // em uma só no Contas a Receber e no Financeiro.
        const grupoId = selecionadas.length > 1 ? novoGrupoId() : null;
        let ok = 0;
        let totalLancado = 0;
        const falhas: string[] = [];
        try {
          for (const os of selecionadas) {
            const valor = modo === "total" ? round2(os.saldo) : round2(alocacao[os.id] || 0);
            if (valor > 0) {
              try {
                await registrarRecebimentoOS({
                  osId: os.id,
                  valor,
                  formaPagamento: forma,
                  equipamento: os.equipamento || undefined,
                  observacoes: obs.trim() || undefined,
                  grupoId,
                });
                ok++;
                totalLancado = round2(totalLancado + valor);
              } catch (e) {
                falhas.push(`${os.numero}: ${getErrorMessage(e)}`);
              }
            } else if (modo === "parcial") {
              // OS sem alocação nesta operação (o valor recebido absorveu as anteriores): ela
              // ainda faz parte do grupo — garante a conta a receber com o saldo e o grupo.
              try {
                const { error: contaErr } = await supabase
                  .from("contas_receber")
                  .upsert({
                    organization_id: organization?.id,
                    ordem_servico_id: os.id,
                    cliente_id: os.cliente_id,
                    descricao: `Saldo da OS ${os.numero}`,
                    equipamento: os.equipamento || null,
                    valor: round2(os.valor),
                    valor_recebido: round2(os.totalPago),
                    status: os.saldo > TOLERANCIA ? "aberto" : "quitado",
                    observacoes: obs.trim() || null,
                    recebimento_grupo_id: grupoId,
                  } as any, { onConflict: "ordem_servico_id" });
                if (contaErr) throw contaErr;
              } catch (e) {
                falhas.push(`${os.numero}: ${getErrorMessage(e)}`);
              }
            }
          }

      if (ok > 0) toast.success(`${ok} recebimento(s) registrado(s) no Financeiro — ${formatCurrency(totalLancado)}!`);
      if (falhas.length > 0) {
        toast.error(`Falha em ${falhas.length} OS: ${falhas.slice(0, 3).join(" | ")}${falhas.length > 3 ? "…" : ""}`);
      }
      if (ok > 0) {
        onOpenChange(false);
        onDone?.();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] min-h-[60vh] flex flex-col">
        <DialogHeader className="shrink-0">
          <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Receber OS</DialogTitle>
          <DialogDescription>
            Selecione uma ou mais OS <strong>do mesmo cliente</strong>. No total cada OS é quitada pelo próprio saldo; no parcial, o valor informado é aplicado às OS selecionadas em cascata (mais antigas primeiro).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-1 pr-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Tipo de recebimento</Label>
              <Select value={modo} onValueChange={(v) => setModo(v as Modo)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="total">Valor total (quita o saldo)</SelectItem>
                  <SelectItem value="parcial">Parcial (valor informado)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Forma de pagamento</Label>
              <Select value={forma} onValueChange={setForma}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {FORMAS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          {modo === "parcial" && selecionadas.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Saldo somado ({selecionadas.length} OS)</span>
                <span className="font-semibold text-amber-600">{formatCurrency(totalSelecionado)}</span>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Valor recebido (R$)</Label>
                <NumberInput value={parcialValor} onChange={(v) => setParcialValor(v)} />
                <p className="text-[11px] text-muted-foreground">Diminua o valor para deixar saldo em aberto.</p>
              </div>
              <div className="flex items-center justify-between text-sm border-t pt-2">
                <span className="text-muted-foreground">Sobra no grupo</span>
                <span className={`font-semibold ${parcialExcede ? "text-destructive" : "text-foreground"}`}>
                  {parcialExcede ? "Valor acima do saldo" : formatCurrency(restanteGrupo)}
                </span>
              </div>

              {!parcialExcede && valorParcial > 0 && (
                <div className="rounded-md border bg-background/60 p-2 space-y-1">
                  <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Como será aplicado</p>
                  {ordenadas.map((os) => {
                    const aplicado = round2(alocacao[os.id] || 0);
                    const fica = round2(os.saldo - aplicado);
                    return (
                      <div key={os.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono shrink-0">{os.numero}</span>
                        <span className="min-w-0 truncate text-muted-foreground">{os.cliente_nome}</span>
                        <span className="shrink-0 tabular-nums">{formatCurrency(aplicado)}</span>
                        <span className={`shrink-0 tabular-nums ${fica > TOLERANCIA ? "text-amber-600" : "text-success"}`}>
                          {fica > TOLERANCIA ? `resta ${formatCurrency(fica)}` : "quita"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs">OS com saldo em aberto</Label>
              <div className="relative w-48">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-8 h-8 text-xs" placeholder="Buscar OS/cliente..." value={busca} onChange={(e) => setBusca(e.target.value)} />
              </div>
            </div>

            {clienteSelecionado && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
                <span className="text-xs text-muted-foreground">
                  Agrupando apenas OS de <span className="font-semibold text-foreground">{selecionadas[0]?.cliente_nome}</span>. As OS de outros clientes ficam bloqueadas.
                </span>
                <Button variant="ghost" size="sm" className="h-7 text-xs shrink-0" onClick={() => setSelected(new Set())}>Limpar</Button>
              </div>
            )}

            {loading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
            ) : osList.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Nenhuma OS com saldo em aberto.</p>
            ) : visiveis.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma OS encontrada para a busca.</p>
            ) : (
              <div className="space-y-3">
                {grupos.map((grupo) => {
                  const bloqueado = !!clienteSelecionado && grupo.cliente_id !== clienteSelecionado;
                  return (
                    <div key={grupo.cliente_id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-0.5">
                        <span className={`text-[11px] font-semibold uppercase tracking-wide truncate ${bloqueado ? "text-muted-foreground/60" : "text-muted-foreground"}`}>
                          {grupo.nome}
                        </span>
                        <span className="text-[10px] text-muted-foreground shrink-0">
                          {grupo.os.length} OS{bloqueado ? " · outro cliente" : ""}
                        </span>
                      </div>
                      {grupo.os.map((os) => {
                        const marcada = selected.has(os.id);
                        const parcial = os.totalPago > TOLERANCIA;
                        return (
                          <label
                            key={os.id}
                            className={`flex items-start gap-3 rounded-lg border p-3 transition-colors ${
                              bloqueado
                                ? "border-border/60 opacity-50 cursor-not-allowed"
                                : marcada
                                  ? "border-primary/60 bg-primary/5 cursor-pointer"
                                  : "border-border hover:bg-muted/40 cursor-pointer"
                            }`}
                          >
                            <Checkbox checked={marcada} disabled={bloqueado} onCheckedChange={() => toggle(os)} className="mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-mono text-sm font-semibold">{os.numero}</span>
                                  {parcial && <Badge className="bg-amber-500 text-white text-[9px] h-4">Parcial</Badge>}
                                </div>
                                <span className="font-semibold text-sm text-amber-600 tabular-nums shrink-0">{formatCurrency(os.saldo)}</span>
                              </div>
                              <p className="text-xs text-muted-foreground truncate">{os.equipamento || "Equipamento"}</p>
                              <p className="text-[10px] text-muted-foreground">
                                Total {formatCurrency(os.valor)}
                                {os.totalPago > TOLERANCIA ? ` · já recebido ${formatCurrency(os.totalPago)}` : ""}
                                {os.data_entrada ? ` · ${formatDate(os.data_entrada)}` : ""}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Observações (opcional)</Label>
            <Textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={2} placeholder="Ex.: referência do comprovante, desconto à vista..." />
          </div>
        </div>

        <DialogFooter className="shrink-0 border-t bg-background">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 w-full p-4">
            <div className="text-xs text-muted-foreground">
              {selecionadas.length} OS selecionada(s) · a receber{" "}
              <span className="font-semibold text-foreground">{formatCurrency(totalAReceber)}</span>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button>
              <Button onClick={confirmar} disabled={!podeConfirmar} className="gradient-primary">
                {busy ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <CreditCard className="h-4 w-4 mr-2" />}
                Confirmar recebimento
              </Button>
            </div>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
