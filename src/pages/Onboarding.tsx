import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { supabase } from '@/integrations/supabase/client';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { Progress } from '@/components/ui/progress';
import { progressoOnboarding, type EtapaOnboarding } from '@/lib/onboarding-progress';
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

export default function Onboarding() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const { plans } = usePublicPlans();
  const [checkoutToken, setCheckoutToken] = useState<string | null>(null);
  const [planoSelecionado, setPlanoSelecionado] = useState<PublicPlanSlug>('bronze');
  const [ciclo, setCiclo] = useState<BillingCycle>('mensal');
  const [notasFiscais, setNotasFiscais] = useState(false);
  const [etapa, setEtapa] = useState<EtapaOnboarding | 'concluido'>('boas-vindas');
  const [segmento, setSegmento] = useState(() => { try { return localStorage.getItem('livreos:segmento') ?? ''; } catch { return ''; } });
  const [perfil, setPerfil] = useState(() => { try { return localStorage.getItem('livreos:perfil') ?? ''; } catch { return ''; } });
  const salvarPerfil = () => {
    try {
      if (segmento) localStorage.setItem('livreos:segmento', segmento);
      if (perfil) localStorage.setItem('livreos:perfil', perfil);
    } catch { /* segue sem persistir */ }
    setEtapa('plano');
  };

  useEffect(() => {
    // Recupera dados do cadastro se vieram por query params
    const token = searchParams.get('checkout_token');
    if (token) {
      setCheckoutToken(token);
    }
    const plano = searchParams.get('plano');
    if (isPublicPlanSlug(plano)) setPlanoSelecionado(plano);
    const cicloParam = searchParams.get('ciclo');
    if (isBillingCycle(cicloParam)) setCiclo(cicloParam);
    const notasParam = searchParams.get('notas_fiscais');
    setNotasFiscais(plano !== 'mei' && (notasParam === '1' || notasParam === 'true'));
  }, [searchParams]);

  const selectedPlan = plans.find((plan) => plan.slug === planoSelecionado) ?? plans[0];
  const cycleCfg = getBillingCycle(ciclo);
  const planPrice = selectedPlan ? computePlanPrice(selectedPlan.monthly_price, ciclo, false) : null;
  const totalPrice = selectedPlan ? computePlanPrice(selectedPlan.monthly_price, ciclo, planoSelecionado !== 'mei' && notasFiscais) : null;

  const irParaDashboard = () => {
    navigate('/dashboard');
  };

  // Persiste plano/ciclo/add-on escolhidos na sessão de checkout, para o
  // link cobrar exatamente o que foi mostrado aqui (antes a troca era só
  // visual e o checkout cobrava a escolha original do cadastro).
  const persistirEscolha = async (): Promise<boolean> => {
    if (!checkoutToken) return false;
    const { data, error } = await supabase.functions.invoke('public-checkout', {
      body: {
        action: 'update',
        token: checkoutToken,
        plan_slug: planoSelecionado,
        cycle: ciclo,
        add_notas_fiscais: planoSelecionado !== 'mei' && notasFiscais,
      },
    });
    if (error || data?.error) {
      toast.error(
        data?.error ||
          (await mensagemDoErroFuncao(error, 'Não foi possível salvar a escolha do plano. Tente novamente.')),
      );
      return false;
    }
    return true;
  };

  const irParaPagamento = async () => {
    if (!checkoutToken) {
      toast.error('Token de pagamento não encontrado.');
      return;
    }
    setLoading(true);
    try {
      if (!(await persistirEscolha())) return;
      navigate(`/checkout-publico/${checkoutToken}`);
    } finally {
      setLoading(false);
    }
  };

  const pularPagamento = async () => {
    setLoading(true);
    try {
      // A organização já está em trial por 7 dias (criada pelo signup-tenant).
      // Salva a escolha na sessão para o link cobrar o plano certo depois;
      // se a sessão já tiver cobrança, o trial segue mesmo assim.
      if (checkoutToken) await persistirEscolha();
      toast.success('Conta criada! Você tem 7 dias grátis para testar o plano escolhido.');
      navigate('/dashboard');
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao concluir o cadastro');
    } finally {
      setLoading(false);
    }
  };

  if (etapa === 'concluido') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="p-8">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
            <CardTitle>Sua empresa está pronta.</CardTitle>
            <p className="mt-3 text-muted-foreground">
              Próximo passo: cadastre seu primeiro cliente.
              <br />
              Depois você poderá cadastrar produtos, registrar uma venda ou criar uma Ordem de Serviço.
            </p>
            <Button className="w-full mt-6" onClick={() => navigate('/clientes')}>
              Cadastrar primeiro cliente <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
            <Button variant="ghost" className="w-full mt-2" onClick={irParaDashboard}>
              Ir para o painel
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
        {(() => {
          const progresso = progressoOnboarding(etapa);
          return (
            <div className="mb-4" role="status" aria-live="polite">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <p className="font-semibold">
                  Etapa {progresso.atual} de {progresso.total} · {progresso.rotuloAtual}
                </p>
                <p className="text-muted-foreground">
                  {progresso.proxima ? `Depois: ${progresso.proxima}` : 'Última etapa'}
                </p>
              </div>
              <Progress
                value={progresso.percentual}
                className="mt-2 h-2"
                aria-label={`Progresso da configuração: etapa ${progresso.atual} de ${progresso.total}`}
              />
            </div>
          );
        })()}
        {etapa === 'boas-vindas' && (
          <Card>
            <CardHeader>
              <CardTitle>Bem-vindo ao LivreOS</CardTitle>
              <CardDescription>
                Sua empresa está quase pronta. Vamos configurar os últimos detalhes.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <p className="text-sm text-muted-foreground">
                  Em poucos minutos você terá acesso completo ao sistema de gestão.
                </p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>✓ Cadastro de empresa concluído</li>
                  <li>✓ 7 dias de teste grátis ativados</li>
                  <li>✓ Acesso aos recursos do plano escolhido</li>
                </ul>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Button variant="ghost" onClick={() => setEtapa('concluido')} className="flex-1">
                  Pular e acessar painel
                </Button>
                <Button onClick={() => setEtapa('perfil')} className="flex-1">
                  Configurar agora
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {etapa === 'perfil' && (
          <Card>
            <CardHeader>
              <CardTitle>Quem é você?</CardTitle>
              <CardDescription>Duas perguntas rápidas para adaptar a experiência. Pode pular, nada aqui trava o uso.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div>
                <Label>O que sua empresa conserta ou vende?</Label>
                <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label="Segmento da empresa">
                  {['Celulares', 'Eletrônicos', 'Informática', 'Drones agrícolas', 'Eletrodomésticos', 'Máquinas e motores', 'Bikes e scooters', 'Outro'].map((opcao) => (
                    <button key={opcao} type="button" aria-pressed={segmento === opcao} onClick={() => setSegmento(opcao)}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${segmento === opcao ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:border-primary/40'}`}>
                      {opcao}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Como você trabalha hoje?</Label>
                <div className="mt-2 grid gap-2" role="group" aria-label="Perfil de trabalho">
                  {['Trabalho sozinho', 'Tenho técnicos na bancada', 'Tenho loja com balcão e equipe'].map((opcao) => (
                    <button key={opcao} type="button" aria-pressed={perfil === opcao} onClick={() => setPerfil(opcao)}
                      className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm font-semibold transition-colors ${perfil === opcao ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-muted-foreground hover:border-primary/40'}`}>
                      {opcao}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button variant="ghost" onClick={() => setEtapa('plano')} className="flex-1">Pular</Button>
                <Button onClick={salvarPerfil} className="flex-1">Continuar</Button>
              </div>
            </CardContent>
          </Card>
        )}


        {etapa === 'plano' && (
          <Card>
            <CardHeader>
              <CardTitle>Escolha o plano</CardTitle>
              <CardDescription>
                Todos os planos incluem 7 dias grátis, sem cartão de crédito. Você pode mudar de plano depois.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div>
                <Label>Ciclo de pagamento</Label>
                <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Ciclo de pagamento">
                  {BILLING_CYCLES.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCiclo(c.value)}
                      aria-pressed={ciclo === c.value}
                      data-testid={`onboarding-cycle-${c.value}`}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors ${
                        ciclo === c.value
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      {c.label}
                      {c.badge && <span className="text-[10px] font-bold">{c.badge}</span>}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {cycleDiscountText(ciclo)} no plano {cycleCfg.label.toLowerCase()}.
                </p>
              </div>
              {planoSelecionado === 'mei' ? (
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-sm leading-5">
                  <span className="block font-semibold">Apoio à NFS-e pelo Portal Nacional incluído</span>
                  <span className="block text-xs text-muted-foreground">Sem emissão integrada e sem módulo fiscal: você emite no site oficial do governo com os dados organizados da OS.</span>
                </div>
              ) : (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border p-3">
                <input
                  type="checkbox"
                  checked={notasFiscais}
                  onChange={(e) => setNotasFiscais(e.target.checked)}
                  data-testid="onboarding-addon-notas"
                  className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-primary"
                />
                <span className="text-sm leading-5">
                  <span className="block font-semibold">Incluir módulo de notas fiscais</span>
                  <span className="block text-xs text-muted-foreground">
                    + {formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)}/mês por CNPJ · contratado separadamente
                  </span>
                </span>
              </label>
              )}
              {plans.map((p) => {
                const pPrice = computePlanPrice(p.monthly_price, ciclo, false);
                return (
                <label
                  key={p.slug}
                  onClick={() => { setPlanoSelecionado(p.slug); if (p.slug === 'mei') setNotasFiscais(false); }}
                  className={`block cursor-pointer border rounded-lg p-3 transition-colors ${
                    planoSelecionado === p.slug
                      ? 'border-primary bg-primary/5'
                      : 'border-border/70 hover:border-primary/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold">{p.name}</div>
                      <div className="text-xs text-muted-foreground">{p.tagline}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-bold">
                        {formatPlanPrice(pPrice.total)} <span className="text-xs font-normal">{cyclePeriodLabel(ciclo)}</span>
                      </div>
                      <div className="text-xs text-muted-foreground">{peopleCountLabel(p.max_users)}</div>
                    </div>
                  </div>
                  <ul className="mt-2 grid gap-1 text-xs text-muted-foreground sm:grid-cols-2">
                    {p.catalog.youCan.map((feature) => (
                      <li key={feature} className="flex items-start gap-1.5">
                        <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {osLimitLabel(p.max_os_per_month)} · {p.catalog.notIncludedLabel}: {p.catalog.notIncluded.join(', ')}.
                  </p>
                </label>
                );
              })}
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Button variant="outline" onClick={() => setEtapa('perfil')} className="flex-1">
                  Voltar
                </Button>
                <Button onClick={() => setEtapa('pagamento')} className="flex-1">
                  Continuar para pagamento
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {etapa === 'pagamento' && (
          <Card>
            <CardHeader>
              <CardTitle>Pagamento da assinatura</CardTitle>
              <CardDescription>
                O teste grátis de 7 dias está disponível independentemente da escolha. Você pode pagar agora para
                ativar a assinatura ou pular e testar primeiro.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {selectedPlan && planPrice && totalPrice && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm leading-6">
                  <p className="font-semibold">Você escolheu o plano {selectedPlan.name}.</p>
                  <p className="text-muted-foreground">
                    Valor:{' '}
                    <strong className="text-foreground">
                      {formatPlanPrice(planPrice.planTotal)} {cyclePeriodLabel(ciclo)}
                    </strong>
                    {ciclo !== 'mensal' && ` (equivale a ${formatPlanPrice(planPrice.monthlyEquivalent)} por mês)`}.
                  </p>
                  <p className="text-muted-foreground">
                    Ciclo: {cycleCfg.label} ({cycleDiscountText(ciclo)} no plano).
                  </p>
                  {planoSelecionado !== 'mei' && notasFiscais && (
                    <>
                      <p className="text-muted-foreground">
                        Módulo de notas fiscais: + {formatPlanPrice(totalPrice.addonMonthly)} por mês (
                        {NOTAS_FISCAIS_MODULE.priceLabel}, contratado separadamente).
                      </p>
                      <p className="text-muted-foreground">
                        Total com módulo:{' '}
                        <strong className="text-foreground">
                          {formatPlanPrice(totalPrice.total)} {cyclePeriodLabel(ciclo)}
                        </strong>
                        {ciclo !== 'mensal' && ` (equivale a ${formatPlanPrice(totalPrice.monthlyEquivalent)} por mês)`}.
                      </p>
                    </>
                  )}
                  <p className="text-muted-foreground">
                    Inclui: {includedSummary(selectedPlan.max_users, selectedPlan.max_os_per_month)}.
                  </p>
                  <p className="text-muted-foreground">Teste inicial: 7 dias sem cartão.</p>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                No checkout você confere valor, ciclo e data de renovação antes de gerar a cobrança. O módulo de notas
                fiscais é contratado separadamente com o suporte.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button variant="outline" onClick={pularPagamento} disabled={loading} className="flex-1">
                  {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Pular pagamento (7 dias grátis)
                </Button>
                <Button onClick={irParaPagamento} disabled={loading} className="flex-1">
                  {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Pagar agora <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
