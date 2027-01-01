import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Copy, Download, FileText, Loader2, RefreshCw, X, Trash2, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/** Exact server message for handled function errors, including the list of validation problems. */
export async function fiscalErrorMessage(error: any, data: any, fallback: string): Promise<string> {
  let body = data;
  if (error?.context instanceof Response) {
    try { body = await error.context.clone().json(); } catch { /* corpo sem JSON */ }
  }
  const problemas: string[] = Array.isArray(body?.problemas) ? body.problemas : [];
  if (problemas.length) return problemas.join("\n");
  return (typeof body?.error === "string" && body.error) || error?.message || fallback;
}

const STATUS: Record<string, { label: string; cls: string }> = {
  rascunho: { label: "Rascunho", cls: "bg-muted text-muted-foreground" },
  processando: { label: "Processando", cls: "bg-warning/15 text-warning border-warning/30" },
  autorizado: { label: "Autorizada", cls: "bg-success/15 text-success border-success/30" },
  registrada_manual: { label: "Emitida no Portal Nacional", cls: "bg-primary/10 text-primary border-primary/30" },
  rejeitado: { label: "Rejeitada", cls: "bg-destructive/15 text-destructive border-destructive/30" },
  denegado: { label: "Denegada", cls: "bg-destructive/15 text-destructive border-destructive/30" },
  cancelado: { label: "Cancelada", cls: "bg-muted text-muted-foreground line-through" },
};

export function NotaStatusBadge({ status }: { status?: string | null }) {
  const s = STATUS[String(status || "rascunho").toLowerCase()] || { label: status || "-", cls: "bg-muted text-muted-foreground" };
  return <Badge variant="outline" className={s.cls}>{s.label}</Badge>;
}

export function ResultadoEmissao({ nf, funcao, onAtualizado }: { nf: any; funcao: string; onAtualizado: (nf: any) => void }) {
  const [busy, setBusy] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);
  if (!nf) return null;
  const consultar = async () => {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke(funcao, { body: { action: "consultar", nf_id: nf.id } });
    setBusy(false);
    if (error || data?.error) return toast.error(await fiscalErrorMessage(error, data, "Não foi possível consultar a nota."));
    if (data?.nf) onAtualizado(data.nf);
  };
  const copiar = () => { navigator.clipboard.writeText(nf.chave_acesso); toast.success("Chave copiada"); };
  const cancelar = async () => {
    if (!nf.chave_acesso) return toast.error("Nota sem chave de acesso");
    const justificativa = prompt("Justificativa para cancelamento (mín. 15 caracteres):");
    if (!justificativa || justificativa.length < 15) return toast.error("Justificativa deve ter no mínimo 15 caracteres");
    if (!confirm("Tem certeza que deseja cancelar esta NF-e? Esta ação não pode ser desfeita.")) return;
    setCancelLoading(true);
    const { data, error } = await supabase.functions.invoke(funcao, { body: { action: "cancelar", nf_id: nf.id, justificativa } });
    setCancelLoading(false);
    if (error || data?.error) return toast.error(await fiscalErrorMessage(error, data, "Não foi possível cancelar a nota."));
    if (data?.nf) onAtualizado(data.nf);
    toast.success("NF-e cancelada com sucesso");
  };
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Resultado</CardTitle>
        <NotaStatusBadge status={nf.status} />
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div><p className="text-xs text-muted-foreground">Número</p><p className="font-medium">{nf.numero || "aguardando"}{nf.serie ? ` / série ${nf.serie}` : ""}</p></div>
        {nf.chave_acesso && (
          <div>
            <p className="text-xs text-muted-foreground">Chave de acesso</p>
            <div className="flex items-center gap-2">
              <p className="font-mono text-xs break-all flex-1">{nf.chave_acesso}</p>
              <Button size="icon" variant="ghost" aria-label="Copiar chave" onClick={copiar}><Copy className="h-4 w-4" /></Button>
            </div>
          </div>
        )}
        {nf.motivo_rejeicao && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-destructive whitespace-pre-line">{nf.motivo_rejeicao}</p>}
        <div className="flex flex-wrap gap-2">
          {nf.xml_url && <Button size="sm" variant="outline" asChild><a href={nf.xml_url} target="_blank" rel="noreferrer"><Download className="h-4 w-4 mr-1" />XML</a></Button>}
          {nf.pdf_url && <Button size="sm" variant="outline" asChild><a href={nf.pdf_url} target="_blank" rel="noreferrer"><FileText className="h-4 w-4 mr-1" />DANFE</a></Button>}
          {nf.status === "processando" && (
            <Button size="sm" variant="outline" onClick={consultar} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}Atualizar status
            </Button>
          )}
          {nf.status === "autorizado" && (
            <Button size="sm" variant="destructive" onClick={cancelar} disabled={cancelLoading}>
              {cancelLoading ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Trash2 className="h-4 w-4 mr-1" />}Cancelar NF-e
            </Button>
          )}
        </div>
        {nf.status === "autorizado" && (
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" /> Prazo para cancelamento: 24h após autorização. Após esse prazo, emita nota de devolução ou carta de correção.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export type ItemSelecao = { id: string; descricao: string; total: number; devolvido: number };

export function ItensSelecaoTable({ itens, qtd, onChange, disabled }: {
  itens: ItemSelecao[]; qtd: Record<string, number>; onChange: (q: Record<string, number>) => void; disabled?: boolean;
}) {
  const set = (id: string, v: number, saldo: number) => onChange({ ...qtd, [id]: Math.min(saldo, Math.max(0, v)) });
  const linhas = itens.map((i) => ({
    item: i,
    saldo: Math.max(0, Number(i.total) - Number(i.devolvido || 0)),
    marcado: (qtd[i.id] || 0) > 0,
  }));
  return (
    <>
      <ul className="space-y-3 md:hidden" aria-label="Itens em cartões" data-fiscal-itens-mobile="true">
        {linhas.map(({ item: i, saldo, marcado }) => (
          <li key={i.id} className="rounded-lg border bg-card p-3 shadow-soft">
            <div className="flex items-start gap-2">
              <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
                <Checkbox
                  checked={marcado}
                  disabled={disabled || saldo <= 0}
                  onCheckedChange={(c) => set(i.id, c ? saldo : 0, saldo)}
                  aria-label={`Selecionar ${i.descricao}`}
                />
              </label>
              <p className="min-w-0 flex-1 break-words pt-2.5 font-medium [overflow-wrap:anywhere]">{i.descricao}</p>
            </div>
            <dl className="mt-2 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
              <div className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Vendido</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{i.total}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Devolvido</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{i.devolvido || 0}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Saldo</dt>
                <dd className="mt-0.5 font-mono tabular-nums">{saldo}</dd>
              </div>
            </dl>
            <div className="mt-3">
              <label className="text-[11px] uppercase tracking-wide text-muted-foreground" htmlFor={`qtd-mobile-${i.id}`}>
                Quantidade
              </label>
              <Input
                id={`qtd-mobile-${i.id}`}
                type="number" min={0} max={saldo} step="any" inputMode="decimal"
                className="mt-1 h-11 text-right text-base"
                disabled={disabled || saldo <= 0}
                aria-label={`Quantidade de ${i.descricao}`}
                value={qtd[i.id] ?? ""}
                onChange={(e) => set(i.id, Number(e.target.value) || 0, saldo)}
              />
            </div>
          </li>
        ))}
        {!itens.length && <li className="rounded-md border p-4 text-center text-muted-foreground">Nenhum item.</li>}
      </ul>

      <div className="hidden overflow-x-auto rounded-md border md:block">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-xs text-muted-foreground">
            <tr><th className="p-2 w-8" /><th className="p-2 text-left">Descrição</th><th className="p-2 text-right">Vendido</th><th className="p-2 text-right">Devolvido</th><th className="p-2 text-right">Saldo</th><th className="p-2 text-right w-28">Quantidade</th></tr>
          </thead>
          <tbody>
            {linhas.map(({ item: i, saldo, marcado }) => (
              <tr key={i.id} className="border-t">
                <td className="p-2"><Checkbox checked={marcado} disabled={disabled || saldo <= 0} onCheckedChange={(c) => set(i.id, c ? saldo : 0, saldo)} aria-label={`Selecionar ${i.descricao}`} /></td>
                <td className="p-2">{i.descricao}</td>
                <td className="p-2 text-right font-mono">{i.total}</td>
                <td className="p-2 text-right font-mono">{i.devolvido || 0}</td>
                <td className="p-2 text-right font-mono">{saldo}</td>
                <td className="p-2"><Input type="number" min={0} max={saldo} step="any" className="h-8 text-right" disabled={disabled || saldo <= 0}
                  aria-label={`Quantidade de ${i.descricao}`}
                  value={qtd[i.id] ?? ""} onChange={(e) => set(i.id, Number(e.target.value) || 0, saldo)} /></td>
              </tr>
            ))}
            {!itens.length && <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">Nenhum item.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function FiscalHeader({ titulo, operacao }: { titulo: string; operacao: string }) {
  return (
    <div>
      <h1 className="text-2xl font-bold flex items-center gap-2"><FileText className="h-6 w-6 text-primary" />{titulo}</h1>
      <p className="text-sm text-muted-foreground">Fiscal › {operacao}</p>
    </div>
  );
}

export interface NfePreviewData {
  natureza_operacao: string;
  data_emissao: string;
  serie: number;
  cnpj_emitente: string;
  nome_emitente?: string;
  inscricao_estadual_emitente: string;
  logradouro_emitente: string;
  numero_emitente: string;
  bairro_emitente: string;
  municipio_emitente: string;
  uf_emitente: string;
  cep_emitente: string;
  regime_tributario_emitente: number;
  nome_destinatario: string;
  cpf_destinatario?: string;
  cnpj_destinatario?: string;
  indicador_inscricao_estadual_destinatario: number;
  inscricao_estadual_destinatario?: string;
  logradouro_destinatario: string;
  numero_destinatario: string;
  complemento_destinatario?: string;
  bairro_destinatario: string;
  municipio_destinatario: string;
  uf_destinatario: string;
  cep_destinatario: string;
  email_destinatario?: string;
  telefone_destinatario?: string;
  modalidade_frete: number;
  cnpj_transportador?: string;
  cpf_transportador?: string;
  nome_transportador?: string;
  inscricao_estadual_transportador?: string;
  endereco_transportador?: string;
  municipio_transportador?: string;
  uf_transportador?: string;
  valor_desconto?: number;
  formas_pagamento?: any[];
  numero_fatura?: string;
  valor_original_fatura?: number;
  valor_liquido_fatura?: number;
  duplicatas?: any[];
  informacoes_adicionais_contribuinte?: string;
  items: Array<{
    numero_item: number;
    codigo_produto: string;
    descricao: string;
    codigo_ncm: string;
    cest?: string;
    codigo_barras_comercial: string;
    codigo_barras_tributavel: string;
    cfop: string;
    unidade_comercial: string;
    unidade_tributavel: string;
    quantidade_comercial: number;
    quantidade_tributavel: number;
    valor_unitario_comercial: number;
    valor_unitario_tributavel: number;
    valor_bruto: number;
    valor_desconto?: number;
    icms_origem: number;
    icms_situacao_tributaria: string;
    pis_situacao_tributaria: string;
    cofins_situacao_tributaria: string;
  }>;
}

export function PreviewModal({ isOpen, onClose, data, loading }: { isOpen: boolean; onClose: () => void; data: NfePreviewData | null; loading: boolean }) {
  if (!isOpen) return null;

  const formatCurrency = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);
  const totalBruto = data?.items.reduce((soma, i) => soma + i.valor_bruto, 0) ?? 0;
  const totalDesconto = data?.items.reduce((soma, i) => soma + (i.valor_desconto || 0), 0) ?? 0;
  const totalLiquido = totalBruto - totalDesconto;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="w-full max-w-4xl max-h-[90vh] bg-background rounded-xl shadow-xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="text-lg font-semibold">Pré-visualização da NF-e</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar pré-visualização"><X className="h-5 w-5" /></Button>
        </div>
        <div className="flex-1 overflow-auto p-4 space-y-4">
          {loading ? (
            <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
          ) : data ? (
            <>
              <div className="grid gap-4 break-words [overflow-wrap:anywhere] sm:grid-cols-2">
                <div className="rounded-lg border bg-muted/30 p-4">
                  <h3 className="font-medium mb-2">Emitente</h3>
                  <p className="text-sm font-mono">{data.cnpj_emitente}</p>
                  <p className="text-sm">{data.nome_emitente || '—'}</p>
                  <p className="text-sm">IE: {data.inscricao_estadual_emitente}</p>
                  <p className="text-sm">{data.logradouro_emitente}, {data.numero_emitente} - {data.bairro_emitente}</p>
                  <p className="text-sm">{data.municipio_emitente}/{data.uf_emitente} - CEP: {data.cep_emitente}</p>
                </div>
                <div className="rounded-lg border bg-muted/30 p-4">
                  <h3 className="font-medium mb-2">Destinatário</h3>
                  <p className="text-sm font-medium">{data.nome_destinatario}</p>
                  <p className="text-sm">{data.cnpj_destinatario ? `CNPJ: ${data.cnpj_destinatario}` : `CPF: ${data.cpf_destinatario || '—'}`}</p>
                  {data.inscricao_estadual_destinatario && <p className="text-sm">IE: {data.inscricao_estadual_destinatario}</p>}
                  <p className="text-sm">{data.logradouro_destinatario}, {data.numero_destinatario} - {data.bairro_destinatario}</p>
                  <p className="text-sm">{data.municipio_destinatario}/{data.uf_destinatario} - CEP: {data.cep_destinatario}</p>
                  {data.email_destinatario && <p className="text-sm">{data.email_destinatario}</p>}
                </div>
              </div>

              <div className="space-y-3 md:hidden" data-nfe-preview-mobile="true">
                {data.items.map((item) => (
                  <article key={item.numero_item} className="rounded-lg border bg-card p-3 shadow-soft">
                    <p className="break-words font-medium [overflow-wrap:anywhere]">
                      <span className="font-mono text-muted-foreground">{item.numero_item} · </span>
                      {item.descricao}
                    </p>
                    <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">NCM</dt><dd className="mt-0.5 font-mono">{item.codigo_ncm}</dd></div>
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">CFOP</dt><dd className="mt-0.5 font-mono">{item.cfop}</dd></div>
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Qtd</dt><dd className="mt-0.5 tabular-nums">{item.quantidade_comercial}</dd></div>
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Vl. Unit.</dt><dd className="mt-0.5 tabular-nums">{formatCurrency(item.valor_unitario_comercial)}</dd></div>
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Vl. Bruto</dt><dd className="mt-0.5 tabular-nums">{formatCurrency(item.valor_bruto)}</dd></div>
                      <div className="min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Desc.</dt><dd className="mt-0.5 tabular-nums">{item.valor_desconto ? formatCurrency(item.valor_desconto) : '—'}</dd></div>
                      <div className="col-span-2 min-w-0"><dt className="text-[11px] uppercase tracking-wide text-muted-foreground">Vl. Líquido</dt><dd className="mt-0.5 font-semibold tabular-nums">{formatCurrency(item.valor_bruto - (item.valor_desconto || 0))}</dd></div>
                    </dl>
                  </article>
                ))}
                <div className="rounded-lg border-2 border-border bg-muted/50 p-3" aria-label="Totais da nota">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Totais</p>
                  <dl className="mt-2 grid grid-cols-3 gap-x-3 text-sm font-semibold">
                    <div className="min-w-0"><dt className="text-[11px] font-normal uppercase tracking-wide text-muted-foreground">Bruto</dt><dd className="mt-0.5 break-words tabular-nums">{formatCurrency(totalBruto)}</dd></div>
                    <div className="min-w-0"><dt className="text-[11px] font-normal uppercase tracking-wide text-muted-foreground">Desconto</dt><dd className="mt-0.5 break-words tabular-nums">{formatCurrency(totalDesconto)}</dd></div>
                    <div className="min-w-0"><dt className="text-[11px] font-normal uppercase tracking-wide text-muted-foreground">Líquido</dt><dd className="mt-0.5 break-words tabular-nums">{formatCurrency(totalLiquido)}</dd></div>
                  </dl>
                </div>
              </div>

              <div className="hidden rounded-lg border md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50">
                      <tr>
                        <th className="p-2 text-left">Item</th>
                        <th className="p-2 text-left">Descrição</th>
                        <th className="p-2 text-left">NCM</th>
                        <th className="p-2 text-left">CFOP</th>
                        <th className="p-2 text-right">Qtd</th>
                        <th className="p-2 text-right">Vl. Unit.</th>
                        <th className="p-2 text-right">Vl. Bruto</th>
                        <th className="p-2 text-right">Desc.</th>
                        <th className="p-2 text-right">Vl. Líquido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.items.map((item) => (
                        <tr key={item.numero_item} className="border-t">
                          <td className="p-2 font-mono">{item.numero_item}</td>
                          <td className="p-2">{item.descricao}</td>
                          <td className="p-2 font-mono">{item.codigo_ncm}</td>
                          <td className="p-2 font-mono">{item.cfop}</td>
                          <td className="p-2 text-right">{item.quantidade_comercial}</td>
                          <td className="p-2 text-right">{formatCurrency(item.valor_unitario_comercial)}</td>
                          <td className="p-2 text-right">{formatCurrency(item.valor_bruto)}</td>
                          <td className="p-2 text-right">{item.valor_desconto ? formatCurrency(item.valor_desconto) : '—'}</td>
                          <td className="p-2 text-right font-medium">{formatCurrency(item.valor_bruto - (item.valor_desconto || 0))}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold bg-muted/50">
                        <td colSpan={6} className="p-2 text-right">Totais</td>
                        <td className="p-2 text-right">{formatCurrency(totalBruto)}</td>
                        <td className="p-2 text-right">{formatCurrency(totalDesconto)}</td>
                        <td className="p-2 text-right">{formatCurrency(totalLiquido)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              {data.informacoes_adicionais_contribuinte && (
                <div className="rounded-lg border bg-muted/30 p-4">
                  <h3 className="font-medium mb-2">Informações Complementares</h3>
                  <p className="text-sm whitespace-pre-wrap">{data.informacoes_adicionais_contribuinte}</p>
                </div>
              )}
            </>
          ) : (
            <p className="text-center text-muted-foreground">Nenhum dado para pré-visualização.</p>
          )}
        </div>
        <div className="flex justify-end gap-2 p-4 border-t">
          <Button variant="outline" onClick={onClose}>Fechar</Button>
        </div>
      </div>
    </div>
  );
}
