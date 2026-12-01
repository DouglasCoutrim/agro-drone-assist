/**
 * Regras de exibição das Contas a Receber.
 *
 * A tabela `contas_receber` guarda `valor` (total), `valor_recebido` (soma recebida) e
 * `saldo` (coluna gerada = valor - valor_recebido). O status guardado é
 * aberto / quitado / cancelado. "Atrasada" é uma leitura do saldo em aberto com
 * vencimento vencido, calculada aqui para a lista e os indicadores.
 */

export type StatusContaReceber = "aberto" | "quitado" | "cancelado";

export interface ContaReceberBase {
  status: string;
  valor: number;
  valor_recebido: number;
  saldo: number;
  vencimento: string | null;
}

export interface KpisContasReceber {
  /** Saldo em aberto com vencimento hoje ou no futuro. */
  aVencer: number;
  /** Saldo em aberto com vencimento anterior a hoje. */
  atrasado: number;
  /** Total já recebido (contas quitadas e recebimentos parciais). */
  recebido: number;
  /** Saldo total ainda em aberto. */
  totalAberto: number;
}

const TOLERANCIA = 0.004;

function round2(valor: number): number {
  return Math.round((Number(valor) || 0) * 100) / 100;
}

/** Saldo em aberto, usando a coluna `saldo` e caindo para valor - recebido quando ausente. */
export function saldoEmAberto(conta: Pick<ContaReceberBase, "valor" | "valor_recebido" | "saldo">): number {
  const saldo = Number(conta.saldo);
  if (Number.isFinite(saldo)) return round2(saldo);
  return round2((Number(conta.valor) || 0) - (Number(conta.valor_recebido) || 0));
}

/** Conta em aberto com vencimento anterior a `hoje` (yyyy-mm-dd). */
export function estaAtrasada(
  conta: Pick<ContaReceberBase, "status" | "vencimento" | "valor" | "valor_recebido" | "saldo">,
  hoje: string,
): boolean {
  if (conta.status !== "aberto") return false;
  if (!conta.vencimento || conta.vencimento >= hoje) return false;
  return saldoEmAberto(conta) > TOLERANCIA;
}

/** Quitada quando não há mais saldo (valor recebido fechou o total). */
export function estaQuitada(conta: Pick<ContaReceberBase, "status" | "valor" | "valor_recebido" | "saldo">): boolean {
  return conta.status === "quitado" || saldoEmAberto(conta) <= TOLERANCIA;
}

/** Indicadores da tela. Contas canceladas não entram em nenhum total. */
export function calcularKpisContasReceber(contas: ContaReceberBase[], hoje: string): KpisContasReceber {
  let aVencer = 0;
  let atrasado = 0;
  let recebido = 0;
  let totalAberto = 0;

  for (const conta of contas) {
    if (conta.status === "cancelado") continue;
    recebido += Number(conta.valor_recebido) || 0;
    const saldo = saldoEmAberto(conta);
    if (conta.status === "quitado" || saldo <= TOLERANCIA) continue;
    totalAberto += saldo;
    if (estaAtrasada(conta, hoje)) atrasado += saldo;
    else aVencer += saldo;
  }

  return {
    aVencer: round2(aVencer),
    atrasado: round2(atrasado),
    recebido: round2(recebido),
    totalAberto: round2(totalAberto),
  };
}
