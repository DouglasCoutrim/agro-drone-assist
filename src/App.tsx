import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GlobalIconTooltip } from "@/components/GlobalIconTooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { EmpresaConfigProvider } from "@/hooks/useEmpresaConfig";
import { ConfirmProvider } from "@/hooks/useConfirm";
import ProtectedRoute from "@/components/ProtectedRoute";
import { RouteErrorBoundary } from "@/components/ErrorBoundary";
import { useEffect, useRef, useState, lazy, Suspense, type ReactNode } from "react";
import { PageSkeleton } from "@/components/ux/PageSkeleton";
import { useAnalytics } from "@/hooks/useAnalytics";
import { AppEntry, LoginRedirect, RootEntry } from "@/components/routing/HostRouting";

// Eager: critical entry pages
import Auth from "./pages/Auth";
import Landing from "./pages/Landing";
import Legal from "./pages/Legal";
import AdminAuth from "./pages/AdminAuth";
import ResetPassword from "./pages/ResetPassword";
import NotFound from "./pages/NotFound";

// Lazy: heavy authenticated pages
const Index = lazy(() => import("./pages/Index"));
const OrdensServico = lazy(() => import("./pages/OrdensServico"));
const Estoque = lazy(() => import("./pages/Estoque"));
const ImportarXmlNfe = lazy(() => import("./pages/ImportarXmlNfe"));
const NovaNfse = lazy(() => import("./pages/NovaNfse"));
const NotasFiscais = lazy(() => import("./pages/fiscal/NotasFiscais"));
const NfeVenda = lazy(() => import("./pages/fiscal/NfeVenda"));
const DevolucaoVenda = lazy(() => import("./pages/fiscal/DevolucaoVenda"));
const DevolucaoCompra = lazy(() => import("./pages/fiscal/DevolucaoCompra"));
const NfeComplementar = lazy(() => import("./pages/fiscal/NfeComplementar"));
const Servicos = lazy(() => import("./pages/Servicos"));
const Relatorios = lazy(() => import("./pages/Relatorios"));
const Auditoria = lazy(() => import("./pages/Auditoria"));
const Financeiro = lazy(() => import("./pages/Financeiro"));
const ContasPagar = lazy(() => import("./pages/ContasPagar"));
const ContasReceber = lazy(() => import("./pages/ContasReceber"));
const Clientes = lazy(() => import("./pages/Clientes"));
const Fornecedores = lazy(() => import("./pages/Fornecedores"));
const Transportadoras = lazy(() => import("./pages/Transportadoras"));
const Configuracoes = lazy(() => import("./pages/Configuracoes"));
const Cobrancas = lazy(() => import("./pages/Cobrancas"));
const Vendas = lazy(() => import("./pages/Vendas"));
const PDV = lazy(() => import("./pages/PDV"));

const Equipe = lazy(() => import("./pages/Equipe"));
const Permissoes = lazy(() => import("./pages/Permissoes"));
const ConfiguracaoOS = lazy(() => import("./pages/ConfiguracaoOS"));
const EmpresaConfig = lazy(() => import("./pages/EmpresaConfig"));
const Orcamentos = lazy(() => import("./pages/Orcamentos"));
const AdminMaster = lazy(() => import("./pages/AdminMaster"));
const CadastroEmpresa = lazy(() => import("./pages/CadastroEmpresa"));
const CheckoutPublico = lazy(() => import("./pages/CheckoutPublico"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const MensalidadeAtraso = lazy(() => import("./pages/MensalidadeAtraso"));
const Assinatura = lazy(() => import("./pages/Assinatura"));
const Suporte = lazy(() => import("./pages/Suporte"));
const Notificacoes = lazy(() => import("./pages/Notificacoes"));
const Wiki = lazy(() => import("./pages/Wiki"));
const TechnicianDashboard = lazy(() => import("./pages/TechnicianDashboard"));
const WorkshopLive = lazy(() => import("./pages/WorkshopLive"));
const TechnicianFinancialDashboard = lazy(() => import("./pages/TechnicianFinancialDashboard"));
const Comissoes = lazy(() => import("./pages/Comissoes"));
const LivreOSCopiloto = lazy(() => import("./pages/LivreOSCopiloto"));
const Patrimonio = lazy(() => import("./pages/Patrimonio"));
const Indicar = lazy(() => import("./pages/Indicar"));
const Demonstracoes = lazy(() => import("./pages/Demonstracoes"));
const PedidosCompra = lazy(() => import("./pages/PedidosCompra"));

const PageFallback = () => <PageSkeleton />;

/**
 * Entrada suave ao trocar de rota (Motion Principles): reaplica a classe de
 * animação sem remontar a tela, para não perder formulário aberto. Duração
 * curta (180ms no CSS) e desligada por prefers-reduced-motion.
 */
function RouteTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const ref = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const el = ref.current;
    if (!el) return;
    el.classList.remove("motion-route-enter");
    void el.offsetWidth; // reinicia a animação
    el.classList.add("motion-route-enter");
  }, [pathname]);
  return <div ref={ref}>{children}</div>;
}

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, refetchOnWindowFocus: false, retry: 1 } },
});

function AnalyticsTracker() {
  useAnalytics();
  return null;
}

const App = () => {
  const [isPWA, setIsPWA] = useState(() => {
    if (typeof window === 'undefined') return false;
    const fromQuery = new URLSearchParams(window.location.search).get('pwa') === '1';
    if (fromQuery) {
      try { sessionStorage.setItem('isPWA', '1'); } catch { /* sessionStorage indisponível: segue sem persistir */ }
      return true;
    }
    if (sessionStorage.getItem('isPWA') === '1') return true;
    return window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as any).standalone === true
      || document.referrer.includes('android-app://');
  });

  useEffect(() => {
    const check = () => {
      const standalone = window.matchMedia('(display-mode: standalone)').matches
        || (window.navigator as any).standalone === true;
      if (standalone) {
        try { sessionStorage.setItem('isPWA', '1'); } catch { /* sessionStorage indisponível: segue sem persistir */ }
        setIsPWA(true);
      }
    };
    check();
    const mq = window.matchMedia('(display-mode: standalone)');
    mq.addEventListener?.('change', check);
    return () => mq.removeEventListener?.('change', check);
  }, []);

  return (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <TooltipProvider>
        <GlobalIconTooltip />
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <AnalyticsTracker />
          {/* Erro de renderização em qualquer rota mostra tela amigável
              (nunca tela branca) e reseta ao trocar de rota. */}
          <RouteErrorBoundary>
          <AuthProvider>
            <EmpresaConfigProvider>
              <ConfirmProvider>
              <Suspense fallback={<PageFallback />}>
                <RouteTransition>
                <Routes>
                  <Route path="/auth" element={<Auth />} />
                  <Route path="/login" element={<LoginRedirect />} />
                  <Route path="/app" element={<AppEntry />} />
                  <Route path="/admin/login" element={<AdminAuth />} />
                  <Route path="/reset-password" element={<ResetPassword />} />
                  <Route path="/cadastro-empresa" element={<CadastroEmpresa />} />
                  <Route path="/onboarding" element={<Onboarding />} />
                  <Route path="/checkout/:token" element={<CheckoutPublico />} />
                  <Route path="/checkout-publico/:token" element={<CheckoutPublico />} />
                  <Route path="/mensalidade-em-atraso" element={<ProtectedRoute allowBlocked><MensalidadeAtraso /></ProtectedRoute>} />
                  <Route path="/admin/dashboard" element={<ProtectedRoute requiredPlatformAdmin><AdminMaster /></ProtectedRoute>} />
                  <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
                  <Route path="/" element={<RootEntry />} />
                  <Route path="/landing" element={<Landing />} />
                  <Route path="/privacidade" element={<Legal slug="privacidade" />} />
                  <Route path="/termos" element={<Legal slug="termos" />} />
                  <Route path="/reembolso" element={<Legal slug="reembolso" />} />
                  <Route path="/cookies" element={<Legal slug="cookies" />} />
                  <Route path="/descadastro" element={<Legal slug="descadastro" />} />
                  <Route path="/excluir-dados" element={<Legal slug="excluir-dados" />} />
                  <Route path="/dashboard" element={<ProtectedRoute><Index /></ProtectedRoute>} />
                  <Route path="/ordens-servico" element={<ProtectedRoute><OrdensServico /></ProtectedRoute>} />
                  <Route path="/estoque" element={<ProtectedRoute requiredFeature="estoque"><Estoque /></ProtectedRoute>} />
                  <Route path="/estoque/importar-xml" element={<ProtectedRoute requiredFeature="fiscal_recepcao"><ImportarXmlNfe /></ProtectedRoute>} />
                  <Route path="/fiscal/nfse" element={<ProtectedRoute requiredRole="tecnico" requiredFeature="fiscal_nfse"><NovaNfse /></ProtectedRoute>} />
                  <Route path="/fiscal/notas" element={<ProtectedRoute><NotasFiscais /></ProtectedRoute>} />
                  <Route path="/fiscal/nfe/venda" element={<ProtectedRoute requiredFeature="fiscal_nfe"><NfeVenda /></ProtectedRoute>} />
                  <Route path="/fiscal/nfe/devolucao-venda" element={<ProtectedRoute requiredFeature="fiscal_nfe"><DevolucaoVenda /></ProtectedRoute>} />
                  <Route path="/fiscal/nfe/devolucao-compra" element={<ProtectedRoute requiredFeature="fiscal_nfe"><DevolucaoCompra /></ProtectedRoute>} />
                  <Route path="/fiscal/nfe/complementar" element={<ProtectedRoute requiredFeature="fiscal_nfe"><NfeComplementar /></ProtectedRoute>} />
                  <Route path="/produtos" element={<Navigate to="/estoque" replace />} />
                  <Route path="/pdv" element={<ProtectedRoute requiredRole="tecnico" requiredFeature="vendas"><PDV /></ProtectedRoute>} />
                  <Route path="/vendas" element={<ProtectedRoute requiredFeature="vendas"><Vendas /></ProtectedRoute>} />
                  <Route path="/servicos" element={<ProtectedRoute><Servicos /></ProtectedRoute>} />
                  <Route path="/relatorios" element={<ProtectedRoute><Relatorios /></ProtectedRoute>} />
                  <Route path="/auditoria" element={<ProtectedRoute requiredRole="admin"><Auditoria /></ProtectedRoute>} />
                  <Route path="/financeiro" element={<ProtectedRoute><Financeiro /></ProtectedRoute>} />
                  <Route path="/contas-pagar" element={<ProtectedRoute requiredFeature="contas_pagar"><ContasPagar /></ProtectedRoute>} />
                  <Route path="/contas-receber" element={<ProtectedRoute requiredFeature="contas_receber"><ContasReceber /></ProtectedRoute>} />
                  <Route path="/cobrancas" element={<ProtectedRoute requiredFeature="cobrancas_asaas"><Cobrancas /></ProtectedRoute>} />
                  <Route path="/clientes" element={<ProtectedRoute><Clientes /></ProtectedRoute>} />
                  <Route path="/fornecedores" element={<ProtectedRoute requiredFeature="estoque"><Fornecedores /></ProtectedRoute>} />
                  <Route path="/transportadoras" element={<ProtectedRoute requiredFeature="estoque"><Transportadoras /></ProtectedRoute>} />
                  
                  <Route path="/orcamentos" element={<ProtectedRoute><Orcamentos /></ProtectedRoute>} />
                  <Route path="/configuracoes" element={<ProtectedRoute requiredRole="admin"><Configuracoes /></ProtectedRoute>} />
                  <Route path="/admin/configuracao-os" element={<ProtectedRoute requiredRole="admin" requiredFeature="checklists"><ConfiguracaoOS /></ProtectedRoute>} />
                  <Route path="/equipe" element={<ProtectedRoute requiredRole="admin"><Equipe /></ProtectedRoute>} />
                                    <Route path="/permissoes" element={<ProtectedRoute requiredRole="admin"><Permissoes /></ProtectedRoute>} />
                  <Route path="/compras" element={<ProtectedRoute requiredRole="tecnico" requiredFeature="estoque"><PedidosCompra /></ProtectedRoute>} />
                  <Route path="/patrimonio" element={<ProtectedRoute requiredRole="admin" requiredFeature="estoque"><Patrimonio /></ProtectedRoute>} />
                  <Route path="/meu-estoque" element={<ProtectedRoute requiredRole="tecnico" requiredFeature="estoque"><Patrimonio meu /></ProtectedRoute>} />
                  <Route path="/demonstracoes" element={<ProtectedRoute requiredRole="tecnico" requiredFeature="estoque"><Demonstracoes /></ProtectedRoute>} />
                  <Route path="/empresa" element={<ProtectedRoute requiredRole="admin"><EmpresaConfig /></ProtectedRoute>} />
                  <Route path="/assinatura" element={<ProtectedRoute allowBlocked requiredRole="admin"><Assinatura /></ProtectedRoute>} />
                  <Route path="/suporte" element={<ProtectedRoute><Suporte /></ProtectedRoute>} />
                  <Route path="/indicar" element={<ProtectedRoute><Indicar /></ProtectedRoute>} />
                  <Route path="/notificacoes" element={<ProtectedRoute><Notificacoes /></ProtectedRoute>} />
                  <Route path="/wiki" element={<ProtectedRoute><Wiki /></ProtectedRoute>} />
                  <Route path="/wiki/:slug" element={<ProtectedRoute><Wiki /></ProtectedRoute>} />
                  <Route path="/technician/dashboard" element={<ProtectedRoute requiredRole="tecnico"><TechnicianDashboard /></ProtectedRoute>} />
                  <Route path="/technician/financeiro" element={<ProtectedRoute requiredRole="tecnico"><TechnicianFinancialDashboard /></ProtectedRoute>} />
                  <Route path="/comissoes" element={<ProtectedRoute requiredRole="admin" requiredFeature="financeiro"><Comissoes /></ProtectedRoute>} />
                  <Route path="/copiloto" element={<ProtectedRoute><LivreOSCopiloto /></ProtectedRoute>} />
                  <Route path="/admin/retencoes" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/workshop/live" element={<ProtectedRoute><WorkshopLive /></ProtectedRoute>} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
                </RouteTransition>
              </Suspense>
              </ConfirmProvider>
            </EmpresaConfigProvider>
          </AuthProvider>
          </RouteErrorBoundary>
        </BrowserRouter>
      </TooltipProvider>
    </ThemeProvider>
  </QueryClientProvider>
);
};

export default App;
