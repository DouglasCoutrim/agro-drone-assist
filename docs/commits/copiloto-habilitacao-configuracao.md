# Copiloto aparece só após habilitação e só habilita com a chave configurada

## Pedido

O LivreOS Copiloto deve aparecer no sistema somente depois de **habilitado** na configuração da
empresa, e só deve poder ser habilitado depois que a **chave da API** estiver configurada.

## Banco (aplicado via SQL)

- Nova RPC `public.copiloto_habilitado()` — `SECURITY DEFINER`, `STABLE`, retorna boolean:
  existe linha em `ai_agent_settings` da empresa do usuário com `enabled = true` e
  `encrypted_api_key` não vazia. `EXECUTE` só para `authenticated` e `service_role` (sem `anon`);
  não expõe chave nem dica da chave.
- `ai_agent_settings.enabled` foi forçado para `false` nas configurações existentes (a coluna vinha
  com `true` preenchido automaticamente pelo salvamento antigo da chave); agora a ativação é sempre
  explícita no painel.

## Backend

- `supabase/functions/_shared/copilot-gate.ts` (novo): regra única em funções puras —
  `copilotHabilitado(row)` (chave salva **e** `enabled = true`) e `podeHabilitarCopilot(row)`
  (só exige a chave salva). Usado por `ai-agent-config`, `livreos-agent`, `ai-agent-confirm` e
  `ai-agent-action`; a RPC `copiloto_habilitado` espelha a mesma regra no banco.
- `supabase/functions/ai-agent-config/index.ts`:
  - `get` passa a devolver `configured` (se há chave gravada) e `enabled` só é `true` quando há
    chave; `key_hint` só aparece quando configurada.
  - `save` valida/criptografa a chave e a grava **sem habilitar**: em empresa nova grava
    `enabled = false`; em empresa com linha existente mantém o `enabled` atual. Devolve
    `configured`, `enabled` e `key_hint`.
  - Nova ação `set_enabled` (`{ enabled: boolean }`): desabilitar sempre pode; habilitar exige
    linha com `encrypted_api_key` preenchida (senão 400 “Configure e salve a chave da API antes de
    habilitar o Copiloto.”).
  - `remove` apaga a configuração (o Copiloto deixa de estar habilitado).
  - Logs da função agora começam com `[ai-agent-config]`.
- `livreos-agent`: o gate de habilitação/chave passou a valer também para continuações
  (`action_name`/`action_args`); sem habilitação responde 403 `{ type: "nao_habilitado" }`.
- `ai-agent-confirm` e `ai-agent-action`: rejeitam (403) quando o Copiloto não está habilitado ou
  sem chave, impedindo confirmar/executar pendências antigas após desabilitar.

## Frontend

- `src/hooks/useCopilotEnabled.ts` (novo): consulta a RPC `copiloto_habilitado` por usuário com
  TanStack Query (stale 60 s) e expõe `COPILOT_ENABLED_QUERY_KEY` para invalidação.
- `src/components/layout/navConfig.ts`: `NavItem.feature?: "copilot"` e
  `sectionsForRoles(roles, blocked, features)` escondem o item “LivreOS Copiloto” salvo quando
  `features.copilot === true`. `permissionItems` continua incluindo `/copiloto` (árvore de
  permissões da Equipe permanece intacta).
- `Sidebar` e `BottomNav` passam `{ copilot: useCopilotEnabled() }`.
- `FloatingCopilotButton`: não renderiza quando o Copiloto não está habilitado.
- `LivreOSCopiloto`: acesso direto pela URL mostra a mensagem “Copiloto não habilitado” com
  orientação para configurar a chave e ativar em Empresa e fiscal.
- `AiAgentConfigCard`: badges “Chave configurada / não configurada” e “Habilitado / Desabilitado”;
  botão “Testar e salvar chave”; Switch “Habilitar LivreOS Copiloto” desabilitado enquanto não há
  chave; textos explicando que o salvamento da chave não exibe o Copiloto; invalida a query do hook
  ao salvar/remover/alternar para o menu e o botão refletirem na hora.
- `src/integrations/supabase/types.ts`: adicionada a função `copiloto_habilitado`.

## Verificação

- `run_type_checks` nos arquivos alterados: sem erros novos.
- Banco: `copiloto_habilitado()` testada com JWT simulado de um admin da empresa `e31fe856` —
  retornou `false` com `enabled = false` e `true` com `enabled = true` (revertido para `false` no
  fim); permissões conferidas (`authenticated`/`service_role` sim, `anon` não).
- `src/lib/permissionTree.test.ts`: novo caso “Copiloto só aparece no menu quando habilitado na
  empresa” (Vitest não foi executado neste ambiente).
- `run_build` executado para validar o bundle.
- `e2e-tests/copiloto-habilitacao.spec.ts` (novo, funções puras no worker do Playwright): sem
  chave não pode habilitar nem fica ativo; com chave a habilitação é permitida mas só vale com
  `enabled` explícito; o item “Copiloto” do menu só aparece com `{ copilot: true }`.
  Rodada em 2026-12-27: **3 passed** (junto com `os-valor` 10, `comissoes` 1 e `nfse-nacional`
  16 — nenhuma falha), porém o runner não concluiu a limpeza dos processos e não concedeu
  verificação formal à rodada.
- Estado do banco conferido depois da validação: `ai_agent_settings.enabled = false` na empresa
  `e31fe856` (o teste manual da rodada anterior tinha deixado `true`); `copiloto_habilitado`
  segue `SECURITY DEFINER` com EXECUTE só para `authenticated`/`service_role`.
- Não executado: fluxo real de salvar chave na OpenRouter e alternar o Switch no navegador.
  Roteiro: em Empresa e fiscal, salvar uma chave válida (Copiloto continua oculto e o Switch
  liberado), ativar o Switch (botão flutuante e menu aparecem em seguida), desativar (somente
  `/copiloto` mostra “Copiloto não habilitado”).
