import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { KpiCard } from '@/components/premium/KpiCard';
import { Loader2, RefreshCw, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency, getErrorMessage, todayDateInput } from '@/lib/formatters';
import { planDisplayName } from '@/lib/plan-catalog';
import { AdminMobileCard, AdminMobileList } from './AdminMobileCards';

interface CostSettings {
  id: boolean;
  focus_base_fee: number;
  focus_included_cnpjs: number;
  focus_included_docs_per_cnpj: number;
  focus_extra_cnpj_fee: number;
  focus_extra_doc_fee: number;
  focus_payer_organization_id: string | null;
}

interface FocusBill {
  id: string;
  competencia: string;
  valor: number;
  observacao: string | null;
}

interface OrgFinanceRow {
  organization_id: string;
  name: string;
  plan: string;
  status: string;
  subscription_status: string;
  is_vip: boolean;
  cancel_at_period_end: boolean;
  monthly_fee: number;
  billing_cycle: string;
  fiscal_habilitado: boolean;
  docs_emitidos: number;
  docs_recebidos: number;
}

const competenciaMesAtual = () => todayDateInput().slice(0, 7);
const numero = (valor: string) => Number(String(valor).replace(',', '.')) || 0;

const FORM_INICIAL = {
  focus_base_fee: '119.90',
  focus_included_cnpjs: '3',
  focus_included_docs_per_cnpj: '100',
  focus_extra_cnpj_fee: '39.90',
  focus_extra_doc_fee: '0.11',
  focus_payer_organization_id: '__none__',
};

export default function FinanceiroTab() {
  const [competencia, setCompetencia] = useState(competenciaMesAtual());
  const [settings, setSettings] = useState<CostSettings | null>(null);
  const [form, setForm] = useState(FORM_INICIAL);
  const [bill, setBill] = useState<FocusBill | null>(null);
  const [billValor, setBillValor] = useState('');
  const [billObs, setBillObs] = useState('');
  const [orgs, setOrgs] = useState<OrgFinanceRow[]>([]);
  const [recebidoMes, setRecebidoMes] = useState(0);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvandoParams, setSalvandoParams] = useState(false);
  const [salvandoFatura, setSalvandoFatura] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [ano, mes] = competencia.split('-').map(Number);
      const inicio = new Date(ano, mes - 1, 1).toISOString();
      const fim = new Date(ano, mes, 1).toISOString();

      const [sRes, bRes, rpcRes, invRes] = await Promise.all([
        supabase.from('platform_cost_settings' as any).select('*').eq('id', true).maybeSingle(),
        supabase.from('platform_focus_bills' as any).select('*').eq('competencia', competencia).maybeSingle(),
        (supabase.rpc as any)('platform_finance_overview', { p_competencia: competencia }),
        supabase
          .from('tenant_invoices' as any)
          .select('valor, pago_em')
          .eq('status', 'pago')
          .not('pago_em', 'is', null)
          .gte('pago_em', inicio)
          .lt('pago_em', fim),
      ]);
      const firstError = sRes.error || bRes.error || rpcRes.error || invRes.error;
      if (firstError) throw firstError;

      const cfg = (sRes.data as CostSettings | null) ?? null;
      setSettings(cfg);
      if (cfg) {
        setForm({
          focus_base_fee: String(cfg.focus_base_fee ?? 119.9),
          focus_included_cnpjs: String(cfg.focus_included_cnpjs ?? 3),
          focus_included_docs_per_cnpj: String(cfg.focus_included_docs_per_cnpj ?? 100),
          focus_extra_cnpj_fee: String(cfg.focus_extra_cnpj_fee ?? 39.9),
          focus_extra_doc_fee: String(cfg.focus_extra_doc_fee ?? 0.11),
          focus_payer_organization_id: cfg.focus_payer_organization_id || '__none__',
        });
      }

      const fatura = (bRes.data as FocusBill | null) ?? null;
      setBill(fatura);
      setBillValor(fatura ? String(fatura.valor) : '');
      setBillObs(fatura?.observacao ?? '');
      setOrgs(((rpcRes.data as OrgFinanceRow[]) || []).map((o) => ({ ...o })));
      setRecebidoMes(
        ((invRes.data as { valor: number }[]) || []).reduce((soma, i) => soma + Number(i.valor || 0), 0),
      );
    } catch (err) {
      console.error('Erro ao carregar financeiro da plataforma:', err);
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [competencia]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const resumo = useMemo(() => {
    if (!settings) return null;
    const baseFee = Number(settings.focus_base_fee || 0);
    const inclusosPorCnpj = Number(settings.focus_included_docs_per_cnpj || 0);
    const extraDocFee = Number(settings.focus_extra_doc_fee || 0);
    const extraCnpjFee = Number(settings.focus_extra_cnpj_fee || 0);
    const cnpjsInclusos = Number(settings.focus_included_cnpjs || 0);

    const ativas = orgs.filter(
      (o) => o.status === 'active' && o.subscription_status === 'active' && !o.is_vip && !o.cancel_at_period_end,
    );
    const receitaPrevista = ativas.reduce((s, o) => s + Number(o.monthly_fee || 0), 0);

    const rows = orgs
      .map((o) => {
        const docs = Number(o.docs_emitidos || 0) + Number(o.docs_recebidos || 0);
        const excedente = Math.max(0, docs - inclusosPorCnpj);
        const custo = Number((excedente * extraDocFee).toFixed(2));
        const mensalidade = Number(o.monthly_fee || 0);
        return {
          ...o,
          docs,
          excedente,
          custo,
          mensalidade,
          margem: Number((mensalidade - custo).toFixed(2)),
          fiscalAtivo: !!o.fiscal_habilitado || docs > 0,
        };
      })
      .sort((a, b) => b.docs - a.docs || b.mensalidade - a.mensalidade);

    const cnpjsAtivos = rows.filter((r) => r.fiscalAtivo).length;
    const cnpjsExtras = Math.max(0, cnpjsAtivos - cnpjsInclusos);
    const custoDocs = rows.reduce((s, r) => s + r.custo, 0);
    const custoExtraCnpjs = Number((cnpjsExtras * extraCnpjFee).toFixed(2));
    const custoEstimado = Number((baseFee + custoExtraCnpjs + custoDocs).toFixed(2));
    const totalDocs = rows.reduce((s, r) => s + r.docs, 0);

    const faturaReal = bill ? Number(bill.valor || 0) : null;
    const custoReferencia = faturaReal ?? custoEstimado;
    const payerOrg = settings.focus_payer_organization_id
      ? rows.find((r) => r.organization_id === settings.focus_payer_organization_id)
      : null;
    const coberto = payerOrg ? custoReferencia : 0;
    const custoLiquido = Number((custoReferencia - coberto).toFixed(2));

    return {
      rows,
      ativasCount: ativas.length,
      totalDocs,
      cnpjsAtivos,
      cnpjsExtras,
      custoDocs,
      custoExtraCnpjs,
      custoEstimado,
      faturaReal,
      coberto,
      custoLiquido,
      payerNome: payerOrg?.name ?? null,
      receitaPrevista,
      resultadoEstimado: Number((receitaPrevista - custoLiquido).toFixed(2)),
      resultadoRecebido: Number((recebidoMes - custoLiquido).toFixed(2)),
    };
  }, [orgs, settings, bill, recebidoMes]);

  const salvarParametros = async () => {
    setSalvandoParams(true);
    try {
      const { error } = await supabase
        .from('platform_cost_settings' as any)
        .update({
          focus_base_fee: numero(form.focus_base_fee),
          focus_included_cnpjs: Math.max(0, Math.trunc(numero(form.focus_included_cnpjs))),
          focus_included_docs_per_cnpj: Math.max(0, Math.trunc(numero(form.focus_included_docs_per_cnpj))),
          focus_extra_cnpj_fee: numero(form.focus_extra_cnpj_fee),
          focus_extra_doc_fee: numero(form.focus_extra_doc_fee),
          focus_payer_organization_id:
            form.focus_payer_organization_id === '__none__' ? null : form.focus_payer_organization_id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', true);
      if (error) throw error;
      toast.success('Parâmetros do custo Focus salvos.');
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSalvandoParams(false);
    }
  };

  const salvarFatura = async () => {
    const valor = numero(billValor);
    if (!(valor > 0)) {
      toast.error('Informe o valor da fatura da Focus no mês.');
      return;
    }
    setSalvandoFatura(true);
    try {
      const { error } = await supabase.from('platform_focus_bills' as any).upsert(
        {
          competencia,
          valor,
          observacao: billObs.trim() || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'competencia' },
      );
      if (error) throw error;
      toast.success('Fatura da Focus lançada no mês.');
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSalvandoFatura(false);
    }
  };

  const removerFatura = async () => {
    if (!bill) return;
    setSalvandoFatura(true);
    try {
      const { error } = await supabase.from('platform_focus_bills' as any).delete().eq('id', bill.id);
      if (error) throw error;
      toast.success('Lançamento da fatura removido.');
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSalvandoFatura(false);
    }
  };

  if (loading && !resumo) {
    return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  }
  if (erro) {
    return (
      <Card>
        <CardContent className="py-10 text-center space-y-3">
          <p className="text-sm text-destructive">Não foi possível carregar o financeiro: {erro}</p>
          <Button variant="outline" onClick={fetchData}>Tentar novamente</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Financeiro da plataforma</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Mensalidades a receber, custo da Focus NFe por documentos fiscais e resultado fixo do mês.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <div>
            <Label htmlFor="financeiro-competencia" className="text-xs text-muted-foreground">Competência</Label>
            <Input
              id="financeiro-competencia"
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value || competenciaMesAtual())}
              className="w-44"
            />
          </div>
          <Button variant="outline" size="icon" onClick={fetchData} aria-label="Atualizar financeiro">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {resumo && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <KpiCard
            label="Receita prevista (mensal)"
            value={formatCurrency(resumo.receitaPrevista)}
            trend={`${resumo.ativasCount} empresa(s) ativa(s) faturável(is)`}
            color="green"
          />
          <KpiCard
            label="Recebido no mês"
            value={formatCurrency(recebidoMes)}
            trend={`Resultado c/ recebido: ${formatCurrency(resumo.resultadoRecebido)}`}
            color={resumo.resultadoRecebido >= 0 ? 'green' : 'red'}
          />
          <KpiCard
            label="Custo Focus estimado"
            value={formatCurrency(resumo.custoEstimado)}
            trend={`${resumo.cnpjsAtivos} CNPJ(s) fiscal(is) · ${resumo.totalDocs} documento(s)`}
            color="yellow"
          />
          <KpiCard
            label="Custo líquido da plataforma"
            value={formatCurrency(resumo.custoLiquido)}
            trend={resumo.payerNome ? `Fatura coberta por ${resumo.payerNome}` : 'Sem empresa parceira pagadora'}
            color="blue"
          />
          <KpiCard
            label="Resultado fixo estimado"
            value={formatCurrency(resumo.resultadoEstimado)}
            trend="Receita prevista − custo líquido Focus"
            color={resumo.resultadoEstimado >= 0 ? 'green' : 'red'}
          />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Fatura Focus do mês ({competencia})</CardTitle>
            <p className="text-xs text-muted-foreground">
              Lance aqui o valor real da fatura que a Focus cobra. Enquanto não houver lançamento, o painel usa a
              estimativa calculada pelos documentos.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="focus-bill-valor" className="text-xs text-muted-foreground">Valor da fatura (R$)</Label>
                <Input
                  id="focus-bill-valor"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={billValor}
                  onChange={(e) => setBillValor(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="focus-bill-obs" className="text-xs text-muted-foreground">Observação</Label>
                <Input
                  id="focus-bill-obs"
                  placeholder="Ex.: fatura com documentos extras"
                  value={billObs}
                  onChange={(e) => setBillObs(e.target.value)}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={salvarFatura} disabled={salvandoFatura}>
                {salvandoFatura ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Salvar fatura
              </Button>
              {bill && (
                <Button variant="outline" onClick={removerFatura} disabled={salvandoFatura}>
                  <Trash2 className="mr-2 h-4 w-4 text-destructive" /> Remover lançamento
                </Button>
              )}
            </div>
            {resumo && (
              <p className="text-xs text-muted-foreground">
                Estimativa por documentos: <strong>{formatCurrency(resumo.custoEstimado)}</strong>
                {resumo.faturaReal != null && (
                  <> · Fatura lançada: <strong>{formatCurrency(resumo.faturaReal)}</strong></>
                )}
                {resumo.payerNome && (
                  <> · Coberta por <strong>{resumo.payerNome}</strong> (empresa parceira)</>
                )}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Parâmetros do plano Focus</CardTitle>
            <p className="text-xs text-muted-foreground">
              Valores padrão do plano Start: R$119,90/mês, 3 CNPJs, 100 documentos por CNPJ, R$39,90 por CNPJ
              adicional e R$0,11 por documento adicional.
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <Label htmlFor="param-base" className="text-xs text-muted-foreground">Mensalidade base (R$)</Label>
                <Input id="param-base" inputMode="decimal" value={form.focus_base_fee}
                  onChange={(e) => setForm({ ...form, focus_base_fee: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="param-cnpjs" className="text-xs text-muted-foreground">CNPJs inclusos</Label>
                <Input id="param-cnpjs" inputMode="numeric" value={form.focus_included_cnpjs}
                  onChange={(e) => setForm({ ...form, focus_included_cnpjs: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="param-docs" className="text-xs text-muted-foreground">Documentos por CNPJ</Label>
                <Input id="param-docs" inputMode="numeric" value={form.focus_included_docs_per_cnpj}
                  onChange={(e) => setForm({ ...form, focus_included_docs_per_cnpj: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="param-extra-cnpj" className="text-xs text-muted-foreground">CNPJ adicional (R$)</Label>
                <Input id="param-extra-cnpj" inputMode="decimal" value={form.focus_extra_cnpj_fee}
                  onChange={(e) => setForm({ ...form, focus_extra_cnpj_fee: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="param-extra-doc" className="text-xs text-muted-foreground">Documento adicional (R$)</Label>
                <Input id="param-extra-doc" inputMode="decimal" value={form.focus_extra_doc_fee}
                  onChange={(e) => setForm({ ...form, focus_extra_doc_fee: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="param-payer" className="text-xs text-muted-foreground">Empresa que paga a fatura</Label>
                <Select
                  value={form.focus_payer_organization_id}
                  onValueChange={(v) => setForm({ ...form, focus_payer_organization_id: v })}
                >
                  <SelectTrigger id="param-payer"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">Nenhuma (custo da plataforma)</SelectItem>
                    {orgs.map((o) => (
                      <SelectItem key={o.organization_id} value={o.organization_id}>{o.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button onClick={salvarParametros} disabled={salvandoParams}>
              {salvandoParams ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Salvar parâmetros
            </Button>
          </CardContent>
        </Card>
      </div>

      {resumo && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Margem por empresa — {competencia}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Documentos = emitidos (autorizados/cancelados) + recebidos no mês. Cada CNPJ tem{' '}
              {settings?.focus_included_docs_per_cnpj ?? 100} documentos inclusos; o excedente custa{' '}
              {formatCurrency(Number(settings?.focus_extra_doc_fee ?? 0.11))} por documento. O custo de CNPJ
              adicional e a mensalidade base entram no total do mês, não por empresa.
            </p>
          </CardHeader>
          <CardContent>
            <AdminMobileList
              label="Margem por empresa em cartões"
              emptyMessage="Nenhuma empresa neste período."
              isEmpty={resumo.rows.length === 0}
            >
              {resumo.rows.map((r) => (
                <AdminMobileCard
                  key={r.organization_id}
                  title={r.name}
                  subtitle={`${r.status === 'active' ? 'Ativa' : r.status}${r.is_vip ? ' · VIP' : ''}${r.cancel_at_period_end ? ' · cancelando' : ''}`}
                  badge={r.fiscalAtivo ? <Badge variant="secondary">Fiscal</Badge> : undefined}
                  fields={[
                    { label: 'Plano', value: planDisplayName(r.plan) },
                    { label: 'Mensalidade', value: formatCurrency(r.mensalidade) },
                    { label: 'Emitidos', value: r.docs_emitidos },
                    { label: 'Recebidos', value: r.docs_recebidos },
                    { label: 'Excedente', value: r.excedente },
                    { label: 'Custo Focus', value: formatCurrency(r.custo) },
                    {
                      label: 'Margem',
                      value: (
                        <span className={r.margem < 0 ? 'font-medium text-destructive' : 'font-medium text-vc-green'}>
                          {formatCurrency(r.margem)}
                        </span>
                      ),
                    },
                  ]}
                />
              ))}
            </AdminMobileList>
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader className="data-table-header-row">
                  <TableRow>
                    <TableHead>Empresa</TableHead>
                    <TableHead>Plano</TableHead>
                    <TableHead>Mensalidade</TableHead>
                    <TableHead>Fiscal</TableHead>
                    <TableHead>Emitidos</TableHead>
                    <TableHead>Recebidos</TableHead>
                    <TableHead>Excedente</TableHead>
                    <TableHead>Custo Focus</TableHead>
                    <TableHead>Margem</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resumo.rows.map((r) => (
                    <TableRow key={r.organization_id}>
                      <TableCell className="font-medium">
                        <span className="max-w-[220px] truncate block">{r.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {r.status === 'active' ? 'Ativa' : r.status}
                          {r.is_vip ? ' · VIP' : ''}
                          {r.cancel_at_period_end ? ' · cancelando' : ''}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">{planDisplayName(r.plan)}</TableCell>
                      <TableCell className="text-sm">{formatCurrency(r.mensalidade)}</TableCell>
                      <TableCell>
                        {r.fiscalAtivo
                          ? <Badge variant="secondary">Fiscal</Badge>
                          : <span className="text-xs text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-sm tabular-nums">{r.docs_emitidos}</TableCell>
                      <TableCell className="text-sm tabular-nums">{r.docs_recebidos}</TableCell>
                      <TableCell className="text-sm tabular-nums">{r.excedente}</TableCell>
                      <TableCell className="text-sm tabular-nums">{formatCurrency(r.custo)}</TableCell>
                      <TableCell className={`text-sm font-medium tabular-nums ${r.margem < 0 ? 'text-destructive' : 'text-vc-green'}`}>
                        {formatCurrency(r.margem)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
