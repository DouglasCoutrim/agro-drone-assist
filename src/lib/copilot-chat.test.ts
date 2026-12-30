import { describe, it, expect } from "vitest";
import {
  getCopilotMessages,
  setCopilotMessages,
  publishCopilotScreenRecord,
  getCopilotScreenRecord,
} from "./copilot-chat";

describe("store do Copiloto (histórico e registro aberto)", () => {
  it("histórico sobrevive fora do componente, com teto", () => {
    setCopilotMessages(
      Array.from({ length: 60 }, (_, i) => ({ role: "user" as const, content: `m${i}` })),
    );
    expect(getCopilotMessages().length).toBe(50);
    expect(getCopilotMessages()[49].content).toBe("m59");
    setCopilotMessages([]);
  });

  it("registro aberto publicado e limpo", () => {
    publishCopilotScreenRecord({ entity: "ordem_servico", recordId: "os-1" });
    expect(getCopilotScreenRecord()).toEqual({ entity: "ordem_servico", recordId: "os-1" });
    publishCopilotScreenRecord(null);
    expect(getCopilotScreenRecord()).toBeNull();
  });
});
