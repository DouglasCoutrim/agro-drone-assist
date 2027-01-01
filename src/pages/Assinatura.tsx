import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Check, Crown, Sparkles, User, Zap, Copy, Link2, Loader2, CreditCard, QrCode, type LucideIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useOrganization } from '@/hooks/useOrganization';
import { useUsageLimits } from '@/hooks/useUsageLimits';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { usageLabel, usagePercent } from '@/lib/ux20';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { PlanComparison } from '@/components/plans/PlanComparison';
import {
  BILLING_CYCLES,
  NOTAS_FISCAIS_INFO,
  NOTAS_FISCAIS_MODULE,
  computePlanPrice,
  cyclePeriodLabel,
  formatPlanPrice,
  osLimitLabel,
  peopleCountLabel,
  planDisplayName,
  type BillingCycle,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';
import { toast } from 'sonner';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { formatDate } from '@/lib/formatters';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

const PLAN_ICONS: Record<PublicPlanSlug, LucideIcon> = {
  mei: User,
  bronze: Zap,
  prata: Sparkles,
  ouro: Crown,
};

export default function Assinatura() {
  const { organization, loading: orgLoading } = useOrganization();
  const usage = useUsageLimits();
  const { plans } = usePublicPlans();
  const [cycle, setCycle] = useState<BillingCycle>('mensal');
  const [metodo, setMetodo] = useState<'cartao' | 'pix_boleto'>('cartao');
  const [checkout, setCheckout] = useState<any>(null);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [link, setLink] = useState<any>(null);
  const [gerandoLink, setGerandoLink] = useState<string | null>(null);
  const [cancelDialog, setCancelDialog] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [reativando, setReativando] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const handleSubscribe = async (slug: string) => {
    setLoadingPlan(slug);
    setCheckout(null);
    try {
      const { data, error } = await supabase.functions.invoke('create-subscription-checkout', {
        body: { plan_slug: slug, cycle, billing_type: metodo },
      });
      if (error) throw error;
      setCheckout(data);
      setPolling(true);
      toast.success('Cobrança gerada! Pague para ativar.');
    } catch (e: any) {
      toast.error(await mensagemDoErroFuncao(e, 'Falha ao gerar cobrança'));
    } finally {
      setLoadingPlan(null);
    }
  };

  const gerarLink = async (slug: string) => {
    setGerandoLink(slug);
    setLink(null);
    try {
      const { data, error } = await supabase.functions.invoke('public-checkout', {
        body: { action: 'create', plan_slug: slug, cycle },
      });
      if (error) throw new Error(await mensagemDoErroFuncao(error, 'Falha ao gerar o link de pagamento'));
      if (data?.error) throw new Error(data.error);
      setLink(data);
      toast.success('Link de pagamento gerado.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Falha ao gerar o link de pagamento');
    } finally {
      setGerandoLink(null);
    }
  };

  const handleCancel = async () => {
    setCancelando(true);
    try {
      const { data, error } = await supabase.functions.invoke('cancel-subscription', {
        body: { action: 'cancel' },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      toast.success((data as any)?.message ?? 'Cancelamento registrado.');
      setCancelDialog(false);
      setTimeout(() => window.location.reload(), 900);
    } catch (e: any) {
      toast.error(await mensagemDoErroFuncao(e, 'Falha ao cancelar a assinatura'));
    } finally {
      setCancelando(false);
    }
  };

  const handleReactivate = async () => {
    setReativando(true);
    try {
      const { data, error } = await supabase.functions.invoke('cancel-subscription', {
        body: { action: 'reactivate' },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      toast.success('Assinatura reativada.');
      setTimeout(() => window.location.reload(), 900);
    } catch (e: any) {
      toast.error(await mensagemDoErroFuncao(e, 'Falha ao reativar a assinatura'));
    } finally {
      setReativando(false);
    }
  };

  // Polling do status da invoice
  useEffect(() => {
    if (!polling || !checkout?.invoice_id) return;
    const interval = setInterval(async () => {
      const { data } = await supabase.from('tenant_invoices' as any).select('status').eq('id', checkout.invoice_id).maybeSingle();
      if ((data as any)?.status === 'pago') {
        setPolling(false);
        toast.success('Pagamento confirmado! Plano ativado.');
        // Recarrega para refletir status/plano/limites já ativados pelo webhook e liberar o acesso.
        setTimeout(() => window.location.reload(), 1500);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [polling, checkout]);

  const agendadoCancelamento = !!organization?.cancel_at_period_end;

  const situacao = (() => {
    if (!organization) return null;
    const emTeste =
      organization.status === 'trial' ||
      organization.subscription_status === 'trial' ||
      organization.subscription_status === 'trialing';
    if (organization.status === 'blocked' || organization.status === 'canceled') {
      return {
        classe: 'border-destructive/40 bg-destructive/5 text-destructive',
        texto: organization.blocked_reason || 'Acesso suspenso. Regularize a assinatura para voltar a usar o sistema.',
      };
    }
    if (agendadoCancelamento) {
      return {
        classe: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
        texto: organization.next_due_date
          ? `Assinatura cancelada. Você mantém o acesso até ${formatDate(organization.next_due_date)}; não haverá nova cobrança.`
          : 'Assinatura cancelada; não haverá nova cobrança.',
      };
    }
    if (emTeste) {
      return {
        classe: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
        texto: organization.trial_ends_at
          ? `Teste grátis em andamento até ${formatDate(organization.trial_ends_at)}. Escolha um plano para continuar usando depois do teste.`
          : 'Teste grátis em andamento. Escolha um plano para continuar usando depois do teste.',
      };
    }
    return {
      classe: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
      texto: organization.next_due_date
        ? `Assinatura ativa. Próxima renovação em ${formatDate(organization.next_due_date)}.`
        : 'Assinatura ativa.',
    };
  })();

  // Assinatura paga de verdade (empresa ativa, fora de teste e sem cancelamento agendado):
  // aí sim o plano atual não é "assinável".
  const assinaturaAtiva =
    !!organization &&
    organization.status === 'active' &&
    !organization.cancel_at_period_end &&
    organization.subscription_status !== 'trial' &&
    organization.subscription_status !== 'trialing' &&
    organization.subscription_status !== 'canceled';

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader
          dataTour="assinatura-page"
          title="Assinatura"
          subtitle={
            <>Plano atual: <Badge variant="outline" className="ml-1 uppercase">{planDisplayName(organization?.plan)}</Badge></>
          }
        />

        {orgLoading && !organization ? (
          <div className="rounded-2xl border bg-card p-4" role="status" aria-label="Carregando assinatura">
            <Skeleton className="h-5 w-48" /><Skeleton className="mt-3 h-14 w-full" />
          </div>
        ) : (
        <div className="rounded-2xl border bg-card p-4" aria-label="Seu plano e uso">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold">Seu plano: {planDisplayName(organization?.plan)}</p>
            <Badge variant="outline">{organization?.fiscal_module_active ? 'Módulo fiscal ativo' : 'Sem módulo fiscal'}</Badge>
          </div>
          {usage.loading ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-2" role="status" aria-label="Carregando uso do plano">
              <Skeleton className="h-14 w-full" /><Skeleton className="h-14 w-full" />
            </div>
          ) : (
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              {[
                { label: 'Ordens de serviço neste mês', used: usage.osUsed, limit: usage.osLimit },
                { label: 'Pessoas na equipe', used: usage.usersUsed, limit: usage.usersLimit },
              ].map((item) => {
                const pct = usagePercent(item.used, item.limit);
                return (
                  <div key={item.label}>
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-muted-foreground">{item.label}</span>
                      <strong>{usageLabel(item.used, item.limit)}</strong>
                    </div>
                    {pct !== null && <Progress value={pct} className="mt-2" aria-label={`${item.label}: ${pct}% do limite`} />}
                    {pct !== null && pct >= 80 && <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Perto do limite. Considere o próximo plano para não travar a operação.</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {situacao && (
          <div
            className={`rounded-lg border px-4 py-3 text-sm ${situacao.classe}`}
            data-testid="assinatura-situacao"
          >
            {situacao.texto}
          </div>
        )}

        <div className="flex flex-col items-center gap-3">
          <Tabs value={cycle} onValueChange={(v) => setCycle(v as BillingCycle)}>
            <TabsList>
              {BILLING_CYCLES.map(c => (
                <TabsTrigger key={c.value} value={c.value} className="gap-2">
                  {c.label}
                  {c.badge && <Badge variant="secondary" className="text-xs">{c.badge}</Badge>}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setComparisonOpen(true)}>
            Ver todos os recursos
          </Button>
        </div>

        <div className="rounded-xl border bg-card p-4">
          <p className="text-sm font-semibold">Forma de pagamento da assinatura recorrente</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Sua assinatura é renovada automaticamente a cada ciclo pelo Asaas. Escolha como quer pagar:
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMetodo('cartao')}
              data-testid="pagamento-cartao"
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                metodo === 'cartao' ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'hover:bg-muted/50'
              }`}
            >
              <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="block text-sm font-medium">Cartão de crédito</span>
                <span className="block text-xs text-muted-foreground">
                  Cobrança automática todo ciclo no cartão informado na página do Asaas.
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => setMetodo('pix_boleto')}
              data-testid="pagamento-pix-boleto"
              className={`flex items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                metodo === 'pix_boleto' ? 'border-primary bg-primary/5 ring-1 ring-primary/30' : 'hover:bg-muted/50'
              }`}
            >
              <QrCode className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
              <span>
                <span className="block text-sm font-medium">PIX ou boleto</span>
                <span className="block text-xs text-muted-foreground">
                  Uma cobrança é gerada a cada ciclo para você pagar por PIX ou boleto.
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-5">
          {plans.map(p => {
            const Icon = PLAN_ICONS[p.slug];
            const catalogPlan = p.catalog;
            const price = computePlanPrice(p.monthly_price, cycle, false);
            const total = price.total;
            const planoAtual = organization?.plan === p.slug;
            const isCurrent = planoAtual && assinaturaAtiva;
            const recommended = p.slug === 'prata';
            return (
              <Card key={p.slug} className={`p-6 relative flex flex-col ${recommended ? 'border-primary ring-2 ring-primary/30' : ''}`}>
                {recommended && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-primary text-primary-foreground text-xs px-3 py-1 rounded-full font-medium">
                    Recomendado
                  </span>
                )}
                <Icon className="h-8 w-8 text-primary mb-2" />
                <h3 className="text-2xl font-bold">{catalogPlan.name}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{catalogPlan.tagline}</p>
                <div className="mt-3">
                  <div className="text-4xl font-black">{formatPlanPrice(total)}</div>
                  <div className="text-sm text-muted-foreground">
                    {cyclePeriodLabel(cycle)}
                    {cycle !== 'mensal' && ` · equivale a ${formatPlanPrice(price.monthlyEquivalent)}/mês`}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {peopleCountLabel(p.max_users)} · {osLimitLabel(p.max_os_per_month)}
                  </div>
                  {p.slug === 'mei' ? (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      Inclui apoio à NFS-e pelo Portal Nacional, sem emissão integrada. O módulo fiscal não é vendido com o MEI.
                    </p>
                  ) : (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      Módulo de notas fiscais opcional: + {formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)}/mês por
                      CNPJ — contratado separadamente com o suporte.
                    </p>
                  )}
                </div>

                <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Você pode
                </p>
                <ul className="mt-2 flex-1 space-y-2 text-sm">
                  {catalogPlan.youCan.map(h => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>

                {p.slug === 'mei' && usage.usersUsed > 1 && organization?.plan !== 'mei' && (
                  <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs leading-5">
                    Sua empresa tem {usage.usersUsed} acessos hoje. Ao mudar para o MEI, ninguém é removido, mas novos acessos ficam bloqueados até restar só 1.
                  </div>
                )}
                <div className="mt-4 rounded-lg border bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">
                  <strong className="text-foreground">{catalogPlan.notIncludedLabel}:</strong>{' '}
                  {catalogPlan.notIncluded.join(', ')}.
                </div>

                {agendadoCancelamento && planoAtual ? (
                  <Button className="w-full mt-5" disabled={reativando} onClick={handleReactivate}>
                    {reativando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Reativar assinatura
                  </Button>
                ) : (
                  <Button
                    className="w-full mt-5"
                    variant={recommended ? 'default' : 'outline'}
                    disabled={isCurrent || loadingPlan === p.slug}
                    onClick={() => handleSubscribe(p.slug)}
                  >
                    {loadingPlan === p.slug && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {isCurrent ? 'Plano atual' : planoAtual ? 'Assinar este plano' : 'Escolher este plano'}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full mt-2"
                  disabled={gerandoLink === p.slug}
                  onClick={() => gerarLink(p.slug)}
                >
                  {gerandoLink === p.slug
                    ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    : <Link2 className="h-4 w-4 mr-2" />}
                  Gerar link de pagamento
                </Button>
                {isCurrent && (
                  <Button
                    variant="destructive"
                    size="sm"
                    className="w-full mt-2"
                    disabled={cancelando}
                    onClick={() => setCancelDialog(true)}
                  >
                    {cancelando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    Cancelar assinatura
                  </Button>
                )}
              </Card>
            );
          })}
        </div>

        <p className="text-center text-xs text-muted-foreground">
          {NOTAS_FISCAIS_INFO.title} é contratado separadamente: {NOTAS_FISCAIS_INFO.priceLabel} —{' '}
          {NOTAS_FISCAIS_INFO.offer} Fale com o suporte para contratar.
        </p>

        {link && (
          <Card className="p-6 space-y-3">
            <h3 className="text-xl font-bold">Link de pagamento pronto</h3>
            <p className="text-sm text-muted-foreground">
              Envie este link para quem vai pagar a assinatura {link.plano?.nome} ({link.ciclo}). Ao confirmar o
              pagamento, o plano é ativado automaticamente e a renovação fica como assinatura recorrente no Asaas
              (quem paga escolhe cartão, PIX ou boleto). O link vale até{' '}
              {new Date(link.expires_at).toLocaleDateString('pt-BR')}.
            </p>
            <div className="flex gap-2">
              <code className="text-xs bg-muted p-2 rounded flex-1 break-all">{link.url}</code>
              <Button
                size="icon"
                variant="outline"
                onClick={() => { navigator.clipboard.writeText(link.url); toast.success('Link copiado'); }}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        )}

        {checkout && (
          <Card className="p-6">
            <h3 className="text-xl font-bold mb-1">Aguardando pagamento</h3>
            <p className="text-muted-foreground text-sm mb-4">
              {polling && <Loader2 className="h-4 w-4 inline mr-2 animate-spin" />}
              Assim que o pagamento for confirmado seu plano será ativado automaticamente. A renovação fica como
              assinatura recorrente no Asaas.
            </p>
            {checkout.billing_type === 'CREDIT_CARD' ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Informe os dados do cartão na página segura do Asaas. Depois do primeiro pagamento, os próximos
                  ciclos são cobrados automaticamente nesse cartão.
                </p>
                {checkout.invoice_url && (
                  <Button asChild>
                    <a href={checkout.invoice_url} target="_blank" rel="noreferrer">
                      Informar cartão e pagar no Asaas →
                    </a>
                  </Button>
                )}
              </div>
            ) : (
            <div className="grid md:grid-cols-2 gap-6">
              {checkout.pix_qr_image && (
                <div>
                  <h4 className="font-semibold mb-2">PIX</h4>
                  <img src={`data:image/png;base64,${checkout.pix_qr_image}`} alt="QR Code PIX" className="w-48 h-48 border rounded" />
                  {checkout.pix_payload && (
                    <div className="mt-3">
                      <p className="text-xs text-muted-foreground mb-1">PIX copia e cola:</p>
                      <div className="flex gap-2">
                        <code className="text-xs bg-muted p-2 rounded flex-1 break-all">{checkout.pix_payload}</code>
                        <Button size="icon" variant="outline" onClick={() => { navigator.clipboard.writeText(checkout.pix_payload); toast.success('Copiado'); }}>
                          <Copy className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {checkout.bank_slip_url && (
                <div>
                  <h4 className="font-semibold mb-2">Boleto</h4>
                  {checkout.barcode && (
                    <code className="text-xs bg-muted p-2 rounded block break-all mb-3">{checkout.barcode}</code>
                  )}
                  <Button asChild variant="outline">
                    <a href={checkout.bank_slip_url} target="_blank" rel="noreferrer">Abrir boleto</a>
                  </Button>
                </div>
              )}
              {checkout.invoice_url && (
                <Button asChild variant="link" className="md:col-span-2 justify-start">
                  <a href={checkout.invoice_url} target="_blank" rel="noreferrer">Abrir página de pagamento Asaas →</a>
                </Button>
              )}
            </div>
            )}
          </Card>
        )}

        <Dialog open={comparisonOpen} onOpenChange={setComparisonOpen}>
          <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Recursos de cada plano</DialogTitle>
              <DialogDescription>
                Todos os recursos importantes, sem termos técnicos. O que não faz parte do plano aparece como “Não
                incluído neste plano”.
              </DialogDescription>
            </DialogHeader>
            <PlanComparison />
          </DialogContent>
        </Dialog>

        <AlertDialog open={cancelDialog} onOpenChange={setCancelDialog}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancelar assinatura</AlertDialogTitle>
              <AlertDialogDescription>
                Você mantém o acesso até o fim do período pago
                {organization?.next_due_date ? ` (${formatDate(organization.next_due_date)})` : ''}. Depois dessa
                data a conta é suspensa e será preciso escolher um plano para voltar.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setCancelDialog(false)}>Não, manter</AlertDialogCancel>
              <AlertDialogAction onClick={handleCancel} disabled={cancelando}>
                {cancelando ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}Sim, cancelar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </MainLayout>
  );
}
