import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, Rocket, CheckCircle2, ArrowRight } from 'lucide-react';

interface Plan {
  id: string;
  name: string;
  slug: string;
  monthly_price: number;
  max_users: number;
  max_os_per_month: number;
}

const PUBLIC_PLAN_SLUGS = ['bronze', 'prata', 'ouro'] as const;

export default function Onboarding() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [checkoutToken, setCheckoutToken] = useState<string | null>(null);
  const [empresa, setEmpresa] = useState('');
  const [planoSelecionado, setPlanoSelecionado] = useState<string>('bronze');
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
    if (plano && PUBLIC_PLAN_SLUGS.includes(plano as any)) setPlanoSelecionado(plano);

    supabase.from('subscription_plans' as any)
      .select('*')
      .eq('active', true)
      .in('slug', [...PUBLIC_PLAN_SLUGS])
      .order('monthly_price')
      .then(({ data }) => {
        const valid = ((data as any) || []).filter((p: Plan) =>
          PUBLIC_PLAN_SLUGS.includes(p.slug as typeof PUBLIC_PLAN_SLUGS[number])
        );
        setPlans(valid);
      });
  }, [searchParams]);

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
      toast.success('Conta criada! Você tem 7 dias grátis para testar tudo.');
      navigate('/dashboard');
    } catch (e: any) {
      toast.error(e?.message || 'Erro ao concluir o cadastro');
    } finally {
      setLoading(false);
    }
  };

  const formatPrice = (value: number) =>
    value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (etapa === 'concluido') {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <Card className="w-full max-w-md text-center">
          <CardContent className="p-8">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-4" />
            <CardTitle>Conta criada com sucesso!</CardTitle>
            <p className="text-muted-foreground mb-6">
              Sua empresa está pronta. Você tem 7 dias grátis para testar todos os módulos.
            </p>
            <Button className="w-full" onClick={irParaDashboard}>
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
                  <li>✓ Acesso a todos os módulos do plano escolhido</li>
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
                  <Input value={empresa} onChange={(e) => setEmpresa(e.target.value)} disabled />
                </div>
                <div>
                  <Label>Plano selecionado</Label>
                  <Input
                    value={planos.find((p) => p.slug === planoSelecionado)?.name || planoSelecionado}
                    onChange={(e) => setPlanoSelecionado(e.target.value)}
                    disabled
                  />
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
                Todos os planos incluem 7 dias grátis. Você pode mudar a qualquer momento.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {plans.map((p) => {
                const details: Record<string, { description: string; features: string[] }> = {
                  bronze: {
                    description: 'O essencial para organizar vendas, clientes e estoque.',
                    features: ['2 usuários', '30 OS/mês', 'Clientes, Estoque, Orçamentos'],
                  },
                  prata: {
                    description: 'Para equipes que precisam de financeiro e cobranças.',
                    features: ['5 usuários', '100 OS/mês', 'Financeiro, Cobranças, WhatsApp'],
                  },
                  ouro: {
                    description: 'Para operações com volume e processos avançados.',
                    features: ['10 usuários', 'OS ilimitadas', 'API REST, White-label, Suporte prioritário'],
                  },
                };
                const d = details[p.slug] || details.bronze;
                return (
                  <label
                    key={p.id}
                    onClick={() => setPlanoSelecionado(p.slug)}
                    className={`cursor-pointer border rounded-lg p-3 transition-colors ${
                      planoSelecionado === p.slug
                        ? 'border-primary bg-primary/5'
                        : 'border-border/70 hover:border-primary/50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-semibold">{p.name}</div>
                        <div className="text-xs text-muted-foreground">{d.description}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold">R$ {formatPrice(p.monthly_price)}/mês</div>
                        <div className="text-xs text-muted-foreground">
                          {p.max_users === -1 ? 'Usuários ilimitados' : `${p.max_users} usuários`}
                        </div>
                      </div>
                    </div>
                    <ul className="mt-2 text-xs text-muted-foreground space-y-1">
                      {d.features.map((f) => (
                        <li key={f} className="flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3 text-primary" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  </label>
                );
              })}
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
                Escolha como deseja prosseguir. O teste grátis de 7 dias está disponível independentemente da escolha.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Badge variant="outline" className="mb-2">
                  Plano: {planos.find((p) => p.slug === planoSelecionado)?.name || planoSelecionado}
                </Badge>
                <p className="text-sm text-muted-foreground">
                  Você pode pagar agora para ativar a assinatura imediatamente, ou pular e usar os 7 dias grátis.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 pt-4">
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
