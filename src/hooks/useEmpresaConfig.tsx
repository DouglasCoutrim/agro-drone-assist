import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import {
  apresentacaoEmpresaConfig,
  EMPRESA_CONFIG_VAZIA,
  resultadoLeituraEmpresaConfig,
  type EmpresaConfigDados,
} from "@/lib/empresa-config";

export type EmpresaConfig = EmpresaConfigDados;

const emptyConfig: EmpresaConfig = EMPRESA_CONFIG_VAZIA;

const EmpresaConfigContext = createContext<{
  config: EmpresaConfig;
  loading: boolean;
  /** Erro de leitura: a tela mostra e bloqueia editar/salvar. Nunca vira vazio. */
  error: string | null;
  refetch: () => Promise<void>;
}>({ config: emptyConfig, loading: true, error: null, refetch: async () => {} });

export function EmpresaConfigProvider({ children }: { children: ReactNode }) {
  const { organizationId, loading: orgLoading, error: orgError, refetch: refetchOrganization } = useOrganization();
  const [config, setConfig] = useState<EmpresaConfig>(emptyConfig);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const orgCarregadaRef = useRef<string | null>(null);
  const [orgCarregada, setOrgCarregada] = useState<string | null>(null);
  const requisicaoRef = useRef(0);

  const fetchConfig = useCallback(async () => {
    // Empresa ainda resolvendo é carregando, nunca erro: sem esta guarda,
    // a tela piscava "Os dados da empresa não carregaram" antes do conteúdo.
    if (orgLoading) return;
    const requisicao = ++requisicaoRef.current;
    if (!organizationId) {
      // Sem empresa identificada não é "empresa vazia": é erro visível, para
      // ninguém redigitar nem salvar por cima achando que o dado sumiu. A
      // mensagem vem da resolução da empresa (falha de leitura, ambiguidade
      // ou falta de vínculo), sem mandar sair e entrar quando não resolve.
      setError(orgError ?? "Não foi possível identificar a empresa desta conta. Os dados cadastrados não foram apagados; tente novamente antes de editar.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from("empresa_config" as any)
        .select("*")
        .eq("organization_id", organizationId)
        .maybeSingle();
      if (requisicao !== requisicaoRef.current) return;
      const resultado = resultadoLeituraEmpresaConfig(data as any, queryError as any);
      if (resultado.ok === false) {
        // Preserva o que já estava na tela da mesma empresa; erro nunca
        // substitui dado configurado por formulário vazio.
        if (orgCarregadaRef.current !== organizationId) setConfig(emptyConfig);
        setError(resultado.erro);
        return;
      }
      orgCarregadaRef.current = organizationId;
      setOrgCarregada(organizationId);
      setConfig(resultado.config);
      setError(null);
    } catch {
      if (requisicao !== requisicaoRef.current) return;
      if (orgCarregadaRef.current !== organizationId) setConfig(emptyConfig);
      setError("Não foi possível carregar os dados da empresa. Eles não foram apagados; tente novamente antes de editar ou salvar.");
    } finally {
      if (requisicao === requisicaoRef.current) setLoading(false);
    }
  }, [organizationId, orgError, orgLoading]);

  useEffect(() => {
    if (orgLoading) return;
    fetchConfig();
  }, [orgLoading, fetchConfig]);

  const refetch = useCallback(async () => {
    // Sem empresa identificada, tentar de novo precisa resolver a empresa
    // outra vez — reler só a configuração repetia o mesmo erro para sempre.
    if (!organizationId) {
      await refetchOrganization();
      return;
    }
    await fetchConfig();
  }, [organizationId, fetchConfig, refetchOrganization]);

  const apresentacao = apresentacaoEmpresaConfig({
    orgLoading,
    configLoading: loading,
    temConfigCarregada: Boolean(organizationId) && orgCarregada === organizationId,
    erro: error,
  });
  return (
    <EmpresaConfigContext.Provider value={{ config, loading: apresentacao.loading, error: apresentacao.error, refetch }}>
      {children}
    </EmpresaConfigContext.Provider>
  );
}

export function useEmpresaConfig() {
  return useContext(EmpresaConfigContext);
}
