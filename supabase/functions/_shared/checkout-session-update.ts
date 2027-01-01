// Atualização da escolha (plano/ciclo/add-on) de uma sessão de checkout
// ainda não paga, feita pelo onboarding com o token do link.
//
// Regra: só sessão recém-criada (status 'created', sem cobrança gerada)
// pode trocar de plano/ciclo. Depois que a cobrança existe, mudar o valor
// por baixo dela criaria divergência entre sessão, fatura e Asaas — nesse
// caso o caminho é gerar um novo link na tela Assinatura.

export const PLANOS_CHECKOUT = ['mei', 'bronze', 'prata', 'ouro'] as const;
export const CICLOS_CHECKOUT = ['mensal', 'semestral', 'anual'] as const;

export type AtualizacaoSessaoCheckout = {
  plan_slug: string;
  billing_cycle: string;
  add_notas_fiscais: boolean;
};

type SessaoResumo = {
  status?: string | null;
  asaas_charge_id?: string | null;
};

export function validarAtualizacaoSessaoCheckout(
  sessao: SessaoResumo,
  body: Record<string, unknown>,
): { ok: true; atualizacao: AtualizacaoSessaoCheckout } | { ok: false; erro: string; status: number } {
  if (sessao.status === 'paid') {
    return { ok: false, erro: 'Este link já foi pago e não pode ser alterado.', status: 409 };
  }
  if (sessao.status === 'cancelled') {
    return { ok: false, erro: 'Este link de pagamento foi cancelado.', status: 410 };
  }
  if (sessao.status !== 'created' || sessao.asaas_charge_id) {
    return {
      ok: false,
      erro: 'A cobrança deste link já foi gerada. Para trocar de plano, gere um novo link na tela Assinatura.',
      status: 409,
    };
  }

  const planSlug = typeof body.plan_slug === 'string' ? body.plan_slug : '';
  if (!(PLANOS_CHECKOUT as readonly string[]).includes(planSlug)) {
    return { ok: false, erro: 'Plano inválido', status: 400 };
  }

  const cycle = typeof body.cycle === 'string' ? body.cycle : '';
  if (!(CICLOS_CHECKOUT as readonly string[]).includes(cycle)) {
    return { ok: false, erro: 'Ciclo inválido', status: 400 };
  }

  const addNotasFiscais = body.add_notas_fiscais === true || body.add_notas_fiscais === 'true' || body.add_notas_fiscais === 1;
  if (planSlug === 'mei' && addNotasFiscais) {
    return {
      ok: false,
      erro: 'O Plano MEI não inclui o módulo de emissão integrada de notas fiscais. Ele inclui apoio à NFS-e pelo Portal Nacional.',
      status: 400,
    };
  }

  return {
    ok: true,
    atualizacao: {
      plan_slug: planSlug,
      billing_cycle: cycle,
      add_notas_fiscais: addNotasFiscais,
    },
  };
}
