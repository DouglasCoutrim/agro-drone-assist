import { describe, expect, it, vi } from "vitest";
import { patchItem, removeItem, runOptimistic } from "./optimistic";

describe("interface otimista", () => {
  it("aplica na hora e mantém quando o servidor confirma", async () => {
    let state = [{ id: "1", read_at: null as string | null }];
    const result = await runOptimistic({
      snapshot: state,
      optimistic: () => { state = patchItem(state, "1", { read_at: "agora" }); },
      commit: async () => ({ error: null }),
      revert: (snapshot) => { state = snapshot; },
    });
    expect(result.ok).toBe(true);
    expect(state[0].read_at).toBe("agora");
  });

  it("reverte e avisa quando o servidor recusa", async () => {
    let state = [{ id: "1" }, { id: "2" }];
    const onError = vi.fn();
    const result = await runOptimistic({
      snapshot: state,
      optimistic: () => { state = removeItem(state, "1"); },
      commit: async () => ({ error: new Error("recusado") }),
      revert: (snapshot) => { state = snapshot; },
      onError,
    });
    expect(result.ok).toBe(false);
    expect(state.map((i) => i.id)).toEqual(["1", "2"]);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("reverte também quando a chamada lança exceção", async () => {
    let state = "antes";
    const result = await runOptimistic({
      snapshot: state,
      optimistic: () => { state = "otimista"; },
      commit: async () => { throw new Error("rede"); },
      revert: (snapshot) => { state = snapshot; },
    });
    expect(result.ok).toBe(false);
    expect(state).toBe("antes");
  });
});
