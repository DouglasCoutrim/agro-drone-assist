import { test, expect } from "@playwright/test";
import { closeCopilotChat, isCopilotChatOpen, openCopilotChat } from "../src/lib/copilot-chat";

/**
 * O mascote flutuante e o item "LivreOS Copiloto" do menu abrem a mesma
 * janelinha de chat (estado global `src/lib/copilot-chat.ts`), sem navegar para
 * outra página. Aqui só o estado compartilhado é verificado — roda no worker.
 */
test.describe("janela de chat do Copiloto", () => {
  test("começa fechada e abre/fecha sem alternar por clique repetido", () => {
    expect(isCopilotChatOpen()).toBe(false);

    openCopilotChat();
    expect(isCopilotChatOpen()).toBe(true);

    openCopilotChat();
    expect(isCopilotChatOpen()).toBe(true);

    closeCopilotChat();
    expect(isCopilotChatOpen()).toBe(false);
  });
});
