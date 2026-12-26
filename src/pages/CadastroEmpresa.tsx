import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { HostLink } from '@/components/routing/HostLink';
import { loginUrlFor } from '@/lib/host-routing';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { toast } from 'sonner';
import { Loader2, Rocket } from 'lucide-react';
import { track } from '@/lib/analytics';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import {
  BILLING_CYCLES,
  NOTAS_FISCAIS_MODULE,
  computePlanPrice,
  cycleDiscountText,
  cyclePeriodLabel,
  formatPlanPrice,
  getBillingCycle,
  includedSummary,
  isBillingCycle,
  isPublicPlanSlug,
  osLimitLabel,
  peopleCountLabel,
  type BillingCycle,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';

export default function CadastroEmpresa() {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const loginHref = loginUrlFor(hostname);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const { plans } = usePublicPlans();
  const planFromUrl = searchParams.get('plan');
  const cicloFromUrl = searchParams.get('ciclo');
  const notasFromUrl = searchParams.get('notas_fiscais');
  const [form, setForm] = useState(() => ({
    empresa: '',
    cnpj: '',
    nome: '',
    email: '',
    telefone: '',
    password: '',
    plan_slug: (isPublicPlanSlug(planFromUrl) ? planFromUrl : 'bronze') as PublicPlanSlug,
    cycle: (isBillingCycle(cicloFromUrl) ? cicloFromUrl : 'mensal') as BillingCycle,
    notas_fiscais: notasFromUrl === '1' || notasFromUrl === 'true',
  }));

  const selectedPlan = plans.find((plan) => plan.slug === form.plan_slug) ?? plans[0];
  const cycleCfg = getBillingCycle(form.cycle);
  const planPrice = selectedPlan ? computePlanPrice(selectedPlan.monthly_price, form.cycle, false) : null;
  const totalPrice = selectedPlan
    ? computePlanPrice(selectedPlan.monthly_price, form.cycle, form.notas_fiscais)
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 8) {
      toast.error('Senha deve ter ao menos 8 caracteres.');
      return;
    }
    setLoading(true);
    try {
      const payload = {
        empresa: form.empresa,
        cnpj: form.cnpj,
        nome: form.nome,
        email: form.email,
        telefone: form.telefone,
        password: form.password,
        plan_slug: form.plan_slug,
        cycle: form.cycle,
        add_notas_fiscais: form.notas_fiscais,
      };
      const { data, error } = await supabase.functions.invoke('signup-tenant', { body: payload });
      if (error || !(data as any)?.ok) throw new Error((data as any)?.error || error?.message);
      const checkoutToken = (data as { checkout_token?: string }).checkout_token;
      if (!checkoutToken) throw new Error('Não foi possível criar a sessão de checkout.');
      track({ name: 'signup_complete', params: { plan: form.plan_slug, organization_id: (data as any)?.organization_id ?? '' } });
      toast.success('Empresa cadastrada! Complete o onboarding para começar.');
      navigate(
        `/onboarding?checkout_token=${encodeURIComponent(checkoutToken)}&empresa=${encodeURIComponent(form.empresa)}&plano=${encodeURIComponent(form.plan_slug)}&ciclo=${form.cycle}&notas_fiscais=${form.notas_fiscais ? '1' : '0'}`,
      );
    } catch (err: any) {
      toast.error(err.message || 'Erro no cadastro');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid lg:grid-cols-[1fr_1.2fr] gap-6">
        <div className="hidden lg:flex flex-col justify-center space-y-4 p-6">
          <Rocket className="h-12 w-12 text-primary" />
          <h1 className="text-4xl font-bold">Comece em 1 minuto</h1>
          <p className="text-muted-foreground">
            Cadastre sua empresa, escolha o plano e tenha 7 dias grátis para testar. Sem cartão de crédito e sem
            compromisso.
          </p>
          <ul className="space-y-2 text-sm text-muted-foreground">
            <li>✓ 7 dias para testar os recursos do plano escolhido</li>
            <li>✓ Sem cartão de crédito</li>
            <li>✓ Cancele quando quiser, na tela Assinatura</li>
            <li>✓ Ajuda pelo menu Suporte, dentro do sistema</li>
          </ul>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Cadastre sua empresa</CardTitle>
            <CardDescription>Preencha os dados abaixo para começar</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <Label>Nome da empresa *</Label>
                  <Input required value={form.empresa} onChange={(e) => setForm({ ...form, empresa: e.target.value })} />
                </div>
                <div>
                  <Label>CPF/CNPJ</Label>
                  <Input value={form.cnpj} onChange={(e) => setForm({ ...form, cnpj: e.target.value })} />
                </div>
                <div>
                  <Label>Telefone</Label>
                  <Input value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} />
                </div>
                <div>
                  <Label>Seu nome *</Label>
                  <Input required value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
                </div>
                <div>
                  <Label>E-mail *</Label>
                  <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="sm:col-span-2">
                  <Label>Senha *</Label>
                  <Input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                </div>
              </div>

              <div>
                <Label>Escolha o plano</Label>
                <RadioGroup
                  value={form.plan_slug}
                  onValueChange={(v) => setForm({ ...form, plan_slug: v as PublicPlanSlug })}
                  className="grid sm:grid-cols-3 gap-2 mt-2"
                >
                  {plans.map((p) => (
                    <label
                      key={p.slug}
                      className={`border rounded-lg p-3 cursor-pointer transition-colors ${
                        form.plan_slug === p.slug ? 'border-primary bg-primary/5' : 'hover:border-primary/40'
                      }`}
                    >
                      <RadioGroupItem value={p.slug} className="sr-only" />
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xl font-bold text-primary">
                        {formatPlanPrice(p.monthly_price)}
                        <span className="text-xs font-normal text-muted-foreground">/mês</span>
                      </div>
                      <div className="text-[11px] leading-4 text-muted-foreground">
                        {peopleCountLabel(p.max_users)} · {osLimitLabel(p.max_os_per_month)}
                      </div>
                    </label>
                  ))}
                </RadioGroup>
              </div>

              <div>
                <Label>Ciclo de pagamento</Label>
                <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Ciclo de pagamento">
                  {BILLING_CYCLES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setForm({ ...form, cycle: c.value })}
                      aria-pressed={form.cycle === c.value}
                      data-testid={`signup-cycle-${c.value}`}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                        form.cycle === c.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      {c.label}
                      {c.badge && <span className="text-[10px] font-bold">{c.badge}</span>}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3">
                <input
                  type="checkbox"
                  checked={form.notas_fiscais}
                  onChange={(e) => setForm({ ...form, notas_fiscais: e.target.checked })}
                  data-testid="signup-addon-notas"
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <span className="text-sm leading-5">
                  <span className="block font-semibold">Incluir módulo de notas fiscais</span>
                  <span className="block text-xs text-muted-foreground">
                    + {formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)}/mês por CNPJ · até 100 notas fiscais por
                    mês · contratado separadamente
                  </span>
                </span>
              </label>

              {selectedPlan && planPrice && totalPrice && (
                <div
                  data-testid="signup-plan-summary"
                  className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm leading-6"
                >
                  <p className="font-semibold">Você escolheu o plano {selectedPlan.name}.</p>
                  <p className="text-muted-foreground">
                    Valor:{' '}
                    <strong className="text-foreground">
                      {formatPlanPrice(planPrice.planTotal)} {cyclePeriodLabel(form.cycle)}
                    </strong>
                    {form.cycle !== 'mensal' &&
                      ` (equivale a ${formatPlanPrice(planPrice.monthlyEquivalent)} por mês)`}
                    .
                  </p>
                  <p className="text-muted-foreground">
                    Ciclo: {cycleCfg.label} ({cycleDiscountText(form.cycle)} no plano).
                  </p>
                  {form.notas_fiscais && (
                    <>
                      <p className="text-muted-foreground">
                        Módulo de notas fiscais: + {formatPlanPrice(totalPrice.addonMonthly)} por mês (
                        {NOTAS_FISCAIS_MODULE.priceLabel}, contratado separadamente).
                      </p>
                      <p className="text-muted-foreground">
                        Total com módulo:{' '}
                        <strong className="text-foreground">
                          {formatPlanPrice(totalPrice.total)} {cyclePeriodLabel(form.cycle)}
                        </strong>
                        {form.cycle !== 'mensal' &&
                          ` (equivale a ${formatPlanPrice(totalPrice.monthlyEquivalent)} por mês)`}
                        .
                      </p>
                    </>
                  )}
                  <p className="text-muted-foreground">
                    Inclui: {includedSummary(selectedPlan.max_users, selectedPlan.max_os_per_month)}.
                  </p>
                  <p className="text-muted-foreground">Teste inicial: 7 dias sem cartão.</p>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Começar teste grátis'}
              </Button>
              <p className="text-xs text-center text-muted-foreground">
                Preço e limites podem ser conferidos na tela Assinatura antes de pagar. Notas fiscais são contratadas
                separadamente.
              </p>
              <p className="text-xs text-center text-muted-foreground">
                Já tem conta? <HostLink to={loginHref} className="text-primary underline">Entrar</HostLink>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
