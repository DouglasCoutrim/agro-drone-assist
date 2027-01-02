/**
 * Resolução da empresa do usuário logado.
 *
 * Contrato nascido do print de 2027-01-01 (conta Agrotechnica, depois do
 * PR #68): a tela dizia "Empresa não identificada para esta conta" e o
 * usuário entendeu que os dados tinham sumido. A empresa já não resolvia
 * antes — o PR #68 só trocou o formulário vazio silencioso pelo erro.
 *
 * A resolução é em camadas e nenhuma falha isolada derruba as outras:
 * 1. `profiles.organization_id` (vínculo gravado no cadastro/equipe);
 * 2. RPC `get_user_org_id` (mesma fonte que a RLS usa; contorna falha de
 *    leitura direta em `profiles`);
 * 3. `organizations.owner_id = usuário` (dono de conta antiga cujo perfil
 *    ficou sem vínculo) — só vale com exatamente uma empresa; com mais de
 *    uma é ambíguo e ninguém escolhe pela pessoa.
 *
 * Falha na checagem de admin da plataforma também não aborta a empresa:
 * antes, um erro nessa RPC fazia `useOrganization` devolver organização
 * nula mesmo com o perfil vinculado, enquanto as outras telas (que leem
 * pela RLS, sem depender do objeto da organização) continuavam normais.
 */

export type FonteEmpresa = "perfil" | "rpc" | "dono";

export interface TentativaEmpresa {
  fonte: FonteEmpresa;
  organizationId?: string | null;
  /** A consulta falhou (rede, RLS, schema) — diferente de "não há vínculo". */
  erro?: boolean;
  /** Dono de mais de uma empresa: não dá para escolher sozinho. */
  ambiguo?: boolean;
}

export interface ResolucaoEmpresa {
  organizationId: string | null;
  fonte: FonteEmpresa | null;
  /** Alguma camada falhou na leitura: tentar de novo pode resolver. */
  falhaLeitura: boolean;
  /** Usuário é dono de mais de uma empresa e o perfil não aponta nenhuma. */
  ambiguo: boolean;
}

export function resolverEmpresaId(tentativas: TentativaEmpresa[]): ResolucaoEmpresa {
  for (const tentativa of tentativas) {
    if (tentativa.organizationId) {
      return {
        organizationId: tentativa.organizationId,
        fonte: tentativa.fonte,
        falhaLeitura: false,
        ambiguo: false,
      };
    }
  }
  return {
    organizationId: null,
    fonte: null,
    falhaLeitura: tentativas.some((tentativa) => tentativa.erro),
    ambiguo: tentativas.some((tentativa) => tentativa.ambiguo),
  };
}

/** Empresa do dono só resolve com exatamente uma; mais de uma é ambiguidade. */
export function escolherEmpresaDoDono(
  linhas: Array<{ id: string }> | null | undefined,
): { organizationId: string | null; ambiguo: boolean } {
  if (!linhas || linhas.length === 0) return { organizationId: null, ambiguo: false };
  if (linhas.length > 1) return { organizationId: null, ambiguo: true };
  return { organizationId: linhas[0].id, ambiguo: false };
}

/**
 * Mensagem para quando nenhuma camada identificou a empresa. Diz o que
 * aconteceu e o próximo passo, sem sugerir que o cadastro foi apagado e
 * sem mandar sair e entrar de novo quando isso não resolve.
 */
export function mensagemEmpresaNaoIdentificada(resolucao: ResolucaoEmpresa): string {
  if (resolucao.ambiguo) {
    return "Esta conta é dona de mais de uma empresa e o perfil não aponta para nenhuma delas. Fale com o suporte para vincular a empresa certa antes de editar. Os dados cadastrados não foram apagados.";
  }
  if (resolucao.falhaLeitura) {
    return "Não foi possível identificar a empresa desta conta agora, por uma falha de leitura. Os dados cadastrados não foram apagados; toque em Tentar novamente e, se continuar, fale com o suporte antes de editar.";
  }
  return "Esta conta ainda não está vinculada a nenhuma empresa. Fale com o suporte para fazer o vínculo antes de editar; nenhum dado foi apagado.";
}

/**
 * Admin da plataforma que também pertence a uma empresa continua com a
 * empresa resolvida; quem barra tela de tenant para ele é o ProtectedRoute.
 * Erro na checagem não vira "não é admin" definitivo nem derruba a empresa:
 * só marca a falha para não guardar o resultado em cache.
 */
export function resultadoAdminPlataforma(
  data: unknown,
  error: { message?: string } | null | undefined,
): { isPlatformAdmin: boolean; falhaLeitura: boolean } {
  if (error) return { isPlatformAdmin: false, falhaLeitura: true };
  return { isPlatformAdmin: data === true, falhaLeitura: false };
}

export interface EstadoCarregamentoOrganizacao {
  /** Sessão ainda resolvendo: user null aqui NÃO é "sem empresa". */
  authLoading: boolean;
  userId: string | null;
  /** Usuário para o qual já existe um resultado de resolução. */
  resolvedUserId: string | null;
  /** Uma resolução está em andamento (primeira leitura ou nova tentativa). */
  fetching: boolean;
  /** Já há empresa identificada (ou admin da plataforma) para mostrar. */
  temResultadoUtil: boolean;
}

/**
 * Carregando de verdade, sem piscar erro/vazio (print de 2027-01-01: a tela
 * mostrava "Empresa não identificada" e depois carregava).
 *
 * - Sessão resolvendo é carregando, nunca "sem empresa".
 * - Sem resultado para o usuário atual é carregando.
 * - Nova tentativa depois de erro/sem empresa volta a carregando, para o
 *   erro não ficar piscando enquanto resolve de novo.
 * - Com empresa já identificada, a recarga em segundo plano NÃO volta a
 *   carregando: o conteúdo fica na tela e só atualiza.
 */
export function carregandoOrganizacao(estado: EstadoCarregamentoOrganizacao): boolean {
  if (estado.authLoading) return true;
  if (!estado.userId) return false;
  if (estado.resolvedUserId !== estado.userId) return true;
  return estado.fetching && !estado.temResultadoUtil;
}
