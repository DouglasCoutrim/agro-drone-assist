import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { useOrganization } from '@/hooks/useOrganization';
import { HostLink } from '@/components/routing/HostLink';
import { appUrlFor, loginUrlFor } from '@/lib/host-routing';
import { track } from '@/lib/analytics';
import { supabase } from '@/integrations/supabase/client';
import { LivreOSLogo } from '@/components/brand/LivreOSLogo';
import {
  ArrowRight, BarChart3, Check, ChevronDown, ClipboardList, DollarSign,
  FileCheck2, FileText, LayoutDashboard, Package, Receipt, ShieldCheck,
  ShoppingBag, Sparkles, Users, Wrench, X,
} from 'lucide-react';

interface Plan {
  id: string;
  name: string;
  slug: string;
  monthly_price: number;
  max_users: number;
  max_os_per_month?: number;
}

const APP_URL = 'https://app.livreos.net';
const PUBLIC_PLAN_SLUGS = ['bronze', 'prata', 'ouro'] as const;

const FALLBACK_PLANS: Plan[] = [
  { id: 'bronze', name: 'Essencial', slug: 'bronze', monthly_price: 79.9, max_users: 2, max_os_per_month: 30 },
  { id: 'prata', name: 'Profissional', slug: 'prata', monthly_price: 149.9, max_users: 5, max_os_per_month: 100 },
  { id: 'ouro', name: 'Escala', slug: 'ouro', monthly_price: 299.9, max_users: 15, max_os_per_month: -1 },
];

const PLAN_DETAILS: Record<string, { eyebrow: string; description: string; features: string[]; notIncluded: string[] }> = {
  bronze: {
    eyebrow: 'Para começar com clareza',
    description: 'Organize sua empresa, venda sem planilhas e tenha os dados importantes em um só lugar.',
    features: ['Clientes, produtos e serviços', 'Estoque e peças', 'Vendas e orçamentos', 'Ordens de Serviço para atendimentos', 'Painel e relatórios básicos', '2 pessoas da equipe'],
    notIncluded: ['Financeiro completo', 'Notas fiscais e integrações'],
  },
  prata: {
    eyebrow: 'O mais escolhido',
    description: 'Para empresas com equipe, vendas recorrentes e necessidade de acompanhar o dinheiro que entra e sai.',
    features: ['Tudo do Essencial', '5 pessoas da equipe', 'Até 100 Ordens de Serviço por mês', 'Contas a receber e cobranças', 'Relatórios financeiros', 'Anexos, checklists e etiquetas', 'Histórico completo dos atendimentos'],
    notIncluded: ['Notas fiscais', 'WhatsApp oficial e marca própria'],
  },
  ouro: {
    eyebrow: 'Para crescer sem trocar de sistema',
    description: 'Mais pessoas, mais processos e recursos avançados para uma operação que já está crescendo.',
    features: ['Tudo do Profissional', '15 pessoas da equipe', 'Ordens de Serviço para o uso normal da empresa', 'Relatórios avançados', 'Propostas e pedidos de venda', 'Integrações dentro do limite contratado', 'Prioridade na análise de chamados'],
    notIncluded: ['Notas fiscais', 'WhatsApp oficial e implantação personalizada'],
  },
};

const FEATURES = [
  { icon: ShoppingBag, title: 'Venda sem retrabalho', desc: 'Registre vendas, pedidos, orçamentos e o histórico de cada cliente em um só fluxo.' },
  { icon: Package, title: 'Estoque sob controle', desc: 'Saiba o que entrou, saiu e precisa ser reposto antes que falte produto.' },
  { icon: DollarSign, title: 'Dinheiro mais claro', desc: 'Acompanhe valores a receber, cobranças, contas e movimentações da empresa.' },
  { icon: ClipboardList, title: 'Atendimentos organizados', desc: 'Use Ordens de Serviço para registrar visitas, manutenções, instalações e trabalhos.' },
  { icon: BarChart3, title: 'Decisões com dados', desc: 'Transforme a rotina em relatórios simples para entender o que está acontecendo.' },
  { icon: Users, title: 'Equipe alinhada', desc: 'Cada pessoa acessa somente o que precisa e sabe qual é o próximo passo.' },
];

const SEGMENTS = [
  { title: 'Lojas e comércio', text: 'Vendas, clientes, produtos, estoque e caixa em uma rotina simples.', icon: ShoppingBag },
  { title: 'Empresas agropecuárias', text: 'Produtos, pedidos, clientes e serviços organizados para a operação.', icon: Package },
  { title: 'Prestadores de serviço', text: 'Orçamentos, atendimentos, cobranças e histórico de cada cliente.', icon: Wrench },
  { title: 'Assistências técnicas', text: 'Ordens de Serviço, peças, equipamentos, garantia e acompanhamento.', icon: ClipboardList },
];

const COMPARISON = [
  ['Clientes, produtos e serviços', true, true, true],
  ['Estoque e peças', true, true, true],
  ['Vendas e orçamentos', true, true, true],
  ['Ordens de Serviço (atendimentos)', '30/mês', '100/mês', 'Uso normal'],
  ['Pessoas da equipe com acesso', '2', '5', '15'],
  ['Contas a receber e cobranças', false, true, true],
  ['Relatórios financeiros', false, true, true],
  ['Anexos, checklists e etiquetas', false, true, true],
  ['Propostas e pedidos de venda', false, false, true],
  ['Integrações com outros sistemas', false, false, 'Limite contratado'],
  ['Notas fiscais', 'Módulo adicional', 'Módulo adicional', 'Módulo adicional'],
  ['Prioridade na análise de chamados', false, false, true],
];

const FAQ = [
  ['Preciso cadastrar cartão para testar?', 'Não. Você começa com 7 dias de teste sem informar cartão. Antes do fim do período, o sistema explica como escolher uma assinatura.'],
  ['O LivreOS é só para assistência técnica?', 'Não. O núcleo atende lojas, empresas agropecuárias, prestadores de serviço e assistências técnicas. As Ordens de Serviço são opcionais para quem presta atendimentos.'],
  ['O que é uma Ordem de Serviço?', 'É o registro de um atendimento, visita, manutenção, instalação ou trabalho realizado para um cliente.'],
  ['O plano inclui notas fiscais?', 'As notas fiscais são contratadas em um módulo adicional por empresa. A quantidade incluída e os tipos de nota disponíveis aparecem antes da contratação.'],
  ['Posso trocar de plano depois?', 'Sim. Você pode mudar de plano conforme a equipe e o volume da empresa. O sistema informa o novo valor e os novos limites antes da confirmação.'],
  ['O que acontece depois do cadastro?', 'Você cria sua empresa, entra no painel e recebe orientação para cadastrar o primeiro cliente, produto ou atendimento.'],
  ['Como funciona o pagamento?', 'Após o teste, você poderá pagar pelos meios mostrados no checkout, como Pix, boleto ou cartão. O valor e a data de renovação ficam visíveis antes da confirmação.'],
  ['Posso cancelar?', 'Sim. O cancelamento impede a próxima renovação, conforme as condições da assinatura. Os dados da empresa não são apagados automaticamente.'],
];

function formatPrice(value: number) {
  return value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function PlanValue({ value }: { value: boolean | string }) {
  if (value === true) return <Check aria-label="Incluído" className="mx-auto h-4 w-4 text-primary" />;
  if (value === false) return <X aria-label="Não incluído" className="mx-auto h-4 w-4 text-muted-foreground/40" />;
  return <span className="text-xs font-medium text-muted-foreground">{value}</span>;
}

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[620px]">
      <div className="absolute -inset-8 rounded-[3rem] bg-primary/15 blur-3xl" />
      <Card className="relative overflow-hidden rounded-[1.5rem] border-primary/20 bg-background/95 shadow-2xl shadow-primary/15">
        <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-3">
          <div className="flex gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" /></div>
          <span className="text-[11px] font-semibold text-muted-foreground">Painel LivreOS</span>
          <div className="h-6 w-6 rounded-full bg-primary/10" />
        </div>
        <CardContent className="p-0">
          <div className="grid min-h-[335px] grid-cols-[132px_1fr]">
            <aside className="hidden border-r bg-muted/15 p-3 sm:block">
              <div className="mb-8 flex items-center gap-2"><div className="h-6 w-6 rounded-md bg-primary" /><span className="text-xs font-bold">LivreOS</span></div>
              <div className="space-y-1.5 text-[10px] text-muted-foreground"><div className="rounded-md bg-primary/10 px-2 py-2 font-semibold text-primary">Visão geral</div><div className="px-2 py-1.5">Vendas</div><div className="px-2 py-1.5">Atendimentos</div><div className="px-2 py-1.5">Estoque</div><div className="px-2 py-1.5">Financeiro</div></div>
            </aside>
            <div className="space-y-4 p-4 sm:p-6">
              <div className="flex items-start justify-between gap-3"><div><p className="text-[11px] text-muted-foreground">Visão geral da empresa</p><h3 className="mt-1 text-lg font-bold tracking-tight">Tudo o que importa, em um só lugar.</h3></div><div className="rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-semibold text-emerald-700">Atualizado</div></div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[['Vendas', 'R$ 12,8k'], ['Pedidos', '128'], ['Estoque', '94%'], ['A receber', 'R$ 4,2k']].map(([label, value]) => <div key={label} className="rounded-xl border bg-card p-2.5"><p className="text-[9px] text-muted-foreground">{label}</p><p className="mt-1 text-sm font-bold">{value}</p><div className="mt-2 h-1 rounded-full bg-primary/15"><div className="h-1 w-2/3 rounded-full bg-primary" /></div></div>)}</div>
              <div className="grid gap-3 sm:grid-cols-[1.35fr_1fr]">
                <div className="rounded-xl border p-3"><div className="mb-3 flex items-center justify-between"><span className="text-xs font-semibold">Movimentação</span><span className="text-[10px] text-primary">Este mês</span></div><div className="flex h-24 items-end gap-2">{[38, 56, 44, 72, 61, 86, 68, 94, 78, 88, 70, 100].map((height, index) => <div key={index} className="flex-1 rounded-t bg-primary/20" style={{ height: `${height}%` }}><div className="h-1/2 w-full rounded-t bg-primary/70" /></div>)}</div></div>
                <div className="rounded-xl border p-3"><span className="text-xs font-semibold">Ações rápidas</span><div className="mt-3 space-y-2">{[['Nova venda', ShoppingBag], ['Novo cliente', Users], ['Novo atendimento', ClipboardList]].map(([label, Icon]) => { const ActionIcon = Icon as typeof ShoppingBag; return <div key={String(label)} className="flex items-center gap-2 rounded-lg bg-muted/40 px-2 py-2 text-[10px] font-medium"><ActionIcon className="h-3.5 w-3.5 text-primary" />{String(label)}<ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" /></div>; })}</div></div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="absolute -bottom-5 -left-4 hidden items-center gap-3 rounded-xl border bg-background p-3 shadow-xl sm:flex"><div className="rounded-lg bg-emerald-500/10 p-2 text-emerald-600"><Check className="h-4 w-4" /></div><div><p className="text-[10px] text-muted-foreground">Rotina da equipe</p><p className="text-xs font-semibold">Tudo acompanhado</p></div></div>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const { isPlatformAdmin } = useOrganization();
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const loginHref = loginUrlFor(hostname);
  const appEntryHref = appUrlFor(hostname, '/');

  useEffect(() => {
    document.title = 'LivreOS | Gestão simples para sua empresa';
    const description = 'Controle vendas, clientes, estoque, financeiro e atendimentos em um sistema simples para sua empresa.';
    const setMeta = (selector: string, attribute: string, value: string) => {
      let element = document.querySelector(selector);
      if (!element) { element = document.createElement('meta'); document.head.appendChild(element); }
      element.setAttribute(attribute, value);
    };
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', 'LivreOS | Gestão simples para sua empresa');
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', 'https://www.livreos.net/');
    setMeta('meta[property="og:type"]', 'content', 'website');
    setMeta('meta[property="og:site_name"]', 'content', 'LivreOS');
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.appendChild(canonical); }
    canonical.href = 'https://www.livreos.net/';
    track({ name: 'landing_view', params: {} });

    supabase.from('subscription_plans').select('id,name,slug,monthly_price,max_users,max_os_per_month').eq('active', true).in('slug', [...PUBLIC_PLAN_SLUGS]).then(({ data }) => {
      const validPlans = ((data as Plan[]) || []).filter((plan) => PUBLIC_PLAN_SLUGS.includes(String(plan.slug).toLowerCase() as typeof PUBLIC_PLAN_SLUGS[number]));
      setPlans(FALLBACK_PLANS.map((fallback) => validPlans.find((plan) => String(plan.slug).toLowerCase() === fallback.slug) || fallback));
    });
  }, []);

  const dashboardPath = isPlatformAdmin ? '/admin/dashboard' : '/dashboard';

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-50 border-b border-border/60 bg-background/85 backdrop-blur-xl">
        <div className="container mx-auto flex h-16 items-center justify-between px-4 lg:h-[76px]">
          <a href="https://www.livreos.net/" aria-label="LivreOS - início"><LivreOSLogo size="sm" tone="onLight" /></a>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex"><a href="#recursos" className="transition-colors hover:text-foreground">Recursos</a><a href="#para-quem" className="transition-colors hover:text-foreground">Para quem é</a><a href="#planos" className="transition-colors hover:text-foreground">Planos</a><a href="#comparativo" className="transition-colors hover:text-foreground">Compare</a><a href="#duvidas" className="transition-colors hover:text-foreground">Dúvidas</a></nav>
          <div className="flex items-center gap-2">{user ? <Button asChild size="sm"><HostLink to={appEntryHref}>Acessar sistema</HostLink></Button> : <><Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><a href={loginHref}>Entrar</a></Button><Button asChild size="sm"><Link to="/cadastro-empresa">Começar grátis <ArrowRight className="ml-1 h-3.5 w-3.5" /></Link></Button></>}</div>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b bg-[radial-gradient(circle_at_12%_8%,hsl(var(--primary)/.18),transparent_34%),radial-gradient(circle_at_90%_18%,hsl(var(--primary)/.1),transparent_32%)]">
          <div className="container mx-auto grid items-center gap-14 px-4 py-16 lg:grid-cols-[.9fr_1.1fr] lg:gap-10 lg:py-24">
            <div className="max-w-xl"><Badge variant="outline" className="mb-6 gap-1.5 rounded-full border-primary/25 bg-primary/5 px-3 py-1 text-primary"><Sparkles className="h-3.5 w-3.5" /> Feito para a rotina real da sua empresa</Badge><h1 className="text-4xl font-bold leading-[1.02] tracking-tight sm:text-5xl lg:text-[4.45rem]">Sua empresa organizada.<br /><span className="text-primary">Seu próximo passo mais fácil.</span></h1><p className="mt-6 max-w-lg text-lg leading-8 text-muted-foreground">Vendas, clientes, estoque, dinheiro e atendimentos em um só lugar. O LivreOS acompanha sua empresa do primeiro cadastro ao crescimento da equipe.</p><div className="mt-8 flex flex-col gap-3 sm:flex-row"><Button asChild size="lg" className="h-12 gap-2 px-6 shadow-lg shadow-primary/20"><Link to="/cadastro-empresa">Começar 7 dias grátis <ArrowRight className="h-4 w-4" /></Link></Button><Button asChild size="lg" variant="outline" className="h-12 px-6"><a href="#planos">Ver planos e recursos</a></Button></div><div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" /> Sem cartão no teste</span><span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" /> Cancele quando quiser</span><span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" /> Comece em minutos</span></div></div>
            <ProductPreview />
          </div>
        </section>

        <section id="para-quem" className="border-b py-16 lg:py-20"><div className="container mx-auto px-4"><div className="mb-10 max-w-2xl"><p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-primary">Um sistema para vários negócios</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Você começa com o que precisa e cresce sem trocar de sistema.</h2><p className="mt-4 text-muted-foreground">A base é simples para qualquer empresa. Os recursos de atendimento, Ordem de Serviço e operação técnica entram quando fizerem sentido para sua rotina.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{SEGMENTS.map(({ title, text, icon: Icon }) => <Card key={title} className="group border-border/70 transition-all hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5"><CardContent className="p-5"><div className="mb-8 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></div><h3 className="font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p></CardContent></Card>)}</div></div></section>

        <section id="recursos" className="border-b bg-muted/20 py-16 lg:py-20"><div className="container mx-auto px-4"><div className="mx-auto mb-12 max-w-2xl text-center"><Badge variant="outline" className="mb-4">Tudo conectado</Badge><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Menos retrabalho. Mais clareza para decidir.</h2><p className="mt-4 text-muted-foreground">Você não precisa abrir cinco planilhas para descobrir o que aconteceu na sua empresa.</p></div><div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">{FEATURES.map(({ icon: Icon, title, desc }) => <div key={title} className="flex gap-4"><div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-background text-primary shadow-sm ring-1 ring-border/70"><Icon className="h-5 w-5" /></div><div><h3 className="font-semibold">{title}</h3><p className="mt-1.5 text-sm leading-6 text-muted-foreground">{desc}</p></div></div>)}</div><div className="mx-auto mt-14 grid max-w-4xl gap-3 sm:grid-cols-3"><div className="rounded-2xl border bg-background p-5"><ShieldCheck className="h-5 w-5 text-primary" /><p className="mt-3 font-semibold">Cada pessoa vê o que precisa</p><p className="mt-1 text-sm text-muted-foreground">Acessos organizados por função.</p></div><div className="rounded-2xl border bg-background p-5"><LayoutDashboard className="h-5 w-5 text-primary" /><p className="mt-3 font-semibold">Acesse de qualquer lugar</p><p className="mt-1 text-sm text-muted-foreground">Sistema web para computador e celular.</p></div><div className="rounded-2xl border bg-background p-5"><Receipt className="h-5 w-5 text-primary" /><p className="mt-3 font-semibold">Saiba o que está acontecendo</p><p className="mt-1 text-sm text-muted-foreground">Painel, alertas e relatórios.</p></div></div></div></section>

        <section id="planos" className="border-b py-16 lg:py-24"><div className="container mx-auto px-4"><div className="mx-auto mb-12 max-w-2xl text-center"><p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-primary">Planos claros</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Escolha o tamanho da sua operação.</h2><p className="mt-4 text-muted-foreground">Todos começam com 7 dias grátis. Veja exatamente o que está incluído antes de escolher.</p></div><div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-3">{plans.map((plan) => { const details = PLAN_DETAILS[plan.slug] || PLAN_DETAILS.bronze; const featured = plan.slug === 'prata'; return <Card key={plan.id} className={`relative flex flex-col ${featured ? 'border-primary shadow-xl shadow-primary/10 lg:-translate-y-2' : 'border-border/70'}`}>{featured && <Badge className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full px-4">Mais escolhido</Badge>}<CardContent className="flex h-full flex-col p-6 sm:p-7"><div><p className="text-xs font-semibold uppercase tracking-[.14em] text-primary">{details.eyebrow}</p><h3 className="mt-3 text-2xl font-bold">{plan.name}</h3><p className="mt-2 min-h-16 text-sm leading-6 text-muted-foreground">{details.description}</p><div className="mt-5 flex items-baseline gap-1"><span className="text-4xl font-bold tracking-tight">R$ {formatPrice(Number(plan.monthly_price))}</span><span className="text-sm text-muted-foreground">/mês</span></div><div className="mt-2 rounded-lg bg-muted/60 px-3 py-2 text-xs font-medium">{plan.max_users === -1 ? 'Pessoas ilimitadas' : `${plan.max_users} pessoas da equipe`} · {plan.max_os_per_month === -1 ? 'Uso normal da empresa' : `${plan.max_os_per_month} atendimentos/mês`}</div></div><Button asChild className="mt-6 w-full" variant={featured ? 'default' : 'outline'}><Link to={`/cadastro-empresa?plan=${encodeURIComponent(plan.slug)}`}>{featured ? 'Começar pelo Profissional' : `Escolher ${plan.name}`} <ArrowRight className="ml-2 h-4 w-4" /></Link></Button><div className="my-6 h-px bg-border" /><p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Você terá</p><ul className="space-y-3 text-sm">{details.features.map((feature) => <li key={feature} className="flex items-start gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span>{feature}</span></li>)}</ul><div className="mt-5 border-t pt-4"><p className="text-xs font-semibold text-muted-foreground">Não inclui</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{details.notIncluded.join(' · ')}</p></div></CardContent></Card>; })}</div><div className="mx-auto mt-8 flex max-w-4xl items-start gap-3 rounded-2xl border border-primary/20 bg-primary/5 p-5 text-sm"><FileText className="mt-0.5 h-5 w-5 shrink-0 text-primary" /><p className="leading-6 text-muted-foreground"><strong className="text-foreground">Notas fiscais:</strong> emissão e consulta de notas fiscais são contratadas em um módulo adicional por empresa, com a quantidade incluída informada antes da contratação.</p></div></div></section>

        <section id="comparativo" className="border-b bg-muted/20 py-16 lg:py-20"><div className="container mx-auto px-4"><div className="mx-auto mb-10 max-w-2xl text-center"><p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-primary">Compare sem dúvida</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Veja todos os recursos de cada plano.</h2><p className="mt-4 text-muted-foreground">Nada de descobrir uma limitação somente depois de contratar.</p></div><div className="mx-auto max-w-5xl overflow-x-auto rounded-2xl border bg-background shadow-sm"><table className="w-full min-w-[720px] text-left text-sm"><thead><tr className="border-b bg-muted/60"><th className="p-4 font-semibold">Recurso</th><th className="p-4 text-center font-semibold">Essencial</th><th className="bg-primary/5 p-4 text-center font-semibold text-primary">Profissional</th><th className="p-4 text-center font-semibold">Escala</th></tr></thead><tbody>{COMPARISON.map(([label, bronze, prata, ouro], index) => <tr key={String(label)} className={index % 2 === 1 ? 'bg-muted/20' : ''}><td className="p-4 font-medium">{String(label)}</td><td className="p-4 text-center"><PlanValue value={bronze as boolean | string} /></td><td className="bg-primary/[0.025] p-4 text-center"><PlanValue value={prata as boolean | string} /></td><td className="p-4 text-center"><PlanValue value={ouro as boolean | string} /></td></tr>)}</tbody></table></div><div className="mt-5 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground"><span className="flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-primary" /> Incluído</span><span className="flex items-center gap-1.5"><X className="h-3.5 w-3.5" /> Não incluído</span><span>Os limites aparecem antes da contratação.</span></div></div></section>

        <section className="border-b py-16 lg:py-20"><div className="container mx-auto grid max-w-5xl gap-6 px-4 md:grid-cols-3"><div className="rounded-2xl border bg-background p-6"><FileCheck2 className="h-6 w-6 text-primary" /><p className="mt-5 text-lg font-bold">1. Crie sua empresa</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Comece o teste em poucos minutos, sem cartão.</p></div><div className="rounded-2xl border bg-background p-6"><LayoutDashboard className="h-6 w-6 text-primary" /><p className="mt-5 text-lg font-bold">2. Organize sua rotina</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Cadastre clientes, produtos e o que sua empresa vende ou realiza.</p></div><div className="rounded-2xl border bg-background p-6"><BarChart3 className="h-6 w-6 text-primary" /><p className="mt-5 text-lg font-bold">3. Tome decisões melhores</p><p className="mt-2 text-sm leading-6 text-muted-foreground">Acompanhe vendas, estoque, dinheiro e atendimentos.</p></div></div></section>

        <section id="duvidas" className="bg-muted/20 py-16 lg:py-20"><div className="container mx-auto grid max-w-5xl gap-12 px-4 lg:grid-cols-[.72fr_1.28fr] lg:gap-20"><div><p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-primary">Dúvidas frequentes</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Tudo explicado antes de começar.</h2><p className="mt-4 text-muted-foreground">Você conhece o produto, o plano e o próximo passo antes de informar seus dados.</p><Button asChild variant="outline" className="mt-6"><Link to="/cadastro-empresa">Criar minha conta <ArrowRight className="ml-2 h-4 w-4" /></Link></Button></div><div className="space-y-3">{FAQ.map(([question, answer]) => <details key={question} className="group rounded-xl border bg-background px-5 py-4"><summary className="flex cursor-pointer list-none items-center justify-between gap-5 font-medium">{question}<ChevronDown className="h-4 w-4 shrink-0 text-primary transition-transform group-open:rotate-180" /></summary><p className="pr-8 pt-3 text-sm leading-6 text-muted-foreground">{answer}</p></details>)}</div></div></section>

        <section className="px-4 py-16 lg:py-20"><div className="container mx-auto overflow-hidden rounded-[2rem] bg-primary px-6 py-14 text-center text-primary-foreground shadow-2xl shadow-primary/20 sm:px-12"><div className="mx-auto max-w-2xl"><p className="mb-3 text-sm font-semibold uppercase tracking-[.18em] text-primary-foreground/70">Comece hoje</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Sua empresa merece uma rotina mais simples.</h2><p className="mx-auto mt-4 max-w-xl text-primary-foreground/80">Teste o LivreOS por 7 dias, veja o que faz sentido para sua operação e escolha com clareza.</p><Button asChild size="lg" variant="secondary" className="mt-8 h-12 gap-2 px-7"><Link to="/cadastro-empresa">Começar 7 dias grátis <ArrowRight className="h-4 w-4" /></Link></Button></div></div></section>
      </main>

      <footer className="border-t py-8"><div className="container mx-auto flex flex-col items-center justify-between gap-4 px-4 text-sm text-muted-foreground sm:flex-row"><div className="flex items-center gap-3"><LivreOSLogo size="xs" tone="onLight" /><span>© {new Date().getFullYear()} LivreOS</span></div><div className="flex gap-5"><a href={loginHref} className="hover:text-foreground">Entrar no sistema</a><Link to="/cadastro-empresa" className="hover:text-foreground">Começar teste</Link></div></div></footer>
    </div>
  );
}
