import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Pencil, Plus, Power, RefreshCw, Building2, Star } from 'lucide-react';
import { toast } from 'sonner';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import { formatCurrency, getErrorMessage } from '@/lib/formatters';
import { computePlanPrice, osLimitLabel, peopleCountLabel } from '@/lib/plan-catalog';

interface Plan {
  id: string; name: string; slug: string;
  monthly_price: number; yearly_price: number; billing_cycle: string;
  max_users: number; max_os_per_month: number;
  features: unknown; active: boolean;
  visivel_publicamente: boolean; cobravel: boolean;
}
interface OrgUsage {
  id: string; plan_id: string | null; plan: string | null;
  monthly_fee: number; status: string; subscription_status: string; is_vip: boolean;
}
interface PlanForm {
  id?: string; name: string; slug: string; monthly_price: number; yearly_price: number;
  billing_cycle: string; max_users: number; max_os_per_month: number;
  active: boolean; visivel_publicamente: boolean; cobravel: boolean; features: string[];
}

const FEATURE_LABELS: Record<string, string> = {
  os: 'Ordens de serviço', clientes: 'Clientes', estoque: 'Estoque', orcamentos: 'Orçamentos',
  financeiro: 'Financeiro', cobrancas_asaas: 'Cobranças Asaas', mercado_livre: 'Mercado Livre',
  whatsapp_templates: 'Modelos WhatsApp', rotas: 'Rotas', whitelabel: 'White label',
  api_rest: 'API REST', suporte_prioritario: 'Suporte prioritário',
  fiscal_nfe: 'Emissão NF-e', fiscal_nfse: 'Emissão NFS-e', fiscal_recepcao: 'Recebimento fiscal',
};

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMPTY_FORM: PlanForm = {
  name: '', slug: '', monthly_price: 0, yearly_price: 0, billing_cycle: 'monthly',
  max_users: 3, max_os_per_month: 100,
  active: true, visivel_publicamente: true, cobravel: true, features: [],
};

const toFeatures = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export default function PlansTab() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [orgs, setOrgs] = useState<OrgUsage[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const [form, setForm] = useState<PlanForm>(EMPTY_FORM);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setErro(null);
    try {
      const [pRes, oRes] = await Promise.all([
        supabase.from('subscription_plans' as any).select('*').order('monthly_price', { ascending: true }),
        supabase.from('organizations' as any).select('id,plan_id,plan,monthly_fee,status,subscription_status,is_vip'),
      ]);
      const firstError = pRes.error || oRes.error;
      if (firstError) throw firstError;
      setPlans((pRes.data as Plan[]) || []);
      setOrgs((oRes.data as OrgUsage[]) || []);
    } catch (err) {
      console.error('Erro ao carregar planos:', err);
      toast.error(getErrorMessage(err));
      setErro(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const usageByPlan = useMemo(() => {
    const map = new Map<string, { empresas: number; receita: number }>();
    plans.forEach((plan) => {
      const usando = orgs.filter((o) => o.plan_id === plan.id || (!o.plan_id && o.plan === plan.slug));
      const receita = usando
        .filter((o) => o.status !== 'blocked' && !o.is_vip)
        .reduce((sum, o) => sum + Number(o.monthly_fee || 0), 0);
      map.set(plan.id, { empresas: usando.length, receita });
    });
    return map;
  }, [plans, orgs]);

  const openNew = () => {
    setForm({ ...EMPTY_FORM });
    setOpen(true);
  };

  const openEdit = (plan: Plan) => {
    setForm({
      id: plan.id,
      name: plan.name,
      slug: plan.slug,
      monthly_price: Number(plan.monthly_price || 0),
      yearly_price: Number(plan.yearly_price || 0),
      billing_cycle: plan.billing_cycle || 'monthly',
      max_users: Number(plan.max_users),
      max_os_per_month: Number(plan.max_os_per_month),
      active: plan.active,
      visivel_publicamente: plan.visivel_publicamente,
      cobravel: plan.cobravel,
      features: toFeatures(plan.features),
    });
    setOpen(true);
  };

  const save = async () => {
    const name = form.name.trim();
    const slug = form.slug.trim().toLowerCase();
    const monthly = Number(form.monthly_price);
    const yearly = Number(form.yearly_price);
    const maxUsers = Number(form.max_users);
    const maxOs = Number(form.max_os_per_month);

    if (!name) return toast.error('Informe o nome do plano.');
    if (!form.id) {
      if (!slug) return toast.error('Informe o slug do plano.');
      if (!SLUG_PATTERN.test(slug)) return toast.error('Slug inválido: use apenas letras minúsculas, números e hífen.');
    }
    if (!Number.isFinite(monthly) || monthly < 0) return toast.error('Valor mensal inválido.');
    if (!Number.isFinite(yearly) || yearly < 0) return toast.error('Valor anual inválido.');
    if (!Number.isInteger(maxUsers) || (maxUsers !== -1 && maxUsers < 1)) {
      return toast.error('Máx. usuários deve ser 1 ou mais (ou -1 para ilimitado).');
    }
    if (!Number.isInteger(maxOs) || (maxOs !== -1 && maxOs < 0)) {
      return toast.error('Máx. OS/mês deve ser 0 ou mais (ou -1 para ilimitado).');
    }

    setSaving(true);
    const payload: Record<string, unknown> = {
      name,
      monthly_price: monthly,
      yearly_price: yearly,
      billing_cycle: form.billing_cycle || 'monthly',
      max_users: maxUsers,
      max_os_per_month: maxOs,
      active: form.active,
      visivel_publicamente: form.visivel_publicamente,
      cobravel: form.cobravel,
    };
    if (!form.id) {
      payload.slug = slug;
      payload.features = [];
    }

    const query = form.id
      ? supabase.from('subscription_plans' as any).update(payload).eq('id', form.id)
      : supabase.from('subscription_plans' as any).insert(payload);
    const { error } = await query;
    setSaving(false);
    if (error) return toast.error(getErrorMessage(error));
    toast.success(form.id ? 'Plano atualizado.' : 'Plano criado.');
    setOpen(false);
    fetchData();
  };

  const toggleActive = async (plan: Plan) => {
    setToggling(plan.id);
    const { error } = await supabase.from('subscription_plans' as any).update({ active: !plan.active }).eq('id', plan.id);
    setToggling(null);
    if (error) return toast.error(getErrorMessage(error));
    toast.success(plan.active ? 'Plano desativado.' : 'Plano ativado.');
    fetchData();
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem={`Não foi possível carregar os planos. ${erro}`} aoTentarNovamente={fetchData} />;

  const editingFeatures = form.id ? plans.find((p) => p.id === form.id)?.features : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Planos e preços</h2>
          <p className="text-sm text-muted-foreground">
            Nome, valores, limites e visibilidade dos planos. Estes dados alimentam o site público e o checkout.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" onClick={fetchData} aria-label="Atualizar planos">
            <RefreshCw className="h-4 w-4" />
          </Button>
          <Button onClick={openNew}><Plus className="mr-2 h-4 w-4" />Novo plano</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => {
          const semestral = computePlanPrice(Number(p.monthly_price || 0), 'semestral');
          const anual = computePlanPrice(Number(p.monthly_price || 0), 'anual');
          const uso = usageByPlan.get(p.id) || { empresas: 0, receita: 0 };
          const features = toFeatures(p.features);
          return (
            <Card key={p.id} className={p.active ? '' : 'opacity-70'}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">{p.name}</CardTitle>
                    <p className="mt-0.5 text-xs text-muted-foreground">{p.slug}</p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1">
                    {p.active ? (
                      <Badge className="border-emerald-500/20 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">Ativo</Badge>
                    ) : (
                      <Badge variant="secondary">Inativo</Badge>
                    )}
                    {p.visivel_publicamente ? (
                      <Badge variant="outline">Público</Badge>
                    ) : (
                      <Badge variant="outline" className="text-muted-foreground">Oculto</Badge>
                    )}
                    {!p.cobravel && (
                      <Badge className="border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400">Cortesia</Badge>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <div className="text-2xl font-bold tabular-nums">
                    {formatCurrency(Number(p.monthly_price || 0))}
                    <span className="text-sm font-normal text-muted-foreground">/mês</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Semestral {formatCurrency(semestral.total)} · Anual {formatCurrency(anual.total)}
                  </p>
                  {Number(p.yearly_price || 0) > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Valor anual cadastrado: {formatCurrency(Number(p.yearly_price))}
                    </p>
                  )}
                </div>

                <div className="space-y-1 text-sm">
                  <p>{peopleCountLabel(Number(p.max_users))}</p>
                  <p>{osLimitLabel(Number(p.max_os_per_month))}</p>
                </div>

                <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-muted-foreground">
                    <Building2 className="h-3.5 w-3.5" />
                    {uso.empresas} empresa(s) neste plano
                  </span>
                  <span className="font-medium">{formatCurrency(uso.receita)}</span>
                </div>

                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Star className="h-3.5 w-3.5" />
                  {features.length} recurso(s) liberado(s)
                </div>

                <div className="flex gap-2 pt-1">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => openEdit(p)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" />Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleActive(p)}
                    disabled={toggling === p.id}
                    aria-label={p.active ? 'Desativar plano' : 'Ativar plano'}
                  >
                    {toggling === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Editar plano' : 'Novo plano'}</DialogTitle>
            <DialogDescription>
              Preço e limites salvos aqui valem para a matriz pública e para novas contratações. Empresas já
              cadastradas mantêm os valores gravados na própria empresa até uma alteração de plano.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="plan-name">Nome *</Label>
              <Input
                id="plan-name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={80}
              />
            </div>
            <div className="col-span-2 space-y-1.5">
              <Label htmlFor="plan-slug">Slug *</Label>
              <Input
                id="plan-slug"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                maxLength={40}
                placeholder="ex: prata"
                disabled={!!form.id}
              />
              <p className="text-xs text-muted-foreground">
                {form.id
                  ? 'O slug identifica o plano no checkout e não pode ser alterado.'
                  : 'Use apenas letras minúsculas, números e hífen.'}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-monthly">Valor mensal (R$) *</Label>
              <Input
                id="plan-monthly"
                type="number"
                step="0.01"
                min="0"
                value={form.monthly_price}
                onChange={(e) => setForm({ ...form, monthly_price: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-yearly">Valor anual de referência (R$)</Label>
              <Input
                id="plan-yearly"
                type="number"
                step="0.01"
                min="0"
                value={form.yearly_price}
                onChange={(e) => setForm({ ...form, yearly_price: Number(e.target.value) })}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="plan-max-users">Máx. usuários</Label>
              <Input
                id="plan-max-users"
                type="number"
                min="-1"
                value={form.max_users}
                onChange={(e) => setForm({ ...form, max_users: Number(e.target.value) })}
              />
              <p className="text-xs text-muted-foreground">Use -1 para ilimitado.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-max-os">Máx. OS/mês</Label>
              <Input
                id="plan-max-os"
                type="number"
                min="-1"
                value={form.max_os_per_month}
                onChange={(e) => setForm({ ...form, max_os_per_month: Number(e.target.value) })}
              />
              <p className="text-xs text-muted-foreground">Use -1 para ilimitado.</p>
            </div>

            <div className="col-span-2 space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="plan-active">Plano ativo</Label>
                  <p className="text-xs text-muted-foreground">Planos inativos não aparecem no site nem podem ser escolhidos.</p>
                </div>
                <Switch id="plan-active" checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="plan-public">Exibir publicamente</Label>
                  <p className="text-xs text-muted-foreground">Mostra o plano no site e no cadastro de novas empresas.</p>
                </div>
                <Switch
                  id="plan-public"
                  checked={form.visivel_publicamente}
                  onCheckedChange={(v) => setForm({ ...form, visivel_publicamente: v })}
                />
              </div>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label htmlFor="plan-billable">Plano cobrável</Label>
                  <p className="text-xs text-muted-foreground">Desmarque para planos usados apenas como cortesia.</p>
                </div>
                <Switch id="plan-billable" checked={form.cobravel} onCheckedChange={(v) => setForm({ ...form, cobravel: v })} />
              </div>
            </div>

            <div className="col-span-2 space-y-2">
              <Label>Recursos liberados (somente leitura)</Label>
              <div className="flex flex-wrap gap-1.5 rounded-md border p-3">
                {toFeatures(editingFeatures).length === 0 && (
                  <p className="text-xs text-muted-foreground">Nenhum recurso liberado neste plano.</p>
                )}
                {toFeatures(editingFeatures).map((key) => (
                  <Badge key={key} variant="outline" className="text-xs">
                    {FEATURE_LABELS[key] || key}
                  </Badge>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                A liberação de recursos segue a matriz de planos e não é editada por aqui.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
