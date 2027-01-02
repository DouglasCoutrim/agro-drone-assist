import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import { useVendasData } from "@/hooks/useVendasData";
import { SmartSelect } from "@/components/ui/smart-select";
import { NumberInput } from "@/components/ui/number-input";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Calculator, FileText, Loader2, Receipt, Search, ShoppingCart, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, todayDateInput } from "@/lib/formatters";
import { limitarPercentualDesconto, calcularValorDesconto, calcularTotalComDesconto, tetoDesconto } from "@/lib/desconto";
import { gerarDocumentoPadrao, loadImageAsDataUrl } from "@/lib/pdf-padrao";
import { cn } from "@/lib/utils";
import { SERVICO_NCM, MSG_NFE_COM_SERVICO } from "@/lib/venda-servico";
import { itensFrequentes, passoAtualPdv } from "@/lib/ux-dashboard-pdv";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { FieldError, WorkProgress } from "@/components/ui/ux-feedback";
import { buildWorkSteps } from "@/lib/ux-feedback";
import { concluirChaveIdempotencia, obterChaveIdempotencia } from "@/lib/idempotencia";

// Campo de valor em reais (mostra o prefixo R$)
function MoneyInput({ value, onChange, className }: { value: number; onChange: (v: number) => void; className?: string }) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">R$</span>
      <NumberInput value={value} step={0.01} min={0} onChange={onChange} className={cn("h-8 pl-6 pr-1.5 text-sm", className)} />
    </div>
  );
}

const FORMAS = [
  { value: "dinheiro", label: "Dinheiro" }, { value: "pix", label: "PIX" },
  { value: "debito", label: "Débito" }, { value: "credito", label: "Crédito" },
];

const SELECT_PRODUTO = "id,codigo,descricao,preco_venda,ncm,cfop,quantidade,desconto_maximo_percentual";

// Busca produtos no servidor por código ou descrição (máx. 20)
async function buscarProdutos(organizationId: string, termo: string) {
  // Remove caracteres que quebram o filtro .or()
  const safe = termo.replace(/[,()%*]/g, " ").trim();
  if (!safe) return [];
  const { data } = await supabase
    .from("itens_estoque")
    .select(SELECT_PRODUTO)
    .eq("organization_id", organizationId)
    .eq("finalidade", "revenda")
    .or(`codigo.ilike.%${safe}%,descricao.ilike.%${safe}%`)
    .order("descricao")
    .limit(20);
  const { data: svcs } = await supabase
    .from("servicos")
    .select("id,descricao,preco,valor_fixo,valor_hora,desconto_maximo_percentual")
    .eq("organization_id", organizationId)
    .ilike("descricao", `%${safe}%`)
    .order("descricao")
    .limit(10);
  const servicos = (svcs || []).map((s: any) => ({
    id: `svc:${s.id}`, codigo: "SERVIÇO", descricao: s.descricao,
    // Mesma regra do servidor: o preço efetivo do serviço é o maior entre os valores cadastrados.
    preco_venda: Math.max(Number(s.preco) || 0, Number(s.valor_fixo) || 0, Number(s.valor_hora) || 0),
    ncm: SERVICO_NCM, cfop: "", desconto_maximo_percentual: s.desconto_maximo_percentual, servico: true,
  }));
  return [...(data || []), ...servicos];
}

type ModoDesconto = "pct" | "valor";

interface ProdutoPdv {
  id: string; codigo: string | null; descricao: string; preco_venda: number;
  ncm: string | null; cfop: string | null; quantidade?: number;
  desconto_maximo_percentual: number | null; servico?: boolean;
}

interface Linha { key: string; produto_id: string; codigo: string; nome: string; ncm: string; cfop: string; qtd: number; preco: number; pct: number; descValor: number; modoDesc: ModoDesconto; max: number; servico?: boolean; }

export default function PDV() {
  const navigate = useNavigate();
  const { organization, loading: orgLoading } = useOrganization();
  const { createVenda, fetchData } = useVendasData();
  const [clientes, setClientes] = useState<any[]>([]);
  const [termoBusca, setTermoBusca] = useState("");
  const [resultados, setResultados] = useState<any[]>([]);
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [cliente, setCliente] = useState<any | null>(null);
  const [forma, setForma] = useState("pix");
  const [recebido, setRecebido] = useState(0);
  // Usado só no crédito: 1x = à vista no cartão; acima disso vira parcelamento na NF-e.
  const [parcelas, setParcelas] = useState(1);
  const [saving, setSaving] = useState(false);
  const [savingStep, setSavingStep] = useState(0);
  const [emitindoNota, setEmitindoNota] = useState(false);
  const [frequentes, setFrequentes] = useState<ProdutoPdv[]>([]);
  const [frequentesTitulo, setFrequentesTitulo] = useState("Itens frequentes");
  const buscaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!organization?.id) return;
    supabase.from("clientes").select("*").eq("organization_id", organization.id).order("nome").then(({ data }) => setClientes(data || []));
  }, [organization?.id]);

  // Grade de itens frequentes: mais vendidos nas vendas recentes; sem vendas,
  // mostra produtos do estoque para o balcão começar com um toque.
  useEffect(() => {
    if (!organization?.id) return;
    let ativo = true;
    (async () => {
      const { data: vendas } = await supabase
        .from("vendas")
        .select("venda_itens (produto_id, nome_produto, quantidade)")
        .eq("organization_id", organization.id)
        .order("criado_em", { ascending: false })
        .limit(50);
      const itens = (vendas || []).flatMap((v) => v.venda_itens || []);
      const top = itensFrequentes(itens, 8);
      if (top.length > 0) {
        const { data: produtos } = await supabase
          .from("itens_estoque").select(SELECT_PRODUTO)
          .eq("organization_id", organization.id)
          .in("id", top.map((t) => t.produtoId));
        if (!ativo) return;
        const porId = new Map((produtos || []).map((prod) => [prod.id, prod as ProdutoPdv]));
        setFrequentes(top.map((t) => porId.get(t.produtoId)).filter(Boolean));
        setFrequentesTitulo("Itens frequentes");
        return;
      }
      const { data: produtos } = await supabase
        .from("itens_estoque").select(SELECT_PRODUTO)
        .eq("organization_id", organization.id).eq("finalidade", "revenda")
        .order("descricao").limit(8);
      if (!ativo) return;
      setFrequentes((produtos || []) as ProdutoPdv[]);
      setFrequentesTitulo("Toque para adicionar");
    })();
    return () => { ativo = false; };
  }, [organization?.id]);

  // Busca de produtos no servidor, com debounce de 250 ms
  useEffect(() => {
    if (!organization?.id) return;
    const termo = termoBusca.trim();
    if (termo.length < 2) { setResultados([]); return; }
    const timeout = setTimeout(() => {
      buscarProdutos(organization.id, termo).then(setResultados);
    }, 250);
    return () => clearTimeout(timeout);
  }, [termoBusca, organization?.id]);

  const calc = (l: Linha) => {
      const bruto = l.qtd * l.preco;
      if (l.modoDesc === "valor") {
        const desc = Math.min(l.descValor, bruto);
        return { desc, total: bruto - desc };
      }
      // modo percentual
      return { desc: calcularValorDesconto(l.qtd, l.preco, l.pct), total: calcularTotalComDesconto(l.qtd, l.preco, l.pct) };
    };
  const subtotal = useMemo(() => linhas.reduce((s, l) => s + l.qtd * l.preco, 0), [linhas]);
  const descontos = useMemo(() => linhas.reduce((s, l) => s + calc(l).desc, 0), [linhas]);
  const total = Math.max(0, Math.round((subtotal - descontos) * 100) / 100);
  const troco = forma === "dinheiro" && recebido > total ? recebido - total : 0;

  const addProduto = async (id: string) => {
    let p: ProdutoPdv | undefined = resultados.find((x) => x.id === id) || frequentes.find((x) => x.id === id);
    if (!p && organization?.id && !id.startsWith("svc:")) {
      const { data } = await supabase.from("itens_estoque").select(SELECT_PRODUTO).eq("id", id).eq("organization_id", organization.id).maybeSingle();
      p = data as ProdutoPdv | undefined;
    }
    if (!p) return;
    setLinhas((prev) => {
      const ex = prev.find((l) => l.produto_id === id);
      if (ex) return prev.map((l) => (l === ex ? { ...l, qtd: l.qtd + 1 } : l));
      return [...prev, { key: crypto.randomUUID(), produto_id: id, codigo: p.codigo || "", nome: p.descricao, ncm: p.ncm || "", cfop: p.servico ? "" : (p.cfop || "5102"), servico: !!p.servico, qtd: 1, preco: Number(p.preco_venda) || 0, pct: 0, descValor: 0, modoDesc: "pct" as ModoDesconto, max: Number(p.desconto_maximo_percentual) || 0 }];
    });
    setTermoBusca("");
    setResultados([]);
    buscaRef.current?.focus();
  };

  // Enter: usa o código exato ou o único resultado encontrado
  const adicionarPorEnter = async () => {
    const termo = termoBusca.trim();
    if (termo.length < 2 || !organization?.id) return;
    const lista = resultados.length > 0 ? resultados : await buscarProdutos(organization.id, termo);
    const exato = lista.find((p) => (p.codigo || "").toLowerCase() === termo.toLowerCase());
    const alvo = exato || (lista.length === 1 ? lista[0] : null);
    if (alvo) { await addProduto(alvo.id); return; }
    if (lista.length === 0) toast.error("Produto não encontrado");
    else setResultados(lista);
  };

  const upd = (key: string, patch: Partial<Linha>) => setLinhas((prev) => prev.map((l) => {
      if (l.key !== key) return l;
      const n = { ...l, ...patch };
      if (patch.pct !== undefined) {
        const r = limitarPercentualDesconto(patch.pct, l.max);
        if (r.limitado) toast.warning(`Desconto máximo deste item: ${tetoDesconto(l.max)}%`);
        n.pct = r.percentual;
      }
      if (patch.descValor !== undefined) {
        const bruto = n.qtd * n.preco;
        n.descValor = Math.max(0, Math.min(patch.descValor, bruto));
      }
      return n;
    }));

  const limparVenda = () => {
    setLinhas([]); setCliente(null); setRecebido(0); setParcelas(1);
    setTermoBusca(""); setResultados([]);
    buscaRef.current?.focus();
  };

  const passo = passoAtualPdv({ quantidadeItens: linhas.length, formaPagamento: forma, recebido, total });

  const gerarRecibo = async (venda: any) => {
    const { data: e } = await supabase.from("empresa_config").select("nome_empresa, cnpj, telefone, endereco, logo_url").eq("organization_id", organization!.id).maybeSingle();
    const doc = gerarDocumentoPadrao({
      titulo: "Recibo de Venda",
      numero: venda.numero,
      linhasCabecalho: [`Emissão: ${new Date().toLocaleString("pt-BR")}`, "Documento sem valor fiscal"],
      empresa: { nome: e?.nome_empresa || organization?.name || "Empresa", cnpj: e?.cnpj, telefone: e?.telefone, endereco: e?.endereco, logoDataUrl: await loadImageAsDataUrl(e?.logo_url) },
      parte: { rotulo: "Cliente", nome: venda.cliente_nome, detalhes: [venda.cliente_cpf_cnpj ? `CPF/CNPJ: ${venda.cliente_cpf_cnpj}` : ""] },
      tabela: {
        titulo: "Itens",
        colunas: [{ titulo: "Descrição" }, { titulo: "Qtd", largura: 14, alinhar: "right" }, { titulo: "Unit.", largura: 26, alinhar: "right" }, { titulo: "Desc.", largura: 24, alinhar: "right" }, { titulo: "Total", largura: 28, alinhar: "right" }],
        linhas: linhas.map((l) => { const c = calc(l); return [l.nome, String(l.qtd), formatCurrency(l.preco), c.desc > 0 ? `${formatCurrency(c.desc)} (${l.pct}%)` : "—", formatCurrency(c.total)]; }),
      },
      totais: [
        { rotulo: "Subtotal", valor: subtotal },
        ...(descontos > 0 ? [{ rotulo: "Descontos", valor: descontos, negativo: true }] : []),
        { rotulo: "TOTAL PAGO", valor: total, destaque: true },
        ...(troco > 0 ? [{ rotulo: "Valor recebido", valor: recebido }, { rotulo: "Troco", valor: troco }] : []),
      ],
      observacao: `Forma de pagamento: ${FORMAS.find((f) => f.value === forma)?.label}${forma === "credito" && parcelas > 1 ? ` — ${parcelas}x de ${formatCurrency(total / parcelas)}` : ""}`,
      assinaturas: [e?.nome_empresa || organization?.name || "Empresa", venda.cliente_nome],
    });
    doc.save(`recibo-${venda.numero}.pdf`);
  };

  // Conclui a venda e, em seguida, emite a nota fiscal ou gera o recibo.
  const finalizar = async (emitirNotaFiscal: boolean) => {
    if (linhas.length === 0) return toast.error("Adicione pelo menos um produto");
    if (emitirNotaFiscal && linhas.some((l) => l.servico)) return toast.error("Nota fiscal não permitida", { description: MSG_NFE_COM_SERVICO, duration: 10000 });
    if (forma === "dinheiro" && recebido > 0 && recebido < total) return toast.error("Valor recebido menor que o total");
    setSaving(true);
    setEmitindoNota(emitirNotaFiscal);
    setSavingStep(0);
    try {
      const itens = linhas.map((l) => { const c = calc(l); return {
        produto_id: l.servico ? null : l.produto_id, servico_id: l.servico ? l.produto_id.replace("svc:", "") : null,
        nome_produto: l.nome, ncm: l.servico ? SERVICO_NCM : l.ncm, cfop: l.servico ? null : l.cfop, quantidade: l.qtd, preco_unitario: l.preco,
        desconto_percentual: l.pct, desconto_valor: c.desc, valor_total: c.total,
        icms_percentual: null, icms_valor: null, pis_cofins_valor: null, ipi_valor: null,
      }; });
      const venda = await createVenda({
        data_venda: todayDateInput(),
        cliente_id: cliente?.id || null, cliente_nome: cliente?.nome || "Consumidor",
        cliente_cpf_cnpj: cliente?.cpf_cnpj || null, cliente_email: cliente?.email || null,
        forma_pagamento: forma, status_pagamento: "pago",
        obs: emitirNotaFiscal ? "Venda PDV" : "Venda PDV (recibo, sem nota fiscal)",
        nf_numero: null, nf_chave: null, nf_emitida_em: null, nf_provider: null,
        nfe_dados: {
          emitir_nota: emitirNotaFiscal,
          origem: "pdv",
          // Crédito parcelado: a emissão da NF-e gera as duplicatas a partir destes campos.
          tipo_pagamento: forma === "credito" && parcelas > 1 ? "1" : "0",
          parcelas: forma === "credito" ? parcelas : 1,
          intervalo_dias: 30,
        },
      } as any, itens as any, { href: "/pdv" });

      setSavingStep(1);
      if (emitirNotaFiscal) {
        try {
          const conteudoNota = { venda_id: venda.id };
          const { error } = await supabase.functions.invoke("emitir-nfe-venda", {
            body: { action: "emitir", venda_id: venda.id, chave_idempotencia: obterChaveIdempotencia("emitir-nfe-venda", conteudoNota) },
          });
          if (error) throw error;
          concluirChaveIdempotencia("emitir-nfe-venda", conteudoNota);
          await fetchData();
          toast.success(`Venda ${venda.numero} registrada e NF-e enviada!`);
        } catch (err: any) {
          let msg = err?.message;
          try {
            const body = await err.context?.json?.();
            if (body?.problemas?.length) msg = body.problemas.join("\n");
            else if (body?.error) msg = body.error;
          } catch { /* ignora */ }
          toast.error("Venda salva, mas a NF-e não foi emitida", { description: msg, duration: 12000 });
        }
      } else {
        await gerarRecibo(venda);
        toast.success(`Venda ${venda.numero} registrada e recibo gerado`);
      }
      setLinhas([]); setCliente(null); setRecebido(0); setParcelas(1);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível finalizar a venda");
    } finally { setSaving(false); setSavingStep(0); }
  };

  // F2 finaliza a venda em qualquer lugar da tela
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== "F2") return;
      e.preventDefault();
      if (saving || linhas.length === 0) return;
      finalizar(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [saving, linhas, finalizar]);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-6xl mx-auto pb-44 lg:pb-24 bg-slate-100 min-h-screen">
      <div className="flex items-center justify-between gap-2">
        <div data-tour="pdv-topo" className="flex items-center gap-2"><Calculator className="h-6 w-6 text-primary" /><h1 className="text-2xl font-bold">PDV — Nova venda</h1></div>
        <Button variant="ghost" className="gap-2" onClick={() => navigate("/dashboard")} title="Voltar ao Dashboard">
          <ArrowLeft className="h-4 w-4" />
          Sair do PDV
        </Button>
      </div>
      <ol className="flex flex-wrap items-center gap-2 text-sm" aria-label="Passos da venda">
        {["1. Itens", "2. Pagamento", "3. Documento"].map((rotulo, i) => (
          <li key={rotulo} aria-current={passo === i + 1 ? "step" : undefined}
            className={cn("rounded-full border px-3 py-1 font-medium", passo === i + 1 ? "border-primary bg-primary text-primary-foreground" : passo > i + 1 ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-white text-muted-foreground")}>
            {passo > i + 1 ? `✓ ${rotulo}` : rotulo}
          </li>
        ))}
        <li className="ml-auto">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="ghost" className="gap-2" disabled={saving || (linhas.length === 0 && !cliente)}>
                <Trash2 className="h-4 w-4 text-destructive" />Limpar venda
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Limpar esta venda?</AlertDialogTitle>
                <AlertDialogDescription>Os itens, o cliente e o pagamento desta venda serão apagados. Nada foi salvo ainda.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Voltar</AlertDialogCancel>
                <AlertDialogAction onClick={limparVenda}>Limpar venda</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </li>
      </ol>
      <div className="grid gap-4 lg:grid-cols-3">
        <section data-tour="pdv-itens" className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-sm p-4 space-y-2">
          <h2 className="text-sm font-semibold">Itens da venda</h2>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={buscaRef}
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") { setTermoBusca(""); setResultados([]); return; }
                if (e.key === "Enter") { e.preventDefault(); adicionarPorEnter(); }
              }}
              placeholder="Buscar produto ou serviço por código ou nome..."
              autoComplete="off"
              className="h-11 pl-9 text-sm"
            />
          </div>
          {resultados.length > 0 && (
            <div className="max-h-72 overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
              {resultados.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduto(p.id)}
                  className="flex min-h-11 w-full items-center gap-2 border-b border-border/30 px-3 py-2 text-left last:border-b-0 hover:bg-muted/50"
                >
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{p.codigo || "—"}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{p.descricao}</span>
                  <span className="shrink-0 text-sm font-semibold text-primary">{formatCurrency(p.preco_venda)}</span>
                </button>
              ))}
            </div>
          )}
          {orgLoading && frequentes.length === 0 && termoBusca.trim().length < 2 && (
            <p className="pt-1 text-sm text-muted-foreground" role="status">Carregando itens…</p>
          )}
          {frequentes.length > 0 && termoBusca.trim().length < 2 && (
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{frequentesTitulo}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {frequentes.map((prod) => (
                  <button key={prod.id} type="button" onClick={() => addProduto(prod.id)}
                    className="min-h-11 rounded-xl border border-border bg-card p-3 text-left shadow-sm transition hover:border-primary/50 hover:shadow">
                    <span className="block truncate text-sm font-medium">{prod.descricao}</span>
                    <span className="mt-1 block text-sm font-semibold text-primary">{formatCurrency(prod.preco_venda)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {linhas.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-1 py-6 text-center">
              <ShoppingCart className="h-8 w-8 text-muted-foreground/50" />
              <p className="text-sm font-medium text-muted-foreground">Busque um produto para começar</p>
              <p className="text-xs text-muted-foreground">Pressione Enter após digitar o código ou nome</p>
            </div>
          )}
          {linhas.length > 0 && (
            <div className="hidden md:grid md:grid-cols-[minmax(0,1fr)_96px_124px_136px_112px_44px] md:items-center md:gap-3 data-table-grid-header px-3 pt-4 pb-2">
              <span>Produto</span>
              <span className="text-right">Qtd</span>
              <span className="text-right">Preço</span>
              <span className="text-right">Desconto</span>
              <span className="text-right">Total</span>
              <span />
            </div>
          )}
          <div className="divide-y divide-slate-200">
            {linhas.map((l) => { const c = calc(l); return (
              <div key={l.key} className="data-table-grid-row relative px-2 py-2 md:grid md:grid-cols-[minmax(0,1fr)_96px_124px_136px_112px_44px] md:items-center md:gap-3">
                <div className="min-w-0 pr-9 md:pr-0">
                  {l.codigo && <p className="truncate text-xs text-slate-500">{l.codigo}</p>}
                  <p className="truncate text-sm font-medium">{l.nome}</p>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2 md:contents">
                  <div className="space-y-1">
                    <span className="block text-xs uppercase tracking-wide text-slate-500 md:hidden">Qtd</span>
                    <NumberInput min={1} step={1} inputMode="numeric" value={l.qtd} onChange={(v) => upd(l.key, { qtd: Math.round(v) })} placeholder="Qtd" className="h-10 w-full text-right text-sm" />
                  </div>
                  <div className="space-y-1">
                                      <span className="block text-xs uppercase tracking-wide text-slate-500 md:hidden">Preço</span>
                                      {/* Preço editável: o operador pode alterar o valor unitário na venda */}
                                      <NumberInput min={0} step={0.01} value={l.preco} onChange={(v) => upd(l.key, { preco: v })} placeholder="Preço" title="Preço unitário" className="h-10 w-full text-right text-sm" />
                                    </div>
                  <div className="space-y-1">
                    <span className="block text-xs uppercase tracking-wide text-slate-500 md:hidden">Desconto</span>
                    <div className="flex gap-2">
                      <Select value={l.modoDesc} onValueChange={(v) => upd(l.key, { modoDesc: v as ModoDesconto })} >
                        <SelectTrigger className="h-11 flex-1"><SelectValue placeholder="Modo" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pct">%</SelectItem>
                          <SelectItem value="valor">R$</SelectItem>
                        </SelectContent>
                      </Select>
                      {l.modoDesc === "pct" ? (
                        <NumberInput min={0} max={tetoDesconto(l.max)} step={0.1} value={l.pct} onChange={(v) => upd(l.key, { pct: v })} placeholder="%" title={`Desconto máximo: ${tetoDesconto(l.max)}%`} className="h-10 w-full text-right text-sm" />
                      ) : (
                        <NumberInput min={0} step={0.01} value={l.descValor} onChange={(v) => upd(l.key, { descValor: v })} placeholder="R$" title="Desconto em valor" className="h-10 w-full text-right text-sm" />
                      )}
                    </div>
                  </div>
                  <div className="space-y-1 text-right">
                    <span className="block text-xs uppercase tracking-wide text-slate-500 md:hidden">Total</span>
                    <p className="truncate text-right text-sm font-semibold">{formatCurrency(c.total)}</p>
                    {c.desc > 0 && <p className="text-xs text-emerald-700">- {formatCurrency(c.desc)} {l.modoDesc === "pct" ? `(${l.pct}%)` : `(${formatCurrency(l.descValor)})`}</p>}
                  </div>
                </div>
                <Button type="button" size="icon" variant="ghost" className="absolute right-1 top-1 h-11 w-11 shrink-0 p-0 text-destructive hover:text-destructive md:static md:justify-self-center" title="Remover item" onClick={() => setLinhas((p) => p.filter((x) => x.key !== l.key))}><Trash2 className="h-4 w-4 text-destructive" /></Button>
              </div>
            ); })}
          </div>
        </section>
        <aside className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4 space-y-4 h-fit lg:sticky lg:top-4">
          <div><Label>Cliente (opcional)</Label>
            <SmartSelect placeholder="Consumidor" options={clientes.map((c) => ({ id: c.id, label: c.nome, sublabel: c.cpf_cnpj || "" }))} value={cliente?.id} onSelect={(o) => setCliente(clientes.find((c) => c.id === o.id) || null)} onClear={() => setCliente(null)} />
          </div>
          <div><Label>Pagamento</Label>
            <Select value={forma} onValueChange={setForma}><SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{FORMAS.map((f) => <SelectItem key={f.value} value={f.value}>{f.label}</SelectItem>)}</SelectContent></Select>
          </div>
          {forma === "credito" && (
            <div>
              <Label>Parcelas</Label>
              <Select value={String(parcelas)} onValueChange={(v) => setParcelas(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n === 1 ? "À vista (1x)" : `${n}x de ${formatCurrency(total / n)}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {parcelas > 1 && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {parcelas} parcelas de {formatCurrency(total / parcelas)} — primeira parcela em 30 dias.
                </p>
              )}
            </div>
          )}
          {forma === "dinheiro" && <div><Label>Valor recebido</Label><MoneyInput value={recebido} onChange={setRecebido} className="h-10 pl-7 pr-3" />
            <FieldError error={recebido > 0 && recebido < total ? `Faltam ${formatCurrency(total - recebido)} para fechar o total.` : undefined} />
          </div>}
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(subtotal)}</span></div>
            <div className="flex justify-between text-destructive"><span>Descontos</span><span>-{formatCurrency(descontos)}</span></div>
            <div className="mt-2 flex items-center justify-between border-t pt-2 text-xl font-bold text-primary" aria-live="polite"><span>Total</span><span className="tabular-nums">{formatCurrency(total)}</span></div>
            {troco > 0 && <div className="flex justify-between rounded-md bg-primary/10 px-2 py-1 font-semibold" aria-live="polite"><span>Troco</span><span className="tabular-nums">{formatCurrency(troco)}</span></div>}
          </div>
          <div className="space-y-2">
            <Label>Documento</Label>
            <p className="text-xs text-muted-foreground">
              Nota fiscal é o documento com valor fiscal e precisa de cliente cadastrado.
              Recibo é só um comprovante da venda, <strong>sem nota fiscal</strong> e sem valor fiscal.
            </p>
          </div>
          {saving ? (
            <WorkProgress
              title="Finalizando a venda"
              steps={buildWorkSteps(["Salvar a venda e os itens", emitindoNota ? "Enviar a NF-e" : "Gerar o recibo"], savingStep, "Não feche esta tela.")}
            />
          ) : null}
          <div className="grid grid-cols-1 gap-2">
            <Button
              variant="outline"
              className="w-full gap-2"
              size="lg"
              disabled={saving || linhas.length === 0 || !cliente}
              title={!cliente ? "Selecione um cliente cadastrado para emitir a nota fiscal" : undefined}
              onClick={() => finalizar(true)}
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
              Emitir Nota Fiscal
            </Button>
            <Button data-tour="pdv-finalizar" className="w-full gap-2 gradient-primary shadow-soft" size="lg" disabled={saving || linhas.length === 0} onClick={() => finalizar(false)}>
              <Receipt className="h-4 w-4" />
              Finalizar com recibo (sem nota fiscal)
            </Button>
          </div>
          {linhas.length === 0 && <p className="text-center text-xs text-muted-foreground">Adicione pelo menos um produto</p>}
          {linhas.length > 0 && !cliente && <p className="text-center text-xs text-muted-foreground">Selecione um cliente cadastrado para emitir a nota fiscal.</p>}
          <p className="text-center text-[11px] text-muted-foreground">Pressione <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">F2</kbd> para finalizar com recibo (sem nota fiscal).</p>
        </aside>
      </div>
      {/* Celular: a ação principal fica fixa ao alcance do polegar, sem rolar até o fim. */}
      <div className="fixed inset-x-0 bottom-[calc(var(--bottom-nav-height)+env(safe-area-inset-bottom))] z-[110] border-t border-border bg-white/95 px-4 py-3 shadow-[0_-14px_40px_-26px_rgba(3,20,15,0.4)] backdrop-blur-xl lg:hidden">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <div className="min-w-0" aria-live="polite">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total</p>
            <p className="truncate text-lg font-bold leading-tight text-primary tabular-nums">{formatCurrency(total)}</p>
          </div>
          <Button
            className="h-12 flex-1 gap-2 gradient-primary shadow-soft"
            disabled={saving || linhas.length === 0}
            onClick={() => finalizar(false)}
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Receipt className="h-4 w-4" />}
            Finalizar com recibo
          </Button>
        </div>
      </div>
    </div>
  );
}
