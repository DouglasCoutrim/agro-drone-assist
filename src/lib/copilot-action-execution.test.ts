import { describe, expect, it, vi } from "vitest";
import {
  copilotActionErrorMessage,
  executeConfirmedCopilotAction,
} from "../../supabase/functions/_shared/copilot-action-execution.ts";

type FakeBuilder = {
  update: (payload: Record<string, unknown>) => FakeBuilder;
  insert: (payload: Record<string, unknown>) => FakeBuilder;
  eq: () => FakeBuilder;
  then: (resolve: (value: unknown) => void) => Promise<unknown>;
};

function fakeAdmin() {
  const updates: Array<{ table: string; payload: Record<string, unknown> }> = [];
  const inserts: Array<{ table: string; payload: Record<string, unknown> }> = [];

  const from = (table: string) => {
    const builder: FakeBuilder = {
      update: (payload: Record<string, unknown>) => {
        updates.push({ table, payload });
        return builder;
      },
      insert: (payload: Record<string, unknown>) => {
        inserts.push({ table, payload });
        return builder;
      },
      eq: () => builder,
      then: (resolve: (value: unknown) => void) => { resolve({ data: null, error: null }); return Promise.resolve(); },
    };
    return builder;
  };

  return { admin: { from }, updates, inserts };
}

const params = (admin: ReturnType<typeof fakeAdmin>["admin"], execute: () => Promise<unknown>) => ({
  admin,
  actionId: "acao-ficticia",
  actionName: "criar_ordem_servico",
  risk: "normal",
  idempotencyKey: "chave-ficticia",
  orgId: "empresa-ficticia",
  userId: "usuario-ficticio",
  execute,
});

describe("executeConfirmedCopilotAction", () => {
  it("confirma criação de OS, audita sucesso e responde com duration_ms definido", async () => {
    const { admin, updates, inserts } = fakeAdmin();
    const execute = vi.fn(async () => ({
      id: "os-ficticia",
      entidade: "ordem_servico",
      numero: "OS-TESTE",
    }));

    const response = await executeConfirmedCopilotAction(params(admin, execute));

    expect(execute).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      ok: true,
      status: "executed",
      action_id: "acao-ficticia",
      result: { id: "os-ficticia", numero: "OS-TESTE" },
    });
    expect(typeof (response.body as Record<string, unknown>).duration_ms).toBe("number");
    expect(updates).toContainEqual({
      table: "ai_agent_pending_actions",
      payload: expect.objectContaining({ status: "executed" }),
    });
    expect(inserts).toContainEqual({
      table: "ai_agent_audit",
      payload: expect.objectContaining({
        action: "criar_ordem_servico",
        status: "success",
        details: expect.objectContaining({
          duration_ms: (response.body as Record<string, unknown>).duration_ms,
          origem: "copiloto",
          result_summary: { id: "os-ficticia", entidade: "ordem_servico" },
        }),
      }),
    });
  });

  it("não vaza erro interno em inglês para usuário, pendência nem auditoria", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { admin, updates, inserts } = fakeAdmin();

    const response = await executeConfirmedCopilotAction(
      params(admin, async () => {
        throw new ReferenceError("duration_ms is not defined");
      }),
    );

    expect(response.status).toBe(500);
    expect((response.body as Record<string, unknown>).error).toBe(
      "Não consegui concluir esta ação agora. Confira os dados e tente novamente.",
    );
    expect(JSON.stringify(response.body)).not.toContain("duration");
    expect(updates[0].payload.error_message).toBe((response.body as Record<string, unknown>).error);
    expect((inserts[0].payload.details as Record<string, unknown>).error).toBe((response.body as Record<string, unknown>).error);
    expect(typeof (inserts[0].payload.details as Record<string, unknown>).duration_ms).toBe("number");
    consoleError.mockRestore();
  });

  it("preserva erro de negócio claro em português", () => {
    expect(copilotActionErrorMessage(new Error("Cliente não encontrado nesta empresa."))).toBe(
      "Cliente não encontrado nesta empresa.",
    );
  });
});
