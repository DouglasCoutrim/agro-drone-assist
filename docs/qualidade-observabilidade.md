# Observabilidade e qualidade — decisões (2026-12-29)

Origem: três prompts enviados por Douglas em fotos em 2026-12-29, adaptados às
restrições dele: não pagar GitHub nem serviço novo, nada de conta nova, chave
embutida ou CI pago. Este documento registra o que foi aplicado, o que ficou
só preparado e por quê.

## Observabilidade (Sentry, Datadog, New Relic, OpenTelemetry)

**Preparado, desligado por padrão. Nenhum serviço instalado ou contratado.**

- Fachada única em `src/lib/observability.ts`: `captureEvent` (evento com nome,
  rota sanitizada e propriedades só primitivas, limpas de dado pessoal),
  `captureError` e `installGlobalErrorHandlers` (erro global e promise
  rejeitada, ignorando o ResizeObserver inofensivo).
- Erros passam pelo relatório mínimo já existente em
  `src/lib/error-monitoring.ts`, que o `ErrorBoundary` chama desde o plano 1
  de desbagunçar as telas. Sem sink/repórter registrado, nada sai do navegador.
- Para ligar um serviço no futuro: instalar o SDK dele, registrar
  `setObservabilitySink` / `setErrorReporter` no `src/main.tsx` e colocar a
  chave/DSN em variável de ambiente do deploy. Sentry é o caminho mais simples
  para erro de front; Datadog/New Relic só fazem sentido com orçamento e
  necessidade de APM; OpenTelemetry é o padrão aberto se um dia houver backend
  próprio de telemetria. Decisão e custo são de Douglas.

## Qualidade e lint (Archcontract, Biome, Comilint, Knip, Stryker)

Gate oficial continua: **typecheck + ESLint + Vitest + build**, local e sem
custo. Avaliação ferramenta a ferramenta:

| Ferramenta | Decisão | Motivo |
|---|---|---|
| Biome | Não adotar agora | Duplica o ESLint atual (que já roda com 0 erros); migrar lint/formatador é troca grande sem ganho imediato e mexeria em arquivo do projeto inteiro. Reavaliar se o ESLint virar gargalo. |
| Knip | Preparado como próximo passo, não instalado | Acha arquivo/export/dependência morta, útil num sistema que cresceu rápido. Exige instalar dependência e triar falsos positivos (rotas lazy, arquivos do Dyad/Lovable) antes de virar gate; fazer em tarefa própria, rodando local, sem custo. |
| Stryker | Não adotar agora | Teste de mutação é pesado e lento para a suíte atual; valor real só depois de cobertura estável nas regras críticas (preço, permissão, fiscal). |
| Archcontract | Não adotar agora | Contrato de arquitetura faz sentido com fronteiras mais rígidas; hoje as fronteiras (menu, permissões, catálogo do Copiloto) já têm teste próprio. Reavaliar se o time crescer. |
| Comilint | Não adotar agora | Sem necessidade comprovada além do lint atual; evitar ferramenta nova sem problema concreto que ela resolva. |

Regra geral registrada no `AGENTS.md`: só entra no gate o que não duplicar o
lint atual nem exigir conta/serviço pago.

## Testes (unitários, integração, end-to-end, Codecov)

- **Unitários e integração**: Vitest, já existentes e no gate (`npm test`).
- **End-to-end**: Playwright **já estava configurado** (`playwright.config.ts`,
  `@playwright/test` nas dependências, specs em `e2e/`). Foi acrescentado
  `e2e/motion-acessibilidade.spec.ts` (movimento reduzido). Rodar exige o
  navegador do Playwright instalado localmente (`npx playwright install
  chromium`, download único) e o servidor dev; por isso fica fora do gate
  rápido e roda sob demanda com `npm run test:e2e`. Nenhum navegador foi
  baixado nesta tarefa.
- **Codecov**: só configuração preparada em `codecov.yml`, sem envio de dado.
  Ligar exige gerar cobertura (instalar `@vitest/coverage-v8`) e aprovar o
  envio; decisão de Douglas.

## Motion (prompt 2)

Aplicado sem dependência nova, seguindo os princípios de movimento como
referência conceitual (sem copiar código):

- Skeleton já existia (`PageSkeleton` + `Skeleton`); o `Skeleton` ganhou
  shimmer (`.motion-skeleton`).
- Lazy loading já existia nas telas pesadas (`React.lazy` + `Suspense` em
  `src/App.tsx`, 46 telas); mantido e registrado como padrão no `AGENTS.md`.
- Entrada suave de rota em 180ms sem remontar a tela (`RouteTransition`),
  classe de saída de 120ms (`.motion-exit`) e progresso indeterminado no
  `Progress` sem `value` (`.motion-progress-indeterminate`).
- `prefers-reduced-motion: reduce` continua zerando duração e repetição de
  qualquer animação, inclusive as novas.
