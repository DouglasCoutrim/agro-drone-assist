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
import { Loader2, Rocket, User, MapPin } from 'lucide-react';
import { track } from '@/lib/analytics';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { useViaCep } from '@/hooks/useViaCep';
import { formatCep, formatCpfCnpj, formatPhone, validateCpfCnpj } from '@/lib/formatters';
import { FieldError, FormBlockProgress, FormErrorSummary, WorkProgress, fieldErrorProps } from '@/components/ui/ux-feedback';
import { buildWorkSteps, focusFirstError, validateCep, validateEmail, validatePassword, validatePhone, validateRequiredText } from '@/lib/ux-feedback';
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

const onlyDigits = (value: string) => value.replace(/\D/g, '');

const SIGNUP_FIELD_ORDER = [
  'empresa', 'cnpj', 'nome', 'email', 'celular', 'telefone',
  'cep', 'endereco', 'numero', 'bairro', 'cidade', 'password',
] as const;
const SIGNUP_FIELD_IDS = Object.fromEntries(
  SIGNUP_FIELD_ORDER.map((field) => [field, `signup-${field}`]),
) as Record<(typeof SIGNUP_FIELD_ORDER)[number], string>;
const SIGNUP_BLOCKS = [
  { label: 'Empresa e responsável', fields: ['empresa', 'cnpj', 'nome', 'email', 'celular', 'telefone'] },
  { label: 'Endereço', fields: ['cep', 'endereco', 'numero', 'bairro', 'cidade'] },
  { label: 'Acesso e plano', fields: ['password'] },
] as const;

export default function CadastroEmpresa() {
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const loginHref = loginUrlFor(hostname);
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const { plans } = usePublicPlans();
  const { fetchCep } = useViaCep();
  const planFromUrl = searchParams.get('plan');
  const cicloFromUrl = searchParams.get('ciclo');
  const notasFromUrl = searchParams.get('notas_fiscais');
  const [form, setForm] = useState(() => ({
    empresa: '',
    cnpj: '',
    nome: '',
    email: '',
    celular: '',
    telefone: '',
    cep: '',
    endereco: '',
    numero: '',
    complemento: '',
    bairro: '',
    cidade: '',
    marketing_opt_in: false,
    password: '',
    plan_slug: (isPublicPlanSlug(planFromUrl) ? planFromUrl : 'bronze') as PublicPlanSlug,
    cycle: (isBillingCycle(cicloFromUrl) ? cicloFromUrl : 'mensal') as BillingCycle,
    notas_fiscais: planFromUrl !== 'mei' && (notasFromUrl === '1' || notasFromUrl === 'true'),
  }));

  const fieldErrors: Record<string, string | undefined> = {
    empresa: validateRequiredText(form.empresa, 'o nome da empresa', 2),
    cnpj: !form.cnpj.trim() ? 'Informe o CPF ou CNPJ.' : validateCpfCnpj(form.cnpj) ? undefined : 'Confira o CPF ou CNPJ: os números verificadores não fecham.',
    nome: validateRequiredText(form.nome, 'o seu nome', 2),
    email: validateEmail(form.email, true),
    celular: validatePhone(form.celular, true),
    telefone: validatePhone(form.telefone),
    cep: validateCep(form.cep, true),
    endereco: validateRequiredText(form.endereco, 'a rua'),
    numero: validateRequiredText(form.numero, 'o número'),
    bairro: validateRequiredText(form.bairro, 'o bairro'),
    cidade: validateRequiredText(form.cidade, 'a cidade'),
    password: validatePassword(form.password),
  };
  const showError = (field: string) => touched[field] ? fieldErrors[field] : undefined;
  const selectedPlan = plans.find((plan) => plan.slug === form.plan_slug) ?? plans[0];
  const cycleCfg = getBillingCycle(form.cycle);
  const planPrice = selectedPlan ? computePlanPrice(selectedPlan.monthly_price, form.cycle, false) : null;
  const totalPrice = selectedPlan
    ? computePlanPrice(selectedPlan.monthly_price, form.cycle, form.notas_fiscais)
    : null;

  const handleCepChange = async (value: string) => {
    const formatted = formatCep(value);
    setForm((prev) => ({ ...prev, cep: formatted }));
    if (onlyDigits(formatted).length !== 8) return;
    const result = await fetchCep(formatted);
    if (!result) return;
    setForm((prev) => ({
      ...prev,
      endereco: result.logradouro || prev.endereco,
      bairro: result.bairro || prev.bairro,
      cidade: result.localidade || prev.cidade,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(Object.fromEntries(Object.keys(fieldErrors).map((field) => [field, true])));
    setSubmitAttempted(true);
    if (Object.values(fieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(fieldErrors, SIGNUP_FIELD_IDS, SIGNUP_FIELD_ORDER));
      return;
    }
    setLoading(true);
    try {
      const payload = {
        empresa: form.empresa.trim(),
        cnpj: onlyDigits(form.cnpj),
        nome: form.nome.trim(),
        email: form.email.trim(),
        celular: onlyDigits(form.celular),
        telefone: onlyDigits(form.telefone),
        cep: onlyDigits(form.cep),
        endereco: form.endereco.trim(),
        numero: form.numero.trim(),
        complemento: form.complemento.trim(),
        bairro: form.bairro.trim(),
        cidade: form.cidade.trim(),
        marketing_opt_in: form.marketing_opt_in,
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
      <div className="w-full max-w-5xl grid lg:grid-cols-[1fr_1.4fr] gap-6">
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
            <form onSubmit={handleSubmit} noValidate className="space-y-5" onBlur={(e) => {
                const id = (e.target as HTMLElement).id.replace('signup-', '');
                if (id) setTouched((prev) => ({ ...prev, [id]: true }));
              }}>
              <FormBlockProgress blocks={SIGNUP_BLOCKS} errors={fieldErrors} touched={touched} />
              {submitAttempted ? (
                <FormErrorSummary errors={fieldErrors} idByField={SIGNUP_FIELD_IDS} order={SIGNUP_FIELD_ORDER} />
              ) : null}
              <section className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <User className="h-4 w-4 text-primary" />
                  Dados da empresa e do responsável
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="signup-empresa">Nome da empresa *</Label>
                    <Input
                      id="signup-empresa"
                      {...fieldErrorProps(showError('empresa'), 'signup-empresa-erro')}
                      autoComplete="organization"
                      data-testid="signup-empresa"
                      required
                      value={form.empresa}
                      onChange={(e) => setForm({ ...form, empresa: e.target.value })}
                    />
                    <FieldError id="signup-empresa-erro" error={showError('empresa')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-cnpj">CPF ou CNPJ *</Label>
                    <Input
                      id="signup-cnpj"
                      {...fieldErrorProps(showError('cnpj'), 'signup-cnpj-erro')}
                      data-testid="signup-cnpj"
                      required
                      inputMode="numeric"
                      placeholder="000.000.000-00 ou 00.000.000/0000-00"
                      value={form.cnpj}
                      onChange={(e) => setForm({ ...form, cnpj: formatCpfCnpj(e.target.value) })}
                    />
                    <FieldError id="signup-cnpj-erro" error={showError('cnpj')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-nome">Seu nome *</Label>
                    <Input
                      id="signup-nome"
                      {...fieldErrorProps(showError('nome'), 'signup-nome-erro')}
                      autoComplete="name"
                      data-testid="signup-nome"
                      required
                      value={form.nome}
                      onChange={(e) => setForm({ ...form, nome: e.target.value })}
                    />
                    <FieldError id="signup-nome-erro" error={showError('nome')} />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="signup-email">E-mail *</Label>
                    <Input
                      id="signup-email"
                      {...fieldErrorProps(showError('email'), 'signup-email-erro')}
                      autoComplete="email"
                      data-testid="signup-email"
                      type="email"
                      required
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                    />
                    <FieldError id="signup-email-erro" error={showError('email')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-celular">Celular / WhatsApp *</Label>
                    <Input
                      id="signup-celular"
                      {...fieldErrorProps(showError('celular'), 'signup-celular-erro')}
                      autoComplete="tel"
                      data-testid="signup-celular"
                      required
                      inputMode="tel"
                      placeholder="(00) 00000-0000"
                      value={form.celular}
                      onChange={(e) => setForm({ ...form, celular: formatPhone(e.target.value) })}
                    />
                    <FieldError id="signup-celular-erro" error={showError('celular')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-telefone">Telefone fixo (opcional)</Label>
                    <Input
                      id="signup-telefone"
                      {...fieldErrorProps(showError('telefone'), 'signup-telefone-erro')}
                      autoComplete="tel"
                      data-testid="signup-telefone"
                      inputMode="tel"
                      placeholder="(00) 0000-0000"
                      value={form.telefone}
                      onChange={(e) => setForm({ ...form, telefone: formatPhone(e.target.value) })}
                    />
                    <FieldError id="signup-telefone-erro" error={showError('telefone')} />
                  </div>
                </div>
              </section>

              <section className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <MapPin className="h-4 w-4 text-primary" />
                  Endereço
                </div>
                <div className="grid sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-cep">CEP *</Label>
                    <Input
                      id="signup-cep"
                      {...fieldErrorProps(showError('cep'), 'signup-cep-erro')}
                      autoComplete="postal-code"
                      data-testid="signup-cep"
                      required
                      inputMode="numeric"
                      placeholder="00000-000"
                      value={form.cep}
                      onChange={(e) => handleCepChange(e.target.value)}
                    />
                    <FieldError id="signup-cep-erro" error={showError('cep')} />
                  </div>
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="signup-endereco">Rua *</Label>
                    <Input
                      id="signup-endereco"
                      {...fieldErrorProps(showError('endereco'), 'signup-endereco-erro')}
                      autoComplete="street-address"
                      data-testid="signup-endereco"
                      required
                      value={form.endereco}
                      onChange={(e) => setForm({ ...form, endereco: e.target.value })}
                    />
                    <FieldError id="signup-endereco-erro" error={showError('endereco')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-numero">Número *</Label>
                    <Input
                      id="signup-numero"
                      {...fieldErrorProps(showError('numero'), 'signup-numero-erro')}
                      data-testid="signup-numero"
                      required
                      value={form.numero}
                      onChange={(e) => setForm({ ...form, numero: e.target.value })}
                    />
                    <FieldError id="signup-numero-erro" error={showError('numero')} />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-complemento">Complemento (opcional)</Label>
                    <Input
                      id="signup-complemento"
                      autoComplete="address-line2"
                      data-testid="signup-complemento"
                      value={form.complemento}
                      onChange={(e) => setForm({ ...form, complemento: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-bairro">Bairro *</Label>
                    <Input
                      id="signup-bairro"
                      {...fieldErrorProps(showError('bairro'), 'signup-bairro-erro')}
                      data-testid="signup-bairro"
                      required
                      value={form.bairro}
                      onChange={(e) => setForm({ ...form, bairro: e.target.value })}
                    />
                    <FieldError id="signup-bairro-erro" error={showError('bairro')} />
                  </div>
                  <div className="sm:col-span-3 space-y-1.5">
                    <Label htmlFor="signup-cidade">Cidade *</Label>
                    <Input
                      id="signup-cidade"
                      {...fieldErrorProps(showError('cidade'), 'signup-cidade-erro')}
                      autoComplete="address-level2"
                      data-testid="signup-cidade"
                      required
                      value={form.cidade}
                      onChange={(e) => setForm({ ...form, cidade: e.target.value })}
                    />
                    <FieldError id="signup-cidade-erro" error={showError('cidade')} />
                  </div>
                </div>
              </section>

              <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border p-3">
                <input
                  type="checkbox"
                  checked={form.marketing_opt_in}
                  onChange={(e) => setForm({ ...form, marketing_opt_in: e.target.checked })}
                  data-testid="signup-marketing-opt-in"
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <span className="text-sm leading-5">
                  <span className="block font-semibold">Quero receber novidades por e-mail, SMS e WhatsApp</span>
                  <span className="block text-xs text-muted-foreground">
                    Dicas, atualizações e ofertas do LivreOS. Você pode cancelar quando quiser.
                  </span>
                </span>
              </label>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <Label htmlFor="signup-password">Senha *</Label>
                  <Input
                    id="signup-password"
                      {...fieldErrorProps(showError('password'), 'signup-password-erro')}
                    autoComplete="new-password"
                    type="password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                    <FieldError id="signup-password-erro" error={showError('password')} />
                </div>
              </div>

              <div>
                <Label>Escolha o plano</Label>
                <RadioGroup
                  value={form.plan_slug}
                  onValueChange={(v) => setForm({ ...form, plan_slug: v as PublicPlanSlug, notas_fiscais: v === 'mei' ? false : form.notas_fiscais })}
                  className="grid grid-cols-2 xl:grid-cols-4 gap-2 mt-2"
                >
                  {plans.map((p) => (
                    <label
                      key={p.slug}
                      className={`min-h-11 border rounded-lg p-3 cursor-pointer transition-colors ${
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
                      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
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

              {form.plan_slug === 'mei' ? (
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm leading-5">
                  <span className="block font-semibold">Apoio à NFS-e pelo Portal Nacional</span>
                  <span className="block text-xs text-muted-foreground">
                    Na OS concluída, o LivreOS organiza os dados para copiar, abre o Portal Nacional em nova aba e guarda o número ou a chave que você registrar. Não é emissão integrada dentro do LivreOS.
                  </span>
                </div>
              ) : (
              <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border p-3">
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
              )}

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

              {loading ? (
                <WorkProgress
                  title="Criando sua empresa"
                  steps={buildWorkSteps(['Conferir os dados', 'Criar empresa e usuário', 'Preparar o onboarding'], 1, 'Não feche esta tela; leva só alguns segundos.')}
                />
              ) : null}
              <p className="text-xs text-center text-muted-foreground">
                Ao começar o teste, você concorda com os{' '}
                <a href="/termos" target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  Termos de uso
                </a>{' '}
                e com a{' '}
                <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="text-primary underline">
                  Política de privacidade
                </a>
                . Pedimos só os dados necessários para criar a conta e emitir a cobrança.
              </p>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Criando sua empresa...</> : 'Começar teste grátis'}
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
