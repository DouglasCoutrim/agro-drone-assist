/**
 * Prévia do rateio da comissão. A fórmula oficial vive no banco
 * (`public.os_commission_calc`, gravada por `os_commission_core`) e esta função existe só
 * para mostrar o mesmo número na tela antes de salvar. `src/lib/commission.test.ts` trava
 * os dois lados nos mesmos exemplos: se um divergir, o teste quebra.
 *
 * Regra (por OS):
 *   base           = soma dos serviços — as peças não entram na comissão
 *   valor_cobrado  = valor_final, ou (total dos itens - desconto) quando valor_final é 0
 *                    É informativo: o desconto do cabeçalho não reduz a base.
 *   imposto        = com nota ? base x aliquota/100 : 0
 *                    O ISS é dividido: metade sai da parte do técnico, metade da loja.
 *   saldo          = max(base - imposto - custo do serviço, 0)
 *   loja           = saldo / 2            (a parte do técnico é o resto, para somar exato)
 *   comissão       = parte do técnico
 *
 * Não existe taxa sobre OS sem nota: sem nota, o técnico fica com a metade exata do saldo.
 *
 * A aritmética roda em centavos inteiros com arredondamento "meio para cima", igual ao
 * ROUND(numeric, 2) do Postgres.
 */

export interface RateioItemInput {
  tipo: string;
  valorTotal: number;
  custoServico?: number | null;
}

export interface RateioInput {
  /** `ordens_servico.valor_final` (0 ou nulo usa itens - desconto). Informativo. */
  valorOs?: number | null;
  desconto?: number | null;
  itens: RateioItemInput[];
  /** `nfe_config.nfse_aliquota` em %. */
  aliquota?: number | null;
  nfeEmitida?: boolean;
  /** OS sem técnico responsável não gera comissão. */
  semTecnico?: boolean;
}

export interface Rateio {
  valorOs: number;
  totalItens: number;
  totalServicos: number;
  base: number;
  imposto: number;
  custo: number;
  saldo: number;
  loja: number;
  parteBruta: number;
  /** Sempre 0 desde 2026-12: a regra não desconta nada de OS sem nota. */
  taxaSemNota: number;
  comissao: number;
  aliquota: number;
  percentualTecnico: number;
}

const centavos = (valor: number | null | undefined) => {
  const n = Number(valor);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

/** Arredonda em centavos, meio para cima (mesmo comportamento do ROUND do Postgres). */
const arredonda = (valorCentavos: number) =>
  Math.sign(valorCentavos) * Math.round(Math.abs(valorCentavos));

const reais = (valorCentavos: number) => valorCentavos / 100;

const ZERADO: Rateio = {
  valorOs: 0,
  totalItens: 0,
  totalServicos: 0,
  base: 0,
  imposto: 0,
  custo: 0,
  saldo: 0,
  loja: 0,
  parteBruta: 0,
  taxaSemNota: 0,
  comissao: 0,
  aliquota: 0,
  percentualTecnico: 50,
};

export function calcularRateio(input: RateioInput): Rateio {
  const itens = input.itens || [];

  if (input.semTecnico) return { ...ZERADO };

  const totalItensC = itens.reduce((soma, item) => soma + centavos(item.valorTotal), 0);
  const totalServicosC = itens
    .filter((item) => item.tipo === "servico")
    .reduce((soma, item) => soma + centavos(item.valorTotal), 0);
  const custoC = itens.reduce((soma, item) => soma + centavos(item.custoServico), 0);

  const valorFinalC = centavos(input.valorOs);
  const descontoC = centavos(input.desconto);

  // Valor cobrado da OS: valor_final; se ele for nulo/zero, itens - desconto. Serve para a
  // tela mostrar quanto o cliente pagou — não entra mais no cálculo da base.
  let cobradoC = valorFinalC !== 0 ? valorFinalC : totalItensC - descontoC;
  if (cobradoC < 0) cobradoC = 0;

  // Base da comissão = soma dos serviços. Peças não entram, e o desconto do cabeçalho é uma
  // concessão da loja: ele não reduz a comissão do técnico.
  let baseC = totalServicosC;
  if (baseC < 0) baseC = 0;

  // Imposto só entra com nota emitida. Como ele é descontado antes da divisão, cada lado
  // absorve metade do ISS.
  const nfeEmitida = !!input.nfeEmitida;
  const aliquota = nfeEmitida ? Math.max(0, Number(input.aliquota) || 0) : 0;
  const impostoC = aliquota > 0 ? arredonda((baseC * aliquota) / 100) : 0;

  let saldoC = baseC - impostoC - custoC;
  if (saldoC < 0) saldoC = 0;

  const lojaC = arredonda(saldoC / 2);
  const brutaC = saldoC - lojaC;

  // Com ou sem nota, o técnico fica com a metade exata do saldo.
  const comissaoC = brutaC;

  return {
    valorOs: reais(cobradoC),
    totalItens: reais(totalItensC),
    totalServicos: reais(totalServicosC),
    base: reais(baseC),
    imposto: reais(impostoC),
    custo: reais(custoC),
    saldo: reais(saldoC),
    loja: reais(lojaC),
    parteBruta: reais(brutaC),
    taxaSemNota: 0,
    comissao: reais(comissaoC),
    aliquota,
    percentualTecnico: 50,
  };
}
