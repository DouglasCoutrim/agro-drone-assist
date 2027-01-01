import { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useOrganization } from "@/hooks/useOrganization";
import {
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
  const { organization, loading: orgLoading } = useOrganization();
  const [config, setConfig] = useState<EmpresaConfig>(emptyConfig);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const orgCarregadaRef = useRef<string | null>(null);
  const requisicaoRef = useRef(0);

  const fetchConfig = useCallback(async () => {
    const requisicao = ++requisicaoRef.current;
    if (!organization?.id) {
      // Sem empresa identificada não é "empresa vazia": é erro visível, para
      // ninguém redigitar nem salvar por cima achando que o dado sumiu.
      setError("Empresa não identificada para esta conta. Saia e entre novamente; se continuar, fale com o suporte antes de editar.");
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from("empresa_config" as any)
        .select("*")
        .eq("organization_id", organization.id)
        .maybeSingle();
      if (requisicao !== requisicaoRef.current) return;
      const resultado = resultadoLeituraEmpresaConfig(data as any, queryError as any);
      if (resultado.ok === false) {
        // Preserva o que já estava na tela da mesma empresa; erro nunca
        // substitui dado configurado por formulário vazio.
        if (orgCarregadaRef.current !== organization.id) setConfig(emptyConfig);
        setError(resultado.erro);
        return;
      }
      orgCarregadaRef.current = organization.id;
      setConfig(resultado.config);
      setError(null);
    } catch {
      if (requisicao !== requisicaoRef.current) return;
      if (orgCarregadaRef.current !== organization.id) setConfig(emptyConfig);
      setError("Não foi possível carregar os dados da empresa. Eles não foram apagados; tente novamente antes de editar ou salvar.");
    } finally {
      if (requisicao === requisicaoRef.current) setLoading(false);
    }
  }, [organization?.id]);

  useEffect(() => {
    if (orgLoading) return;
    fetchConfig();
  }, [orgLoading, fetchConfig]);

  return (
    <EmpresaConfigContext.Provider value={{ config, loading: loading || orgLoading, error: orgLoading ? null : error, refetch: fetchConfig }}>
      {children}
    </EmpresaConfigContext.Provider>
  );
}

export function useEmpresaConfig() {
  return useContext(EmpresaConfigContext);
}
