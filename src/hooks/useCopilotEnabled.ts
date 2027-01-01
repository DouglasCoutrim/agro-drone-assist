import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export const COPILOT_ENABLED_QUERY_KEY = ["copilot-enabled"] as const;

/**
 * Indica se o LivreOS Copiloto está habilitado para a empresa do usuário
 * (chave de API configurada + habilitação explícita em Empresa e fiscal).
 * A RPC `copiloto_habilitado` não expõe a chave nem outros dados do agente.
 */
export function useCopilotEnabledState() {
  const { user, loading: authLoading } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: [...COPILOT_ENABLED_QUERY_KEY, user?.id ?? null],
    enabled: Boolean(user),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("copiloto_habilitado");
      if (error) return false;
      return Boolean(data);
    },
  });
  return { enabled: Boolean(data), loading: authLoading || (Boolean(user) && isLoading) };
}

export function useCopilotEnabled() {
  return useCopilotEnabledState().enabled;
}
