// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AgentActionError } from "./AgentActionError";
import { AgentFileCard, formatFileSize } from "./AgentFileCard";
import { AgentActionPreview } from "./AgentActionPreview";
import { AgentActionResult } from "./AgentActionResult";
import { AgentConfirmationDialog } from "./AgentConfirmationDialog";
import { AgentMissingFields } from "./AgentMissingFields";
import { getAction } from "@/lib/ai-agent-actions";

afterEach(() => cleanup());

const preview = {
  type: "action_preview" as const,
  action_id: "123e4567-e89b-12d3-a456-426614174000",
  action_name: "criar_cliente",
  risk_level: "normal" as const,
  requires_confirmation: true,
  expires_at: "2026-12-30T12:00:00-03:00",
  summary: {
    cliente_nome: "Maria Silva",
    telefone: "(11) 99999-9999",
    valor_total: 150.5,
    cliente_id: "123e4567-e89b-12d3-a456-426614174000",
  },
  warnings: ["Confira o telefone antes de salvar no backend."],
  available_actions: ["confirm", "edit", "cancel"],
};

describe("cartões do Copiloto", () => {
  it("prévia mostra dados legíveis, sem ID, sem jargão e com ações tocáveis", () => {
    const onConfirm = vi.fn();
    const { container } = render(
      <AgentActionPreview
        preview={preview}
        action={getAction("criar_cliente")!}
        onConfirm={onConfirm}
        onEdit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("Confira antes de confirmar")).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(container.textContent).toContain("R$");
    expect(container.textContent).not.toContain("123e4567");
    expect(container.textContent).not.toContain("backend");
    expect(container.textContent).not.toContain("cliente_nome");
    const confirm = screen.getByRole("button", { name: "Confirmar" });
    expect(confirm.className).toContain("min-h-11");
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledOnce();
  });

  it("resultado não despeja JSON cru", () => {
    const { container } = render(
      <AgentActionResult
        status="executed"
        action={getAction("criar_cliente")!}
        result={{
          id: "123e4567-e89b-12d3-a456-426614174000",
          nome: "Maria Silva",
          telefone: "(11) 99999-9999",
        }}
        onRetry={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByText("Pronto, concluí")).toBeTruthy();
    expect(screen.getByText("Maria Silva")).toBeTruthy();
    expect(container.textContent).not.toContain("{");
    expect(container.textContent).not.toContain("123e4567");
    expect(container.textContent).not.toContain("backend");
  });

  it("erro cru vira português claro", () => {
    const { container } = render(
      <AgentActionError
        title="Erro ao processar solicitação"
        message="Edge Function returned a non-2xx status code"
        onRetry={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(container.textContent).toContain("Não consegui concluir agora");
    expect(container.textContent).not.toContain("Edge Function");
    expect(screen.getByRole("button", { name: /Tentar novamente/ }).className).toContain("min-h-11");
  });

  it("campo faltante usa rótulo de pessoa e data de verdade", () => {
    render(
      <AgentMissingFields
        action={getAction("criar_conta_pagar")!}
        args={{ descricao: "Aluguel", categoria: "fixo" }}
        onComplete={vi.fn()}
      />,
    );
    expect(screen.getByText("Falta pouco")).toBeTruthy();
    expect(screen.getByLabelText("Valor")).toBeTruthy();
    expect((screen.getByLabelText("Vencimento") as HTMLInputElement).type).toBe("date");
    expect(screen.queryByText(/ID do/)).toBeNull();
  });

  it("confirmação crítica continua exigindo CONFIRMAR", () => {
    const onConfirm = vi.fn();
    render(
      <AgentConfirmationDialog
        open
        onOpenChange={vi.fn()}
        preview={{ ...preview, risk_level: "critical" }}
        action={getAction("excluir_registro")!}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    const button = screen.getByRole("button", { name: "Confirmar mesmo assim" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Digite CONFIRMAR para prosseguir"), {
      target: { value: "confirmar" },
    });
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledWith("CONFIRMAR");
  });
});

describe("cartão de arquivo do Copiloto", () => {
  it("mostra nome, formato, tamanho, registros e baixar com alvo tocável", () => {
    const { container } = render(
      <AgentFileCard
        arquivo={{
          nome: "relatorio-vendas-2026-12-30.pdf",
          formato: "pdf",
          tamanho_bytes: 2048,
          url: "https://example.supabase.co/storage/v1/object/sign/copiloto-arquivos/x.pdf?token=abc",
          expira_em: "2026-12-30T15:15:00-03:00",
          linhas: 12,
          total_linhas: 12,
          limitado: false,
        }}
      />,
    );
    expect(screen.getByText("relatorio-vendas-2026-12-30.pdf")).toBeTruthy();
    expect(container.textContent).toContain("PDF");
    expect(container.textContent).toContain("2 KB");
    expect(container.textContent).toContain("12 registro(s)");
    expect(container.textContent).toContain("Link vale até");
    const baixar = screen.getByRole("link", { name: /Baixar PDF/ });
    expect(baixar.getAttribute("href")).toContain("token=abc");
    expect(baixar.className).toContain("min-h-11");
  });

  it("formata tamanho em português", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(1536)).toContain("KB");
    expect(formatFileSize(2 * 1024 * 1024)).toContain("MB");
  });
});
