import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { KpiCard } from '@/components/premium/KpiCard';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import {
  Activity, AlertTriangle, CloudCog, Copy, CreditCard, ExternalLink, FileText, Loader2, RefreshCw, Search, XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatCurrency, formatDate, getErrorMessage } from '@/lib/formatters';
import { planDisplayName } from '@/lib/plan-catalog';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { useConfirm } from '@/hooks/useConfirm';
import { AdminMobileCard, AdminMobileList } from './AdminMobileCards';

interface Invoice {
  id: string; organization_id: string; competencia: string; valor: number; vencimento: string;
  status: string; payment_url: string | null; asaas_charge_id: string | null; pago_em: string | null;
  checkout_session_id: string | null; billing_cycle: string | null; asaas_environment: string | null;
  payment_method: string | null; bank_slip_url: string | null; barcode: string | null;
  failure_reason: string | null; last_webhook_event: string | null; created_at: string;
}
interface Checkout {
  id: string; organization_id: string; plan_slug: string; billing_cycle: string;
  add_notas_fiscais: boolean; status: string; invoice_id: string | null;
  asaas_customer_id: string | null; asaas_charge_id: string | null;
  expires_at: string; completed_at: string | null; last_error: string | null;
  created_at: string; updated_at: string;
}
interface WebhookEvent {
  id: string; event_id: string; event_type: string; asaas_payment_id: string | null;
  payload_hash: string | null; status: string; error_message: string | null;
  processed_at: string | null; created_at: string;
}
interface Organization { id: string; name: string; plan: string | null; status: string; }

type Section = 'faturas' | 'checkout' | 'webhooks';

interface Props { initialTab?: Section; }

const CHECKOUT_STATUS_LABEL: Record<string, string> = {
  created: 'Criada', awaiting_payment: 'Aguardando pagamento', paid: 'Paga',
  expired: 'Expirada', cancelled: 'Cancelada', failed: 'Falhou',
};

function invoiceBadge(status: string) {
  if (status === 'pago') return <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">Pago</Badge>;
  if (status === 'vencido') return <Badge variant="destructive">Vencido</Badge>;
  if (status === 'cancelado') return <Badge variant="secondary">Cancelado</Badge>;
  return <Badge className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">Pendente</Badge>;
}

function checkoutBadge(status: string) {
  if (status === 'paid') return <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">Paga</Badge>;
  if (status === 'failed') return <Badge variant="destructive">Falhou</Badge>;
  if (status === 'awaiting_payment') {
    return <Badge className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">Aguardando pagamento</Badge>;
  }
  if (status === 'created') return <Badge variant="outline">Criada</Badge>;
  return <Badge variant="secondary">{CHECKOUT_STATUS_LABEL[status] || status}</Badge>;
}

function webhookBadge(status: string) {
  if (status === 'processed') return <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">Processado</Badge>;
  if (status === 'failed') return <Badge variant="destructive">Falhou</Badge>;
  return <Badge className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">Processando</Badge>;
}

const dateTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('pt-BR') : '—';

async function copyText(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copiado.`);
  } catch {
    toast.error('Não foi possível copiar.');
  }
}

export default function RecebimentosTab({ initialTab = 'faturas' }: Props) {
  const confirm = useConfirm();
  const [section, setSection] = useState<Section>(initialTab);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [checkouts, setCheckouts] = useState<Checkout[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookEvent[]>([]);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [cancelingId, setCancelingId] = useState<string | null>(null);

  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [invoiceStatus, setInvoiceStatus] = useState('all');
  const [checkoutSearch, setCheckoutSearch] = useState('');
  const [checkoutStatus, setCheckoutStatus] = useState('all');
  const [webhookSearch, setWebhookSearch] = useState('');
  const [webhookStatus, setWebhookStatus] = useState('all');

  const [invoiceDetail, setInvoiceDetail] = useState<Invoice | null>(null);
  const [checkoutDetail, setCheckoutDetail] = useState<Checkout | null>(null);
  const [webhookDetail, setWebhookDetail] = useState<WebhookEvent | null>(null);

  useEffect(() => { setSection(initialTab); }, [initialTab]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [invRes, orgRes, ckRes, whRes] = await Promise.all([
        supabase.from('tenant_invoices' as any).select('*').order('vencimento', { ascending: false }),
        supabase.from('organizations' as any).select('id,name,plan,status').order('name'),
        supabase.from('checkout_sessions' as any)
          .select('id,organization_id,plan_slug,billing_cycle,add_notas_fiscais,status,invoice_id,asaas_customer_id,asaas_charge_id,expires_at,completed_at,last_error,created_at,updated_at')
          .order('created_at', { ascending: false }).limit(300),
        supabase.from('payment_webhook_events' as any)
          .select('id,event_id,event_type,asaas_payment_id,payload_hash,status,error_message,processed_at,created_at')
          .order('created_at', { ascending: false }).limit(300),
      ]);
      const firstError = invRes.error || orgRes.error || ckRes.error || whRes.error;
      if (firstError) throw firstError;
      setInvoices((invRes.data as Invoice[]) || []);
      setOrganizations((orgRes.data as Organization[]) || []);
      setCheckouts((ckRes.data as Checkout[]) || []);
      setWebhooks((whRes.data as WebhookEvent[]) || []);
    } catch (err) {
      console.error('Erro ao carregar pagamentos:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const orgById = useMemo(() => new Map(organizations.map((org) => [org.id, org])), [organizations]);
  const invoiceById = useMemo(() => new Map(invoices.map((inv) => [inv.id, inv])), [invoices]);

  const totals = useMemo(() => invoices.reduce((acc, invoice) => {
    const valor = Number(invoice.valor || 0);
    if (invoice.status === 'pago') acc.paid += valor;
    if (invoice.status === 'pendente') acc.pending += valor;
    if (invoice.status === 'vencido') acc.overdue += valor;
    return acc;
  }, { paid: 0, pending: 0, overdue: 0 }), [invoices]);

  const checkoutStats = useMemo(() => {
    const agoraMs = Date.now();
    return checkouts.reduce((acc, c) => {
      if (['created', 'awaiting_payment'].includes(c.status) && new Date(c.expires_at).getTime() > agoraMs) acc.awaiting += 1;
      if (c.status === 'paid') acc.paid += 1;
      if (c.status === 'expired') acc.expired += 1;
      if (c.status === 'failed' || !!c.last_error) acc.failed += 1;
      return acc;
    }, { awaiting: 0, paid: 0, expired: 0, failed: 0 });
  }, [checkouts]);

  const webhookStats = useMemo(() => webhooks.reduce((acc, w) => {
    if (w.status === 'processed') acc.processed += 1;
    if (w.status === 'failed') acc.failed += 1;
    return acc;
  }, { processed: 0, failed: 0 }), [webhooks]);

  const filteredInvoices = useMemo(() => {
    const term = invoiceSearch.trim().toLowerCase();
    return invoices.filter((invoice) => {
      const org = orgById.get(invoice.organization_id);
      const matchesSearch = !term
        || org?.name.toLowerCase().includes(term)
        || invoice.competencia.toLowerCase().includes(term)
        || (invoice.asaas_charge_id || '').toLowerCase().includes(term);
      return matchesSearch && (invoiceStatus === 'all' || invoice.status === invoiceStatus);
    });
  }, [invoices, orgById, invoiceSearch, invoiceStatus]);

  const filteredCheckouts = useMemo(() => {
    const term = checkoutSearch.trim().toLowerCase();
    return checkouts.filter((c) => {
      const org = orgById.get(c.organization_id);
      const matchesSearch = !term
        || org?.name.toLowerCase().includes(term)
        || c.plan_slug.toLowerCase().includes(term)
        || (c.asaas_charge_id || '').toLowerCase().includes(term);
      return matchesSearch && (checkoutStatus === 'all' || c.status === checkoutStatus);
    });
  }, [checkouts, orgById, checkoutSearch, checkoutStatus]);

  const filteredWebhooks = useMemo(() => {
    const term = webhookSearch.trim().toLowerCase();
    return webhooks.filter((w) => {
      const matchesSearch = !term
        || w.event_type.toLowerCase().includes(term)
        || (w.asaas_payment_id || '').toLowerCase().includes(term)
        || (w.event_id || '').toLowerCase().includes(term);
      return matchesSearch && (webhookStatus === 'all' || w.status === webhookStatus);
    });
  }, [webhooks, webhookSearch, webhookStatus]);

  const handleGenerateInvoices = async () => {
    const ok = await confirm({
      title: 'Gerar faturas do mês',
      description:
        'A rotina gera faturas pendentes para empresas cobráveis sem fatura na competência atual. Faturas já existentes não são duplicadas.',
      confirmText: 'Gerar faturas',
    });
    if (!ok) return;
    setGenerating(true);
    try {
      const { data, error } = await supabase.functions.invoke('generate-monthly-invoices', { body: {} });
      if (error) throw new Error(await mensagemDoErroFuncao(error, 'Falha ao gerar as faturas do mês.'));
      if (data?.error) throw new Error(String(data.error));

      const result = (data || {}) as { created?: number; skipped?: number; failed?: number; errors?: string[] };
      const criadas = typeof result.created === 'number' ? result.created : null;
      if (criadas !== null) {
        const resumo = `${criadas} fatura(s) gerada(s) · ${Number(result.skipped || 0)} já existente(s)`;
        const failed = Number(result.failed || 0);
        if (failed > 0) {
          const motivo = result.errors?.[0] ? ` — ${result.errors[0]}` : '';
          toast.warning(`${resumo} · ${failed} sem cobrança no Asaas${motivo}`);
        } else {
          toast.success(resumo);
        }
      } else {
        toast.success(typeof data?.message === 'string' ? data.message : 'Rotina de faturas executada.');
      }
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setGenerating(false);
    }
  };

  const handleSyncAsaas = async () => {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke('asaas-admin', { body: { action: 'sync-invoices' } });
      if (error) throw new Error(await mensagemDoErroFuncao(error, 'Não foi possível sincronizar com o Asaas.'));
      const res = (data || {}) as { ok?: boolean; error?: string; checked?: number; updated?: number; unmatched?: number };
      if (res.ok === false) throw new Error(res.error || 'Falha ao sincronizar com o Asaas.');
      const resumo = `${Number(res.checked || 0)} cobrança(s) conferida(s) · ${Number(res.updated || 0)} fatura(s) atualizada(s)`;
      if (Number(res.unmatched || 0) > 0) {
        toast.info(`${resumo} · ${res.unmatched} cobrança(s) do Asaas sem fatura local`);
      } else {
        toast.success(resumo);
      }
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  const handleCancelInvoice = async (invoice: Invoice) => {
    const ok = await confirm({
      title: 'Cancelar cobrança no Asaas',
      description: `A cobrança de ${formatCurrency(Number(invoice.valor || 0))} (${invoice.competencia}) será removida no Asaas e a fatura local ficará como cancelada.`,
      confirmText: 'Cancelar cobrança',
      variant: 'destructive',
    });
    if (!ok) return;
    setCancelingId(invoice.id);
    try {
      const { data, error } = await supabase.functions.invoke('asaas-admin', {
        body: { action: 'cancel-invoice', invoice_id: invoice.id },
      });
      if (error) throw new Error(await mensagemDoErroFuncao(error, 'Não foi possível cancelar a cobrança no Asaas.'));
      const res = (data || {}) as { ok?: boolean; error?: string };
      if (res.ok === false) throw new Error(res.error || 'Não foi possível cancelar a cobrança no Asaas.');
      toast.success('Cobrança cancelada no Asaas.');
      setInvoiceDetail(null);
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setCancelingId(null);
    }
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar os pagamentos. ${erro}`} aoTentarNovamente={fetchData} />;

  const detailCheckoutInvoice = checkoutDetail?.invoice_id ? invoiceById.get(checkoutDetail.invoice_id) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Checkout e pagamentos</h2>
          <p className="text-sm text-muted-foreground">
            Faturas dos clientes, sessões de checkout e eventos recebidos do webhook Asaas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={fetchData}>
            <RefreshCw className="mr-2 h-4 w-4" />Atualizar
          </Button>
          <Button variant="outline" size="sm" onClick={handleSyncAsaas} disabled={syncing} title="Conferir status das cobranças direto na conta Asaas">
            {syncing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CloudCog className="mr-2 h-4 w-4" />}
            Sincronizar com o Asaas
          </Button>
          <Button size="sm" onClick={handleGenerateInvoices} disabled={generating}>
            {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileText className="mr-2 h-4 w-4" />}
            Gerar faturas do mês
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        A rotina mensal gera faturas no ciclo mensal. Contratações semestrais e anuais entram pelo checkout da assinatura.
      </p>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard label="Recebido" value={formatCurrency(totals.paid)} trend="Faturas pagas" color="green" />
        <KpiCard label="A receber" value={formatCurrency(totals.pending)} trend={`${invoices.filter((i) => i.status === 'pendente').length} fatura(s) pendentes`} color="yellow" />
        <KpiCard
          label="Em atraso"
          value={formatCurrency(totals.overdue)}
          trend={totals.overdue > 0 ? 'Faturas vencidas' : 'Nenhuma fatura vencida'}
          color={totals.overdue > 0 ? 'red' : 'green'}
        />
        <KpiCard
          label="Checkouts aguardando"
          value={checkoutStats.awaiting}
          trend={`${checkoutStats.paid} pagos · ${webhookStats.failed} webhook(s) com falha`}
          color={webhookStats.failed > 0 ? 'red' : 'purple'}
        />
      </div>

      <Tabs value={section} onValueChange={(v) => setSection(v as Section)}>
        <TabsList>
          <TabsTrigger value="faturas">Faturas ({invoices.length})</TabsTrigger>
          <TabsTrigger value="checkout">Checkout ({checkouts.length})</TabsTrigger>
          <TabsTrigger value="webhooks">Webhooks ({webhooks.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="faturas" className="pt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Faturas dos clientes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Buscar empresa, competência ou cobrança"
                    value={invoiceSearch}
                    onChange={(e) => setInvoiceSearch(e.target.value)}
                  />
                </div>
                <Select value={invoiceStatus} onValueChange={setInvoiceStatus}>
                  <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os status</SelectItem>
                    <SelectItem value="pendente">Pendentes</SelectItem>
                    <SelectItem value="vencido">Vencidas</SelectItem>
                    <SelectItem value="pago">Pagas</SelectItem>
                    <SelectItem value="cancelado">Canceladas</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <AdminMobileList
                label="Faturas em cartões"
                emptyMessage="Nenhuma fatura encontrada com esses filtros."
                isEmpty={filteredInvoices.length === 0}
              >
                {filteredInvoices.map((invoice) => {
                  const org = orgById.get(invoice.organization_id);
                  return (
                    <AdminMobileCard
                      key={invoice.id}
                      title={org?.name || 'Empresa não encontrada'}
                      subtitle={org?.plan || 'Sem plano'}
                      badge={invoiceBadge(invoice.status)}
                      fields={[
                        { label: 'Competência', value: invoice.competencia },
                        { label: 'Ciclo', value: invoice.billing_cycle || '—' },
                        { label: 'Vencimento', value: formatDate(invoice.vencimento) },
                        { label: 'Valor', value: formatCurrency(Number(invoice.valor || 0)) },
                        { label: 'Último evento', value: invoice.last_webhook_event || '—' },
                      ]}
                      actions={(
                        <>
                          <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-11" onClick={() => setInvoiceDetail(invoice)}>Detalhes</Button>
                          {invoice.payment_url && (
                            <Button asChild size="sm" variant="outline" className="min-h-11 sm:min-h-11">
                              <a href={invoice.payment_url} target="_blank" rel="noreferrer">
                                <ExternalLink className="mr-1 h-3.5 w-3.5" />Cobrança
                              </a>
                            </Button>
                          )}
                        </>
                      )}
                    />
                  );
                })}
              </AdminMobileList>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-3 pr-3">Empresa</th>
                      <th className="py-3 pr-3">Competência</th>
                      <th className="py-3 pr-3">Ciclo</th>
                      <th className="py-3 pr-3">Vencimento</th>
                      <th className="py-3 pr-3">Valor</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 pr-3">Último evento</th>
                      <th className="py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-muted-foreground">
                          Nenhuma fatura encontrada com esses filtros.
                        </td>
                      </tr>
                    ) : filteredInvoices.map((invoice) => {
                      const org = orgById.get(invoice.organization_id);
                      return (
                        <tr key={invoice.id} className="border-b last:border-0">
                          <td className="py-3 pr-3">
                            <div className="font-medium">{org?.name || 'Empresa não encontrada'}</div>
                            <div className="text-xs text-muted-foreground">{org?.plan || 'Sem plano'}</div>
                          </td>
                          <td className="py-3 pr-3">{invoice.competencia}</td>
                          <td className="py-3 pr-3 text-xs text-muted-foreground">{invoice.billing_cycle || '—'}</td>
                          <td className="py-3 pr-3">{formatDate(invoice.vencimento)}</td>
                          <td className="py-3 pr-3 font-medium tabular-nums">{formatCurrency(Number(invoice.valor || 0))}</td>
                          <td className="py-3 pr-3">{invoiceBadge(invoice.status)}</td>
                          <td className="py-3 pr-3 text-xs text-muted-foreground">{invoice.last_webhook_event || '—'}</td>
                          <td className="py-3 text-right">
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => setInvoiceDetail(invoice)}>Detalhes</Button>
                              {invoice.payment_url && (
                                <Button asChild size="sm" variant="outline">
                                  <a href={invoice.payment_url} target="_blank" rel="noreferrer">
                                    <ExternalLink className="mr-1 h-3.5 w-3.5" />Cobrança
                                  </a>
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="checkout" className="pt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Aguardando pagamento" value={checkoutStats.awaiting} trend="Sessões válidas" color="yellow" />
            <KpiCard label="Pagas" value={checkoutStats.paid} trend="Sessões concluídas" color="green" />
            <KpiCard label="Expiradas" value={checkoutStats.expired} trend="Sem pagamento no prazo" color="blue" />
            <KpiCard label="Com erro" value={checkoutStats.failed} trend="Falha ao gerar cobrança" color={checkoutStats.failed > 0 ? 'red' : 'green'} />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="h-4 w-4 text-primary" /> Sessões de checkout
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Buscar empresa, plano ou cobrança Asaas"
                    value={checkoutSearch}
                    onChange={(e) => setCheckoutSearch(e.target.value)}
                  />
                </div>
                <Select value={checkoutStatus} onValueChange={setCheckoutStatus}>
                  <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os status</SelectItem>
                    <SelectItem value="created">Criadas</SelectItem>
                    <SelectItem value="awaiting_payment">Aguardando pagamento</SelectItem>
                    <SelectItem value="paid">Pagas</SelectItem>
                    <SelectItem value="expired">Expiradas</SelectItem>
                    <SelectItem value="cancelled">Canceladas</SelectItem>
                    <SelectItem value="failed">Com falha</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <AdminMobileList
                label="Sessões de checkout em cartões"
                emptyMessage="Nenhuma sessão de checkout encontrada com esses filtros."
                isEmpty={filteredCheckouts.length === 0}
              >
                {filteredCheckouts.map((c) => {
                  const org = orgById.get(c.organization_id);
                  return (
                    <AdminMobileCard
                      key={c.id}
                      title={org?.name || 'Empresa não encontrada'}
                      subtitle={c.last_error || undefined}
                      badge={checkoutBadge(c.status)}
                      fields={[
                        { label: 'Plano', value: planDisplayName(c.plan_slug) },
                        { label: 'Ciclo', value: c.billing_cycle },
                        { label: 'Fiscal', value: c.add_notas_fiscais ? 'Sim' : 'Não' },
                        { label: 'Criada em', value: dateTime(c.created_at) },
                        { label: 'Expira em', value: dateTime(c.expires_at) },
                      ]}
                      actions={(
                        <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-11" onClick={() => setCheckoutDetail(c)}>Detalhes</Button>
                      )}
                    />
                  );
                })}
              </AdminMobileList>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[900px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-3 pr-3">Empresa</th>
                      <th className="py-3 pr-3">Plano</th>
                      <th className="py-3 pr-3">Ciclo</th>
                      <th className="py-3 pr-3">NFS-e</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 pr-3">Criada em</th>
                      <th className="py-3 pr-3">Expira em</th>
                      <th className="py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCheckouts.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-muted-foreground">
                          Nenhuma sessão de checkout encontrada com esses filtros.
                        </td>
                      </tr>
                    ) : filteredCheckouts.map((c) => {
                      const org = orgById.get(c.organization_id);
                      return (
                        <tr key={c.id} className="border-b align-top last:border-0">
                          <td className="py-3 pr-3">
                            <div className="font-medium">{org?.name || 'Empresa não encontrada'}</div>
                            {c.last_error && (
                              <div className="mt-0.5 flex items-center gap-1 text-xs text-destructive">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span className="max-w-[220px] truncate">{c.last_error}</span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 pr-3">{planDisplayName(c.plan_slug)}</td>
                          <td className="py-3 pr-3 text-xs text-muted-foreground">{c.billing_cycle}</td>
                          <td className="py-3 pr-3 text-xs">{c.add_notas_fiscais ? 'Sim' : 'Não'}</td>
                          <td className="py-3 pr-3">{checkoutBadge(c.status)}</td>
                          <td className="py-3 pr-3 text-xs">{dateTime(c.created_at)}</td>
                          <td className="py-3 pr-3 text-xs">{dateTime(c.expires_at)}</td>
                          <td className="py-3 text-right">
                            <Button size="sm" variant="ghost" onClick={() => setCheckoutDetail(c)}>Detalhes</Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="webhooks" className="pt-4 space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <KpiCard label="Eventos recebidos" value={webhooks.length} trend="Últimos 300 eventos" color="blue" />
            <KpiCard label="Processados" value={webhookStats.processed} trend="Aplicados com sucesso" color="green" />
            <KpiCard label="Falhas" value={webhookStats.failed} trend="Requerem conferência" color={webhookStats.failed > 0 ? 'red' : 'green'} />
            <KpiCard label="Em processamento" value={webhooks.length - webhookStats.processed - webhookStats.failed} trend="Aguardando conclusão" color="yellow" />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Activity className="h-4 w-4 text-primary" /> Eventos do webhook Asaas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    placeholder="Buscar evento, cobrança ou event_id"
                    value={webhookSearch}
                    onChange={(e) => setWebhookSearch(e.target.value)}
                  />
                </div>
                <Select value={webhookStatus} onValueChange={setWebhookStatus}>
                  <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os status</SelectItem>
                    <SelectItem value="processed">Processados</SelectItem>
                    <SelectItem value="failed">Falhas</SelectItem>
                    <SelectItem value="processing">Processando</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <AdminMobileList
                label="Eventos de pagamento em cartões"
                emptyMessage={webhooks.length === 0
                  ? 'Nenhum evento de pagamento recebido ainda. O webhook é registrado quando o Asaas confirma uma cobrança.'
                  : 'Nenhum evento encontrado com esses filtros.'}
                isEmpty={filteredWebhooks.length === 0}
              >
                {filteredWebhooks.map((w) => (
                  <AdminMobileCard
                    key={w.id}
                    title={w.event_type}
                    subtitle={dateTime(w.created_at)}
                    badge={webhookBadge(w.status)}
                    fields={[
                      { label: 'Cobrança Asaas', value: w.asaas_payment_id || '—' },
                      { label: 'Erro', value: w.error_message || '—' },
                    ]}
                    actions={(
                      <Button size="sm" variant="ghost" className="min-h-11 sm:min-h-11" onClick={() => setWebhookDetail(w)}>Detalhes</Button>
                    )}
                  />
                ))}
              </AdminMobileList>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-3 pr-3">Recebido em</th>
                      <th className="py-3 pr-3">Evento</th>
                      <th className="py-3 pr-3">Cobrança Asaas</th>
                      <th className="py-3 pr-3">Status</th>
                      <th className="py-3 pr-3">Erro</th>
                      <th className="py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredWebhooks.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-muted-foreground">
                          {webhooks.length === 0
                            ? 'Nenhum evento de pagamento recebido ainda. O webhook é registrado quando o Asaas confirma uma cobrança.'
                            : 'Nenhum evento encontrado com esses filtros.'}
                        </td>
                      </tr>
                    ) : filteredWebhooks.map((w) => (
                      <tr key={w.id} className="border-b last:border-0">
                        <td className="py-3 pr-3 text-xs">{dateTime(w.created_at)}</td>
                        <td className="py-3 pr-3 font-medium">{w.event_type}</td>
                        <td className="py-3 pr-3 text-xs text-muted-foreground">{w.asaas_payment_id || '—'}</td>
                        <td className="py-3 pr-3">{webhookBadge(w.status)}</td>
                        <td className="py-3 pr-3 text-xs text-destructive">
                          <span className="block max-w-[220px] truncate" title={w.error_message || undefined}>
                            {w.error_message || '—'}
                          </span>
                        </td>
                        <td className="py-3 text-right">
                          <Button size="sm" variant="ghost" onClick={() => setWebhookDetail(w)}>Detalhes</Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Eventos são enviados pelo Asaas para o webhook da plataforma. Falhas normalmente indicam cobrança não
                localizada, segredo divergente ou tentativa duplicada.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Detalhe da fatura */}
      <Dialog open={!!invoiceDetail} onOpenChange={(open) => { if (!open) setInvoiceDetail(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Fatura {invoiceDetail?.competencia}</DialogTitle>
            <DialogDescription>
              {invoiceDetail ? orgById.get(invoiceDetail.organization_id)?.name || 'Empresa não encontrada' : ''}
            </DialogDescription>
          </DialogHeader>
          {invoiceDetail && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {invoiceBadge(invoiceDetail.status)}
                <Badge variant="outline">{formatCurrency(Number(invoiceDetail.valor || 0))}</Badge>
                {invoiceDetail.billing_cycle && <Badge variant="outline">Ciclo {invoiceDetail.billing_cycle}</Badge>}
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Vencimento</p>
                  <p className="font-medium">{formatDate(invoiceDetail.vencimento)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Pago em</p>
                  <p className="font-medium">{dateTime(invoiceDetail.pago_em)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Ambiente Asaas</p>
                  <p className="font-medium">{invoiceDetail.asaas_environment || '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Forma de pagamento</p>
                  <p className="font-medium">{invoiceDetail.payment_method || '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cobrança Asaas</p>
                  <p className="break-all font-mono text-xs">{invoiceDetail.asaas_charge_id || '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Último evento do webhook</p>
                  <p className="font-medium">{invoiceDetail.last_webhook_event || '—'}</p>
                </div>
              </div>

              {invoiceDetail.failure_reason && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">Falha registrada</p>
                  <p className="text-muted-foreground">{invoiceDetail.failure_reason}</p>
                </div>
              )}

              {invoiceDetail.barcode && (
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Linha digitável / código de barras</p>
                  <div className="flex gap-2">
                    <code className="flex-1 break-all rounded bg-muted p-2 text-xs">{invoiceDetail.barcode}</code>
                    <Button size="icon" variant="outline" onClick={() => copyText(invoiceDetail.barcode!, 'Código')} aria-label="Copiar código">
                      <Copy className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {invoiceDetail.payment_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={invoiceDetail.payment_url} target="_blank" rel="noreferrer">
                      <ExternalLink className="mr-1.5 h-3.5 w-3.5" />Abrir cobrança
                    </a>
                  </Button>
                )}
                {invoiceDetail.bank_slip_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={invoiceDetail.bank_slip_url} target="_blank" rel="noreferrer">Abrir boleto</a>
                  </Button>
                )}
                {invoiceDetail.asaas_charge_id && !['pago', 'cancelado'].includes(invoiceDetail.status) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive"
                    onClick={() => handleCancelInvoice(invoiceDetail)}
                    disabled={cancelingId === invoiceDetail.id}
                    title="Remove a cobrança pendente na conta Asaas"
                  >
                    {cancelingId === invoiceDetail.id
                      ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      : <XCircle className="mr-1.5 h-3.5 w-3.5" />}
                    Cancelar no Asaas
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Criada em {dateTime(invoiceDetail.created_at)}
                {invoiceDetail.checkout_session_id ? ` · sessão de checkout ${invoiceDetail.checkout_session_id.slice(0, 8)}…` : ''}
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setInvoiceDetail(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detalhe do checkout */}
      <Dialog open={!!checkoutDetail} onOpenChange={(open) => { if (!open) setCheckoutDetail(null); }}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Sessão de checkout</DialogTitle>
            <DialogDescription>
              {checkoutDetail ? orgById.get(checkoutDetail.organization_id)?.name || 'Empresa não encontrada' : ''}
            </DialogDescription>
          </DialogHeader>
          {checkoutDetail && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {checkoutBadge(checkoutDetail.status)}
                <Badge variant="outline">{planDisplayName(checkoutDetail.plan_slug)}</Badge>
                <Badge variant="outline">Ciclo {checkoutDetail.billing_cycle}</Badge>
                {checkoutDetail.add_notas_fiscais && <Badge variant="outline">+ Notas fiscais</Badge>}
              </div>

              {checkoutDetail.last_error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">Último erro</p>
                  <p className="text-muted-foreground">{checkoutDetail.last_error}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Criada em</p>
                  <p className="font-medium">{dateTime(checkoutDetail.created_at)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Atualizada em</p>
                  <p className="font-medium">{dateTime(checkoutDetail.updated_at)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Expira em</p>
                  <p className="font-medium">{dateTime(checkoutDetail.expires_at)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Concluída em</p>
                  <p className="font-medium">{dateTime(checkoutDetail.completed_at)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cliente Asaas</p>
                  <p className="break-all font-mono text-xs">{checkoutDetail.asaas_customer_id || '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cobrança Asaas</p>
                  <p className="break-all font-mono text-xs">{checkoutDetail.asaas_charge_id || '—'}</p>
                </div>
              </div>

              {detailCheckoutInvoice ? (
                <div className="rounded-lg border p-3 text-sm">
                  <p className="font-medium">Fatura vinculada</p>
                  <p className="text-muted-foreground">
                    Competência {detailCheckoutInvoice.competencia} · {formatCurrency(Number(detailCheckoutInvoice.valor || 0))} ·
                    vencimento {formatDate(detailCheckoutInvoice.vencimento)}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    {invoiceBadge(detailCheckoutInvoice.status)}
                    <Button size="sm" variant="ghost" onClick={() => { const inv = detailCheckoutInvoice; setCheckoutDetail(null); setInvoiceDetail(inv); }}>
                      Ver fatura
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Nenhuma fatura vinculada a esta sessão{checkoutDetail.invoice_id ? ` (id ${checkoutDetail.invoice_id}).` : '.'}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setCheckoutDetail(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Detalhe do webhook */}
      <Dialog open={!!webhookDetail} onOpenChange={(open) => { if (!open) setWebhookDetail(null); }}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Evento {webhookDetail?.event_type}</DialogTitle>
            <DialogDescription>Registro bruto do webhook da plataforma.</DialogDescription>
          </DialogHeader>
          {webhookDetail && (
            <div className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {webhookBadge(webhookDetail.status)}
                <span className="text-xs text-muted-foreground">{dateTime(webhookDetail.created_at)}</span>
              </div>
              <dl className="grid grid-cols-1 gap-2">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <dt className="text-xs text-muted-foreground">Event ID</dt>
                  <dd className="break-all font-mono text-xs">{webhookDetail.event_id}</dd>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <dt className="text-xs text-muted-foreground">Cobrança Asaas</dt>
                  <dd className="break-all font-mono text-xs">{webhookDetail.asaas_payment_id || '—'}</dd>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <dt className="text-xs text-muted-foreground">Processado em</dt>
                  <dd className="font-medium">{dateTime(webhookDetail.processed_at)}</dd>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <dt className="text-xs text-muted-foreground">Hash do payload</dt>
                  <dd className="break-all font-mono text-xs">{webhookDetail.payload_hash || '—'}</dd>
                </div>
                {webhookDetail.error_message && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <dt className="text-xs text-muted-foreground">Mensagem de erro</dt>
                    <dd className="text-destructive">{webhookDetail.error_message}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setWebhookDetail(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
