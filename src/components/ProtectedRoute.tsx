import { Link, Navigate, useLocation } from 'react-router-dom';
import { canAccessHref, matchNavHref } from '@/components/layout/navConfig';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { useOrganization } from '@/hooks/useOrganization';
import { Loader2, Lock, ShieldX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MainLayout } from '@/components/layout/MainLayout';
import { ExternalRedirect } from '@/components/routing/ExternalRedirect';
import { appUrlFor, isPublicSiteHost, loginUrlFor } from '@/lib/host-routing';
import { useFeatureAccess, type FeatureKey } from '@/hooks/useFeatureAccess';
import { planUpgradeMessage } from '../../supabase/functions/_shared/plan-features';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'admin' | 'tecnico' | 'consulta';
  allowBlocked?: boolean;
  requiredPlatformAdmin?: boolean;
  /** Recurso do plano exigido (gate da matriz comercial). Sem o recurso, mostra upgrade. */
  requiredFeature?: FeatureKey;
}

export default function ProtectedRoute({ children, requiredRole, allowBlocked, requiredPlatformAdmin, requiredFeature }: ProtectedRouteProps) {
  const { user, role, roles, loading } = useAuth();
  const location = useLocation();
  const { blocked, loading: permsLoading } = usePermissions();
  const { organization, isPlatformAdmin, loading: orgLoading } = useOrganization();
  const { has, loading: featuresLoading } = useFeatureAccess();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";

  // No domínio comercial (www/apex) nenhuma rota autenticada é renderizada:
  // o usuário é levado ao subdomínio do app preservando caminho e query.
  if (isPublicSiteHost(hostname)) {
    return <ExternalRedirect to={appUrlFor(hostname, `${location.pathname}${location.search}`)} />;
  }

  if (loading || permsLoading || orgLoading || (requiredFeature && featuresLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to={loginUrlFor(hostname)} replace />;
  }

  if (requiredPlatformAdmin && !isPlatformAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  // Platform admin atua somente no painel da plataforma: nunca renderiza telas de tenant.
  if (isPlatformAdmin && !requiredPlatformAdmin) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  // Org blocked/cancelada? (platform admin bypasses)
  if (
    !allowBlocked &&
    !isPlatformAdmin &&
    organization &&
    (organization.status === 'blocked' || organization.status === 'canceled')
  ) {
    return <Navigate to="/mensalidade-em-atraso" replace />;
  }

  // Permissão da tela: papel aceito pelo item do menu + árvore de bloqueio
  // por usuário (rotas_bloqueadas). Admin sempre passa. As colunas legadas
  // acesso_* não decidem navegação. Sem acesso, tela explicativa (sem loop).
  const navHref = matchNavHref(location.pathname, location.search);
  if (navHref && navHref !== '/dashboard' && !canAccessHref(navHref, roles ?? [], blocked)) {
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center py-20 space-y-6">
          <div className="h-20 w-20 rounded-full bg-destructive/10 flex items-center justify-center">
            <ShieldX className="h-10 w-10 text-destructive" />
          </div>
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold">Sem permissão para esta tela</h2>
            <p className="text-muted-foreground max-w-md">
              Seu perfil não tem acesso a esta área. Se você precisa dela para trabalhar,
              peça ao administrador da empresa para liberar na tela Equipe.
            </p>
          </div>
          <Button asChild variant="outline">
            <Link to="/dashboard">Ir para o Dashboard</Link>
          </Button>
        </div>
      </MainLayout>
    );
  }

  // Role hierarchy check
  if (requiredRole) {
    const roleHierarchy = { admin: 3, tecnico: 2, consulta: 1 };
    const userRoleLevel = role ? roleHierarchy[role] : 0;
    const requiredRoleLevel = roleHierarchy[requiredRole];

    if (userRoleLevel < requiredRoleLevel) {
      return (
        <MainLayout>
          <div className="flex flex-col items-center justify-center py-20 space-y-6">
            <div className="h-20 w-20 rounded-full bg-destructive/10 flex items-center justify-center">
              <ShieldX className="h-10 w-10 text-destructive" />
            </div>
            <div className="text-center space-y-2">
              <h2 className="text-2xl font-bold">Acesso Restrito</h2>
              <p className="text-muted-foreground max-w-md">
                Você não tem permissão para acessar esta página. Entre em contato com o administrador para solicitar acesso.
              </p>
            </div>
            <Button variant="outline" onClick={() => window.history.back()}>Voltar</Button>
          </div>
        </MainLayout>
      );
    }
  }

  // Gate de plano: recurso fora do plano mostra upgrade, sem redirect em loop.
  if (requiredFeature && !isPlatformAdmin && !has(requiredFeature)) {
    const isAdmin = (roles ?? []).includes('admin');
    return (
      <MainLayout>
        <div className="flex flex-col items-center justify-center py-20 space-y-6">
          <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center">
            <Lock className="h-10 w-10 text-primary" />
          </div>
          <div className="text-center space-y-2">
            <h2 className="text-2xl font-bold">Recurso fora do seu plano</h2>
            <p className="text-muted-foreground max-w-md">{planUpgradeMessage(requiredFeature)}</p>
            {!isAdmin && (
              <p className="text-muted-foreground max-w-md">Peça ao administrador da empresa para fazer o upgrade.</p>
            )}
          </div>
          {isAdmin && (
            <Button asChild>
              <Link to="/assinatura">Ver planos e fazer upgrade</Link>
            </Button>
          )}
          <Button variant="outline" onClick={() => window.history.back()}>Voltar</Button>
        </div>
      </MainLayout>
    );
  }

  return <>{children}</>;
}
