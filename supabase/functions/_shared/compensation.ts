// Compensação ordenada (saga) para fluxos com várias escritas que não cabem
// numa transação única do banco. Cada etapa concluída registra como desfazer;
// se uma etapa posterior falhar, as compensações rodam em ordem inversa.
// Nunca esconde o erro original: se alguma compensação também falhar, o erro
// lançado diz o que ficou pendente, para não sobrar estado parcial silencioso.

export type UndoFn = () => Promise<void>;

export class Compensation {
  private undos: Array<{ label: string; undo: UndoFn }> = [];

  /** Registra como desfazer uma etapa que acabou de concluir. */
  registrar(label: string, undo: UndoFn): void {
    this.undos.push({ label, undo });
  }

  /** Roda as compensações em ordem inversa; devolve os rótulos que falharam. */
  async desfazer(): Promise<string[]> {
    const falhas: string[] = [];
    for (const { label, undo } of [...this.undos].reverse()) {
      try {
        await undo();
      } catch {
        falhas.push(label);
      }
    }
    this.undos = [];
    return falhas;
  }
}

/**
 * Executa `acao` recebendo o registro de compensações. Se `acao` lançar,
 * desfaz o que foi registrado e relança o erro original — acrescido, quando
 * alguma compensação falhar, da lista do que ficou pendente.
 */
export async function comCompensacao<T>(
  acao: (comp: Compensation) => Promise<T>,
): Promise<T> {
  const comp = new Compensation();
  try {
    return await acao(comp);
  } catch (err) {
    const falhas = await comp.desfazer();
    if (falhas.length > 0) {
      const original = err instanceof Error ? err.message : String(err);
      throw new Error(
        `${original} (atenção: não foi possível desfazer: ${falhas.join(", ")}; verifique e corrija manualmente)`,
      );
    }
    throw err;
  }
}
