import { describe, expect, it } from "vitest";
import { Compensation, comCompensacao } from "../../supabase/functions/_shared/compensation";

// Simula um fluxo de escritas sequenciais (signup, OS+itens, cotação):
// cada etapa grava num "banco" falso e registra como desfazer.
function fluxo(etapas: string[], falharEm?: string, falharDesfazerEm?: string) {
  const banco: string[] = [];
  const ordemDesfazer: string[] = [];
  const executar = () =>
    comCompensacao(async (comp) => {
      for (const etapa of etapas) {
        if (etapa === falharEm) throw new Error(`falha em ${etapa}`);
        banco.push(etapa);
        comp.registrar(`desfazer ${etapa}`, async () => {
          if (etapa === falharDesfazerEm) throw new Error("não desfaz");
          ordemDesfazer.push(etapa);
          banco.splice(banco.indexOf(etapa), 1);
        });
      }
      return "ok";
    });
  return { banco, ordemDesfazer, executar };
}

const SIGNUP = ["usuario", "organizacao", "checkout", "perfil", "papel", "permissoes", "empresa_config"];

describe("compensação de fluxos não atômicos", () => {
  it("sucesso mantém todas as escritas e não desfaz nada", async () => {
    const f = fluxo(SIGNUP);
    await expect(f.executar()).resolves.toBe("ok");
    expect(f.banco).toEqual(SIGNUP);
    expect(f.ordemDesfazer).toEqual([]);
  });

  it.each(SIGNUP)("falha em %s não deixa parcial do signup", async (etapa) => {
    const f = fluxo(SIGNUP, etapa);
    await expect(f.executar()).rejects.toThrow(`falha em ${etapa}`);
    expect(f.banco).toEqual([]);
    // desfaz em ordem inversa do que foi criado
    const criadas = SIGNUP.slice(0, SIGNUP.indexOf(etapa));
    expect(f.ordemDesfazer).toEqual([...criadas].reverse());
  });

  it("retry depois do rollback não duplica: banco volta ao estado inicial", async () => {
    const f = fluxo(SIGNUP, "empresa_config");
    await expect(f.executar()).rejects.toThrow();
    expect(f.banco).toEqual([]);
    const retry = fluxo(SIGNUP);
    await expect(retry.executar()).resolves.toBe("ok");
    expect(retry.banco).toEqual(SIGNUP);
  });

  it("falha ao desfazer é reportada com o que ficou pendente, sem esconder o erro", async () => {
    const f = fluxo(SIGNUP, "permissoes", "organizacao");
    await expect(f.executar()).rejects.toThrow(/falha em permissoes.*não foi possível desfazer: desfazer organizacao/);
    expect(f.banco).toEqual(["organizacao"]);
  });

  it("OS nova: falha nos itens apaga a OS; falha no checklist também", async () => {
    for (const etapa of ["itens", "checklist"]) {
      const f = fluxo(["os", "itens", "checklist"], etapa);
      await expect(f.executar()).rejects.toThrow();
      expect(f.banco).toEqual([]);
    }
  });

  it("cotação: falha ao vincular itens apaga a cotação órfã", async () => {
    const f = fluxo(["cotacao", "vincular_itens"], "vincular_itens");
    await expect(f.executar()).rejects.toThrow();
    expect(f.banco).toEqual([]);
  });

  it("Compensation.desfazer é idempotente: segunda chamada não repete", async () => {
    const comp = new Compensation();
    let vezes = 0;
    comp.registrar("x", async () => { vezes++; });
    await comp.desfazer();
    await comp.desfazer();
    expect(vezes).toBe(1);
  });
});
