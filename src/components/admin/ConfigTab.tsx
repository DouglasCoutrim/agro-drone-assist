import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import {
  Activity, CloudCog, Copy, CreditCard, Eye, EyeOff, History, KeyRound, Loader2, RefreshCw, Search, ShieldCheck, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { getErrorMessage } from '@/lib/formatters';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { useAuth } from '@/hooks/useAuth';
import { AdminMobileCard, AdminMobileList } from './AdminMobileCards';
import { FieldError, FormErrorSummary, fieldErrorProps } from '@/components/ui/ux-feedback';
import { focusFirstError, validateMinLength } from '@/lib/ux-feedback';

const PROJECT_REF = 'qanmmpjofbacoxlxcgfy';
const WEBHOOK_URL = `https://${PROJECT_REF}.supabase.co/functions/v1/asaas-platform-webhook`;

interface AuditRow {
  id: string; action: string; organization_id: string | null; performed_by: string | null;
  target_id: string | null; details: unknown; created_at: string;
}
interface PlatformAdminRow { user_id: string; created_at: string; }
interface ProfileLite { id: string; email: string; nome: string; }
interface WebhookLite { id: string; event_type: string; status: string; created_at: string; error_message: string | null; }
interface InvoiceEnvRow { asaas_environment: string | null; status: string; last_webhook_event: string | null; updated_at: string; }
interface AsaasStatusState {
  configured: boolean; connected?: boolean; ambiente?: string | null;
  source?: 'database' | 'environment' | null; key_hint?: string | null; updated_at?: string | null;
  webhook_configured?: boolean; webhook_source?: 'database' | 'environment' | null;
  webhook_token_hint?: string | null; webhook_token_updated_at?: string | null;
  conta?: { name: string | null; email: string | null } | null; error?: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  courtesy_granted: 'Cortesia concedida',
  courtesy_revoked: 'Cortesia revogada',
  tenant_blocked: 'Cliente bloqueado (automático)',
  trial_expired_blocked: 'Teste expirado bloqueado',
  tenant_blocked_manual: 'Cliente bloqueado (manual)',
  tenant_unblocked_manual: 'Cliente desbloqueado',
  plan_changed: 'Plano alterado',
  tenant_vip_toggled: 'VIP alterado',
  tenant_password_reset_manual: 'Senha redefinida manualmente',
  subscription_canceled: 'Assinatura cancelada',
  asaas_customer_synced: 'Cliente sincronizado no Asaas',
  asaas_customers_synced: 'Clientes sincronizados no Asaas (lote)',
  asaas_invoices_synced: 'Faturas conferidas no Asaas',
  asaas_invoice_canceled: 'Cobrança cancelada no Asaas',
  platform_asaas_credentials_saved: 'Chave Asaas da plataforma salva',
  platform_asaas_webhook_token_rotated: 'Token do webhook Asaas gerado',
};

const actionLabel = (action: string) =>
  ACTION_LABELS[action] || action.replace(/_/g, ' ');

const describeDetails = (details: unknown): string => {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return '—';
  const entries = Object.entries(details as Record<string, unknown>)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key.replace(/_/g, ' ')}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`);
  return entries.length > 0 ? entries.join(' · ') : '—';
};

const dateTime = (value: string | null | undefined) =>
  value ? new Date(value).toLocaleString('pt-BR') : '—';

export default function ConfigTab() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [orgs, setOrgs] = useState<Record<string, string>>({});
  const [profiles, setProfiles] = useState<Record<string, ProfileLite>>({});
  const [admins, setAdmins] = useState<PlatformAdminRow[]>([]);
  const [lastWebhooks, setLastWebhooks] = useState<WebhookLite[]>([]);
  const [invoiceEnvs, setInvoiceEnvs] = useState<InvoiceEnvRow[]>([]);
  const [asaasStatus, setAsaasStatus] = useState<AsaasStatusState | null>(null);
  const [asaasStatusError, setAsaasStatusError] = useState<string | null>(null);
  const [asaasApiKey, setAsaasApiKey] = useState('');
  const [showAsaasApiKey, setShowAsaasApiKey] = useState(false);
  const [savingAsaasKey, setSavingAsaasKey] = useState(false);
  const [generatingWebhookToken, setGeneratingWebhookToken] = useState(false);
  const [generatedWebhookToken, setGeneratedWebhookToken] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditAction, setAuditAction] = useState('all');
  const [asaasKeyAttempted, setAsaasKeyAttempted] = useState(false);
  const asaasKeyErrors = { chave: validateMinLength(asaasApiKey.trim(), 20, 'Informe uma chave de API válida do Asaas.') };
  const asaasKeyIds = { chave: 'asaas-platform-key' } as const;

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    setGeneratedWebhookToken(null);
    try {
      const [auditRes, orgRes, profileRes, adminsRes, webhookRes, envRes] = await Promise.all([
        supabase.from('admin_audit_log')
          .select('id,action,organization_id,performed_by,target_id,details,created_at')
          .order('created_at', { ascending: false }).limit(150),
        supabase.from('organizations').select('id,name'),
        supabase.from('profiles').select('id,email,nome'),
        supabase.from('platform_admins').select('user_id,created_at').order('created_at', { ascending: true }),
        supabase.from('payment_webhook_events' as any)
          .select('id,event_type,status,created_at,error_message')
          .order('created_at', { ascending: false }).limit(5),
        supabase.from('tenant_invoices' as any)
          .select('asaas_environment,status,last_webhook_event,updated_at')
          .not('asaas_environment', 'is', null)
          .order('updated_at', { ascending: false }).limit(50),
      ]);
      const firstError = auditRes.error || orgRes.error || profileRes.error
        || adminsRes.error || webhookRes.error || envRes.error;
      if (firstError) throw firstError;

      setAudit((auditRes.data as AuditRow[]) || []);
      const orgMap: Record<string, string> = {};
      ((orgRes.data as { id: string; name: string }[]) || []).forEach((o) => { orgMap[o.id] = o.name; });
      setOrgs(orgMap);
      const profileMap: Record<string, ProfileLite> = {};
      ((profileRes.data as ProfileLite[]) || []).forEach((p) => { profileMap[p.id] = p; });
      setProfiles(profileMap);
      setAdmins((adminsRes.data as PlatformAdminRow[]) || []);
      setLastWebhooks((webhookRes.data as WebhookLite[]) || []);
      setInvoiceEnvs((envRes.data as InvoiceEnvRow[]) || []);

      // Status da conta Asaas é informativo: falha aqui não impede a tela de abrir.
      try {
        const { data: statusData, error: statusError } = await supabase.functions.invoke('asaas-admin', {
          body: { action: 'status' },
        });
        if (statusError) throw statusError;
        setAsaasStatus((statusData || null) as AsaasStatusState | null);
        setAsaasStatusError(null);
      } catch (statusErr) {
        console.warn('Não foi possível consultar o status do Asaas:', statusErr);
        setAsaasStatus(null);
        setAsaasStatusError(await mensagemDoErroFuncao(statusErr, 'Não foi possível consultar o status do Asaas.'));
      }
    } catch (err) {
      console.error('Erro ao carregar configurações da plataforma:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const salvarCredencialAsaas = async () => {
    const apiKey = asaasApiKey.trim();
    setAsaasKeyAttempted(true);
    if (asaasKeyErrors.chave) {
      requestAnimationFrame(() => focusFirstError(asaasKeyErrors, asaasKeyIds, ['chave']));
      return;
    }
    setSavingAsaasKey(true);
    try {
      const { data, error } = await supabase.functions.invoke('asaas-admin', {
        body: { action: 'save-credentials', api_key: apiKey },
      });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data?.error || 'Não foi possível salvar a credencial.');
      setAsaasStatus((data || null) as AsaasStatusState | null);
      setAsaasStatusError(null);
      setAsaasApiKey('');
      setAsaasKeyAttempted(false);
      setShowAsaasApiKey(false);
      toast.success('Chave do Asaas validada e salva com segurança.');
    } catch (err) {
      console.error('Erro ao salvar credencial do Asaas:', err);
      toast.error(await mensagemDoErroFuncao(err, 'Não foi possível salvar a credencial do Asaas.'));
    } finally {
      setSavingAsaasKey(false);
    }
  };

  const gerarTokenWebhook = async () => {
    setGeneratingWebhookToken(true);
    try {
      const { data, error } = await supabase.functions.invoke('asaas-admin', {
        body: { action: 'generate-webhook-token' },
      });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data?.error || 'Não foi possível gerar o token do webhook.');
      setGeneratedWebhookToken(typeof data?.webhook_token === 'string' ? data.webhook_token : null);
      setAsaasStatus((prev) => ({
        ...(prev || { configured: false }),
        webhook_configured: true,
        webhook_source: 'database',
        webhook_token_hint: data?.webhook_token_hint ?? null,
        webhook_token_updated_at: data?.webhook_token_updated_at ?? null,
      }));
      setAsaasStatusError(null);
      toast.success('Token do webhook gerado. Copie-o e cadastre no Asaas.');
    } catch (err) {
      console.error('Erro ao gerar token do webhook Asaas:', err);
      toast.error(await mensagemDoErroFuncao(err, 'Não foi possível gerar o token do webhook.'));
    } finally {
      setGeneratingWebhookToken(false);
    }
  };

  const actionOptions = useMemo(() => {
    const unique = new Set(audit.map((row) => row.action));
    return [...unique].sort();
  }, [audit]);

  const filteredAudit = useMemo(() => {
    const term = auditSearch.trim().toLowerCase();
    return audit.filter((row) => {
      if (auditAction !== 'all' && row.action !== auditAction) return false;
      if (!term) return true;
      const haystack = [
        row.action,
        actionLabel(row.action),
        row.organization_id ? orgs[row.organization_id] || '' : '',
        describeDetails(row.details),
        row.performed_by ? profiles[row.performed_by]?.email || '' : '',
      ].join(' ').toLowerCase();
      return haystack.includes(term);
    });
  }, [audit, auditAction, auditSearch, orgs, profiles]);

  const environments = useMemo(() => {
    const unique = new Set(
      invoiceEnvs.map((row) => row.asaas_environment).filter((env): env is string => !!env),
    );
    return [...unique];
  }, [invoiceEnvs]);

  const lastWebhook = lastWebhooks[0] || null;

  const personLabel = (userId: string | null) => {
    if (!userId) return 'Sistema';
    const profile = profiles[userId];
    if (profile) return profile.nome || profile.email;
    return `${userId.slice(0, 8)}…`;
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar as configurações. ${erro}`} aoTentarNovamente={fetchData} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Configurações e auditoria da plataforma</h2>
          <p className="text-sm text-muted-foreground">
            Integração de pagamentos, administradores e histórico de ações administrativas.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchData}>
          <RefreshCw className="mr-2 h-4 w-4" />Atualizar
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CreditCard className="h-5 w-5 text-primary" />
              <CardTitle>Integração Asaas</CardTitle>
            </div>
            <CardDescription>
              Recebimento das mensalidades dos clientes pela conta Asaas da plataforma.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border p-3 text-sm">
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CloudCog className="h-3.5 w-3.5" />Conexão com a conta Asaas
              </p>
              {asaasStatusError ? (
                <p className="mt-1 text-xs text-destructive">{asaasStatusError}</p>
              ) : !asaasStatus ? (
                <p className="mt-1 text-xs text-muted-foreground">Consultando o Asaas…</p>
              ) : !asaasStatus.configured ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Chave de API não configurada. Informe abaixo para conectar a conta Asaas da plataforma.
                </p>
              ) : asaasStatus.connected === false ? (
                <p className="mt-1 text-xs text-destructive">
                  Credencial configurada, mas o Asaas recusou a conexão: {asaasStatus.error || 'verifique a chave.'}
                </p>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                    Conectado · {asaasStatus.ambiente === 'sandbox' ? 'Sandbox' : 'Produção'}
                  </Badge>
                  {(asaasStatus.conta?.name || asaasStatus.conta?.email) && (
                    <span className="text-xs text-muted-foreground">
                      {[asaasStatus.conta?.name, asaasStatus.conta?.email].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </div>
              )}
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Empresas cadastradas como clientes, geração de faturas, sincronização de status e cancelamento de
                cobranças são feitos direto na conta Asaas pelo painel.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/40 p-3 text-sm">
              <p className="flex items-center gap-1.5 font-medium">
                <KeyRound className="h-3.5 w-3.5 text-primary" />Credenciais protegidas
              </p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                A chave é validada no Asaas, criptografada no servidor e nunca é exibida de volta no navegador.
                {asaasStatus?.source === 'environment'
                  && ' Hoje a conexão usa uma variável de ambiente do servidor; ao salvar aqui, a chave do painel passa a valer.'}
              </p>
              {asaasStatus?.configured && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">
                    {asaasStatus.source === 'environment' ? 'Variável de ambiente' : 'Salva pelo painel'}
                  </Badge>
                  {asaasStatus.key_hint && <code className="rounded bg-background px-1.5 py-0.5">{asaasStatus.key_hint}</code>}
                  {asaasStatus.updated_at && <span>atualizada em {dateTime(asaasStatus.updated_at)}</span>}
                </div>
              )}
              <form
                noValidate
                className="mt-3 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  salvarCredencialAsaas();
                }}
              >
                {asaasKeyAttempted ? <FormErrorSummary errors={asaasKeyErrors} idByField={asaasKeyIds} order={['chave']} /> : null}
                <label htmlFor="asaas-platform-key" className="block text-xs font-medium">
                  Chave de API do Asaas
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1">
                    <Input
                      id="asaas-platform-key"
                      type={showAsaasApiKey ? 'text' : 'password'}
                      {...fieldErrorProps(asaasKeyAttempted ? asaasKeyErrors.chave : undefined, 'asaas-platform-key-erro')}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={asaasStatus?.configured ? 'Informe uma nova chave para substituir' : 'Cole aqui a chave de API da conta Asaas'}
                      value={asaasApiKey}
                      onChange={(event) => setAsaasApiKey(event.target.value)}
                      className="min-h-11 pr-12"
                      disabled={savingAsaasKey}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="absolute right-0 top-0 min-h-11 min-w-11"
                      aria-label={showAsaasApiKey ? 'Ocultar chave' : 'Mostrar chave'}
                      onClick={() => setShowAsaasApiKey((visible) => !visible)}
                      disabled={savingAsaasKey}
                    >
                      {showAsaasApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    className="min-h-11 shrink-0"
                    disabled={savingAsaasKey}
                  >
                    {savingAsaasKey
                      ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      : <ShieldCheck className="mr-2 h-4 w-4" />}
                    Salvar e testar
                  </Button>
                </div>
                <FieldError id="asaas-platform-key-erro" error={asaasKeyAttempted ? asaasKeyErrors.chave : undefined} />
                <p className="text-xs leading-5 text-muted-foreground">
                  Chaves de sandbox do Asaas começam com <code>$aact_hmlg</code>; as demais são tratadas como produção.
                  A chave é testada no Asaas antes de ser salva.
                </p>
              </form>
            </div>

            <div className="space-y-1.5">
              <p className="text-sm font-medium">URL do webhook (Asaas → plataforma)</p>
              <div className="flex gap-2">
                <code className="flex-1 break-all rounded bg-muted p-2 text-xs">{WEBHOOK_URL}</code>
                <Button
                  size="icon"
                  variant="outline"
                  aria-label="Copiar URL do webhook"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(WEBHOOK_URL);
                      toast.success('URL do webhook copiada.');
                    } catch {
                      toast.error('Não foi possível copiar.');
                    }
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Cadastre esta URL no Asaas para receber a confirmação de pagamento e liberar o plano automaticamente.
              </p>

              <div className="mt-3 space-y-2 rounded-lg border bg-background p-3">
                <p className="text-xs font-medium">Token de autenticação do webhook</p>
                {asaasStatus?.webhook_configured ? (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="outline">
                      {asaasStatus.webhook_source === 'environment' ? 'Variável de ambiente' : 'Salvo pelo painel'}
                    </Badge>
                    {asaasStatus.webhook_token_hint && (
                      <code className="rounded bg-muted px-1.5 py-0.5">{asaasStatus.webhook_token_hint}</code>
                    )}
                    {asaasStatus.webhook_token_updated_at && (
                      <span>gerado em {dateTime(asaasStatus.webhook_token_updated_at)}</span>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Nenhum token de webhook configurado ainda.</p>
                )}
                <p className="text-xs leading-5 text-muted-foreground">
                  Gere um token aqui e cole-o no campo de token de autenticação do webhook no Asaas.
                  Ao gerar um novo, o anterior deixa de valer.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={gerarTokenWebhook}
                  disabled={generatingWebhookToken}
                >
                  {generatingWebhookToken
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <KeyRound className="mr-2 h-4 w-4" />}
                  {asaasStatus?.webhook_configured ? 'Gerar novo token' : 'Gerar token seguro'}
                </Button>
                {generatedWebhookToken && (
                  <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
                    <p className="text-xs font-medium">
                      Copie o token agora — ele não será exibido novamente:
                    </p>
                    <div className="mt-2 flex gap-2">
                      <code className="flex-1 break-all rounded bg-background p-2 text-xs">{generatedWebhookToken}</code>
                      <Button
                        type="button"
                        size="icon"
                        variant="outline"
                        aria-label="Copiar token do webhook"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(generatedWebhookToken);
                            toast.success('Token do webhook copiado.');
                          } catch {
                            toast.error('Não foi possível copiar.');
                          }
                        }}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border p-3 text-sm">
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Activity className="h-3.5 w-3.5" />Último evento recebido
                </p>
                {lastWebhook ? (
                  <>
                    <p className="mt-1 font-medium">{lastWebhook.event_type}</p>
                    <p className="text-xs text-muted-foreground">
                      {dateTime(lastWebhook.created_at)} ·{' '}
                      {lastWebhook.status === 'failed' ? 'falhou' : lastWebhook.status === 'processed' ? 'processado' : 'processando'}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">Nenhum evento recebido ainda.</p>
                )}
              </div>
              <div className="rounded-lg border p-3 text-sm">
                <p className="text-xs text-muted-foreground">Ambientes usados nas faturas</p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {environments.length === 0 && (
                    <span className="text-xs text-muted-foreground">Sem faturas com ambiente registrado.</span>
                  )}
                  {environments.map((env) => (
                    <Badge key={env} variant="outline">{env}</Badge>
                  ))}
                </div>
              </div>
            </div>

            {lastWebhook?.status === 'failed' && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                <p className="font-medium text-destructive">Falha no último webhook</p>
                <p className="text-muted-foreground">{lastWebhook.error_message || 'Sem detalhes do erro.'}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              <CardTitle>Administradores da plataforma</CardTitle>
            </div>
            <CardDescription>
              Contas com acesso ao painel administrativo. Inclusão e remoção são feitas por SQL/service role.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {admins.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhum administrador cadastrado.</p>
            )}
            <ul className="divide-y divide-border">
              {admins.map((admin) => {
                const profile = profiles[admin.user_id];
                const isMe = admin.user_id === user?.id;
                return (
                  <li key={admin.user_id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">
                        {profile ? profile.nome || profile.email : 'Sem perfil cadastrado'}
                        {isMe && <span className="ml-2 text-xs text-muted-foreground">(você)</span>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {profile?.email || admin.user_id}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">desde {dateTime(admin.created_at)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <span>
                O painel administrativo só é liberado para contas listadas em <code>platform_admins</code>. Ações
                sensíveis (bloqueio, cortesia, plano, VIP) ficam registradas na auditoria abaixo.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <History className="h-4 w-4 text-primary" /> Registro de auditoria
              </CardTitle>
              <CardDescription>Ações administrativas mais recentes da plataforma.</CardDescription>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative">
                <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  className="pl-8 sm:w-56"
                  placeholder="Buscar ação, empresa ou detalhe"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                />
              </div>
              <Select value={auditAction} onValueChange={setAuditAction}>
                <SelectTrigger className="sm:w-52"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as ações</SelectItem>
                  {actionOptions.map((action) => (
                    <SelectItem key={action} value={action}>{actionLabel(action)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <AdminMobileList
            label="Auditoria administrativa em cartões"
            emptyMessage="Nenhuma ação administrativa registrada com esses filtros."
            isEmpty={filteredAudit.length === 0}
          >
            {filteredAudit.map((row) => (
              <AdminMobileCard
                key={row.id}
                title={actionLabel(row.action)}
                subtitle={dateTime(row.created_at)}
                fields={[
                  {
                    label: 'Empresa',
                    value: row.organization_id ? orgs[row.organization_id] || `${row.organization_id.slice(0, 8)}…` : '—',
                  },
                  { label: 'Executado por', value: personLabel(row.performed_by) },
                  { label: 'Detalhes', value: describeDetails(row.details) },
                ]}
              />
            ))}
          </AdminMobileList>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[820px] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="py-3 pr-3">Data</th>
                  <th className="py-3 pr-3">Ação</th>
                  <th className="py-3 pr-3">Empresa</th>
                  <th className="py-3 pr-3">Executado por</th>
                  <th className="py-3 pr-3">Detalhes</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-muted-foreground">
                      Nenhuma ação administrativa registrada com esses filtros.
                    </td>
                  </tr>
                ) : filteredAudit.map((row) => (
                  <tr key={row.id} className="border-b align-top last:border-0">
                    <td className="whitespace-nowrap py-3 pr-3 text-xs">{dateTime(row.created_at)}</td>
                    <td className="py-3 pr-3">
                      <Badge variant="outline">{actionLabel(row.action)}</Badge>
                    </td>
                    <td className="py-3 pr-3">
                      {row.organization_id ? orgs[row.organization_id] || `${row.organization_id.slice(0, 8)}…` : '—'}
                    </td>
                    <td className="py-3 pr-3 text-xs">{personLabel(row.performed_by)}</td>
                    <td className="py-3 pr-3 text-xs text-muted-foreground">
                      <span className="block max-w-[420px] break-words">{describeDetails(row.details)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
