import { useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Check, Crown, Sparkles, Zap, Copy, Link2, Loader2, type LucideIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useOrganization } from '@/hooks/useOrganization';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { PlanComparison } from '@/components/plans/PlanComparison';
import {
  NOTAS_FISCAIS_INFO,
  formatPlanPrice,
  osLimitLabel,
  peopleCountLabel,
  planDisplayName,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';
import { toast } from 'sonner';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

type Cycle = 'mensal' | 'semestral' | 'anual';

const PLAN_ICONS: Record<PublicPlanSlug, LucideIcon> = {
  bronze: Zap,
  prata: Sparkles,
  ouro: Crown,
};

const CYCLES: { value: Cycle; label: string; months: number; discount: number; badge?: string }[] = [
  { value: 'mensal', label: 'Mensal', months: 1, discount: 0 },
  { value: 'semestral', label: 'Semestral', months: 6, discount: 0.10, badge: '-10%' },
  { value: 'anual', label: 'Anual', months: 12, discount: 0.20, badge: '-20%' },
];

export default function Assinatura() {
  const { organization } = useOrganization();
  const { plans } = usePublicPlans();
  const [cycle, setCycle] = useState<Cycle>('mensal');
  const [checkout, setCheckout] = useState<any>(null);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [polling, setPolling] = useState(false);
  const [link, setLink] = useState<any>(null);
  const [gerandoLink, setGerandoLink] = useState<string | null>(null);
  const [cancelDialog, setCancelDialog] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);

  const cycleCfg = CYCLES.find(c => c.value === cycle)!;

  const calcPrice = (monthly: number) => monthly * cycleCfg.months * (1 - cycleCfg.discount);

  const handleSubscribe = async (slug: string) => {
    setLoadingPlan(slug);
    setCheckout(null);
    try {
      const { data, error } = await supabase.functions.invoke('create-subscription-checkout', {
        body: { plan_slug: slug, cycle },
      });
      if (error) throw error;
      setCheckout(data);
      setPolling(true);
      toast.success('Cobrança gerada! Pague para ativar.');
    } catch (e: any) {
      toast.error(e?.message ?? 'Falha ao gerar cobrança');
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
      const { error } = await supabase.functions.invoke('cancel-subscription', {
        body: {},
      });
      if (error) throw error;
      toast.success('Assinatura cancelada. Você mantém o acesso até o fim do período pago.');
      setCancelDialog(false);
    } catch (e: any) {
      toast.error(e?.message ?? 'Falha ao cancelar a assinatura');
    } finally {
      setCancelando(false);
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
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [polling, checkout]);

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

        <div className="flex flex-col items-center gap-3">
          <Tabs value={cycle} onValueChange={(v) => setCycle(v as Cycle)}>
            <TabsList>
              {CYCLES.map(c => (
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

        <div className="grid md:grid-cols-3 gap-5">
          {plans.map(p => {
            const Icon = PLAN_ICONS[p.slug];
            const catalogPlan = p.catalog;
            const total = calcPrice(p.monthly_price);
            const isCurrent = organization?.plan === p.slug;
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
                    {cycle === 'mensal' ? 'por mês' : cycle === 'semestral' ? 'a cada 6 meses' : 'por ano'}
                    {cycle !== 'mensal' && ` · equivale a ${formatPlanPrice(total / cycleCfg.months)}/mês`}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {peopleCountLabel(p.max_users)} · {osLimitLabel(p.max_os_per_month)}
                  </div>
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

                <div className="mt-4 rounded-lg border bg-muted/40 p-3 text-xs leading-5 text-muted-foreground">
                  <strong className="text-foreground">{catalogPlan.notIncludedLabel}:</strong>{' '}
                  {catalogPlan.notIncluded.join(', ')}.
                </div>

                <Button
                  className="w-full mt-5"
                  variant={recommended ? 'default' : 'outline'}
                  disabled={isCurrent || loadingPlan === p.slug}
                  onClick={() => handleSubscribe(p.slug)}
                >
                  {loadingPlan === p.slug && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {isCurrent ? 'Plano atual' : 'Escolher este plano'}
                </Button>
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
          {NOTAS_FISCAIS_INFO.title} é contratado separadamente: {NOTAS_FISCAIS_INFO.offer}
        </p>

        {link && (
          <Card className="p-6 space-y-3">
            <h3 className="text-xl font-bold">Link de pagamento pronto</h3>
            <p className="text-sm text-muted-foreground">
              Envie este link para quem vai pagar a assinatura {link.plano?.nome} ({link.ciclo}). Ao confirmar o
              pagamento, o plano é ativado automaticamente. O link vale até{' '}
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
              Assim que o pagamento for confirmado seu plano será ativado automaticamente.
            </p>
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
                Sua assinatura será cancelada e você manterá o acesso até o fim do período pago. Após isso, a empresa será bloqueada até reativar o plano.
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
