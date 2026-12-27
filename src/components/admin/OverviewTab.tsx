import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { KpiCard } from '@/components/premium/KpiCard';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import { formatCurrency, formatDate, getErrorMessage, todayDateInput } from '@/lib/formatters';
import { planDisplayName } from '@/lib/plan-catalog';
import {
  AlertTriangle, ArrowUpRight, CheckCircle2, Loader2, Receipt, RefreshCw, TrendingUp, Users,
} from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { toast } from 'sonner';

interface OrgRow {
  id: string; name: string; status: string; subscription_status: string;
  plan: string; monthly_fee: number; is_vip: boolean; created_at: string;
  trial_ends_at: string | null; next_due_date: string | null; cortesia_ate: string | null;
  blocked_reason: string | null;
  cancel_at_period_end: boolean;
}
interface InvoiceRow {
  id: string; organization_id: string; competencia: string; valor: number;
  vencimento: string; status: string; pago_em: string | null;
}
interface CheckoutRow {
  id: string; organization_id: string; plan_slug: string; billing_cycle: string;
  status: string; created_at: string; expires_at: string; last_error: string | null;
  completed_at: string | null;
}
interface WebhookRow {
  id: string; event_type: string; status: string; error_message: string | null; created_at: string;
}
interface TicketRow {
  id: string; subject: string; status: string; organization_id: string; updated_at: string;
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const monthLabel = (k: string) => {
  const [y, m] = k.split('-');
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('pt-BR', { month: 'short' });
};

const tooltipStyle = {
  background: 'hsl(var(--card))',
  border: '1px solid hsl(var(--border))',
  borderRadius: 8,
  boxShadow: 'var(--shadow-md)',
};

export default function OverviewTab() {
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [checkouts, setCheckouts] = useState<CheckoutRow[]>([]);
  const [webhooks, setWebhooks] = useState<WebhookRow[]>([]);
  const [tickets, setTickets] = useState<TicketRow[]>([]);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [o, inv, ck, wh, tk] = await Promise.all([
        supabase.from('organizations' as any)
          .select('id,name,status,subscription_status,plan,monthly_fee,is_vip,created_at,trial_ends_at,next_due_date,cortesia_ate,blocked_reason,cancel_at_period_end')
          .order('created_at', { ascending: false }),
        supabase.from('tenant_invoices' as any)
          .select('id,organization_id,competencia,valor,vencimento,status,pago_em')
          .order('vencimento', { ascending: false }),
        supabase.from('checkout_sessions' as any)
          .select('id,organization_id,plan_slug,billing_cycle,status,created_at,expires_at,last_error,completed_at')
          .order('created_at', { ascending: false })
          .limit(300),
        supabase.from('payment_webhook_events' as any)
          .select('id,event_type,status,error_message,created_at')
          .order('created_at', { ascending: false })
          .limit(200),
        supabase.from('support_tickets')
          .select('id,subject,status,organization_id,updated_at')
          .in('status', ['open', 'in_progress'])
          .order('updated_at', { ascending: false })
          .limit(50),
      ]);
      const firstError = o.error || inv.error || ck.error || wh.error || tk.error;
      if (firstError) throw firstError;
      setOrgs((o.data as OrgRow[]) || []);
      setInvoices((inv.data as InvoiceRow[]) || []);
      setCheckouts((ck.data as CheckoutRow[]) || []);
      setWebhooks((wh.data as WebhookRow[]) || []);
      setTickets((tk.data as TicketRow[]) || []);
    } catch (err) {
      console.error('Erro ao carregar visão geral:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const metrics = useMemo(() => {
    const hoje = todayDateInput();
    const now = new Date();
    const mesAtual = monthKey(now);
    const orgById = new Map(orgs.map((o) => [o.id, o]));

    const ativos = orgs.filter((o) => o.status === 'active' || o.subscription_status === 'active');
    const bloqueados = orgs.filter((o) => o.status === 'blocked');
    const trials = orgs.filter((o) => o.status === 'trial' || o.subscription_status === 'trialing');
    const cortesias = orgs.filter((o) => !o.is_vip && o.cortesia_ate && o.cortesia_ate >= hoje);
    const vips = orgs.filter((o) => o.is_vip);

    const mrr = orgs
      .filter((o) => o.status === 'active' && o.subscription_status === 'active' && !o.is_vip && !o.cancel_at_period_end)
      .reduce((sum, o) => sum + Number(o.monthly_fee || 0), 0);

    const pagas = invoices.filter((i) => i.status === 'pago');
    const recebidoMes = pagas
      .filter((i) => i.pago_em && monthKey(new Date(i.pago_em)) === mesAtual)
      .reduce((sum, i) => sum + Number(i.valor || 0), 0);

    const pendentes = invoices.filter((i) => i.status === 'pendente');
    const vencidas = invoices.filter(
      (i) => i.status === 'vencido' || (i.status === 'pendente' && i.vencimento < hoje),
    );
    const aReceber = pendentes.reduce((sum, i) => sum + Number(i.valor || 0), 0);
    const emAtraso = vencidas.reduce((sum, i) => sum + Number(i.valor || 0), 0);

    const agoraMs = now.getTime();
    const checkoutsAguardando = checkouts.filter(
      (c) => ['created', 'awaiting_payment'].includes(c.status) && new Date(c.expires_at).getTime() > agoraMs,
    );
    const checkoutsPagos = checkouts.filter((c) => c.status === 'paid');
    const checkoutsComErro = checkouts.filter((c) => c.status === 'failed' || !!c.last_error);
    const webhooksFalhos = webhooks.filter((w) => w.status === 'failed');

    const trintaDiasAtras = now.getTime() - 30 * 24 * 60 * 60 * 1000;
    const novos30d = orgs.filter((o) => new Date(o.created_at).getTime() >= trintaDiasAtras).length;

    const meses: string[] = [];
    for (let k = 5; k >= 0; k--) {
      meses.push(monthKey(new Date(now.getFullYear(), now.getMonth() - k, 1)));
    }
    const receitaPorMes: Record<string, number> = Object.fromEntries(meses.map((m) => [m, 0]));
    pagas.forEach((inv) => {
      if (!inv.pago_em) return;
      const k = monthKey(new Date(inv.pago_em));
      if (k in receitaPorMes) receitaPorMes[k] += Number(inv.valor || 0);
    });
    const receitaSerie = meses.map((m) => ({ mes: monthLabel(m), valor: Number(receitaPorMes[m].toFixed(2)) }));

    const cadastrosPorMes: Record<string, number> = Object.fromEntries(meses.map((m) => [m, 0]));
    orgs.forEach((o) => {
      const k = monthKey(new Date(o.created_at));
      if (k in cadastrosPorMes) cadastrosPorMes[k] += 1;
    });
    const cadastrosSerie = meses.map((m) => ({ mes: monthLabel(m), novos: cadastrosPorMes[m] }));

    const porPlano = new Map<string, { nome: string; total: number; receita: number }>();
    orgs.forEach((o) => {
      const nome = planDisplayName(o.plan);
      const atual = porPlano.get(nome) ?? { nome, total: 0, receita: 0 };
      atual.total += 1;
      atual.receita += Number(o.monthly_fee || 0);
      porPlano.set(nome, atual);
    });
    const planos = [...porPlano.values()].sort((a, b) => b.total - a.total);

    const atencao: { id: string; titulo: string; detalhe: string; aba: string; acao: string }[] = [];
    vencidas.slice(0, 4).forEach((inv) => {
      atencao.push({
        id: `inv-${inv.id}`,
        titulo: `Fatura vencida · ${formatCurrency(Number(inv.valor || 0))}`,
        detalhe: `${orgById.get(inv.organization_id)?.name || 'Empresa não encontrada'} · venceu em ${formatDate(inv.vencimento)}`,
        aba: 'recebimentos',
        acao: 'Ver faturas',
      });
    });
    bloqueados.slice(0, 2).forEach((o) => {
      atencao.push({
        id: `block-${o.id}`,
        titulo: 'Empresa bloqueada',
        detalhe: `${o.name}${o.blocked_reason ? ` · ${o.blocked_reason}` : ''}`,
        aba: 'tenants',
        acao: 'Gerenciar cliente',
      });
    });
    checkoutsComErro.slice(0, 2).forEach((c) => {
      atencao.push({
        id: `ck-${c.id}`,
        titulo: 'Checkout com falha',
        detalhe: `${orgById.get(c.organization_id)?.name || 'Empresa'} · ${c.last_error || 'erro não informado'}`,
        aba: 'checkout',
        acao: 'Ver checkout',
      });
    });
    webhooksFalhos.slice(0, 2).forEach((w) => {
      atencao.push({
        id: `wh-${w.id}`,
        titulo: `Webhook falhou · ${w.event_type}`,
        detalhe: w.error_message || 'Sem detalhes do erro.',
        aba: 'checkout',
        acao: 'Ver eventos',
      });
    });
    tickets.slice(0, 3).forEach((t) => {
      atencao.push({
        id: `tk-${t.id}`,
        titulo: `Ticket ${t.status === 'open' ? 'aberto' : 'em andamento'}`,
        detalhe: `${t.subject} · ${orgById.get(t.organization_id)?.name || 'Empresa'}`,
        aba: 'support',
        acao: 'Abrir suporte',
      });
    });

    return {
      ativos, bloqueados, trials, cortesias, vips, mrr, recebidoMes, aReceber, emAtraso,
      vencidas, pagas, checkoutsAguardando, checkoutsPagos, webhooksFalhos, novos30d,
      receitaSerie, cadastrosSerie, planos, atencao, totalClientes: orgs.length,
    };
  }, [orgs, invoices, checkouts, webhooks, tickets]);

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar a visão geral. ${erro}`} aoTentarNovamente={fetchData} />;

  const totalPlanos = metrics.planos.reduce((s, p) => s + p.total, 0) || 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Visão geral da plataforma</h2>
          <p className="text-sm text-muted-foreground">Clientes, recebimentos, checkouts e suporte em um só lugar.</p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchData}>
          <RefreshCw className="mr-2 h-4 w-4" />Atualizar
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          label="MRR contratado"
          value={formatCurrency(metrics.mrr)}
          trend={`${metrics.ativos.length} contrato(s) ativo(s)`}
          color="green"
        />
        <KpiCard
          label="Recebido no mês"
          value={formatCurrency(metrics.recebidoMes)}
          trend={`${metrics.pagas.length} fatura(s) pagas no histórico`}
          color="green"
        />
        <KpiCard
          label="A receber / em atraso"
          value={formatCurrency(metrics.aReceber + metrics.emAtraso)}
          trend={metrics.emAtraso > 0 ? `${formatCurrency(metrics.emAtraso)} vencidos` : 'Nenhuma fatura vencida'}
          color={metrics.emAtraso > 0 ? 'red' : 'yellow'}
        />
        <KpiCard
          label="Clientes"
          value={metrics.totalClientes}
          trend={`${metrics.ativos.length} ativos · ${metrics.trials.length} em teste · ${metrics.bloqueados.length} bloqueados`}
          color="blue"
        />
        <KpiCard
          label="Checkouts aguardando"
          value={metrics.checkoutsAguardando.length}
          trend={`${metrics.checkoutsPagos.length} pagos · ${metrics.webhooksFalhos.length} webhook(s) com falha`}
          color={metrics.webhooksFalhos.length > 0 ? 'red' : 'purple'}
        />
        <KpiCard
          label="Tickets de suporte"
          value={tickets.length}
          trend={`+${metrics.novos30d} cliente(s) nos últimos 30 dias`}
          color="orange"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <TrendingUp className="h-4 w-4 text-primary" /> Receita recebida (últimos 6 meses)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250} debounce={1}>
              <LineChart data={metrics.receitaSerie}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="mes" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} dy={10} />
                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip
                  formatter={(value) => formatCurrency(Number(value))}
                  contentStyle={tooltipStyle}
                  cursor={{ stroke: 'hsl(var(--primary))', strokeWidth: 1, strokeDasharray: '4 4' }}
                />
                <Line
                  type="monotone"
                  dataKey="valor"
                  stroke="hsl(var(--primary))"
                  strokeWidth={3}
                  dot={{ r: 4, fill: 'hsl(var(--primary))', strokeWidth: 2, stroke: 'hsl(var(--background))' }}
                  activeDot={{ r: 6, strokeWidth: 0 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-primary" /> Novos clientes por mês
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={250} debounce={1}>
              <BarChart data={metrics.cadastrosSerie}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="mes" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} dy={10} />
                <YAxis allowDecimals={false} stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: 'hsl(var(--muted))', opacity: 0.4 }} contentStyle={tooltipStyle} />
                <Bar dataKey="novos" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} barSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between space-y-0">
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="h-4 w-4 text-amber-500" /> Precisa de atenção
            </CardTitle>
            <Badge variant="outline" className="text-xs">{metrics.atencao.length} pendência(s)</Badge>
          </CardHeader>
          <CardContent>
            {metrics.atencao.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-sm text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-4 w-4" /> Nenhuma pendência crítica no momento.
              </div>
            ) : (
              <ul className="divide-y divide-border">
                {metrics.atencao.slice(0, 8).map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.titulo}</p>
                      <p className="truncate text-xs text-muted-foreground">{item.detalhe}</p>
                    </div>
                    <Button asChild variant="ghost" size="sm" className="shrink-0">
                      <Link to={`/admin/dashboard?tab=${item.aba}`}>
                        {item.acao} <ArrowUpRight className="ml-1 h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Receipt className="h-4 w-4 text-primary" /> Carteira por plano
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.planos.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma empresa cadastrada.</p>
            )}
            {metrics.planos.map((plano) => (
              <div key={plano.nome} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{plano.nome}</span>
                  <span className="text-muted-foreground">
                    {plano.total} empresa(s) · {formatCurrency(plano.receita)}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-400"
                    style={{ width: `${Math.round((plano.total / totalPlanos) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
            <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4 text-xs">
              <Badge variant="outline">{metrics.cortesias.length} cortesia(s) ativas</Badge>
              <Badge variant="outline">{metrics.vips.length} VIP</Badge>
              <Badge variant="outline">{metrics.vencidas.length} fatura(s) vencida(s)</Badge>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
