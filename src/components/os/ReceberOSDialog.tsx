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
 * Recebimento de OS em lote.
 *
 * Lista as OS com saldo em aberto (fonte: `fetchOsComValores`) e permite escolher uma ou
 * mais OS. No modo "total" cada OS selecionada é quitada pelo próprio saldo; no modo
 * "parcial" só cabe uma OS e o valor recebido é informado. Todo lançamento passa pelo RPC
 * `registrar_recebimento_os` (fonte única do valor da OS): cria a receita no Financeiro e
 * atualiza a conta a receber.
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
  const primeira = selecionadas[0];

  // No modo parcial só cabe uma OS: mantém apenas a primeira selecionada.
  useEffect(() => {
    if (modo === "parcial" && selected.size > 1) {
      setSelected(new Set([[...selected][0]]));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, selected]);

  // Pré-preenche o valor parcial com o saldo da OS escolhida.
  useEffect(() => {
    if (modo === "parcial" && primeira) setParcialValor(round2(primeira.saldo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, primeira?.id]);

  const toggle = (os: OsCobranca) => {
    setSelected((prev) => {
      const proximo = new Set(prev);
      if (proximo.has(os.id)) {
        proximo.delete(os.id);
        return proximo;
      }
      if (modo === "parcial") return new Set([os.id]);
      proximo.add(os.id);
      return proximo;
    });
  };

  const totalSelecionado = round2(selecionadas.reduce((s, o) => s + o.saldo, 0));
  const valorParcial = round2(Number(parcialValor) || 0);
  const totalAReceber = modo === "total" ? totalSelecionado : valorParcial;
  const saldoRestanteParcial = round2((primeira?.saldo || 0) - valorParcial);
  const parcialExcede = modo === "parcial" && valorParcial > round2(primeira?.saldo || 0) + TOLERANCIA;

  const podeConfirmar =
    !busy &&
    selecionadas.length > 0 &&
    totalAReceber > 0 &&
    (modo === "total" || (selecionadas.length === 1 && !parcialExcede));

  const confirmar = async () => {
    if (selecionadas.length === 0) { toast.error("Selecione ao menos uma OS."); return; }
    if (modo === "parcial") {
      if (selecionadas.length !== 1) { toast.error("O recebimento parcial aceita apenas uma OS."); return; }
      if (valorParcial <= 0) { toast.error("Informe um valor recebido maior que zero."); return; }
      if (parcialExcede) { toast.error(`O valor informado é maior que o saldo em aberto (${formatCurrency(primeira.saldo)}).`); return; }
    }

    setBusy(true);
    let ok = 0;
    const falhas: string[] = [];
    try {
      for (const os of selecionadas) {
        const valor = modo === "total" ? round2(os.saldo) : valorParcial;
        try {
          await registrarRecebimentoOS({
            osId: os.id,
            valor,
            formaPagamento: forma,
            equipamento: os.equipamento || undefined,
            observacoes: obs.trim() || undefined,
          });
          ok++;
        } catch (e) {
          falhas.push(`${os.numero}: ${getErrorMessage(e)}`);
        }
      }

      if (ok > 0) toast.success(`${ok} recebimento(s) registrado(s) no Financeiro!`);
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
            Selecione uma ou mais OS com saldo em aberto. O valor total quita cada OS pelo próprio saldo; o parcial recebe só uma parte de uma OS.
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
                  <SelectItem value="parcial">Parcial (uma OS)</SelectItem>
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

          {modo === "parcial" && primeira && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">OS {primeira.numero} — saldo em aberto</span>
                <span className="font-semibold text-amber-600">{formatCurrency(primeira.saldo)}</span>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Valor recebido (R$)</Label>
                <NumberInput value={parcialValor} onChange={(v) => setParcialValor(v)} />
              </div>
              <div className="flex items-center justify-between text-sm border-t pt-2">
                <span className="text-muted-foreground">Saldo restante</span>
                <span className={`font-semibold ${parcialExcede ? "text-destructive" : "text-foreground"}`}>
                  {parcialExcede ? "Valor acima do saldo" : formatCurrency(saldoRestanteParcial)}
                </span>
              </div>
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

            {loading ? (
              <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
            ) : osList.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">Nenhuma OS com saldo em aberto.</p>
            ) : visiveis.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">Nenhuma OS encontrada para a busca.</p>
            ) : (
              <div className="space-y-2">
                {visiveis.map((os) => {
                  const marcada = selected.has(os.id);
                  const parcial = os.totalPago > TOLERANCIA;
                  return (
                    <label
                      key={os.id}
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${marcada ? "border-primary/60 bg-primary/5" : "border-border hover:bg-muted/40"}`}
                    >
                      <Checkbox checked={marcada} onCheckedChange={() => toggle(os)} className="mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono text-sm font-semibold">{os.numero}</span>
                            {parcial && <Badge className="bg-amber-500 text-white text-[9px] h-4">Parcial</Badge>}
                          </div>
                          <span className="font-semibold text-sm text-amber-600 tabular-nums shrink-0">{formatCurrency(os.saldo)}</span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{os.cliente_nome}{os.equipamento ? ` · ${os.equipamento}` : ""}</p>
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
