/**
 * Regras puras dos dados da empresa (empresa_config).
 *
 * Contrato nascido do print de 2027-01-01 (conta Agrotechnica com os campos
 * vazios): erro de leitura NUNCA vira configuração vazia. Vazio só existe
 * quando a consulta respondeu com sucesso e não há linha — ou a linha está
 * realmente vazia. Sem isso, a tela mostra "desapareceu" e salvar por cima
 * apaga o dado que continua no banco.
 */

export interface EmpresaConfigDados {
  id: string;
  nome_empresa: string;
  cnpj: string;
  endereco: string;
  telefone: string;
  responsavel: string;
  logo_url: string;
  termos_servico: string;
  taxa_bancada: string;
  prazo_diagnostico: string;
  garantia: string;
  commission_no_note_fee: number;
  commission_hidden: boolean;
}

export const EMPRESA_CONFIG_VAZIA: EmpresaConfigDados = {
  id: "",
  nome_empresa: "",
  cnpj: "",
  endereco: "",
  telefone: "",
  responsavel: "",
  logo_url: "",
  termos_servico: "",
  taxa_bancada: "",
  prazo_diagnostico: "",
  garantia: "",
  commission_no_note_fee: 3.5,
  commission_hidden: true,
};

function texto(valor: unknown): string {
  if (valor === null || valor === undefined) return "";
  return String(valor);
}

/** Mapeia a linha de empresa_config para a tela, sem inventar valor. */
export function mapearEmpresaConfig(linha: Record<string, unknown> | null | undefined): EmpresaConfigDados {
  if (!linha) return { ...EMPRESA_CONFIG_VAZIA };
  return {
    id: texto(linha.id),
    nome_empresa: texto(linha.nome_empresa),
    cnpj: texto(linha.cnpj),
    endereco: texto(linha.endereco),
    telefone: texto(linha.telefone),
    responsavel: texto(linha.responsavel),
    logo_url: texto(linha.logo_url),
    termos_servico: texto(linha.termos_servico),
    taxa_bancada: texto(linha.taxa_bancada),
    prazo_diagnostico: texto(linha.prazo_diagnostico),
    garantia: texto(linha.garantia),
    commission_no_note_fee: Number(linha.commission_no_note_fee ?? 3.5),
    commission_hidden: linha.commission_hidden === null || linha.commission_hidden === undefined
      ? true
      : Boolean(linha.commission_hidden),
  };
}

export type ResultadoLeituraEmpresaConfig =
  | { ok: true; config: EmpresaConfigDados }
  | { ok: false; erro: string };

/**
 * Decide o desfecho da leitura. Erro da consulta (RLS, rede, schema) é erro
 * visível com nova tentativa — nunca configuração vazia editável.
 */
export function resultadoLeituraEmpresaConfig(
  data: Record<string, unknown> | null | undefined,
  error: { message?: string } | null | undefined,
): ResultadoLeituraEmpresaConfig {
  if (error) {
    return {
      ok: false,
      erro: "Não foi possível carregar os dados da empresa. Eles não foram apagados; tente novamente antes de editar ou salvar.",
    };
  }
  return { ok: true, config: mapearEmpresaConfig(data) };
}

/** Nome da empresa é obrigatório: salvar vazio por cima apaga o cadastro. */
export function validarNomeEmpresa(nome: string): string | undefined {
  return nome.trim() ? undefined : "Informe o nome da empresa antes de salvar.";
}

export interface EstadoApresentacaoEmpresaConfig {
  orgLoading: boolean;
  configLoading: boolean;
  /** Configuração já lida com sucesso para a empresa atual. */
  temConfigCarregada: boolean;
  erro: string | null;
}

/**
 * O que a tela mostra enquanto empresa e configuração resolvem.
 *
 * Erro só aparece depois que a resolução termina sem empresa ou a leitura
 * falha de verdade — nunca durante o carregamento (era o piscar de
 * "Os dados da empresa não carregaram" antes do conteúdo). Com dado já
 * carregado da mesma empresa, recarga não volta para esqueleto nem troca o
 * conteúdo por erro: preserva o que está na tela.
 */
export function apresentacaoEmpresaConfig(
  estado: EstadoApresentacaoEmpresaConfig,
): { loading: boolean; error: string | null } {
  if (estado.temConfigCarregada) return { loading: false, error: null };
  const loading = estado.orgLoading || estado.configLoading;
  return { loading, error: loading ? null : estado.erro };
}
