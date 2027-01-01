import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  carregandoOrganizacao,
  escolherEmpresaDoDono,
  mensagemEmpresaNaoIdentificada,
  resolverEmpresaId,
  resultadoAdminPlataforma,
  type TentativaEmpresa,
} from "@/lib/organization-resolution";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  plan: string;
  plan_id: string | null;
  is_vip: boolean;
  status: string;
  subscription_status?: string | null;
  trial_ends_at: string | null;
  next_due_date: string | null;
  monthly_fee: number;
  blocked_at: string | null;
  blocked_reason: string | null;
  cancel_at_period_end?: boolean | null;
  canceled_at?: string | null;
  asaas_subscription_id?: string | null;
  asaas_subscription_status?: string | null;
  asaas_subscription_billing_type?: string | null;
  max_users: number;
  max_os_per_month: number;
  cortesia_ate?: string | null;
  fiscal_module_active?: boolean | null;
  plan_features_snapshot?: unknown;
}

interface ResultadoOrganizacao {
  organization: Organization | null;
  /** Empresa identificada mesmo quando a linha de `organizations` não leu. */
  organizationId: string | null;
  isPlatformAdmin: boolean;
  /** Por que a empresa não foi identificada, em português. Null se identificou. */
  error: string | null;
  /** Resultado incompleto não vai para o cache: próxima leitura tenta de novo. */
  incompleto: boolean;
}

const orgCache = new Map<string, ResultadoOrganizacao>();
const orgInflight = new Map<string, Promise<ResultadoOrganizacao>>();
const orgListeners = new Set<() => void>();
let orgVersion = 0;

/** Limpa o cache e faz todos os `useOrganization` resolverem de novo. */
export function recarregarOrganizacao() {
  orgCache.clear();
  orgInflight.clear();
  orgVersion += 1;
  orgListeners.forEach((listener) => listener());
}

async function resolverOrganizacao(userId: string): Promise<ResultadoOrganizacao> {
  // Admin da plataforma é checado em paralelo e a falha dele não aborta a
  // empresa: antes, um erro nessa RPC devolvia organização nula mesmo com
  // o perfil vinculado, e só a tela que depende do objeto quebrava.
  const adminPromise = Promise.resolve(
    supabase.rpc("is_platform_admin", { _user_id: userId }),
  )
    .then(({ data, error }) => resultadoAdminPlataforma(data, error))
    .catch(() => resultadoAdminPlataforma(null, { message: "falha de rede" }));

  const tentativas: TentativaEmpresa[] = [];

  // 1. Vínculo gravado no perfil (cadastro e tela Equipe gravam aqui).
  try {
    const { data: profile, error: profileErr } = await supabase
      .from("profiles")
      .select("organization_id")
      .eq("id", userId)
      .maybeSingle();
    tentativas.push({
      fonte: "perfil",
      organizationId: profileErr ? null : profile?.organization_id ?? null,
      erro: Boolean(profileErr),
    });
    if (profileErr) console.error("useOrganization profiles:", profileErr);
  } catch (e) {
    console.error("useOrganization profiles:", e);
    tentativas.push({ fonte: "perfil", organizationId: null, erro: true });
  }

  // 2. Mesma fonte que a RLS usa para escopar os dados. Se as outras telas
  // mostram os dados da empresa, esta RPC conhece a empresa.
  if (!tentativas[0].organizationId) {
    try {
      const { data, error } = await supabase.rpc("get_user_org_id", { _user_id: userId });
      tentativas.push({
        fonte: "rpc",
        organizationId: error ? null : (data as string | null) ?? null,
        erro: Boolean(error),
      });
      if (error) console.error("useOrganization get_user_org_id:", error);
    } catch (e) {
      console.error("useOrganization get_user_org_id:", e);
      tentativas.push({ fonte: "rpc", organizationId: null, erro: true });
    }
  }

  // 3. Conta antiga dona da empresa com o perfil sem vínculo. Só resolve
  // com exatamente uma empresa; mais de uma é ambiguidade para o suporte.
  if (!tentativas.some((tentativa) => tentativa.organizationId)) {
    try {
      const { data, error } = await supabase
        .from("organizations" as any)
        .select("id")
        .eq("owner_id", userId)
        .limit(2);
      const dono = escolherEmpresaDoDono(error ? null : (data as Array<{ id: string }> | null));
      tentativas.push({
        fonte: "dono",
        organizationId: dono.organizationId,
        ambiguo: dono.ambiguo,
        erro: Boolean(error),
      });
      if (error) console.error("useOrganization owner_id:", error);
    } catch (e) {
      console.error("useOrganization owner_id:", e);
      tentativas.push({ fonte: "dono", organizationId: null, erro: true });
    }
  }

  const resolucao = resolverEmpresaId(tentativas);
  const admin = await adminPromise;

  let organization: Organization | null = null;
  let linhaFalhou = false;
  if (resolucao.organizationId) {
    try {
      const { data: orgData, error: orgErr } = await supabase
        .from("organizations" as any)
        .select("*")
        .eq("id", resolucao.organizationId)
        .maybeSingle();
      if (orgErr) throw orgErr;
      organization = (orgData as Organization | null) ?? null;
      // Empresa identificada mas linha invisível (RLS): o id continua
      // válido para ler `empresa_config`; plano/status ficam sem leitura.
      linhaFalhou = organization === null;
    } catch (e) {
      console.error("useOrganization organizations:", e);
      linhaFalhou = true;
    }
  }

  return {
    organization,
    organizationId: resolucao.organizationId,
    isPlatformAdmin: admin.isPlatformAdmin,
    error: resolucao.organizationId ? null : mensagemEmpresaNaoIdentificada(resolucao),
    incompleto:
      admin.falhaLeitura || linhaFalhou || (!resolucao.organizationId && resolucao.falhaLeitura),
  };
}

export function useOrganization() {
  const { user, loading: authLoading } = useAuth();
  const cached = user ? orgCache.get(user.id) : undefined;
  const [organization, setOrganization] = useState<Organization | null>(cached?.organization ?? null);
  const [organizationId, setOrganizationId] = useState<string | null>(cached?.organizationId ?? null);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(cached?.isPlatformAdmin ?? false);
  const [error, setError] = useState<string | null>(cached?.error ?? null);
  // Guarda para qual usuário o resultado já foi resolvido. Enquanto não bate com o
  // `user` atual, `loading` continua verdadeiro — evita que o ProtectedRoute decida
  // com isPlatformAdmin=false (ex.: após F5) e mande o platform admin para /dashboard.
  const [resolvedUserId, setResolvedUserId] = useState<string | null>(cached && user ? user.id : null);
  const [fetching, setFetching] = useState(!cached);
  const [version, setVersion] = useState(orgVersion);

  useEffect(() => {
    const listener = () => setVersion(orgVersion);
    orgListeners.add(listener);
    return () => {
      orgListeners.delete(listener);
    };
  }, []);

  useEffect(() => {
    if (!user) {
      // Sessão ainda resolvendo não é "sem empresa": não limpa cache nem
      // desliga o carregando, senão toda tela pisca erro/vazio antes de a
      // sessão chegar e a empresa resolver.
      if (authLoading) {
        setFetching(true);
        return;
      }
      orgCache.clear();
      setOrganization(null);
      setOrganizationId(null);
      setIsPlatformAdmin(false);
      setError(null);
      setResolvedUserId(null);
      setFetching(false);
      return;
    }

    let cancelled = false;
    // O cache serve apenas para renderização imediata. A consulta continua
    // sendo feita para refletir alterações de plano feitas pelo administrador.
    const hit = orgCache.get(user.id);
    if (hit) {
      setOrganization(hit.organization);
      setOrganizationId(hit.organizationId);
      setIsPlatformAdmin(hit.isPlatformAdmin);
      setError(hit.error);
    }
    setFetching(true);
    let p = orgInflight.get(user.id);
    if (!p) {
      p = resolverOrganizacao(user.id);
      orgInflight.set(user.id, p);
    }
    p.then((r) => {
      orgInflight.delete(user.id);
      // Falha de leitura não é guardada: antes, organização nula ficava em
      // cache a sessão inteira e "Tentar novamente" nunca resolvia de novo.
      if (!r.incompleto) orgCache.set(user.id, r);
      if (!cancelled) {
        setIsPlatformAdmin(r.isPlatformAdmin);
        setOrganization(r.organization);
        setOrganizationId(r.organizationId);
        setError(r.error);
        setResolvedUserId(user.id);
        setFetching(false);
      }
    });

    return () => { cancelled = true; };
  }, [user, authLoading, version]);

  const refetch = useCallback(async () => {
    recarregarOrganizacao();
  }, []);

  const loading = carregandoOrganizacao({
    authLoading,
    userId: user?.id ?? null,
    resolvedUserId,
    fetching,
    temResultadoUtil: Boolean(organizationId) || isPlatformAdmin,
  });
  // Resultado de outro usuário nunca aparece na troca de conta; erro só
  // depois que a resolução termina (durante a nova tentativa é carregando).
  const resultadoAtual = Boolean(user) && resolvedUserId === user?.id;
  return {
    organization: resultadoAtual ? organization : null,
    organizationId: resultadoAtual ? organizationId : null,
    isPlatformAdmin: resultadoAtual ? isPlatformAdmin : false,
    loading,
    error: loading || !resultadoAtual ? null : error,
    refetch,
  };
}
