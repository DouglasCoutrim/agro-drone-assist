import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Ban, CheckCircle2, CloudCog, CreditCard, Crown, Eye, FilePlus2, Gift, Key, Loader2, MoreHorizontal,
  Package, Receipt, RefreshCw, Search, Users, XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatCpfCnpj, formatCurrency, formatDate, formatPhone, getErrorMessage, todayDateInput } from '@/lib/formatters';
import { planDisplayName } from '@/lib/plan-catalog';
import { mensagemDoErroFuncao } from '@/lib/functionsError';
import { useAuth } from '@/hooks/useAuth';
import { useConfirm } from '@/hooks/useConfirm';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import { AdminMobileCard, AdminMobileList } from './AdminMobileCards';

interface Org {
  id: string; name: string; slug: string; status: string; plan: string; plan_id: string | null;
  monthly_fee: number; next_due_date: string | null; is_vip: boolean; subscription_status: string;
  created_at: string; trial_ends_at: string | null; billing_cycle: string; cycle_discount: number;
  max_users: number; max_os_per_month: number; cortesia_ate: string | null;
  fiscal_module_active?: boolean | null; plan_features_snapshot?: unknown;
  cortesia_concedida_em: string | null; blocked_at: string | null; blocked_reason: string | null;
  cancel_at_period_end: boolean; canceled_at: string | null;
  asaas_subscription_id: string | null; asaas_subscription_status: string | null; asaas_subscription_billing_type: string | null;
  asaas_customer_id: string | null; asaas_customer_synced_at: string | null; asaas_customer_error: string | null;
  email_contato: string | null; celular: string | null; telefone: string | null; documento: string | null;
  cep: string | null; endereco: string | null; numero: string | null; complemento: string | null;
  bairro: string | null; cidade: string | null; marketing_opt_in: boolean; marketing_opt_in_at: string | null;
}
interface Plan {
  id: string; name: string; slug: string; monthly_price: number; yearly_price: number;
  max_users: number; max_os_per_month: number; active: boolean;
  visivel_publicamente: boolean; cobravel: boolean;
}
interface ProfileRow { id: string; email: string; nome: string; organization_id: string | null; }
interface OrgUser extends ProfileRow { roles: string[]; }
interface InvoiceRow {
  id: string; competencia: string; valor: number; vencimento: string; status: string;
  payment_url: string | null; billing_cycle: string | null;
}
interface CheckoutRow {
  id: string; plan_slug: string; billing_cycle: string; status: string; created_at: string;
  expires_at: string; invoice_id: string | null; last_error: string | null; add_notas_fiscais: boolean;
}

const PAGE_SIZE = 10;
const today = () => todayDateInput();

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', tecnico: 'Técnico', consulta: 'Consulta' };

const CHECKOUT_STATUS_LABEL: Record<string, string> = {
  created: 'Criada', awaiting_payment: 'Aguardando pagamento', paid: 'Paga',
  expired: 'Expirada', cancelled: 'Cancelada', failed: 'Falhou',
};

const INVOICE_STATUS_LABEL: Record<string, string> = {
  pendente: 'Pendente', vencido: 'Vencido', pago: 'Pago', cancelado: 'Cancelado',
};

type Filter = 'all' | 'active' | 'trial' | 'blocked' | 'overdue' | 'canceling' | 'cortesia' | 'vip';

const isTrialOrg = (o: Org) => o.status === 'trial' || o.subscription_status === 'trialing';
const isTrialExpired = (o: Org) =>
  isTrialOrg(o) && !!o.trial_ends_at && new Date(o.trial_ends_at).getTime() < Date.now();
const isCourtesyActive = (o: Org) => !!o.cortesia_ate && o.cortesia_ate >= today();

function invoiceBadge(status: string) {
  if (status === 'pago') return <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">Pago</Badge>;
  if (status === 'vencido') return <Badge variant="destructive">Vencido</Badge>;
  if (status === 'cancelado') return <Badge variant="secondary">Cancelado</Badge>;
  return <Badge className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">{INVOICE_STATUS_LABEL[status] || status}</Badge>;
}

export default function TenantsTab() {
  const { user } = useAuth();
  const confirm = useConfirm();

  const [orgs, setOrgs] = useState<Org[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [profiles, setProfiles] = useState<Pick<ProfileRow, 'id' | 'organization_id'>[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  /** 'all' durante a sincronização em lote; id da empresa nas ações individuais no Asaas. */
  const [asaasBusy, setAsaasBusy] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);

  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [detailUsers, setDetailUsers] = useState<OrgUser[]>([]);
  const [detailInvoices, setDetailInvoices] = useState<InvoiceRow[]>([]);
  const [detailCheckouts, setDetailCheckouts] = useState<CheckoutRow[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const [planDialog, setPlanDialog] = useState<{ org: Org; planId: string } | null>(null);
  const [courtesyDialog, setCourtesyDialog] = useState<{ org: Org; planSlug: string; until: string } | null>(null);
  const [statusDialog, setStatusDialog] = useState<{ org: Org; block: boolean; reason: string } | null>(null);
  const [passwordDialog, setPasswordDialog] = useState<{ userId: string; email: string; password: string; reason: string } | null>(null);
  const [resettingPassword, setResettingPassword] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [oRes, pRes, uRes] = await Promise.all([
        supabase.from('organizations' as any).select('*').order('created_at', { ascending: false }),
        supabase.from('subscription_plans' as any).select('*').order('monthly_price', { ascending: true }),
        supabase.from('profiles').select('id,organization_id'),
      ]);
      const firstError = oRes.error || pRes.error || uRes.error;
      if (firstError) throw firstError;
      setOrgs((oRes.data as Org[]) || []);
      setPlans((pRes.data as Plan[]) || []);
      setProfiles(uRes.data || []);
    } catch (err) {
      console.error('Erro ao carregar clientes:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const selectedOrg = useMemo(
    () => (selectedOrgId ? orgs.find((o) => o.id === selectedOrgId) ?? null : null),
    [orgs, selectedOrgId],
  );

  const loadOrgDetail = useCallback(async (orgId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    try {
      const [pRes, invRes, ckRes] = await Promise.all([
        supabase.from('profiles').select('id,email,nome,organization_id').eq('organization_id', orgId),
        supabase.from('tenant_invoices' as any)
          .select('id,competencia,valor,vencimento,status,payment_url,billing_cycle')
          .eq('organization_id', orgId).order('vencimento', { ascending: false }).limit(12),
        supabase.from('checkout_sessions' as any)
          .select('id,plan_slug,billing_cycle,status,created_at,expires_at,invoice_id,last_error,add_notas_fiscais')
          .eq('organization_id', orgId).order('created_at', { ascending: false }).limit(8),
      ]);
      const firstError = pRes.error || invRes.error || ckRes.error;
      if (firstError) throw firstError;

      const users = (pRes.data as ProfileRow[]) || [];
      const rolesByUser: Record<string, string[]> = {};
      if (users.length > 0) {
        const { data: rolesData, error: rolesError } = await supabase
          .from('user_roles').select('user_id,role').in('user_id', users.map((u) => u.id));
        if (rolesError) throw rolesError;
        ((rolesData as { user_id: string; role: string }[]) || []).forEach((r) => {
          rolesByUser[r.user_id] = [...(rolesByUser[r.user_id] || []), r.role];
        });
      }
      setDetailUsers(users.map((u) => ({ ...u, roles: rolesByUser[u.id] || [] })));
      setDetailInvoices((invRes.data as InvoiceRow[]) || []);
      setDetailCheckouts((ckRes.data as CheckoutRow[]) || []);
    } catch (err) {
      console.error('Erro ao carregar detalhes da empresa:', err);
      setDetailError(getErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedOrgId) {
      loadOrgDetail(selectedOrgId);
    } else {
      setDetailUsers([]);
      setDetailInvoices([]);
      setDetailCheckouts([]);
      setDetailError(null);
    }
  }, [selectedOrgId, loadOrgDetail]);

  const planById = useMemo(() => new Map(plans.map((p) => [p.id, p])), [plans]);
  const usersByOrg = useMemo(() => {
    const map = new Map<string, number>();
    profiles.forEach((p) => {
      if (!p.organization_id) return;
      map.set(p.organization_id, (map.get(p.organization_id) || 0) + 1);
    });
    return map;
  }, [profiles]);

  const cobravelPlans = useMemo(
    () => plans.filter((p) => p.active && p.cobravel),
    [plans],
  );
  const courtesyPlans = useMemo(
    () => plans.filter((p) => p.active && !p.cobravel),
    [plans],
  );

  const planName = useCallback((org: Org) => {
    if (org.plan_id && planById.get(org.plan_id)) return planById.get(org.plan_id)!.name;
    return planDisplayName(org.plan);
  }, [planById]);

  const logAudit = useCallback(async (action: string, orgId: string, details: Record<string, unknown>) => {
    const { error } = await supabase.from('admin_audit_log').insert({
      action,
      organization_id: orgId,
      target_id: orgId,
      performed_by: user?.id || null,
      details: details as any,
    });
    if (error) console.warn('Falha ao registrar auditoria administrativa:', error.message);
  }, [user?.id]);

  const updateOrg = useCallback(async (org: Org, patch: Record<string, unknown>, msg: string) => {
    setBusy(org.id);
    const { error } = await supabase.from('organizations' as any).update(patch).eq('id', org.id);
    setBusy(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return false;
    }
    toast.success(msg);
    await fetchData();
    return true;
  }, [fetchData]);

  /** Alinha a assinatura recorrente no Asaas ao estado atual da empresa (valor, ciclo ou cancelamento). */
  const syncAsaasSubscription = useCallback(async (orgId: string, temAssinatura: boolean) => {
    if (!temAssinatura) return;
    try {
      const { data, error } = await supabase.functions.invoke('asaas-admin', {
        body: { action: 'sync-subscription', organization_id: orgId },
      });
      const falha = error || (data as any)?.ok === false;
      if (falha) {
        const detalhe = (data as any)?.error || (error as any)?.message || 'erro desconhecido';
        toast.warning(`A assinatura no Asaas não foi sincronizada: ${detalhe}`);
      }
    } catch (e: any) {
      toast.warning(`A assinatura no Asaas não foi sincronizada: ${e?.message || 'erro desconhecido'}`);
    }
  }, []);

  const toggleVip = async (org: Org) => {
    const patch = { is_vip: !org.is_vip };
    const ok = await updateOrg(org, patch, !org.is_vip ? 'Liberação VIP ativada' : 'Liberação VIP removida');
    if (ok) {
      await logAudit('tenant_vip_toggled', org.id, { is_vip: !org.is_vip });
      await syncAsaasSubscription(org.id, !!org.asaas_subscription_id);
    }
  };

  const confirmStatusChange = async () => {
    if (!statusDialog || !statusDialog.reason.trim()) return;
    const { org, block, reason } = statusDialog;
    const ok = await updateOrg(
      org,
      {
        status: block ? 'blocked' : 'active',
        subscription_status: block ? 'canceled' : 'active',
        blocked_at: block ? new Date().toISOString() : null,
        blocked_reason: block ? reason.trim() : null,
        cancel_at_period_end: false,
        canceled_at: null,
      },
      block ? 'Empresa bloqueada' : 'Empresa desbloqueada',
    );
    if (ok) {
      await logAudit(block ? 'tenant_blocked_manual' : 'tenant_unblocked_manual', org.id, {
        reason: reason.trim(),
        previous_status: org.status,
      });
      setStatusDialog(null);
    }
  };

  const toggleFiscalModule = async (org: Org) => {
    const ativar = !org.fiscal_module_active;
    const ok = await updateOrg(
      org,
      {
        fiscal_module_active: ativar,
        fiscal_module_activated_at: ativar ? new Date().toISOString() : null,
      },
      ativar ? 'Módulo fiscal ativado' : 'Módulo fiscal desativado',
    );
    if (ok) await logAudit('tenant_fiscal_module_toggled', org.id, { fiscal_module_active: ativar });
  };

  const applyPlanChange = async () => {
    if (!planDialog || !planDialog.planId) return;
    const plan = plans.find((p) => p.id === planDialog.planId);
    if (!plan) return;
    const org = planDialog.org;
    const ok = await updateOrg(
      org,
      {
        plan_id: plan.id,
        plan: plan.slug,
        monthly_fee: plan.monthly_price,
        max_users: plan.max_users,
        max_os_per_month: plan.max_os_per_month,
        status: 'active',
        subscription_status: 'active',
        cancel_at_period_end: false,
        canceled_at: null,
        cortesia_ate: null,
        cortesia_concedida_por: null,
        cortesia_concedida_em: null,
        // Troca explícita de plano encerra o grandfathering: vale a matriz nova.
        plan_features_snapshot: null,
      },
      `Plano alterado para ${plan.name}`,
    );
    if (ok) {
      await logAudit('plan_changed', org.id, {
        from_plan: org.plan,
        to_plan: plan.slug,
        monthly_fee: plan.monthly_price,
      });
      await syncAsaasSubscription(org.id, !!org.asaas_subscription_id);
      setPlanDialog(null);
    }
  };

  const applyCourtesy = async () => {
    if (!courtesyDialog) return;
    const { org, planSlug, until } = courtesyDialog;
    if (!planSlug) return toast.error('Selecione um plano de cortesia.');
    if (!until || until < today()) return toast.error('Escolha uma data final igual ou posterior a hoje.');
    setBusy(org.id);
    const { error } = await (supabase.rpc as any)('conceder_cortesia', {
      _org: org.id, _plan_slug: planSlug, _ate: until,
    });
    setBusy(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    toast.success(`Cortesia concedida até ${formatDate(until)}`);
    setCourtesyDialog(null);
    await fetchData();
    await syncAsaasSubscription(org.id, !!org.asaas_subscription_id);
  };

  const revokeCourtesy = async (org: Org) => {
    const ok = await confirm({
      title: 'Revogar cortesia',
      description: `${org.name} voltará para o plano comercial padrão (Essencial), com a mensalidade correspondente.`,
      confirmText: 'Revogar cortesia',
      variant: 'destructive',
    });
    if (!ok) return;
    setBusy(org.id);
    const { error } = await (supabase.rpc as any)('revogar_cortesia', { _org: org.id });
    setBusy(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    toast.success('Cortesia revogada');
    await fetchData();
  };

  const handleResetPassword = async () => {
    if (!passwordDialog) return;
    if (passwordDialog.password.length < 8) return toast.error('A nova senha deve ter ao menos 8 caracteres.');
    if (!passwordDialog.reason.trim()) return toast.error('Informe o motivo do reset.');
    setResettingPassword(true);
    const { error } = await supabase.functions.invoke('admin-reset-tenant-password', {
      body: {
        target_user_id: passwordDialog.userId,
        new_password: passwordDialog.password,
        reason: passwordDialog.reason.trim(),
      },
    });
    setResettingPassword(false);
    if (error) {
      toast.error(await mensagemDoErroFuncao(error, 'Não foi possível resetar a senha.'));
      return;
    }
    toast.success('Senha redefinida com sucesso.');
    setPasswordDialog(null);
  };

  const callAsaasAdmin = useCallback(async <T,>(action: string, payload?: Record<string, unknown>): Promise<T> => {
    const { data, error } = await supabase.functions.invoke('asaas-admin', {
      body: { action, ...(payload || {}) },
    });
    if (error) throw new Error(await mensagemDoErroFuncao(error, 'Não foi possível falar com o Asaas.'));
    const corpo = data as { ok?: boolean; error?: string } | null;
    if (corpo && corpo.ok === false) throw new Error(corpo.error || 'Falha na integração com o Asaas.');
    return data as T;
  }, []);

  const syncAllCustomers = async () => {
    const ok = await confirm({
      title: 'Sincronizar clientes com o Asaas',
      description:
        'As empresas serão cadastradas ou atualizadas como clientes na conta Asaas da plataforma. Clientes já existentes são reaproveitados pelo CPF/CNPJ ou e-mail.',
      confirmText: 'Sincronizar',
    });
    if (!ok) return;
    setAsaasBusy('all');
    try {
      const res = await callAsaasAdmin<{ total: number; created: number; linked: number; updated: number; failed: number; errors?: { error: string }[] }>('sync-customers');
      const resumo = `${res.total} empresa(s) verificada(s) · ${res.created} criada(s) · ${res.linked} vinculada(s) · ${res.updated} atualizada(s)`;
      if (res.failed > 0) {
        toast.warning(`${resumo} · ${res.failed} com erro`, { description: res.errors?.[0]?.error });
      } else {
        toast.success(resumo);
      }
      await fetchData();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAsaasBusy(null);
    }
  };

  const syncOrgCustomer = async (org: Org) => {
    setAsaasBusy(org.id);
    try {
      const res = await callAsaasAdmin<{ status: 'created' | 'linked' | 'updated'; customer_id: string }>('create-customer', {
        organization_id: org.id,
      });
      const label = res.status === 'created'
        ? 'Cliente criado no Asaas'
        : res.status === 'linked'
          ? 'Cliente já existente vinculado no Asaas'
          : 'Cadastro do cliente atualizado no Asaas';
      const syncedAt = new Date().toISOString();
      setOrgs((prev) => prev.map((o) => (o.id === org.id
        ? { ...o, asaas_customer_id: res.customer_id, asaas_customer_synced_at: syncedAt, asaas_customer_error: null }
        : o)));
      toast.success(`${label} (${res.customer_id})`);
    } catch (err) {
      const msg = getErrorMessage(err);
      setOrgs((prev) => prev.map((o) => (o.id === org.id ? { ...o, asaas_customer_error: msg } : o)));
      toast.error(msg);
    } finally {
      setAsaasBusy(null);
    }
  };

  const generateInvoiceForOrg = async (org: Org) => {
    const ok = await confirm({
      title: 'Gerar fatura do mês no Asaas',
      description: `Será criada a cobrança da mensalidade de ${org.name} na conta Asaas da plataforma, com vencimento no próximo dia 10.`,
      confirmText: 'Gerar fatura',
    });
    if (!ok) return;
    setAsaasBusy(org.id);
    try {
      const { data, error } = await supabase.functions.invoke('generate-monthly-invoices', {
        body: { organization_id: org.id },
      });
      if (error) throw new Error(await mensagemDoErroFuncao(error, 'Não foi possível gerar a fatura.'));
      const res = (data || {}) as {
        created?: number; skipped?: number; failed?: number; errors?: string[];
        results?: { paymentUrl: string | null; chargeCreated: boolean }[];
      };
      if ((res.created || 0) > 0 && res.results?.[0]?.chargeCreated) {
        toast.success('Fatura gerada no Asaas com o link de pagamento.');
      } else if ((res.failed || 0) > 0) {
        toast.warning('Não foi possível gerar a cobrança no Asaas', { description: res.errors?.[0] });
      } else if ((res.created || 0) > 0) {
        toast.warning('Fatura registrada sem cobrança no Asaas', { description: res.errors?.[0] });
      } else if ((res.skipped || 0) > 0) {
        toast.info('Esta empresa já tem fatura na competência atual.');
      } else {
        toast.warning('Nada foi gerado: a empresa precisa ter mensalidade acima de zero, não ter assinatura recorrente no Asaas e não estar bloqueada ou cancelada.');
      }
      await loadOrgDetail(org.id);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setAsaasBusy(null);
    }
  };

  const statusBadges = (o: Org) => {
    const items: ReactElement[] = [];
    if (o.is_vip) {
      items.push(
        <Badge key="vip" className="border-vc-amber/20 bg-vc-amber-light text-vc-amber-text">
          <Crown className="mr-1 h-3 w-3" />VIP
        </Badge>,
      );
    }
    if (o.status === 'blocked') {
      items.push(<Badge key="blocked" variant="destructive">Bloqueado</Badge>);
    } else if (isCourtesyActive(o)) {
      items.push(
        <Badge key="cortesia" className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          Cortesia
        </Badge>,
      );
    } else if (isTrialExpired(o)) {
      items.push(
        <Badge key="trial-exp" className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">
          Teste expirado
        </Badge>,
      );
    } else if (isTrialOrg(o)) {
      items.push(<Badge key="trial" className="border-sky-500/20 bg-sky-500/15 text-sky-700 dark:text-sky-400">Em teste</Badge>);
    } else if (o.status === 'overdue' || o.status === 'past_due' || o.subscription_status === 'past_due') {
      items.push(
        <Badge key="overdue" className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">
          Inadimplente
        </Badge>,
      );
    } else if (o.status === 'canceled' || o.subscription_status === 'canceled') {
      items.push(<Badge key="canceled" variant="secondary">Cancelado</Badge>);
    } else if (o.status === 'active' || o.subscription_status === 'active') {
      items.push(
        <Badge key="active" className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
          Ativo
        </Badge>,
      );
    } else {
      items.push(<Badge key="other" variant="outline">{o.status}</Badge>);
    }
    if (o.status === 'blocked' && isCourtesyActive(o)) {
      items.push(<Badge key="cortesia-2" variant="outline">Cortesia</Badge>);
    }
    if (o.cancel_at_period_end && o.status !== 'canceled' && o.status !== 'blocked') {
      items.push(
        <Badge key="cancelando" className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">
          Cancelada{o.next_due_date ? ` (acesso até ${formatDate(o.next_due_date)})` : ''}
        </Badge>,
      );
    }
    return <div className="flex flex-wrap gap-1">{items}</div>;
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const hoje = today();
    return orgs.filter((o) => {
      if (term) {
        const haystack = `${o.name} ${o.slug} ${o.plan} ${planName(o)}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      switch (filter) {
        case 'active': return o.status === 'active' || o.subscription_status === 'active';
        case 'trial': return isTrialOrg(o);
        case 'blocked': return o.status === 'blocked';
        case 'overdue': return ['overdue', 'past_due'].includes(o.status) || o.subscription_status === 'past_due';
        case 'canceling': return !!o.cancel_at_period_end && o.status !== 'canceled' && o.status !== 'blocked';
        case 'cortesia': return !!o.cortesia_ate && o.cortesia_ate >= hoje;
        case 'vip': return o.is_vip;
        default: return true;
      }
    });
  }, [orgs, search, filter, planName]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openPlanDialog = (org: Org) => {
    setSelectedOrgId(null);
    const currentIsBillable = cobravelPlans.some((p) => p.id === org.plan_id);
    setPlanDialog({ org, planId: currentIsBillable ? org.plan_id! : cobravelPlans[0]?.id || '' });
  };
  const openCourtesyDialog = (org: Org) => {
    setSelectedOrgId(null);
    setCourtesyDialog({
      org,
      planSlug: courtesyPlans[0]?.slug || '',
      until: org.cortesia_ate || today(),
    });
  };
  const openStatusDialog = (org: Org, block: boolean) => {
    setSelectedOrgId(null);
    setStatusDialog({ org, block, reason: '' });
  };


  const prazoEmpresa = (o: Org) => o.cortesia_ate
    ? `Cortesia até ${formatDate(o.cortesia_ate)}`
    : o.next_due_date
      ? formatDate(o.next_due_date)
      : o.trial_ends_at
        ? `Teste até ${formatDate(o.trial_ends_at)}`
        : '—';

  const acoesEmpresa = (o: Org) => (
    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex min-h-11 items-center gap-2">
        <Switch
          checked={o.is_vip}
          disabled={busy === o.id}
          onCheckedChange={() => toggleVip(o)}
          aria-label={`VIP de ${o.name}`}
        />
        <Label className="text-xs text-muted-foreground">VIP</Label>
      </div>
      <div className="flex min-h-11 items-center gap-2">
        <Switch
          checked={!!o.fiscal_module_active}
          disabled={busy === o.id}
          onCheckedChange={() => toggleFiscalModule(o)}
          aria-label={`Módulo fiscal de ${o.name}`}
        />
        <Label className="text-xs text-muted-foreground">Fiscal</Label>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="min-h-11 min-w-11 sm:min-h-11 sm:min-w-11" disabled={busy === o.id} aria-label={`Ações de ${o.name}`}>
            {busy === o.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setSelectedOrgId(o.id)}>
            <Eye className="mr-2 h-4 w-4" />Ver detalhes
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openPlanDialog(o)} disabled={cobravelPlans.length === 0}>
            <Package className="mr-2 h-4 w-4" />Alterar plano
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openCourtesyDialog(o)} disabled={courtesyPlans.length === 0}>
            <Gift className="mr-2 h-4 w-4" />Conceder cortesia
          </DropdownMenuItem>
          {o.cortesia_ate && (
            <DropdownMenuItem onClick={() => revokeCourtesy(o)}>
              <XCircle className="mr-2 h-4 w-4" />Revogar cortesia
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          {o.status === 'blocked' || o.status === 'canceled' ? (
            <DropdownMenuItem onClick={() => openStatusDialog(o, false)}>
              <CheckCircle2 className="mr-2 h-4 w-4" />
              {o.status === 'canceled' ? 'Reativar acesso' : 'Desbloquear acesso'}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="text-destructive" onClick={() => openStatusDialog(o, true)}>
              <Ban className="mr-2 h-4 w-4" />Suspender / bloquear
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar os clientes. ${erro}`} aoTentarNovamente={fetchData} />;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Gerenciamento de clientes</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {orgs.length} empresa(s) cadastrada(s). Clique na empresa para ver usuários, faturas e checkouts.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative">
              <Search className="absolute left-2.5 top-3 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8 sm:w-64"
                placeholder="Buscar empresa, slug ou plano..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>
            <Select value={filter} onValueChange={(v) => { setFilter(v as Filter); setPage(1); }}>
              <SelectTrigger className="sm:w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="active">Ativos</SelectItem>
                <SelectItem value="trial">Em teste</SelectItem>
                <SelectItem value="overdue">Inadimplentes</SelectItem>
                <SelectItem value="blocked">Bloqueados</SelectItem>
                <SelectItem value="canceling">Cancelando</SelectItem>
                <SelectItem value="cortesia">Cortesia ativa</SelectItem>
                <SelectItem value="vip">VIP</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={syncAllCustomers} disabled={asaasBusy === 'all'} title="Cadastrar ou atualizar as empresas como clientes na conta Asaas">
              {asaasBusy === 'all' ? <Loader2 className="h-4 w-4 animate-spin lg:mr-2" /> : <CloudCog className="h-4 w-4 lg:mr-2" />}
              <span className="hidden lg:inline">Sincronizar clientes no Asaas</span>
              <span className="lg:hidden">Asaas</span>
            </Button>
            <Button variant="outline" size="icon" onClick={fetchData} aria-label="Atualizar clientes">
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <AdminMobileList
            label="Empresas em cartões"
            emptyMessage="Nenhuma empresa encontrada com esses filtros."
            isEmpty={pageItems.length === 0}
          >
            {pageItems.map((o) => {
              const equipe = usersByOrg.get(o.id) || 0;
              return (
                <AdminMobileCard
                  key={o.id}
                  title={o.name}
                  subtitle={o.slug}
                  badge={statusBadges(o)}
                  onClick={() => setSelectedOrgId(o.id)}
                  ariaLabel={`Ver detalhes de ${o.name}`}
                  fields={[
                    { label: 'Plano', value: `${planName(o)} · Ciclo ${o.billing_cycle || 'mensal'}` },
                    { label: 'Equipe', value: `${equipe}/${o.max_users === -1 ? '∞' : o.max_users}` },
                    { label: 'Mensalidade', value: formatCurrency(Number(o.monthly_fee || 0)) },
                    { label: 'Vencimento / prazo', value: prazoEmpresa(o) },
                  ]}
                  actions={acoesEmpresa(o)}
                />
              );
            })}
          </AdminMobileList>
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader className="data-table-header-row">
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  <TableHead>Plano</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Equipe</TableHead>
                  <TableHead>Mensalidade</TableHead>
                  <TableHead>Vencimento / prazo</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pageItems.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                      Nenhuma empresa encontrada com esses filtros.
                    </TableCell>
                  </TableRow>
                )}
                {pageItems.map((o) => {
                  const equipe = usersByOrg.get(o.id) || 0;
                  const semCobranca = o.is_vip || isCourtesyActive(o) || Number(o.monthly_fee || 0) === 0;
                  return (
                    <TableRow key={o.id} className="group cursor-pointer hover:bg-muted/50" onClick={() => setSelectedOrgId(o.id)}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <span className="max-w-[220px] truncate">{o.name}</span>
                          <Eye className="h-3 w-3 text-primary opacity-0 transition-opacity group-hover:opacity-100" />
                        </div>
                        <p className="text-xs text-muted-foreground">{o.slug}</p>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{planName(o)}</div>
                        <p className="text-xs text-muted-foreground">Ciclo {o.billing_cycle || 'mensal'}</p>
                      </TableCell>
                      <TableCell>{statusBadges(o)}</TableCell>
                      <TableCell className="text-sm">
                        {equipe}/{o.max_users === -1 ? '∞' : o.max_users}
                      </TableCell>
                      <TableCell className={`text-sm ${semCobranca && Number(o.monthly_fee || 0) > 0 ? 'text-muted-foreground line-through' : ''}`}>
                        {formatCurrency(Number(o.monthly_fee || 0))}
                      </TableCell>
                      <TableCell className="text-sm">{prazoEmpresa(o)}</TableCell>
                      <TableCell className="text-right">{acoesEmpresa(o)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <p className="text-xs text-muted-foreground">{filtered.length} resultado(s)</p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>Anterior</Button>
              <span className="text-sm">{safePage} / {totalPages}</span>
              <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>Próxima</Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Detalhes da empresa */}
      <Dialog open={!!selectedOrgId} onOpenChange={(open) => { if (!open) setSelectedOrgId(null); }}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Empresa: {selectedOrg?.name || '...'}</DialogTitle>
            <DialogDescription>
              Plano, usuários, faturas e sessões de checkout desta empresa.
            </DialogDescription>
          </DialogHeader>

          {selectedOrg && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                {statusBadges(selectedOrg)}
                {selectedOrg.is_vip && (
                  <span className="text-[10px] font-bold uppercase text-amber-500">VIP ativo</span>
                )}
                <span className="text-xs text-muted-foreground">/{selectedOrg.slug}</span>
              </div>

              {(selectedOrg.status === 'blocked' || selectedOrg.status === 'canceled') && selectedOrg.blocked_reason && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">
                    {selectedOrg.status === 'canceled' ? 'Assinatura cancelada' : 'Empresa bloqueada'}
                  </p>
                  <p className="text-muted-foreground">
                    {selectedOrg.blocked_reason}
                    {selectedOrg.blocked_at ? ` · em ${new Date(selectedOrg.blocked_at).toLocaleString('pt-BR')}` : ''}
                  </p>
                </div>
              )}

              {selectedOrg.cancel_at_period_end && selectedOrg.status !== 'canceled' && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
                  <p className="font-medium text-amber-700 dark:text-amber-400">Cancelamento agendado</p>
                  <p className="text-muted-foreground">
                    Acesso liberado até {selectedOrg.next_due_date ? formatDate(selectedOrg.next_due_date) : 'o fim do período'}.
                    {selectedOrg.canceled_at ? ` Solicitado em ${new Date(selectedOrg.canceled_at).toLocaleString('pt-BR')}.` : ''}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Plano atual</p>
                  <p className="font-medium">{planName(selectedOrg)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Mensalidade</p>
                  <p className="font-medium">{formatCurrency(Number(selectedOrg.monthly_fee || 0))}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Ciclo</p>
                  <p className="font-medium">{selectedOrg.billing_cycle || 'mensal'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Limites</p>
                  <p className="font-medium">
                    {selectedOrg.max_users === -1 ? '∞' : selectedOrg.max_users} usuários ·{' '}
                    {selectedOrg.max_os_per_month === -1 ? '∞' : selectedOrg.max_os_per_month} OS/mês
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Próximo vencimento</p>
                  <p className="font-medium">{selectedOrg.next_due_date ? formatDate(selectedOrg.next_due_date) : '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Assinatura recorrente (Asaas)</p>
                  <p className="font-medium break-all">
                    {selectedOrg.asaas_subscription_id
                      ? `${selectedOrg.asaas_subscription_id} · ${selectedOrg.asaas_subscription_billing_type === 'CREDIT_CARD' ? 'Cartão' : 'PIX/Boleto'}`
                      : selectedOrg.asaas_subscription_billing_type
                        ? `Sem assinatura ativa · ${selectedOrg.asaas_subscription_billing_type === 'CREDIT_CARD' ? 'Cartão' : 'PIX/Boleto'}`
                        : '—'}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Teste grátis até</p>
                  <p className="font-medium">{selectedOrg.trial_ends_at ? formatDate(selectedOrg.trial_ends_at) : '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Cortesia até</p>
                  <p className="font-medium">{selectedOrg.cortesia_ate ? formatDate(selectedOrg.cortesia_ate) : '—'}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Criada em</p>
                  <p className="font-medium">{formatDate(selectedOrg.created_at)}</p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Equipe</p>
                  <p className="font-medium">{detailUsers.length || usersByOrg.get(selectedOrg.id) || 0} usuário(s)</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Contato do cadastro</p>
                  <p className="break-words">{selectedOrg.email_contato || '—'}</p>
                  <p className="text-muted-foreground">
                    Celular/WhatsApp:{' '}
                    <span className="text-foreground">
                      {selectedOrg.celular ? formatPhone(selectedOrg.celular) : '—'}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    Telefone:{' '}
                    <span className="text-foreground">{selectedOrg.telefone || '—'}</span>
                  </p>
                  <p className="text-muted-foreground">
                    CPF/CNPJ:{' '}
                    <span className="text-foreground">
                      {selectedOrg.documento ? formatCpfCnpj(selectedOrg.documento) : '—'}
                    </span>
                  </p>
                  <p className="mt-1 text-xs">
                    {selectedOrg.marketing_opt_in ? (
                      <span className="text-emerald-600 dark:text-emerald-400">
                        Marketing autorizado
                        {selectedOrg.marketing_opt_in_at
                          ? ` em ${new Date(selectedOrg.marketing_opt_in_at).toLocaleDateString('pt-BR')}`
                          : ''}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Sem consentimento de marketing</span>
                    )}
                  </p>
                </div>
                <div className="rounded-lg border bg-muted/40 p-3">
                  <p className="text-xs text-muted-foreground">Endereço do cadastro</p>
                  {selectedOrg.endereco || selectedOrg.cidade || selectedOrg.cep ? (
                    <p className="text-muted-foreground">
                      <span className="text-foreground">
                        {[selectedOrg.endereco, selectedOrg.numero].filter(Boolean).join(', ') || '—'}
                      </span>
                      {selectedOrg.complemento ? ` · ${selectedOrg.complemento}` : ''}
                      <br />
                      {[selectedOrg.bairro, selectedOrg.cidade].filter(Boolean).join(' · ') || '—'}
                      {selectedOrg.cep ? ` · CEP ${selectedOrg.cep}` : ''}
                    </p>
                  ) : (
                    <p className="text-muted-foreground">Não informado no cadastro.</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Cliente no Asaas</p>
                  {selectedOrg.asaas_customer_id ? (
                    <>
                      <p className="truncate font-mono text-xs font-medium">{selectedOrg.asaas_customer_id}</p>
                      <p className="text-xs text-muted-foreground">
                        {selectedOrg.asaas_customer_synced_at
                          ? `Sincronizado em ${new Date(selectedOrg.asaas_customer_synced_at).toLocaleString('pt-BR')}`
                          : 'Sincronizado anteriormente'}
                      </p>
                    </>
                  ) : (
                    <p className="text-muted-foreground">Ainda não cadastrado como cliente no Asaas.</p>
                  )}
                  {selectedOrg.asaas_customer_error && (
                    <p className="mt-1 break-words text-xs text-destructive">Último erro: {selectedOrg.asaas_customer_error}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => syncOrgCustomer(selectedOrg)}
                  disabled={asaasBusy === selectedOrg.id}
                >
                  {asaasBusy === selectedOrg.id
                    ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    : <CloudCog className="mr-1.5 h-3.5 w-3.5" />}
                  {selectedOrg.asaas_customer_id ? 'Atualizar no Asaas' : 'Cadastrar no Asaas'}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => openPlanDialog(selectedOrg)} disabled={cobravelPlans.length === 0}>
                  <Package className="mr-1.5 h-3.5 w-3.5" />Alterar plano
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => generateInvoiceForOrg(selectedOrg)}
                  disabled={asaasBusy === selectedOrg.id}
                  title="Gerar a fatura da competência atual no Asaas"
                >
                  {asaasBusy === selectedOrg.id
                    ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    : <FilePlus2 className="mr-1.5 h-3.5 w-3.5" />}
                  Gerar fatura do mês
                </Button>
                <Button size="sm" variant="outline" onClick={() => openCourtesyDialog(selectedOrg)} disabled={courtesyPlans.length === 0}>
                  <Gift className="mr-1.5 h-3.5 w-3.5" />Conceder cortesia
                </Button>
                {selectedOrg.cortesia_ate && (
                  <Button size="sm" variant="outline" onClick={() => revokeCourtesy(selectedOrg)}>
                    <XCircle className="mr-1.5 h-3.5 w-3.5" />Revogar cortesia
                  </Button>
                )}
                {selectedOrg.status === 'blocked' ? (
                  <Button size="sm" variant="outline" onClick={() => openStatusDialog(selectedOrg, false)}>
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />Desbloquear
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" className="text-destructive" onClick={() => openStatusDialog(selectedOrg, true)}>
                    <Ban className="mr-1.5 h-3.5 w-3.5" />Bloquear
                  </Button>
                )}
              </div>

              {detailLoading ? (
                <div className="flex justify-center py-10"><Loader2 className="animate-spin text-muted-foreground" /></div>
              ) : detailError ? (
                <EstadoErro mensagem={detailError} aoTentarNovamente={() => loadOrgDetail(selectedOrg.id)} />
              ) : (
                <Tabs defaultValue="users">
                  <TabsList>
                    <TabsTrigger value="users"><Users className="mr-1.5 h-3.5 w-3.5" />Usuários ({detailUsers.length})</TabsTrigger>
                    <TabsTrigger value="invoices"><Receipt className="mr-1.5 h-3.5 w-3.5" />Faturas ({detailInvoices.length})</TabsTrigger>
                    <TabsTrigger value="checkouts"><CreditCard className="mr-1.5 h-3.5 w-3.5" />Checkouts ({detailCheckouts.length})</TabsTrigger>
                  </TabsList>

                  <TabsContent value="users" className="pt-3">
                    <AdminMobileList
                      label="Usuários da empresa em cartões"
                      emptyMessage="Nenhum usuário vinculado"
                      isEmpty={detailUsers.length === 0}
                    >
                      {detailUsers.map((u) => (
                        <AdminMobileCard
                          key={u.id}
                          title={u.nome || '—'}
                          subtitle={u.email}
                          fields={[{
                            label: 'Papéis',
                            value: u.roles.length === 0 ? '—' : u.roles.map((r) => ROLE_LABEL[r] || r).join(', '),
                          }]}
                          actions={(
                            <Button
                              variant="ghost"
                              size="sm"
                              className="min-h-11 sm:min-h-11"
                              onClick={() => setPasswordDialog({ userId: u.id, email: u.email, password: '', reason: '' })}
                            >
                              <Key className="mr-1 h-3 w-3" />Resetar senha
                            </Button>
                          )}
                        />
                      ))}
                    </AdminMobileList>
                    <div className="hidden overflow-x-auto rounded-md border md:block">
                      <Table>
                        <TableHeader className="data-table-header-row">
                          <TableRow>
                            <TableHead>Nome</TableHead>
                            <TableHead>E-mail</TableHead>
                            <TableHead>Papéis</TableHead>
                            <TableHead className="text-right">Ações</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detailUsers.length === 0 && (
                            <TableRow><TableCell colSpan={4} className="py-4 text-center text-muted-foreground">Nenhum usuário vinculado</TableCell></TableRow>
                          )}
                          {detailUsers.map((u) => (
                            <TableRow key={u.id}>
                              <TableCell className="text-xs font-medium">{u.nome || '—'}</TableCell>
                              <TableCell className="text-xs">{u.email}</TableCell>
                              <TableCell>
                                <div className="flex flex-wrap gap-1">
                                  {u.roles.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
                                  {u.roles.map((r) => (
                                    <Badge key={r} variant="outline" className="text-[10px] uppercase">
                                      {ROLE_LABEL[r] || r}
                                    </Badge>
                                  ))}
                                </div>
                              </TableCell>
                              <TableCell className="text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setPasswordDialog({ userId: u.id, email: u.email, password: '', reason: '' })}
                                >
                                  <Key className="mr-1 h-3 w-3" />Resetar senha
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>

                  <TabsContent value="invoices" className="pt-3">
                    <AdminMobileList
                      label="Faturas da empresa em cartões"
                      emptyMessage="Nenhuma fatura emitida"
                      isEmpty={detailInvoices.length === 0}
                    >
                      {detailInvoices.map((inv) => (
                        <AdminMobileCard
                          key={inv.id}
                          title={inv.competencia}
                          badge={invoiceBadge(inv.status)}
                          fields={[
                            { label: 'Vencimento', value: formatDate(inv.vencimento) },
                            { label: 'Valor', value: formatCurrency(Number(inv.valor || 0)) },
                          ]}
                          actions={inv.payment_url ? (
                            <Button asChild size="sm" variant="ghost" className="min-h-11 sm:min-h-11">
                              <a href={inv.payment_url} target="_blank" rel="noreferrer">Abrir link</a>
                            </Button>
                          ) : <span className="text-xs text-muted-foreground">Sem link</span>}
                        />
                      ))}
                    </AdminMobileList>
                    <div className="hidden overflow-x-auto rounded-md border md:block">
                      <Table>
                        <TableHeader className="data-table-header-row">
                          <TableRow>
                            <TableHead>Competência</TableHead>
                            <TableHead>Vencimento</TableHead>
                            <TableHead>Valor</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="text-right">Cobrança</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detailInvoices.length === 0 && (
                            <TableRow><TableCell colSpan={5} className="py-4 text-center text-muted-foreground">Nenhuma fatura emitida</TableCell></TableRow>
                          )}
                          {detailInvoices.map((inv) => (
                            <TableRow key={inv.id}>
                              <TableCell className="text-xs">{inv.competencia}</TableCell>
                              <TableCell className="text-xs">{formatDate(inv.vencimento)}</TableCell>
                              <TableCell className="text-xs">{formatCurrency(Number(inv.valor || 0))}</TableCell>
                              <TableCell>{invoiceBadge(inv.status)}</TableCell>
                              <TableCell className="text-right">
                                {inv.payment_url ? (
                                  <Button asChild size="sm" variant="ghost">
                                    <a href={inv.payment_url} target="_blank" rel="noreferrer">Abrir link</a>
                                  </Button>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Sem link</span>
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>

                  <TabsContent value="checkouts" className="pt-3">
                    <AdminMobileList
                      label="Checkouts da empresa em cartões"
                      emptyMessage="Nenhuma sessão de checkout"
                      isEmpty={detailCheckouts.length === 0}
                    >
                      {detailCheckouts.map((c) => (
                        <AdminMobileCard
                          key={c.id}
                          title={planDisplayName(c.plan_slug)}
                          subtitle={c.add_notas_fiscais ? 'Com módulo fiscal' : undefined}
                          badge={<Badge variant="outline">{CHECKOUT_STATUS_LABEL[c.status] || c.status}</Badge>}
                          fields={[
                            { label: 'Ciclo', value: c.billing_cycle },
                            { label: 'Criada em', value: formatDate(c.created_at) },
                            { label: 'Expira em', value: formatDate(c.expires_at) },
                          ]}
                        />
                      ))}
                    </AdminMobileList>
                    <div className="hidden overflow-x-auto rounded-md border md:block">
                      <Table>
                        <TableHeader className="data-table-header-row">
                          <TableRow>
                            <TableHead>Plano</TableHead>
                            <TableHead>Ciclo</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Criada em</TableHead>
                            <TableHead>Expira em</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {detailCheckouts.length === 0 && (
                            <TableRow><TableCell colSpan={5} className="py-4 text-center text-muted-foreground">Nenhuma sessão de checkout</TableCell></TableRow>
                          )}
                          {detailCheckouts.map((c) => (
                            <TableRow key={c.id}>
                              <TableCell className="text-xs">
                                {planDisplayName(c.plan_slug)}
                                {c.add_notas_fiscais && <Badge variant="outline" className="ml-1 text-[9px]">+ NFS-e</Badge>}
                              </TableCell>
                              <TableCell className="text-xs">{c.billing_cycle}</TableCell>
                              <TableCell className="text-xs">{CHECKOUT_STATUS_LABEL[c.status] || c.status}</TableCell>
                              <TableCell className="text-xs">{formatDate(c.created_at)}</TableCell>
                              <TableCell className="text-xs">{formatDate(c.expires_at)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </TabsContent>
                </Tabs>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedOrgId(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Alterar plano */}
      <Dialog open={!!planDialog} onOpenChange={(open) => { if (!open) setPlanDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alterar plano — {planDialog?.org.name}</DialogTitle>
            <DialogDescription>
              O valor, os limites e o ciclo comercial passam a valer para esta empresa. A alteração é registrada na auditoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Plano comercial</Label>
            <Select
              value={planDialog?.planId || ''}
              onValueChange={(v) => setPlanDialog((s) => (s ? { ...s, planId: v } : s))}
            >
              <SelectTrigger><SelectValue placeholder="Selecione um plano" /></SelectTrigger>
              <SelectContent>
                {cobravelPlans.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} — {formatCurrency(Number(p.monthly_price))}/mês · {p.max_users === -1 ? '∞' : p.max_users} usuários · {p.max_os_per_month === -1 ? '∞' : p.max_os_per_month} OS/mês
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Para liberar um plano sem cobrança, use “Conceder cortesia”. Empresas com assinatura
              recorrente no Asaas têm o valor da assinatura atualizado para o novo plano.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlanDialog(null)}>Cancelar</Button>
            <Button onClick={applyPlanChange} disabled={!planDialog?.planId || busy === planDialog?.org.id}>
              {busy === planDialog?.org.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar plano
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Conceder cortesia */}
      <Dialog open={!!courtesyDialog} onOpenChange={(open) => { if (!open) setCourtesyDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Conceder cortesia — {courtesyDialog?.org.name}</DialogTitle>
            <DialogDescription>
              A empresa fica com o plano escolhido sem mensalidade até a data final informada.
              Se houver assinatura recorrente no Asaas, ela é removida para não haver cobrança durante a cortesia.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-2">
              <Label>Plano de cortesia</Label>
              <Select
                value={courtesyDialog?.planSlug || ''}
                onValueChange={(v) => setCourtesyDialog((s) => (s ? { ...s, planSlug: v } : s))}
              >
                <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                <SelectContent>
                  {courtesyPlans.map((p) => (
                    <SelectItem key={p.id} value={p.slug}>
                      {p.name} ({p.slug})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="courtesy-until">Cortesia válida até</Label>
              <Input
                id="courtesy-until"
                type="date"
                min={today()}
                value={courtesyDialog?.until || ''}
                onChange={(e) => setCourtesyDialog((s) => (s ? { ...s, until: e.target.value } : s))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCourtesyDialog(null)}>Cancelar</Button>
            <Button
              onClick={applyCourtesy}
              disabled={!courtesyDialog?.planSlug || !courtesyDialog?.until || busy === courtesyDialog?.org.id}
            >
              {busy === courtesyDialog?.org.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Conceder cortesia
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bloquear / desbloquear */}
      <Dialog open={!!statusDialog} onOpenChange={(open) => { if (!open) setStatusDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{statusDialog?.block ? 'Bloquear cliente' : 'Desbloquear cliente'}</DialogTitle>
            <DialogDescription>
              {statusDialog?.block
                ? `O acesso de ${statusDialog.org.name} será suspenso imediatamente.`
                : `O acesso de ${statusDialog?.org.name} será reativado com status ativo.`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label htmlFor="status-reason">Motivo obrigatório</Label>
            <Input
              id="status-reason"
              value={statusDialog?.reason || ''}
              onChange={(e) => setStatusDialog((s) => (s ? { ...s, reason: e.target.value } : s))}
              placeholder={statusDialog?.block ? 'Ex.: inadimplência ou solicitação do cliente' : 'Ex.: pagamento confirmado ou cortesia aprovada'}
              maxLength={240}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusDialog(null)}>Cancelar</Button>
            <Button
              variant={statusDialog?.block ? 'destructive' : 'default'}
              onClick={confirmStatusChange}
              disabled={!statusDialog?.reason.trim() || busy === statusDialog?.org.id}
            >
              {busy === statusDialog?.org.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Confirmar {statusDialog?.block ? 'bloqueio' : 'desbloqueio'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset de senha */}
      <Dialog open={!!passwordDialog} onOpenChange={(open) => { if (!open) setPasswordDialog(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resetar senha do usuário</DialogTitle>
            <DialogDescription>
              Defina uma nova senha para <strong>{passwordDialog?.email}</strong>. A ação fica registrada no log administrativo.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="new-password">Nova senha (mínimo 8 caracteres)</Label>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                placeholder="Digite a nova senha"
                value={passwordDialog?.password || ''}
                onChange={(e) => setPasswordDialog((s) => (s ? { ...s, password: e.target.value } : s))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password-reset-reason">Motivo do reset</Label>
              <Input
                id="password-reset-reason"
                placeholder="Ex.: solicitação do responsável da empresa"
                value={passwordDialog?.reason || ''}
                onChange={(e) => setPasswordDialog((s) => (s ? { ...s, reason: e.target.value } : s))}
                maxLength={240}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasswordDialog(null)}>Cancelar</Button>
            <Button
              onClick={handleResetPassword}
              disabled={resettingPassword || (passwordDialog?.password.length || 0) < 8 || !passwordDialog?.reason.trim()}
            >
              {resettingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmar reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
