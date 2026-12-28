# Copiloto com mascote e janela de chat flutuante

## Pedido

Usar o mascote (robô verde acenando) como ícone do Copiloto e, ao clicar nele, abrir uma
janelinha de chat no estilo dos chats de sites — sem abrir uma página como antes.

## Asset

- `src/assets/copilot-mascot.gif` (novo): o GIF enviado pelo usuário, importado pelo Vite e
  usado no botão flutuante, no cabeçalho e nas mensagens do chat, na tela “Copiloto não
  habilitado” e no cartão de configuração (`AiAgentConfigCard`).

## Frontend

- `src/lib/copilot-chat.ts` (novo): estado global da janela (`openCopilotChat`,
  `closeCopilotChat`, `isCopilotChatOpen`, `useCopilotChatOpen` via `useSyncExternalStore`).
  Fica fora do React para o mascote (em `MainLayout`) e o item de menu abrirem a mesma janela
  sem navegar.
- `src/components/ai/CopilotChat.tsx` (novo): lógica e UI do chat extraídas de
  `LivreOSCopiloto` (mensagens, sugestões, campos faltantes, prévia, confirmação, resultado,
  erro, entrada com Enter/Shift+Enter e rolagem automática). Sugestões viraram chips dentro
  do chat (não há mais painel lateral) e clicar numa sugestão já envia.
- `src/components/ai/CopilotChatPopup.tsx` (novo): janela `role="dialog"` fixa no canto
  inferior direito (largura total no celular, 380px no desktop, altura até `70/78dvh`),
  cabeçalho verde-escuro com o mascote e botão de fechar; `Esc` fecha a janela (mas não
  quando um dialog modal de confirmação está aberto).
- `src/components/ai/FloatingCopilotButton.tsx`: o botão agora é o mascote (64px, círculo
  branco com aro esmeralda) e abre/fecha a janela; continua oculto quando o Copiloto não
  está habilitado.
- `src/components/layout/NavModules.tsx`: o item “LivreOS Copiloto” do menu (lateral e
  “Mais” do celular) virou botão que abre a janela e fecha o menu — não navega mais.
- `src/pages/LivreOSCopiloto.tsx`: `/copiloto` deixou de ser página de chat. Com o Copiloto
  habilitado, abre a janela e redireciona para `/dashboard` (mostra spinner enquanto a RPC
  `copiloto_habilitado` responde); sem habilitação, mantém o cartão “Copiloto não
  habilitado”. A rota e a permissão continuam existindo.
- `src/hooks/useCopilotEnabled.ts`: novo `useCopilotEnabledState()` (`{ enabled, loading }`)
  usando a mesma query; `useCopilotEnabled()` segue devolvendo só o booleano.
- `src/components/ai/AiAgentConfigCard.tsx`: título do cartão com o mascote no lugar do ícone
  `Bot`.
- `src/components/record-list/RecordList.test.tsx`: corrigidos os 42 erros de sintaxe do
  último teste (JSX dentro de `render({ ... })` → usa `renderRecordList({ onSearchChange,
  debounceMs: 300 })`; o helper passou a aceitar `debounceMs`).

## Verificação

- `run_type_checks` nos arquivos alterados: sem erros. Restam 40 diagnósticos pré-existentes
  fora do escopo (31 do projeto + 9 no próprio `RecordList.test.tsx` por
  `@testing-library/react`/matchers `jest-dom` não instalados e a inferência de `items`).
- `e2e-tests/copiloto-chat-janela.spec.ts` (novo): estado da janela começa fechado,
  `openCopilotChat` idempotente e `closeCopilotChat` fecha. Rodada e `run_build` registrados
  no fim deste relatório.
- Não executado manualmente: clique no mascote com empresa habilitada, conversa real e
  confirmação de ação dentro da janela.
