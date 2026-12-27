import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { HostLink } from '@/components/routing/HostLink';
import { appUrlFor, loginUrlFor } from '@/lib/host-routing';
import { useAuth } from '@/hooks/useAuth';
import { usePublicPlans } from '@/hooks/usePublicPlans';
import { useSiteConfig } from '@/hooks/useSiteConfig';
import { instagramUrl, whatsappUrl } from '@/lib/site-config';
import { PlanComparison } from '@/components/plans/PlanComparison';
import {
  BILLING_CYCLES,
  FEATURE_GLOSSARY,
  NOTAS_FISCAIS_INFO,
  NOTAS_FISCAIS_MODULE,
  PUBLIC_FAQ,
  SYSTEM_EXPLANATION,
  computePlanPrice,
  cycleDiscountText,
  formatPlanPrice,
  osLimitLabel,
  peopleCountLabel,
  type BillingCycle,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';
import { cn } from '@/lib/utils';
import { track } from '@/lib/analytics';
import { LivreOSLogo } from '@/components/brand/LivreOSLogo';
import {
  ArrowRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
  ChevronDown,
  ClipboardList,
  FileText,
  Instagram,
  LayoutDashboard,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Receipt,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react';

const SEGMENTS = [
  { title: 'Lojas e comércio', text: 'Venda, estoque, clientes e caixa com menos retrabalho.', icon: ShoppingBag },
  { title: 'Empresas agropecuárias', text: 'Produtos, pedidos e relacionamento com o produtor organizados.', icon: Package },
  { title: 'Prestadores de serviço', text: 'Propostas, agenda, atendimento e financeiro em um só fluxo.', icon: Wrench },
  { title: 'Assistências técnicas', text: 'Ordens de serviço, peças e histórico de cada equipamento.', icon: ClipboardList },
];

const PILLARS = [
  {
    icon: Boxes,
    title: 'Base única de dados',
    text: 'Cadastre produto, cliente ou serviço uma vez. Todos os módulos enxergam a mesma informação, sem duplicar cadastros.',
  },
  {
    icon: Zap,
    title: 'Ative sob demanda',
    text: 'Comece com o que a operação precisa hoje e ligue novos módulos quando fizer sentido. Sem trocar de sistema para crescer.',
  },
  {
    icon: ShieldCheck,
    title: 'Acesso controlado',
    text: 'Cada pessoa vê o que precisa. Permissões por perfil e por módulo, com histórico de alterações para auditar quando quiser.',
  },
];

const MODULES_LEFT = [
  { icon: ShoppingBag, label: 'Vendas e PDV' },
  { icon: Package, label: 'Estoque' },
  { icon: Wallet, label: 'Financeiro' },
  { icon: Receipt, label: 'Cobranças' },
];

const MODULES_RIGHT = [
  { icon: Users, label: 'Clientes' },
  { icon: ClipboardList, label: 'Ordens de serviço' },
  { icon: FileText, label: 'Notas fiscais (à parte)' },
  { icon: BarChart3, label: 'Relatórios' },
];

/** Revela o bloco com um fade-up discreto quando entra na viewport. */
function Reveal({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -40px 0px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className={cn('lp-reveal', visible && 'is-visible', className)} style={{ transitionDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

function ModuleChip({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-[#06201a]/80 px-4 py-3 text-sm font-medium text-emerald-50/90 backdrop-blur transition-colors hover:border-emerald-300/25 hover:bg-[#08281f]">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-400/10 text-emerald-300">
        <Icon className="h-4 w-4" />
      </span>
      {label}
    </div>
  );
}

function BentoCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children: ReactNode }) {
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-950/[0.08] bg-white p-6 shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)] transition-all duration-300 hover:-translate-y-1 hover:border-emerald-600/25 hover:shadow-[0_34px_70px_-34px_rgba(4,120,87,0.4)] sm:p-7">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/10">
        <Icon className="h-5 w-5" />
      </span>
      <h3 className="mt-5 text-base font-semibold tracking-tight text-[#06231a] sm:text-lg">{title}</h3>
      <p className="mt-1.5 text-sm leading-6 text-slate-600">{text}</p>
      <div className="mt-6 flex flex-1 flex-col justify-end">{children}</div>
    </div>
  );
}

function SalesVisual() {
  return (
    <div className="rounded-xl border border-emerald-900/10 bg-[#03140f] p-4 text-emerald-50 shadow-inner">
      <div className="flex items-center justify-between text-[10px] text-emerald-100/45">
        <span>PDV · Nova venda</span>
        <span className="font-mono">#VND-00241</span>
      </div>
      <div className="mt-3 space-y-1.5">
        <div className="flex items-center justify-between rounded-lg bg-white/[0.05] px-3 py-2 text-[11px]">
          <span className="text-emerald-50/85">Correia dentada GT2</span>
          <span className="font-semibold">R$ 89,90</span>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-white/[0.05] px-3 py-2 text-[11px]">
          <span className="text-emerald-50/85">Serviço de instalação</span>
          <span className="font-semibold">R$ 150,00</span>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3">
        <span className="text-[10px] text-emerald-100/45">Total · Pix</span>
        <span className="text-base font-bold text-lime-300">R$ 239,90</span>
      </div>
    </div>
  );
}

function StockVisual() {
  const items = [
    { name: 'Correias GT2', pct: 84, tone: 'from-emerald-400 to-emerald-300' },
    { name: 'Hélices 30"', pct: 58, tone: 'from-emerald-400 to-emerald-300' },
    { name: 'Baterias 6S', pct: 22, tone: 'from-amber-400 to-amber-300' },
  ];
  return (
    <div className="rounded-xl border border-emerald-950/[0.06] bg-[#f4f9f6] p-4">
      <div className="space-y-3">
        {items.map((item) => (
          <div key={item.name}>
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#06231a]">{item.name}</span>
              <span className="tabular-nums text-slate-500">{item.pct}%</span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-emerald-950/[0.06]">
              <div className={`h-full rounded-full bg-gradient-to-r ${item.tone}`} style={{ width: `${item.pct}%` }} />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/20 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-800">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> 3 itens abaixo do mínimo
      </div>
    </div>
  );
}

function FinanceVisual() {
  const bars = [42, 58, 50, 72, 64, 86, 78, 96];
  return (
    <div className="rounded-xl border border-emerald-950/[0.06] bg-[#f4f9f6] p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-slate-500">Entradas x saídas</span>
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Saldo positivo</span>
      </div>
      <div className="mt-3 flex h-16 items-end gap-1.5">
        {bars.map((h, i) => (
          <div key={i} className="flex h-full flex-1 items-end gap-0.5">
            <div className="w-1/2 rounded-t bg-emerald-500/80" style={{ height: `${h}%` }} />
            <div className="w-1/2 rounded-t bg-emerald-950/15" style={{ height: `${Math.max(18, h - 28)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-emerald-950/[0.06]">
          <p className="text-slate-500">A receber</p>
          <p className="mt-0.5 font-bold text-[#06231a]">R$ 12,4k</p>
        </div>
        <div className="rounded-lg bg-white px-2.5 py-2 ring-1 ring-emerald-950/[0.06]">
          <p className="text-slate-500">A pagar</p>
          <p className="mt-0.5 font-bold text-[#06231a]">R$ 5,1k</p>
        </div>
      </div>
    </div>
  );
}

function OsVisual() {
  const steps = [
    { label: 'Recebido', done: true, active: false },
    { label: 'Diagnóstico', done: true, active: false },
    { label: 'Em reparo', done: false, active: true },
    { label: 'Entregue', done: false, active: false },
  ];
  return (
    <div className="rounded-xl border border-emerald-950/[0.06] bg-[#f4f9f6] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-slate-500">OS-1042 · Troca de correia</span>
        <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">Em reparo</span>
      </div>
      <ol className="mt-4">
        {steps.map((step, index) => (
          <li key={step.label} className="relative flex items-center gap-3 pb-3 last:pb-0">
            {index < steps.length - 1 && (
              <span className={cn('absolute left-[6px] top-4 h-full w-px', step.done ? 'bg-emerald-400/70' : 'bg-emerald-950/10')} />
            )}
            <span
              className={cn(
                'relative z-10 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2',
                step.active ? 'border-emerald-600 bg-emerald-500' : step.done ? 'border-emerald-600 bg-emerald-600' : 'border-emerald-950/15 bg-white',
              )}
            >
              {step.done && <Check className="h-2 w-2 text-white" />}
            </span>
            <span className={cn('text-[11px]', step.active ? 'font-semibold text-[#06231a]' : step.done ? 'text-slate-600' : 'text-slate-400')}>
              {step.label}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function ClientsVisual() {
  const clients = [
    { initials: 'MF', name: 'Maria Ferreira', detail: 'Última compra há 3 dias', tone: 'bg-emerald-100 text-emerald-800' },
    { initials: 'JS', name: 'João Souza', detail: 'Orçamento em aberto', tone: 'bg-sky-100 text-sky-800' },
    { initials: 'AC', name: 'Agro Campo Ltda', detail: 'Cliente desde 2024', tone: 'bg-lime-100 text-lime-800' },
  ];
  return (
    <div className="space-y-2">
      {clients.map((client) => (
        <div key={client.name} className="flex items-center gap-3 rounded-xl border border-emerald-950/[0.06] bg-[#f4f9f6] px-3 py-2.5">
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[10px] font-bold', client.tone)}>
            {client.initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#06231a]">{client.name}</p>
            <p className="truncate text-[10px] text-slate-500">{client.detail}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function DashboardMockup() {
  const bars = [38, 52, 46, 68, 58, 80, 66, 92, 74, 88, 70, 96];
  const sideItems = [LayoutDashboard, ShoppingBag, Package, Wallet, Users, ClipboardList, BarChart3];
  return (
    <div className="relative mx-auto w-full max-w-[600px] lg:max-w-none">
      <div aria-hidden className="lp-glow pointer-events-none absolute -inset-10 rounded-full bg-emerald-500/20 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -right-8 top-10 h-40 w-40 rounded-full bg-lime-300/20 blur-3xl" />

      <div className="relative overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#071c16]/95 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.9)] ring-1 ring-black/40 backdrop-blur-xl">
        <div className="flex items-center gap-3 border-b border-white/[0.06] bg-white/[0.02] px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
          </div>
          <div className="mx-auto flex items-center gap-1.5 rounded-md bg-white/[0.04] px-3 py-1 text-[10px] text-emerald-100/50">
            <Lock className="h-2.5 w-2.5" /> app.livreos.net/dashboard
          </div>
        </div>

        <div className="grid grid-cols-[48px_1fr] sm:grid-cols-[56px_1fr]">
          <aside className="flex flex-col items-center gap-2 border-r border-white/[0.06] bg-black/20 py-4">
            <span className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-green-600 text-[11px] font-black text-emerald-950">
              L
            </span>
            {sideItems.map((Icon, index) => (
              <span
                key={index}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-lg text-emerald-100/35',
                  index === 0 && 'bg-emerald-400/15 text-emerald-300',
                )}
              >
                <Icon className="h-4 w-4" />
              </span>
            ))}
          </aside>

          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-emerald-300/70">Visão geral</p>
                <p className="mt-0.5 truncate text-sm font-semibold text-white sm:text-base">Bom dia, sua operação está em dia.</p>
              </div>
              <div className="hidden shrink-0 items-center gap-2 sm:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-emerald-100/50">
                  <Search className="h-3.5 w-3.5" />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-emerald-100/50">
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-[10px] font-bold text-emerald-950">
                  LM
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: 'Vendas hoje', value: 'R$ 4.280', trend: '+12%' },
                { label: 'A receber', value: 'R$ 12,4k', trend: '4 títulos' },
                { label: 'OS abertas', value: '08', trend: '2 urgentes' },
              ].map((kpi) => (
                <div key={kpi.label} className="min-w-0 rounded-xl border border-white/[0.07] bg-white/[0.03] p-2.5 sm:p-3">
                  <p className="truncate text-[9px] text-emerald-100/45 sm:text-[10px]">{kpi.label}</p>
                  <p className="mt-1 truncate text-sm font-bold text-white sm:text-base">{kpi.value}</p>
                  <p className="mt-0.5 flex items-center gap-1 truncate text-[9px] font-medium text-emerald-300 sm:text-[10px]">
                    <TrendingUp className="h-2.5 w-2.5 shrink-0" />
                    {kpi.trend}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-3 grid gap-3 sm:grid-cols-[1.25fr_1fr]">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-white/85">Faturamento</span>
                  <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 text-[9px] font-medium text-emerald-300">12 meses</span>
                </div>
                <div className="mt-3 flex h-24 items-end gap-1.5 sm:h-28">
                  {bars.map((h, index) => (
                    <div key={index} className="flex h-full flex-1 items-end">
                      <div
                        className="w-full rounded-t-[3px] bg-gradient-to-t from-emerald-500/30 to-emerald-300/80"
                        style={{ height: `${h}%` }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-white/85">Ordens de serviço</span>
                  <span className="text-[9px] text-emerald-100/40">Hoje</span>
                </div>
                <div className="mt-2.5 space-y-2">
                  {[
                    { id: 'OS-1042', title: 'Troca de correia', status: 'Em reparo', tone: 'bg-amber-400/15 text-amber-300' },
                    { id: 'OS-1041', title: 'Revisão completa', status: 'Concluída', tone: 'bg-emerald-400/15 text-emerald-300' },
                    { id: 'OS-1040', title: 'Diagnóstico', status: 'Aguardando', tone: 'bg-sky-400/15 text-sky-300' },
                  ].map((os) => (
                    <div key={os.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.03] px-2.5 py-2">
                      <div className="min-w-0">
                        <p className="font-mono text-[9px] text-emerald-100/40">{os.id}</p>
                        <p className="truncate text-[10px] font-medium text-white/85">{os.title}</p>
                      </div>
                      <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[8px] font-semibold', os.tone)}>{os.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="lp-float absolute -right-3 top-16 hidden w-52 rounded-xl border border-emerald-300/20 bg-[#0a241c]/95 p-3 shadow-2xl shadow-black/50 backdrop-blur sm:block lg:-right-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
            <Check className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] text-emerald-100/50">Pagamento recebido</p>
            <p className="truncate text-sm font-bold text-white">Pix · R$ 1.240,00</p>
          </div>
        </div>
      </div>

      <div className="lp-float-delay absolute -bottom-5 left-2 hidden w-56 rounded-xl border border-white/10 bg-[#0a241c]/95 p-3 shadow-2xl shadow-black/50 backdrop-blur sm:block lg:-left-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-300/15 text-lime-300">
            <Package className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] text-emerald-100/50">Estoque atualizado</p>
            <p className="truncate text-xs font-semibold text-white">128 itens · 3 para repor</p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  const { user } = useAuth();
  const { plans } = usePublicPlans();
  const { hero, contact } = useSiteConfig();
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const loginHref = loginUrlFor(hostname);
  const appEntryHref = appUrlFor(hostname, '/');
  const whatsappHref = whatsappUrl(contact.whatsapp);
  const instagramHref = instagramUrl(contact.instagram);
  const pricingRef = useRef<HTMLElement>(null);
  const [cycle, setCycle] = useState<BillingCycle>('mensal');
  const [addons, setAddons] = useState<Record<PublicPlanSlug, boolean>>({ bronze: false, prata: false, ouro: false });

  useEffect(() => {
    const title = 'LivreOS | Controle vendas, estoque, clientes, dinheiro e atendimentos';
    const description = SYSTEM_EXPLANATION;
    document.title = title;
    const setMeta = (selector: string, attribute: string, value: string) => {
      let element = document.querySelector(selector);
      if (!element) {
        element = document.createElement('meta');
        document.head.appendChild(element);
      }
      element.setAttribute(attribute, value);
    };
    setMeta('meta[name="description"]', 'content', description);
    setMeta('meta[property="og:title"]', 'content', title);
    setMeta('meta[property="og:description"]', 'content', description);
    setMeta('meta[property="og:url"]', 'content', 'https://www.livreos.net/');
    setMeta('meta[property="og:type"]', 'content', 'website');
    setMeta('meta[property="og:site_name"]', 'content', 'LivreOS');
    setMeta('meta[name="twitter:title"]', 'content', title);
    setMeta('meta[name="twitter:description"]', 'content', description);
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = 'https://www.livreos.net/';

    track({ name: 'landing_view', params: {} });
  }, []);

  useEffect(() => {
    const el = pricingRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let fired = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!fired && entries.some((entry) => entry.isIntersecting)) {
          fired = true;
          track({ name: 'pricing_view', params: {} });
          observer.disconnect();
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const primaryCtaClass =
    'h-[52px] rounded-xl bg-gradient-to-r from-emerald-400 to-lime-300 px-7 text-base font-semibold text-emerald-950 shadow-[0_16px_45px_-12px_rgba(52,211,153,0.65)] transition-all hover:-translate-y-0.5 hover:from-emerald-300 hover:to-lime-200';

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f5f9f7] pb-20 text-foreground sm:pb-0" data-testid="landing-page">
      {/* Cabeçalho fixo */}
      <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#03140f]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:h-[72px]">
          <Link to="/landing" aria-label="LivreOS - início" className="flex shrink-0 items-center">
            <LivreOSLogo size="sm" tone="onDark" />
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-emerald-50/65 lg:flex">
            <a href="#modulos" className="transition-colors hover:text-white">Módulos</a>
            <a href="#recursos" className="transition-colors hover:text-white">Recursos</a>
            <a href="#planos" className="transition-colors hover:text-white">Planos</a>
            <a href="#faq" className="transition-colors hover:text-white">Dúvidas</a>
          </nav>

          <div className="flex items-center gap-2">
            {user ? (
              <Button
                asChild
                size="sm"
                className="h-10 rounded-lg bg-white px-4 font-semibold text-[#06231a] hover:bg-emerald-50"
              >
                <HostLink to={appEntryHref} data-testid="landing-app-link">
                  Acessar painel <ArrowRight className="h-3.5 w-3.5" />
                </HostLink>
              </Button>
            ) : (
              <>
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="hidden h-10 rounded-lg px-4 text-emerald-50/80 hover:bg-white/10 hover:text-white sm:inline-flex"
                >
                  <HostLink to={loginHref} data-testid="landing-login-link">Entrar no sistema</HostLink>
                </Button>
                <Button
                  asChild
                  size="sm"
                  className="h-10 rounded-lg bg-gradient-to-r from-emerald-400 to-lime-300 px-4 font-semibold text-emerald-950 hover:from-emerald-300 hover:to-lime-200"
                >
                  <HostLink to="/cadastro-empresa" data-testid="landing-signup-link">Criar minha conta</HostLink>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero escuro */}
      <section className="lp-dark relative overflow-hidden border-b border-white/[0.06]">
        <div aria-hidden className="lp-grid pointer-events-none absolute inset-0" />
        <div aria-hidden className="lp-glow pointer-events-none absolute -top-40 right-[-10%] h-[560px] w-[560px] rounded-full bg-emerald-500/25 blur-[130px]" />
        <div aria-hidden className="pointer-events-none absolute bottom-[-20%] left-[-10%] h-[420px] w-[420px] rounded-full bg-lime-300/10 blur-[120px]" />

        <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12 lg:pb-28 lg:pt-20">
          <div className="max-w-xl">
            {hero.badge.trim() ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-medium text-emerald-200">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="lp-glow absolute inline-flex h-full w-full rounded-full bg-emerald-300" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-300" />
                </span>
                {hero.badge}
              </span>
            ) : null}

            <h1 className="mt-6 text-[2.6rem] font-bold leading-[1.02] tracking-tight text-white sm:text-6xl lg:text-[4.25rem]">
              {hero.title}
              {hero.highlight.trim() ? (
                <span className="block bg-gradient-to-r from-emerald-300 via-emerald-200 to-lime-300 bg-clip-text text-transparent">
                  {hero.highlight}
                </span>
              ) : null}
            </h1>

            <p className="mt-6 max-w-lg text-base leading-7 text-emerald-100/65 sm:text-lg sm:leading-8">
              {hero.description}
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Button
                asChild
                size="lg"
                className={primaryCtaClass}
                onClick={() => track({ name: 'signup_start', params: { plan: 'bronze' } })}
              >
                <HostLink to="/cadastro-empresa" data-testid="landing-hero-signup">
                  {hero.ctaPrimary} <ArrowRight className="h-4 w-4" />
                </HostLink>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="h-[52px] rounded-xl border-white/15 bg-white/[0.04] px-7 text-base font-medium text-white backdrop-blur hover:bg-white/10 hover:text-white"
              >
                <HostLink to={loginHref} data-testid="landing-hero-login">Entrar no sistema</HostLink>
              </Button>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-6 gap-y-2.5 text-sm text-emerald-100/60">
              {['Sem cartão de crédito', 'Cancele quando quiser', 'Suporte incluso'].map((item) => (
                <li key={item} className="flex items-center gap-2">
                  <Check className="h-4 w-4 text-emerald-300" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <DashboardMockup />
            <p className="mt-8 text-center text-[11px] text-emerald-100/35">
              Demonstração do painel · dados ilustrativos
            </p>
          </div>
        </div>
      </section>

      {/* Faixa de segmentos (ainda escura, transição para o claro) */}
      <section className="lp-dark relative">
        <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 lg:py-16">
          <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:gap-12">
            <div className="shrink-0 lg:w-64">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/80">
                Feito para quem vive a operação
              </p>
              <p className="mt-2 text-sm leading-6 text-emerald-100/55">
                Da loja ao campo, o LivreOS se adapta ao jeito da sua empresa.
              </p>
            </div>
            <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {SEGMENTS.map(({ title, text, icon: Icon }) => (
                <div
                  key={title}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 transition-colors hover:border-emerald-300/25 hover:bg-white/[0.05]"
                >
                  <Icon className="h-5 w-5 text-emerald-300" />
                  <p className="mt-3 text-sm font-semibold text-white">{title}</p>
                  <p className="mt-1 text-xs leading-5 text-emerald-100/50">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Módulos em bento (claro) */}
      <section id="modulos" className="relative scroll-mt-24 bg-white py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-full border border-emerald-600/15 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Módulos que conversam entre si
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight text-[#06231a] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              Tudo o que a operação precisa, na mesma tela.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600">
              Vendas, estoque, financeiro, clientes e ordens de serviço compartilham a mesma base. Você vende e o
              estoque, o caixa e o histórico do cliente se atualizam juntos.
            </p>
          </Reveal>

          <div className="mt-14 grid gap-4 sm:gap-5 lg:grid-cols-6">
            <Reveal className="h-full lg:col-span-3">
              <BentoCard icon={ShoppingBag} title="Vendas e PDV" text="Venda em segundos, com estoque, caixa e histórico do cliente atualizados na hora.">
                <SalesVisual />
              </BentoCard>
            </Reveal>
            <Reveal className="h-full lg:col-span-3" delay={80}>
              <BentoCard icon={Package} title="Estoque inteligente" text="Entradas, saídas e mínimo de cada item sob controle, com alerta antes de faltar.">
                <StockVisual />
              </BentoCard>
            </Reveal>
            <Reveal className="h-full lg:col-span-2" delay={120}>
              <BentoCard icon={Wallet} title="Financeiro conectado" text="Receitas, despesas e contas a receber na mesma visão do que foi vendido.">
                <FinanceVisual />
              </BentoCard>
            </Reveal>
            <Reveal className="h-full lg:col-span-2" delay={160}>
              <BentoCard icon={ClipboardList} title="Ordens de serviço" text="Do recebimento à entrega: status, peças, técnico responsável e prazos claros.">
                <OsVisual />
              </BentoCard>
            </Reveal>
            <Reveal className="h-full lg:col-span-2" delay={200}>
              <BentoCard icon={Users} title="Clientes e histórico" text="Cada compra, orçamento e atendimento fica registrado no cadastro do cliente.">
                <ClientsVisual />
              </BentoCard>
            </Reveal>
          </div>
        </div>
      </section>

      {/* O que cada recurso significa (claro) */}
      <section id="recursos" className="relative scroll-mt-24 border-t border-emerald-950/[0.06] bg-[#f5f9f7] py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-full border border-emerald-600/15 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Sem termos técnicos
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight text-[#06231a] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              O que cada recurso significa
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600">{SYSTEM_EXPLANATION}</p>
          </Reveal>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURE_GLOSSARY.map((item, index) => (
              <Reveal key={item.term} delay={(index % 3) * 60} className="h-full">
                <div className="h-full rounded-2xl border border-emerald-950/[0.07] bg-white p-5 shadow-[0_18px_45px_-38px_rgba(3,20,15,0.45)]">
                  <h3 className="text-sm font-semibold text-[#06231a] sm:text-base">{item.term}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Amplitude do sistema (escuro) */}
      <section id="sistema" className="lp-dark relative scroll-mt-24 overflow-hidden border-y border-white/[0.06] py-20 lg:py-28">
        <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-[600px] w-[900px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-500/[0.12] blur-[140px]" />
        <div className="relative mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-200">
              Amplitude sob controle
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              Tudo o que a empresa precisa, sem sistemas separados.
            </h2>
            <p className="mt-4 text-base leading-7 text-emerald-100/60">
              Você não precisa de vários sistemas para vender, controlar o estoque, receber e atender bem. No
              LivreOS tudo parte da mesma base e cresce junto com a sua operação.
            </p>
          </Reveal>

          <Reveal className="mt-14" delay={80}>
            <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-white/[0.02] p-5 sm:p-8 lg:p-10">
              <div aria-hidden className="lp-grid pointer-events-none absolute inset-0 opacity-50" />
              <div className="relative grid items-center gap-5 md:grid-cols-[1fr_auto_1fr] md:gap-8">
                <div className="order-2 grid gap-3 sm:grid-cols-2 md:order-1 md:grid-cols-1">
                  {MODULES_LEFT.map((module) => (
                    <ModuleChip key={module.label} icon={module.icon} label={module.label} />
                  ))}
                </div>

                <div className="order-1 md:order-2">
                  <div className="relative mx-auto w-full max-w-[260px] rounded-2xl border border-emerald-300/20 bg-[#052019] p-6 text-center shadow-[0_0_80px_-20px_rgba(52,211,153,0.55)]">
                    <div className="flex justify-center">
                      <LivreOSLogo size="sm" tone="onDark" subtitle={null} />
                    </div>
                    <p className="mt-4 text-sm font-semibold text-white">Base única de dados</p>
                    <p className="mt-1.5 text-xs leading-5 text-emerald-100/50">
                      O mesmo cadastro alimenta todos os módulos. Sem retrabalho, sem informação duplicada.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                      {['Multiempresa', 'Por usuário', 'Auditável'].map((tag) => (
                        <span key={tag} className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-[10px] font-medium text-emerald-300">
                          {tag}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="order-3 grid gap-3 sm:grid-cols-2 md:grid-cols-1">
                  {MODULES_RIGHT.map((module) => (
                    <ModuleChip key={module.label} icon={module.icon} label={module.label} />
                  ))}
                </div>
              </div>
            </div>
          </Reveal>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, text }, index) => (
              <Reveal key={title} delay={index * 80} className="h-full">
                <div className="h-full rounded-2xl border border-white/[0.07] bg-white/[0.02] p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-emerald-100/55">{text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Planos (claro) */}
      <section id="planos" ref={pricingRef} className="relative scroll-mt-24 border-b border-emerald-950/[0.06] bg-[#f5f9f7] py-20 lg:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <Reveal className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center rounded-full border border-emerald-600/15 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
              Planos sem surpresa
            </span>
            <h2 className="mt-5 text-3xl font-bold tracking-tight text-[#06231a] sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              Pague pelo que sua operação precisa.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600">
              Todos os planos começam com 7 dias grátis, sem cartão de crédito. Cada plano mostra exatamente o que
              inclui — e o que não inclui.
            </p>
          </Reveal>

          <div className="mt-8 flex flex-col items-center gap-2">
            <div
              role="group"
              aria-label="Ciclo de pagamento"
              className="inline-flex rounded-xl border border-emerald-950/10 bg-white p-1 shadow-sm"
            >
              {BILLING_CYCLES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setCycle(item.value)}
                  aria-pressed={cycle === item.value}
                  data-testid={`landing-cycle-${item.value}`}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors',
                    cycle === item.value ? 'bg-[#06231a] text-white' : 'text-slate-600 hover:bg-emerald-50',
                  )}
                >
                  {item.label}
                  {item.badge && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                        cycle === item.value ? 'bg-emerald-400/20 text-lime-300' : 'bg-emerald-50 text-emerald-700',
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <p className="text-center text-xs text-slate-500">
              Escolha o ciclo de pagamento e marque o módulo de notas fiscais em qualquer plano para ver o valor
              atualizado.
            </p>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3 lg:items-stretch">
            {plans.map((plan, index) => {
              const catalogPlan = plan.catalog;
              const featured = plan.slug === 'prata';
              const includeNotas = addons[plan.slug];
              const price = computePlanPrice(plan.monthly_price, cycle, includeNotas);
              const notIncluded = includeNotas
                ? catalogPlan.notIncluded.filter((item) => !/notas fiscais/i.test(item))
                : catalogPlan.notIncluded;
              const cadastroHref = `/cadastro-empresa?plan=${encodeURIComponent(plan.slug)}&ciclo=${cycle}${
                includeNotas ? '&notas_fiscais=1' : ''
              }`;
              return (
                <Reveal key={plan.slug} delay={index * 90} className="h-full">
                  <div
                    className={cn(
                      'relative flex h-full flex-col rounded-3xl border p-7',
                      featured
                        ? 'border-emerald-400/30 bg-[#03140f] text-white shadow-[0_40px_90px_-35px_rgba(4,120,87,0.65)] lg:-translate-y-3'
                        : 'border-emerald-950/10 bg-white shadow-[0_20px_50px_-35px_rgba(3,20,15,0.35)]',
                    )}
                  >
                    {featured && (
                      <span className="absolute -top-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-gradient-to-r from-emerald-400 to-lime-300 px-4 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-950 shadow-lg">
                        <Sparkles className="h-3 w-3" /> Mais escolhido
                      </span>
                    )}

                    <div>
                      <h3 className={cn('text-lg font-bold tracking-tight', featured ? 'text-white' : 'text-[#06231a]')}>
                        {catalogPlan.name}
                      </h3>
                      <p className={cn('mt-2 min-h-[48px] text-sm leading-6', featured ? 'text-emerald-100/60' : 'text-slate-600')}>
                        {catalogPlan.tagline}
                      </p>
                      <div className="mt-6">
                        <div
                          className="flex items-baseline gap-1.5"
                          data-testid={`landing-plan-price-${plan.slug}`}
                        >
                          <span
                            className={cn(
                              'text-4xl font-bold tracking-tight tabular-nums sm:text-[2.6rem]',
                              featured ? 'text-white' : 'text-[#06231a]',
                            )}
                          >
                            {formatPlanPrice(price.total)}
                          </span>
                          <span className={cn('text-sm', featured ? 'text-emerald-100/55' : 'text-slate-500')}>
                            {cycle === 'mensal' ? '/mês' : cycle === 'semestral' ? 'a cada 6 meses' : 'por ano'}
                          </span>
                        </div>
                        {cycle !== 'mensal' && (
                          <p
                            className={cn(
                              'mt-1 text-xs font-medium',
                              featured ? 'text-lime-300' : 'text-emerald-700',
                            )}
                            data-testid={`landing-plan-equivalent-${plan.slug}`}
                          >
                            equivale a {formatPlanPrice(price.monthlyEquivalent)}/mês · {cycleDiscountText(cycle)} no
                            plano
                          </p>
                        )}
                        {(includeNotas || cycle !== 'mensal') && (
                          <p className={cn('mt-1 text-xs', featured ? 'text-emerald-100/60' : 'text-slate-500')}>
                            Plano {formatPlanPrice(plan.monthly_price)}/mês
                            {includeNotas && ` + notas fiscais ${formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)}/mês`}
                            {includeNotas && cycle !== 'mensal' && ' · módulo sem desconto do ciclo'}
                          </p>
                        )}
                        <p className={cn('mt-1.5 text-xs', featured ? 'text-emerald-100/55' : 'text-slate-500')}>
                          {peopleCountLabel(plan.max_users)} · {osLimitLabel(plan.max_os_per_month)}
                        </p>
                      </div>
                    </div>

                    <div className={cn('my-6 h-px', featured ? 'bg-white/10' : 'bg-emerald-950/[0.07]')} />

                    <p
                      className={cn(
                        'text-[11px] font-semibold uppercase tracking-[0.16em]',
                        featured ? 'text-emerald-300/80' : 'text-emerald-700',
                      )}
                    >
                      Você pode
                    </p>
                    <ul className="mt-3 flex-1 space-y-2.5 text-sm">
                      {catalogPlan.youCan.map((feature) => (
                        <li key={feature} className="flex items-start gap-2.5">
                          <span
                            className={cn(
                              'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                              featured ? 'bg-emerald-400/15 text-emerald-300' : 'bg-emerald-50 text-emerald-700',
                            )}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                          <span className={featured ? 'text-emerald-50/85' : 'text-slate-700'}>{feature}</span>
                        </li>
                      ))}
                    </ul>

                    {notIncluded.length > 0 && (
                      <div
                        className={cn(
                          'mt-5 rounded-xl border p-3 text-xs leading-5',
                          featured
                            ? 'border-white/10 bg-white/[0.03] text-emerald-100/60'
                            : 'border-emerald-950/[0.06] bg-[#f7faf9] text-slate-600',
                        )}
                      >
                        <span className={cn('font-semibold', featured ? 'text-white' : 'text-[#06231a]')}>
                          {catalogPlan.notIncludedLabel}:
                        </span>{' '}
                        {notIncluded.join(', ')}.
                      </div>
                    )}

                    <label
                      className={cn(
                        'mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors',
                        featured
                          ? 'border-white/10 bg-white/[0.03] hover:border-emerald-300/30'
                          : 'border-emerald-950/[0.08] bg-[#f7faf9] hover:border-emerald-600/25',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={includeNotas}
                        onChange={(event) =>
                          setAddons((prev) => ({ ...prev, [plan.slug]: event.target.checked }))
                        }
                        data-testid={`landing-addon-${plan.slug}`}
                        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-emerald-600"
                      />
                      <span className="text-xs leading-5">
                        <span className={cn('block font-semibold', featured ? 'text-white' : 'text-[#06231a]')}>
                          Incluir módulo de notas fiscais
                        </span>
                        <span className={featured ? 'text-emerald-100/60' : 'text-slate-600'}>
                          + {formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)}/mês por CNPJ · até 100 notas fiscais
                          por mês · contratado separadamente
                        </span>
                      </span>
                    </label>

                    <Button
                      asChild
                      size="lg"
                      className={cn(
                        'mt-6 h-12 w-full rounded-xl text-sm font-semibold',
                        featured
                          ? 'bg-gradient-to-r from-emerald-400 to-lime-300 text-emerald-950 hover:from-emerald-300 hover:to-lime-200'
                          : 'bg-[#06231a] text-white hover:bg-[#0a3226]',
                      )}
                      onClick={() =>
                        track({
                          name: 'signup_start',
                          params: { plan: plan.slug, cycle, notas_fiscais: includeNotas ? '1' : '0' },
                        })
                      }
                    >
                      <HostLink to={cadastroHref} data-testid={`landing-plan-cta-${plan.slug}`}>
                        {catalogPlan.ctaLabel} <ArrowRight className="h-4 w-4" />
                      </HostLink>
                    </Button>
                    <a
                      href="#comparar"
                      className={cn(
                        'mt-3 inline-flex items-center justify-center text-xs font-medium underline-offset-4 hover:underline',
                        featured ? 'text-emerald-200' : 'text-emerald-700',
                      )}
                    >
                      Ver todos os recursos
                    </a>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <p className="mt-8 text-center text-xs text-slate-500">
            Desconto do ciclo no valor do plano: semestral 10% · anual 20%. O módulo de notas fiscais é contratado
            separadamente ({NOTAS_FISCAIS_MODULE.priceLabel}), sem desconto do ciclo, e aparece somado na simulação
            acima. O valor do ciclo escolhido também é conferido na tela Assinatura antes de pagar.
          </p>

          <div id="notas-fiscais" className="mt-12 grid scroll-mt-24 gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-2xl border border-emerald-600/15 bg-white p-6 shadow-[0_20px_50px_-38px_rgba(3,20,15,0.35)]">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
                {NOTAS_FISCAIS_INFO.title} · contratado separadamente
              </p>
              <p className="mt-3 text-xl font-bold tracking-tight text-[#06231a] sm:text-2xl">
                {NOTAS_FISCAIS_INFO.offer}
              </p>
              <p className="mt-2 text-lg font-bold text-emerald-700" data-testid="notas-fiscais-price">
                {NOTAS_FISCAIS_INFO.priceLabel}
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {NOTAS_FISCAIS_INFO.summary} Marque a opção “Incluir módulo de notas fiscais” em qualquer plano para
                ver o valor atualizado. A contratação e a ativação são feitas com o suporte.
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-950/[0.06] bg-[#eef6f2] p-6">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">O módulo cobre</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-700">
                {NOTAS_FISCAIS_INFO.types.map((type) => (
                  <li key={type} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <span>{type}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div id="comparar" className="mt-16 scroll-mt-24">
            <div className="mx-auto max-w-2xl text-center">
              <h3 className="text-2xl font-bold tracking-tight text-[#06231a] sm:text-3xl">
                Compare os planos recurso por recurso
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Todos os recursos importantes estão na tabela. O que não faz parte de um plano aparece como “Não
                incluído neste plano”.
              </p>
            </div>
            <div className="mt-8">
              <PlanComparison />
            </div>
          </div>
        </div>
      </section>

      {/* FAQ (claro) */}
      <section id="faq" className="scroll-mt-24 border-b border-emerald-950/[0.06] bg-white py-20 lg:py-28">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-700">Dúvidas frequentes</p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight text-[#06231a] sm:text-4xl">
              Tudo claro antes de começar.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-600">
              Ainda ficou alguma dúvida? Crie sua conta e conheça o painel completo durante 7 dias, sem compromisso.
            </p>
            <Button
              asChild
              size="lg"
              className="mt-7 h-12 rounded-xl bg-[#06231a] px-6 font-semibold text-white hover:bg-[#0a3226]"
              onClick={() => track({ name: 'signup_start', params: { plan: 'bronze' } })}
            >
              <HostLink to="/cadastro-empresa" data-testid="landing-faq-signup">
                Criar minha conta <ArrowRight className="h-4 w-4" />
              </HostLink>
            </Button>
          </div>

          <div className="space-y-3">
            {PUBLIC_FAQ.map(({ question, answer }) => (
              <details
                key={question}
                className="group rounded-2xl border border-emerald-950/[0.08] bg-[#f7faf9] px-5 py-4 transition-colors open:border-emerald-600/25 open:bg-white hover:border-emerald-600/20"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-[#06231a] [&::-webkit-details-marker]:hidden sm:text-base">
                  {question}
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700 transition-transform duration-200 group-open:rotate-180">
                    <ChevronDown className="h-4 w-4" />
                  </span>
                </summary>
                <p className="pr-8 pt-3 text-sm leading-6 text-slate-600">{answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA final (escuro) */}
      <section className="lp-dark relative overflow-hidden py-20 lg:py-28">
        <div aria-hidden className="lp-glow pointer-events-none absolute left-1/2 top-0 h-[420px] w-[820px] -translate-x-1/2 -translate-y-1/3 rounded-full bg-emerald-500/25 blur-[120px]" />
        <div aria-hidden className="lp-grid pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative mx-auto max-w-4xl px-5 text-center sm:px-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-medium text-emerald-200">
            <Sparkles className="h-3.5 w-3.5" /> 7 dias grátis · sem cartão de crédito
          </span>
          <h2 className="mt-6 text-3xl font-bold tracking-tight text-white sm:text-5xl">Coloque sua operação em ordem.</h2>
          <p className="mx-auto mt-5 max-w-xl text-base leading-7 text-emerald-100/65 sm:text-lg">
            Teste o LivreOS por 7 dias e veja como um sistema de gestão simples organiza vendas, estoque, clientes,
            dinheiro e atendimentos.
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Button
              asChild
              size="lg"
              className={primaryCtaClass}
              onClick={() => track({ name: 'signup_start', params: { plan: 'bronze' } })}
            >
              <HostLink to="/cadastro-empresa" data-testid="landing-cta-signup">
                Começar agora, sem cartão <ArrowRight className="h-4 w-4" />
              </HostLink>
            </Button>
            <HostLink
              to={loginHref}
              className="inline-flex h-[52px] items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-medium text-white transition-colors hover:bg-white/10"
            >
              Já tenho conta · Entrar
            </HostLink>
          </div>
        </div>
      </section>

      {/* Rodapé */}
      <footer className="lp-dark border-t border-white/[0.06] py-14">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-10 md:flex-row">
            <div className="max-w-sm">
              <LivreOSLogo size="sm" tone="onDark" />
              <p className="mt-4 text-sm leading-6 text-emerald-100/55">
                Sistema de gestão para empresas que vivem de operação: vendas, estoque, financeiro, clientes e ordens
                de serviço em um só lugar.
              </p>
              {(whatsappHref || contact.email || instagramHref || contact.address) && (
                <ul className="mt-6 space-y-2.5 text-sm text-emerald-100/60">
                  {whatsappHref && (
                    <li>
                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 transition-colors hover:text-white"
                        data-testid="landing-contact-whatsapp"
                      >
                        <MessageCircle className="h-4 w-4 text-emerald-300" />
                        {contact.whatsapp}
                      </a>
                    </li>
                  )}
                  {contact.email && (
                    <li>
                      <a
                        href={`mailto:${contact.email}`}
                        className="inline-flex items-center gap-2 transition-colors hover:text-white"
                        data-testid="landing-contact-email"
                      >
                        <Mail className="h-4 w-4 text-emerald-300" />
                        {contact.email}
                      </a>
                    </li>
                  )}
                  {instagramHref && (
                    <li>
                      <a
                        href={instagramHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 transition-colors hover:text-white"
                        data-testid="landing-contact-instagram"
                      >
                        <Instagram className="h-4 w-4 text-emerald-300" />
                        {contact.instagram}
                      </a>
                    </li>
                  )}
                  {contact.address && (
                    <li className="inline-flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-emerald-300" />
                      {contact.address}
                    </li>
                  )}
                </ul>
              )}
            </div>
            <div className="grid grid-cols-2 gap-10 sm:gap-16">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300/70">Produto</p>
                <ul className="mt-4 space-y-2.5 text-sm text-emerald-100/60">
                  <li><a href="#modulos" className="transition-colors hover:text-white">Módulos</a></li>
                  <li><a href="#recursos" className="transition-colors hover:text-white">Recursos</a></li>
                  <li><a href="#sistema" className="transition-colors hover:text-white">O sistema</a></li>
                  <li><a href="#planos" className="transition-colors hover:text-white">Planos</a></li>
                  <li><a href="#comparar" className="transition-colors hover:text-white">Comparar planos</a></li>
                  <li><a href="#faq" className="transition-colors hover:text-white">Dúvidas</a></li>
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300/70">Acesso</p>
                <ul className="mt-4 space-y-2.5 text-sm text-emerald-100/60">
                  <li>
                    <HostLink to={loginHref} data-testid="landing-footer-login" className="transition-colors hover:text-white">
                      Entrar no sistema
                    </HostLink>
                  </li>
                  <li>
                    <HostLink to="/cadastro-empresa" data-testid="landing-footer-signup" className="transition-colors hover:text-white">
                      Criar minha conta
                    </HostLink>
                  </li>
                  <li>
                    <Link to="/reset-password" className="transition-colors hover:text-white">Recuperar senha</Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>
          <div className="mt-12 flex flex-col items-center justify-between gap-3 border-t border-white/[0.06] pt-6 text-xs text-emerald-100/40 sm:flex-row">
            <span>© {new Date().getFullYear()} LivreOS · Todos os direitos reservados.</span>
            <span>Feito para empresas que vivem de operação.</span>
          </div>
        </div>
      </footer>

      {/* CTA fixo no celular */}
      <div
        className="fixed inset-x-0 bottom-0 z-50 flex items-center gap-3 border-t border-white/10 bg-[#03140f]/95 px-4 py-3 backdrop-blur-xl sm:hidden"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <HostLink
          to={loginHref}
          data-testid="landing-mobile-login"
          className="flex h-11 flex-1 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-sm font-medium text-white"
        >
          Entrar
        </HostLink>
        <HostLink
          to="/cadastro-empresa"
          data-testid="landing-mobile-signup"
          onClick={() => track({ name: 'signup_start', params: { plan: 'bronze' } })}
          className="flex h-11 flex-[1.4] items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-lime-300 text-sm font-semibold text-emerald-950"
        >
          Testar grátis <ArrowRight className="h-4 w-4" />
        </HostLink>
      </div>
    </div>
  );
}
