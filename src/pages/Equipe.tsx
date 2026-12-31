import { PermissionTree } from "@/components/team/PermissionTree";
import { useState, useEffect } from "react";
import { usePagination } from "@/hooks/usePagination";
import { RecordPagination } from "@/components/RecordPagination";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { ActionIconButton, ActionIconGroup } from "@/components/ui/action-icon-button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Users, User, Shield, Loader2, Trash2, FileText, Package, DollarSign, UserPlus, Pencil, LayoutDashboard, Wrench, Settings, BookOpen, Bell, BarChart3, Navigation, CreditCard, ClipboardList, MapPin, Monitor, UserRound, Building2, LifeBuoy, Sparkles, Search } from "lucide-react";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Tables } from "@/integrations/supabase/types";
import { useUsageLimits } from "@/hooks/useUsageLimits";
import { UpgradePlanModal } from "@/components/UpgradePlanModal";
import { useConfirm } from "@/hooks/useConfirm";
import { CommissionEditor } from "@/components/commission/CommissionEditor";
import type { UserPermissions } from "@/hooks/usePermissions";
import { ListSkeleton } from "@/components/ui/content-skeleton";
import { FieldError, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError, validateEmail, validateMinLength, validateRequiredText } from "@/lib/ux-feedback";

type Profile = Tables<"profiles">;

interface UserWithRoleAndPerms extends Profile {
  role?: string;
  roles: AppRole[];
  permissions?: {
    acesso_dashboard: boolean;
    acesso_os: boolean;
    acesso_meu_painel: boolean;
    acesso_oficina_vivo: boolean;
    acesso_clientes: boolean;
    acesso_estoque: boolean;
    acesso_servicos: boolean;
    acesso_financeiro: boolean;
    acesso_cobrancas: boolean;
    acesso_orcamentos: boolean;
    acesso_rotas: boolean;
    acesso_relatorios: boolean;
    acesso_equipe: boolean;
    acesso_empresa: boolean;
    acesso_configuracoes: boolean;
    acesso_checklist: boolean;
    acesso_notificacoes: boolean;
    acesso_wiki: boolean;
    acesso_suporte: boolean;
    /** Pode fechar OS de qualquer técnico da organização (admin e técnico já podem). */
    pode_finalizar_os: boolean;
  };
}

type AppRole = 'admin' | 'tecnico' | 'consulta';
const ROLE_OPTIONS: Array<{ value: AppRole; label: string }> = [
  { value: 'admin', label: 'Administrador' },
  { value: 'tecnico', label: 'Técnico' },
  { value: 'consulta', label: 'Atendimento' },
];
const PERMISSION_LABELS: Record<Exclude<keyof UserPermissions, 'rotas_bloqueadas'>, string> = {
  acesso_dashboard: 'Dashboard', acesso_os: 'Ordens de Serviço', acesso_meu_painel: 'Meu Painel',
  acesso_oficina_vivo: 'Oficina ao Vivo', acesso_clientes: 'Clientes', acesso_estoque: 'Estoque',
  acesso_servicos: 'Serviços', acesso_financeiro: 'Financeiro', acesso_cobrancas: 'Cobranças',
  acesso_orcamentos: 'Orçamentos', acesso_rotas: 'Rotas', acesso_relatorios: 'Relatórios',
  acesso_equipe: 'Equipe', acesso_empresa: 'Empresa', acesso_configuracoes: 'Configurações',
  acesso_checklist: 'Checklist de OS', acesso_notificacoes: 'Notificações', acesso_wiki: 'Central de Ajuda',
  acesso_suporte: 'Suporte',
  pode_finalizar_os: 'Pode finalizar OS de outros técnicos',
};
type AccessSuggestion = { roles: AppRole[]; permissions: (keyof UserPermissions)[]; justification: string };

const getCreateMemberError = async (error: unknown) => {
  const fallback = error instanceof Error ? error.message : 'Não foi possível adicionar o membro';
  const context = typeof error === 'object' && error !== null && 'context' in error
    ? (error as { context?: Response }).context
    : undefined;

  if (context) {
    try {
      const payload = await context.clone().json() as { error?: string };
      if (payload.error) return payload.error;
    } catch {
      // A resposta pode não conter JSON; nesse caso, usa a mensagem padrão.
    }
  }

  return fallback;
};

export default function Equipe() {
  const { user, role, isAdmin } = useAuth();
  const confirm = useConfirm();
  const [users, setUsers] = useState<UserWithRoleAndPerms[]>([]);
  const [search, setSearch] = useState("");
  const [permUserId, setPermUserId] = useState<string | null>(null);
  const filteredUsers = users.filter(u => `${u.nome ?? ''} ${u.email ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const pagination = usePagination(filteredUsers, search);
  const [loading, setLoading] = useState(true);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [newMember, setNewMember] = useState<{ nome: string; email: string; senha: string; roles: AppRole[]; responsabilidades: string }>({ nome: "", email: "", senha: "", roles: ["consulta"], responsabilidades: "" });
  const [addSuggestion, setAddSuggestion] = useState<AccessSuggestion | null>(null);
  const [editSuggestion, setEditSuggestion] = useState<AccessSuggestion | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [newPermissions, setNewPermissions] = useState<(keyof UserPermissions)[] | null>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editUser, setEditUser] = useState<UserWithRoleAndPerms | null>(null);
  const [editForm, setEditForm] = useState({ nome: "", email: "", responsabilidades: "" });
  const [addSubmitAttempted, setAddSubmitAttempted] = useState(false);
  const [editSubmitAttempted, setEditSubmitAttempted] = useState(false);
  const addFieldErrors = {
    nome: validateRequiredText(newMember.nome, "o nome completo"),
    email: validateEmail(newMember.email),
    senha: validateMinLength(newMember.senha, 8, "Use uma senha com pelo menos 8 caracteres."),
    papeis: newMember.roles.length === 0 ? "Selecione pelo menos um papel." : undefined,
  };
  const addFieldIds = { nome: "equipe-novo-nome", email: "equipe-novo-email", senha: "equipe-novo-senha", papeis: "equipe-novo-papeis" } as const;
  const addFieldOrder = ["nome", "email", "senha", "papeis"] as const;
  const editFieldErrors = { nome: validateRequiredText(editForm.nome, "o nome completo") };
  const editFieldIds = { nome: "equipe-editar-nome" } as const;

  const suggestAccess = async (responsabilidades: string, target: 'add' | 'edit') => {
    if (responsabilidades.trim().length < 15) { toast.error('Descreva as responsabilidades com pelo menos 15 caracteres'); return; }
    setSuggesting(true);
    if (target === 'add') setAddSuggestion(null); else setEditSuggestion(null);
    try {
      const { data, error } = await supabase.functions.invoke('suggest-team-access', { body: { responsabilidades: responsabilidades.trim() } });
      if (error) throw new Error(await getCreateMemberError(error));
      if (data?.error) throw new Error(data.error);
      const suggestion = data as AccessSuggestion;
      if (!Array.isArray(suggestion.roles) || !Array.isArray(suggestion.permissions)) throw new Error('Sugestão inválida');
      if (target === 'add') setAddSuggestion(suggestion); else setEditSuggestion(suggestion);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível gerar a sugestão'); }
    finally { setSuggesting(false); }
  };

  const suggestionPreview = (suggestion: AccessSuggestion, apply: () => void) => (
    <div className="space-y-2 border border-border rounded-md p-3 text-sm" aria-live="polite">
      <p className="font-semibold">Sugestão de acesso</p>
      <p>{suggestion.justification}</p>
      <p><span className="font-medium">Papéis:</span> {suggestion.roles.map(r => ROLE_OPTIONS.find(o => o.value === r)?.label).join(', ')}</p>
      <p><span className="font-medium">Permissões:</span> {suggestion.permissions.map(p => PERMISSION_LABELS[p]).join(', ') || 'Nenhuma'}</p>
       <Button size="sm" variant="secondary" disabled={suggesting} onClick={apply}>Usar sugestão</Button>
    </div>
  );

  useEffect(() => { fetchUsers(); }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const [profilesRes, rolesRes, permsRes] = await Promise.all([
        supabase.from('profiles').select('*').order('nome'),
        supabase.from('user_roles').select('*'),
        supabase.from('user_permissions').select('*'),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (rolesRes.error) throw rolesRes.error;

      const usersData: UserWithRoleAndPerms[] = (profilesRes.data || []).map(p => {
        const assignedRoles = (rolesRes.data || []).filter(r => r.user_id === p.id).map(r => r.role as AppRole);
        const effectiveRole = ROLE_OPTIONS.find(({ value }) => assignedRoles.includes(value))?.value || 'consulta';
        const permData = (permsRes.data as any[])?.find((pm: any) => pm.user_id === p.id);
        return {
          ...p,
          role: effectiveRole,
          roles: assignedRoles.length ? assignedRoles : ['consulta'],
          permissions: permData ? {
            acesso_dashboard: permData.acesso_dashboard ?? true,
            acesso_os: permData.acesso_os ?? true,
            acesso_meu_painel: permData.acesso_meu_painel ?? true,
            acesso_oficina_vivo: permData.acesso_oficina_vivo ?? true,
            acesso_clientes: permData.acesso_clientes ?? true,
            acesso_estoque: permData.acesso_estoque ?? true,
            acesso_servicos: permData.acesso_servicos ?? true,
            acesso_financeiro: permData.acesso_financeiro ?? false,
            acesso_cobrancas: permData.acesso_cobrancas ?? false,
            acesso_orcamentos: permData.acesso_orcamentos ?? true,
            acesso_rotas: permData.acesso_rotas ?? true,
            acesso_relatorios: permData.acesso_relatorios ?? true,
            acesso_equipe: permData.acesso_equipe ?? true,
            acesso_empresa: permData.acesso_empresa ?? true,
            acesso_configuracoes: permData.acesso_configuracoes ?? true,
            acesso_checklist: permData.acesso_checklist ?? true,
            acesso_notificacoes: permData.acesso_notificacoes ?? true,
            acesso_wiki: permData.acesso_wiki ?? true,
            acesso_suporte: permData.acesso_suporte ?? true,
            pode_finalizar_os: permData.pode_finalizar_os ?? false,
            rotas_bloqueadas: permData.rotas_bloqueadas ?? [],
          } : { acesso_dashboard: true, acesso_os: true, acesso_meu_painel: true, acesso_oficina_vivo: true, acesso_clientes: true, acesso_estoque: true, acesso_servicos: true, acesso_financeiro: false, acesso_cobrancas: false, acesso_orcamentos: true, acesso_rotas: true, acesso_relatorios: true, acesso_equipe: true, acesso_empresa: true, acesso_configuracoes: true, acesso_checklist: true, acesso_notificacoes: true, acesso_wiki: true, acesso_suporte: true, pode_finalizar_os: false }
        };
      });
      setUsers(usersData);
    } catch (error: any) { toast.error('Erro ao carregar equipe'); } finally { setLoading(false); }
  };

  const handleChangeRoles = async (userId: string, currentRoles: AppRole[], changedRole: AppRole, checked: boolean) => {
    const nextRoles = checked ? [...new Set([...currentRoles, changedRole])] : currentRoles.filter((assignedRole) => assignedRole !== changedRole);
    if (nextRoles.length === 0) { toast.error('Selecione pelo menos um papel'); return; }
    try {
      const { error } = await supabase.rpc('set_user_roles', { _user_id: userId, _roles: nextRoles });
      if (error) throw error;
      toast.success('Papéis atualizados!');
      fetchUsers();
    } catch (error: any) { toast.error('Erro: ' + error.message); }
  };

  const toggleNewMemberRole = (changedRole: AppRole, checked: boolean) => {
    setNewMember((current) => ({ ...current, roles: checked ? [...new Set([...current.roles, changedRole])] : current.roles.filter((assignedRole) => assignedRole !== changedRole) }));
  };

  const handleTogglePermission = async (userId: string, field: string, value: boolean | string[]) => {
    try {
      const current = users.find(u => u.id === userId)?.permissions;
      const allPerms = { ...current, [field]: value };
      const payload = {
        user_id: userId,
        ...allPerms,
      };
      const { error } = await supabase.from('user_permissions').upsert(payload as any, { onConflict: 'user_id' });
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? {
        ...u, permissions: { ...u.permissions!, [field]: value }
      } : u));
      toast.success('Permissão atualizada!');
    } catch (error: any) { toast.error('Erro: ' + error.message); }
  };

  const handleDeleteUser = async (userId: string) => {
    if (userId === user?.id) { toast.error('Você não pode excluir seu próprio usuário'); return; }
    if (!await confirm({ title: 'Remover membro', description: 'Esta ação não pode ser desfeita.', variant: 'destructive', confirmText: 'Remover' })) return;
    try {
      await supabase.from('user_permissions').delete().eq('user_id', userId);
      await supabase.from('user_roles').delete().eq('user_id', userId);
      await supabase.from('profiles').delete().eq('id', userId);
      toast.success('Membro removido!');
      fetchUsers();
    } catch (error: any) { toast.error('Erro: ' + error.message); }
  };

  const { canInviteUser, usersUsed, usersLimit, plan } = useUsageLimits();
  const [showUpgrade, setShowUpgrade] = useState(false);

  const handleAddMember = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const nome = newMember.nome.trim();
    const email = newMember.email.trim().toLowerCase();
    const senha = newMember.senha;
    setAddSubmitAttempted(true);
    if (Object.values(addFieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(addFieldErrors, addFieldIds, addFieldOrder));
      return;
    }
    if (!canInviteUser) { setShowUpgrade(true); return; }
    setAddLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('create-user', {
        body: {
          nome,
          email,
          senha,
          roles: newMember.roles,
          responsabilidades: newMember.responsabilidades.trim(),
          ...(newPermissions ? { permissions: Object.fromEntries(Object.keys(PERMISSION_LABELS).map(key => [key, newPermissions.includes(key as keyof UserPermissions)])) } : {}),
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      toast.success('Membro adicionado com sucesso! Ele já pode fazer login.');
      setAddDialogOpen(false);
      setNewMember({ nome: "", email: "", senha: "", roles: ["consulta"], responsabilidades: "" });
      setNewPermissions(null);
      setAddSuggestion(null);
      setAddSubmitAttempted(false);
      fetchUsers();
    } catch (error: unknown) {
      toast.error(await getCreateMemberError(error));
    } finally {
      setAddLoading(false);
    }
  };

  const openEditDialog = (u: UserWithRoleAndPerms) => {
    setEditUser(u);
    setEditForm({ nome: u.nome, email: u.email, responsabilidades: u.responsabilidades || "" });
    setEditSuggestion(null);
    setEditSubmitAttempted(false);
    setEditDialogOpen(true);
  };

  const handleEditUser = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!editUser) return;
    setEditSubmitAttempted(true);
    if (editFieldErrors.nome) {
      requestAnimationFrame(() => focusFirstError(editFieldErrors, editFieldIds, ["nome"]));
      return;
    }
    try {
      const { error } = await supabase.from('profiles').update({ nome: editForm.nome, responsabilidades: editForm.responsabilidades.trim() }).eq('id', editUser.id);
      if (error) throw error;
      toast.success('Dados atualizados!');
      setEditSubmitAttempted(false);
      setEditDialogOpen(false);
      fetchUsers();
    } catch (error: any) { toast.error('Erro: ' + error.message); }
  };

  const getRoleBadge = (r?: string) => {
    switch (r) {
      case 'admin': return <Badge className="bg-primary text-primary-foreground">Admin</Badge>;
      case 'tecnico': return <Badge variant="secondary">Técnico</Badge>;
      default: return <Badge variant="outline">Atendimento</Badge>;
    }
  };

  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <PageHeader
            dataTour="equipe-page"
            title="Gerenciamento de Equipe"
            subtitle="Gerencie membros da equipe e suas permissões de acesso"
          />

          {isAdmin && (
            <div className="flex flex-col items-end gap-1">
              <Button data-tour="equipe-novo" className="gradient-primary shadow-medium" onClick={() => {
                if (!canInviteUser) { setShowUpgrade(true); return; }
                setAddDialogOpen(true);
              }}>
                <UserPlus className="mr-2 h-4 w-4" />Adicionar Membro
              </Button>
              {usersLimit !== -1 && (
                <span className="text-[10px] text-muted-foreground">{usersUsed}/{usersLimit} usuários</span>
              )}
            </div>
          )}
          <UpgradePlanModal open={showUpgrade} onOpenChange={setShowUpgrade} reason="users" currentPlan={plan} />
          {isAdmin && (
            <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
              <DialogContent className="max-w-md">
                <DialogHeader className="shrink-0">
                  <DialogTitle>Novo Membro da Equipe</DialogTitle>
                  <DialogDescription>Adicione um novo membro ao sistema</DialogDescription>
                </DialogHeader>
                <form id="equipe-novo-form" noValidate onSubmit={handleAddMember} className="flex-1 overflow-y-auto p-4 pb-24">
                  <div className="space-y-4">
                    {addSubmitAttempted ? <FormErrorSummary errors={addFieldErrors} idByField={addFieldIds} order={addFieldOrder} /> : null}
                    <div className="space-y-2">
                      <Label htmlFor="equipe-novo-nome">Nome Completo *</Label>
                      <Input id="equipe-novo-nome" {...fieldKeyboardProps("name")} {...fieldErrorProps(addSubmitAttempted ? addFieldErrors.nome : undefined, "equipe-novo-nome-erro")} value={newMember.nome} onChange={(e) => setNewMember({ ...newMember, nome: e.target.value })} placeholder="Nome do membro" />
                      <FieldError id="equipe-novo-nome-erro" error={addSubmitAttempted ? addFieldErrors.nome : undefined} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="equipe-novo-email">Email *</Label>
                      <Input id="equipe-novo-email" type="email" {...fieldKeyboardProps("email")} {...fieldErrorProps(addSubmitAttempted ? addFieldErrors.email : undefined, "equipe-novo-email-erro")} value={newMember.email} onChange={(e) => setNewMember({ ...newMember, email: e.target.value })} placeholder="email@exemplo.com" />
                      <FieldError id="equipe-novo-email-erro" error={addSubmitAttempted ? addFieldErrors.email : undefined} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="equipe-novo-senha">Senha *</Label>
                      <Input id="equipe-novo-senha" type="password" minLength={8} maxLength={128} {...fieldKeyboardProps("password-new")} {...fieldErrorProps(addSubmitAttempted ? addFieldErrors.senha : undefined, "equipe-novo-senha-erro")} value={newMember.senha} onChange={(e) => setNewMember({ ...newMember, senha: e.target.value })} placeholder="Senha inicial forte" />
                      <FieldError id="equipe-novo-senha-erro" error={addSubmitAttempted ? addFieldErrors.senha : undefined} />
                      <p className="text-xs text-muted-foreground">Use pelo menos 8 caracteres e evite senhas comuns ou fáceis de adivinhar.</p>
                    </div>
                    <div className="space-y-2">
                      <Label id="equipe-novo-papeis" tabIndex={-1}>Papéis *</Label>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {ROLE_OPTIONS.map((option) => (
                          <label key={option.value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border p-3 text-sm">
                            <Checkbox checked={newMember.roles.includes(option.value)} onCheckedChange={(checked) => toggleNewMemberRole(option.value, checked === true)} />
                            {option.label}
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="new-responsibilities">Responsabilidades</Label>
                       <Textarea id="new-responsibilities" maxLength={2000} value={newMember.responsabilidades} onChange={e => { setNewMember({ ...newMember, responsabilidades: e.target.value }); setAddSuggestion(null); setNewPermissions(null); }} placeholder="Ex.: atendimento ao cliente, diagnósticos e reparos" />
                      <Button type="button" className="min-h-11" variant="outline" disabled={suggesting} onClick={() => suggestAccess(newMember.responsabilidades, 'add')}>
                        {suggesting ? <Loader2 className="animate-spin" /> : <Sparkles />} Sugerir acessos
                      </Button>
                      {addSuggestion && suggestionPreview(addSuggestion, () => {
                        setNewMember(current => ({ ...current, roles: addSuggestion.roles }));
                        setNewPermissions(addSuggestion.permissions);
                        setAddSuggestion(null);
                        toast.success('Sugestão selecionada. Revise antes de adicionar.');
                      })}
                      {newPermissions && <p className="text-xs text-muted-foreground">Permissões selecionadas: {newPermissions.map(key => PERMISSION_LABELS[key]).join(', ') || 'Nenhuma'}</p>}
                      <FieldError error={addSubmitAttempted ? addFieldErrors.papeis : undefined} />
                    </div>
                  </div>
                </form>
                <DialogFooter>
                  <div className="flex justify-end gap-2 w-full p-4">
                    <Button type="submit" form="equipe-novo-form" data-tour="equipe-adicionar" className="min-h-11 w-full gradient-primary" disabled={addLoading}>
                      {addLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
                      Adicionar à Equipe
                    </Button>
                  </div>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )}
        </div>

        <Card className="shadow-soft">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />Membros e Permissões
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <ListSkeleton label="Carregando equipe" />
            ) : users.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground"><Users className="h-12 w-12 mx-auto mb-4 opacity-50" /><p>Nenhum membro encontrado</p></div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-end">
                  <div className="relative w-full sm:w-64">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Pesquisar" className="pl-9" />
                  </div>
                </div>
                <div className="overflow-hidden rounded-lg border">
                  <div className="hidden md:grid grid-cols-[88px_1.2fr_1.2fr_1fr] gap-3 data-table-grid-header">
                    <span>Ações</span><span>Usuário</span><span>Email</span><span>Papéis</span>
                  </div>
                  {pagination.items.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">Nenhum membro encontrado</p>}
                  {pagination.items.map((u) => (
                    <div key={u.id} className="grid grid-cols-1 md:grid-cols-[88px_1.2fr_1.2fr_1fr] items-center gap-2 md:gap-3 data-table-grid-row first:border-t-0 px-4 py-3 text-sm">
                      <ActionIconGroup className="order-last justify-start md:order-none">
                        {isAdmin && (
                          <ActionIconButton kind="permissoes" label={`Permissões de ${u.nome}`} onClick={() => setPermUserId(u.id)} />
                        )}
                        {isAdmin && u.id !== user?.id && (
                          <ActionIconButton kind="editar" label={`Editar ${u.nome}`} onClick={() => openEditDialog(u)} />
                        )}
                        {isAdmin && u.id !== user?.id && (
                          <ActionIconButton kind="excluir" label={`Excluir ${u.nome}`} onClick={() => handleDeleteUser(u.id)} />
                        )}
                      </ActionIconGroup>
                      <div className="flex min-w-0 items-center gap-2">
                        <Avatar className="h-8 w-8 shrink-0">
                          {(u as any).avatar_url ? <AvatarImage src={(u as any).avatar_url} alt={u.nome} /> : null}
                          <AvatarFallback className="bg-primary/20 text-primary text-xs">{u.nome?.charAt(0)?.toUpperCase() || 'U'}</AvatarFallback>
                        </Avatar>
                        <span className="truncate font-medium">{u.nome}</span>
                      </div>
                      <span className="truncate text-muted-foreground">{u.email}</span>
                      <div className="flex flex-wrap gap-1">{u.roles.map(r => <span key={r}>{getRoleBadge(r)}</span>)}</div>
                    </div>
                  ))}
                </div>
                <RecordPagination {...pagination} />
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={!!permUserId} onOpenChange={o => !o && setPermUserId(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            {(() => { const u = users.find(x => x.id === permUserId); if (!u) return null; return (<>
              <DialogHeader>
                <DialogTitle>Papéis e permissões</DialogTitle>
                <DialogDescription>{u.nome} · {u.email}</DialogDescription>
              </DialogHeader>
              <div className="space-y-2">
                <Label>Papéis</Label>
                <div className="flex flex-wrap gap-2">
                  {ROLE_OPTIONS.map((option) => (
                    <label key={option.value} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md border border-border px-2.5 text-xs">
                      <Checkbox checked={u.roles.includes(option.value)} disabled={u.id === user?.id && option.value === 'admin'} onCheckedChange={(checked) => handleChangeRoles(u.id, u.roles, option.value, checked === true)} />
                      {option.label}
                    </label>
                  ))}
                </div>
              </div>
              <PermissionTree roles={u.roles} blocked={(u.permissions as any)?.rotas_bloqueadas ?? []}
                onChange={(next) => handleTogglePermission(u.id, 'rotas_bloqueadas', next as any)} />

              {(() => {
                // Admin e técnico já finalizam OS; o interruptor só muda algo para os outros papéis.
                const semprePode = u.roles.includes('admin') || u.roles.includes('tecnico');
                const marcado = semprePode || u.permissions?.pode_finalizar_os === true;
                return (
                  <div className="space-y-1 rounded-lg border border-border p-2.5">
                    <label className="flex cursor-pointer items-center justify-between gap-2 text-sm font-medium">
                      <span>Pode finalizar OS</span>
                      <Switch
                        checked={marcado}
                        disabled={semprePode}
                        onCheckedChange={(v) => handleTogglePermission(u.id, 'pode_finalizar_os', v === true)}
                      />
                    </label>
                    <p className="text-xs text-muted-foreground">
                      {semprePode
                        ? "Administrador finaliza qualquer OS e o técnico finaliza as OS designadas a ele."
                        : "Permite fechar a OS de qualquer técnico. Não dá acesso à edição dos outros dados da OS."}
                    </p>
                  </div>
                );
              })()}

                    {isAdmin && u.roles.includes('tecnico') && (
                      <div className="space-y-3">
                        <div className="space-y-1">
                          <label className="text-xs font-medium">Nível técnico</label>
                          <select
                            className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                            value={(u as any).nivel_tecnico ?? ""}
                            onChange={async (e) => {
                              const v = e.target.value ? Number(e.target.value) : null;
                              const { error } = await supabase.from('profiles').update({ nivel_tecnico: v } as any).eq('id', u.id);
                              if (error) toast.error(error.message); else { toast.success("Nível atualizado"); fetchUsers(); }
                            }}
                          >
                            <option value="">Sem nível</option>
                            <option value={1}>Nível 1 – Ajudante Técnico (serviços nível 1)</option>
                            <option value={2}>Nível 2 – Técnico (serviços nível 1 e 2)</option>
                            <option value={3}>Nível 3 – Técnico Especialista (todos os serviços)</option>
                          </select>
                        </div>
                        <CommissionEditor profile={u as any} onSaved={fetchUsers} />
                      </div>
                    )}

            </>); })()}
          </DialogContent>
        </Dialog>

        {/* Edit User Dialog */}
        <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader className="shrink-0">
              <DialogTitle>Editar Membro</DialogTitle>
              <DialogDescription>Altere os dados do membro da equipe</DialogDescription>
            </DialogHeader>
            <form id="equipe-editar-form" noValidate onSubmit={handleEditUser} className="flex-1 overflow-y-auto p-4 pb-24">
              <div className="space-y-4">
                {editSubmitAttempted ? <FormErrorSummary errors={editFieldErrors} idByField={editFieldIds} order={["nome"]} /> : null}
                <div className="space-y-2">
                  <Label htmlFor="equipe-editar-nome">Nome Completo</Label>
                  <Input id="equipe-editar-nome" {...fieldKeyboardProps("name")} {...fieldErrorProps(editSubmitAttempted ? editFieldErrors.nome : undefined, "equipe-editar-nome-erro")} value={editForm.nome} onChange={(e) => setEditForm({ ...editForm, nome: e.target.value })} />
                  <FieldError id="equipe-editar-nome-erro" error={editSubmitAttempted ? editFieldErrors.nome : undefined} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="equipe-editar-email">Email</Label>
                  <Input id="equipe-editar-email" {...fieldKeyboardProps("email")} value={editForm.email} disabled className="opacity-60" />
                  <p className="text-xs text-muted-foreground">O email não pode ser alterado</p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="edit-responsibilities">Responsabilidades</Label>
                  <Textarea id="edit-responsibilities" maxLength={2000} value={editForm.responsabilidades} onChange={e => { setEditForm({ ...editForm, responsabilidades: e.target.value }); setEditSuggestion(null); }} placeholder="Descreva as atividades do colaborador" />
                  {isAdmin && <Button type="button" className="min-h-11" variant="outline" disabled={suggesting} onClick={() => suggestAccess(editForm.responsabilidades, 'edit')}>
                    {suggesting ? <Loader2 className="animate-spin" /> : <Sparkles />} Sugerir acessos
                  </Button>}
                  {editSuggestion && editUser && suggestionPreview(editSuggestion, async () => {
                    const proposal = editSuggestion;
                    if (editUser.id === user?.id && !proposal.roles.includes('admin')) { toast.error('Você não pode remover seu acesso administrativo'); return; }
                    setSuggesting(true);
                    try {
                      const { error: roleError } = await supabase.rpc('set_user_roles', { _user_id: editUser.id, _roles: proposal.roles });
                      if (roleError) throw roleError;
                      const permissions = Object.fromEntries(Object.keys(PERMISSION_LABELS).map(key => [key, proposal.permissions.includes(key as keyof UserPermissions)]));
                      const { error: permissionError } = await supabase.from('user_permissions').upsert({ user_id: editUser.id, ...permissions }, { onConflict: 'user_id' });
                      if (permissionError) throw permissionError;
                      setEditSuggestion(null);
                      await fetchUsers();
                      toast.success('Acessos aplicados. Revise os papéis e as permissões.');
                    } catch (error) { await fetchUsers(); toast.error('Não foi possível aplicar todos os acessos: ' + (error instanceof Error ? error.message : 'erro desconhecido')); }
                    finally { setSuggesting(false); }
                  })}
                </div>
              </div>
            </form>
            <DialogFooter>
              <div className="flex justify-end gap-2 w-full p-4">
                <Button type="submit" form="equipe-editar-form" className="min-h-11 w-full gradient-primary">
                  <Pencil className="mr-2 h-4 w-4" />Salvar Alterações
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
