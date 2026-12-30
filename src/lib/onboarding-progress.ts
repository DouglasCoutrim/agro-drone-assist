/**
 * Progresso do onboarding (gradiente de meta + posição serial):
 * a pessoa sempre sabe em que etapa está, quantas faltam e qual é a próxima.
 * A antiga etapa "dados" saiu: só mostrava empresa e plano em campos
 * desabilitados, sem nenhuma decisão para tomar (navalha de Occam).
 */
export const ETAPAS_ONBOARDING = [
  { id: "boas-vindas", rotulo: "Boas-vindas" },
  { id: "perfil", rotulo: "Seu perfil" },
  { id: "plano", rotulo: "Plano" },
  { id: "pagamento", rotulo: "Pagamento" },
] as const;

export type EtapaOnboarding = (typeof ETAPAS_ONBOARDING)[number]["id"];

export interface ProgressoOnboarding {
  /** Etapa atual, começando em 1. */
  atual: number;
  total: number;
  /** Percentual concluído ao entrar na etapa (a última etapa não é 100%). */
  percentual: number;
  rotuloAtual: string;
  /** Rótulo da próxima etapa, ou null na última. */
  proxima: string | null;
}

export function progressoOnboarding(etapa: EtapaOnboarding): ProgressoOnboarding {
  const indice = ETAPAS_ONBOARDING.findIndex((e) => e.id === etapa);
  const total = ETAPAS_ONBOARDING.length;
  const atual = indice >= 0 ? indice + 1 : 1;
  return {
    atual,
    total,
    percentual: Math.round((atual / total) * 100),
    rotuloAtual: ETAPAS_ONBOARDING[atual - 1].rotulo,
    proxima: atual < total ? ETAPAS_ONBOARDING[atual].rotulo : null,
  };
}
