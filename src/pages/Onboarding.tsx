import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, CheckCircle2, ArrowRight } from 'lucide-react';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import {
  formatPlanPrice,
  includedSummary,
  isPublicPlanSlug,
  osLimitLabel,
  peopleCountLabel,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';

export default function Onboarding() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const { plans } = usePublicPlans();
  const [checkoutToken, setCheckoutToken] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [planoSelecionado, setPlanoSelecionado] = useState<PublicPlanSlug>('bronze');
  const [etapa, setEtapa] = useState<'boas-vindas' | 'dados' | 'plano' | 'pagamento' | 'concluido'>('boas-vindas');

  useEffect(() => {
    // Recupera dados do cadastro se vieram por query params
    const token = searchParams.get('checkout_token');
    if (token) {
      setCheckoutToken(token);
    }
    const emp = searchParams.get('empresa');
    if (emp) setEmpresa(emp);
    const plano = searchParams.get('plano');
    if (isPublicPlanSlug(plano)) setPlanoSelecionado(plano);
  }, [searchParams]);

  const selectedPlan = plans.find((plan) => plan.slug === planoSelecionado) ?? plans[0];

  const irParaDashboard = () => {
    navigate('/dashboard');
  };

  const irParaPagamento = () => {
    if (!checkoutToken) {
      toast.error('Token de pagamento não encontrado.');
      return;
    }
    navigate(`/checkout-publico/${checkoutToken}`);
  };

  const pularPagamento = async () => {
    setLoading(true);
    try {
      // A organização já está em trial por 7 dias (criada pelo signup-tenant).
      // Apenas redireciona para o dashboard.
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
            <Button className="w-full mt-6" onClick={irParaDashboard}>
              Acessar painel <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-2xl">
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
                <Button variant="outline" onClick={() => setEtapa('dados')} className="flex-1">
                  Configurar agora
                </Button>
                <Button onClick={() => setEtapa('concluido')} className="flex-1">
                  Pular e acessar painel
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {etapa === 'dados' && (
          <Card>
            <CardHeader>
              <CardTitle>Dados da empresa</CardTitle>
              <CardDescription>Confirme os dados da sua empresa.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <Label>Nome da empresa</Label>
                  <Input value={empresa} disabled />
                </div>
                <div>
                  <Label>Plano selecionado</Label>
                  <Input value={selectedPlan?.name ?? 'Essencial'} disabled />
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Button variant="outline" onClick={() => setEtapa('boas-vindas')} className="flex-1">
                  Voltar
                </Button>
                <Button onClick={() => setEtapa('plano')} className="flex-1">
                  Continuar
                </Button>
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
              {plans.map((p) => (
                <label
                  key={p.slug}
                  onClick={() => setPlanoSelecionado(p.slug)}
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
                      <div className="font-bold">{formatPlanPrice(p.monthly_price)}/mês</div>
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
              ))}
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
                <Button variant="outline" onClick={() => setEtapa('dados')} className="flex-1">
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
              {selectedPlan && (
                <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm leading-6">
                  <p className="font-semibold">Você escolheu o plano {selectedPlan.name}.</p>
                  <p className="text-muted-foreground">
                    Valor: <strong className="text-foreground">{formatPlanPrice(selectedPlan.monthly_price)} por mês</strong>.
                  </p>
                  <p className="text-muted-foreground">
                    Inclui: {includedSummary(selectedPlan.max_users, selectedPlan.max_os_per_month)}.
                  </p>
                  <p className="text-muted-foreground">Teste inicial: 7 dias sem cartão.</p>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                No checkout você confere valor, ciclo e data de renovação antes de gerar a cobrança.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button variant="outline" onClick={pularPagamento} disabled={loading} className="flex-1">
                  {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                  Pular pagamento (7 dias grátis)
                </Button>
                <Button onClick={irParaPagamento} className="flex-1">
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
