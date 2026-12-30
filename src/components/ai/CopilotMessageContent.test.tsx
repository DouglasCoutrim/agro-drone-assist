// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CopilotMessageContent } from "./CopilotMessageContent";

afterEach(() => cleanup());

describe("CopilotMessageContent", () => {
  it("renderiza negrito, lista e tabela sem markdown cru", () => {
    const { container } = render(
      <CopilotMessageContent
        content={[
          "Encontrei **2 contas** em aberto:",
          "",
          "- Maria — R$ 150,00",
          "- João — R$ 200,00",
          "",
          "| Cliente | Valor |",
          "| --- | --- |",
          "| Maria | R$ 150,00 |",
        ].join("\n")}
      />,
    );
    expect(screen.getByText("2 contas").tagName).toBe("STRONG");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(container.querySelector("table")).not.toBeNull();
    expect(container.textContent).not.toContain("**");
    expect(container.textContent).not.toContain("| --- |");
  });

  it("não mostra nome interno de ação nem jargão", () => {
    const { container } = render(
      <CopilotMessageContent content="Posso listar (ação `consultar_contas_receber`) via backend." />,
    );
    expect(container.textContent).not.toContain("consultar_contas_receber");
    expect(container.textContent).not.toContain("backend");
    expect(container.textContent).not.toContain("`");
  });

  it("link perigoso não vira âncora e imagem externa não carrega", () => {
    const { container } = render(
      <CopilotMessageContent content="[clique](javascript:alert(1)) ![foto](https://example.com/x.png)" />,
    );
    expect(container.querySelector("a")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("clique");
    expect(container.textContent).toContain("foto");
  });

  it("mensagem do usuário continua literal", () => {
    const { container } = render(<CopilotMessageContent fromUser content="quero **isso** assim" />);
    expect(container.textContent).toContain("**isso**");
    expect(container.querySelector("strong")).toBeNull();
  });
});
