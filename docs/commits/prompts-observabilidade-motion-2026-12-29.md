# Três prompts: processo, motion, observabilidade e qualidade (2026-12-29)

- Processo: padrão Issue + PR (mencionando a Issue) registrado no `AGENTS.md`
  para qualquer agente; nenhuma Issue criada nesta tarefa.
- Motion: entrada de rota 180ms sem remontar tela, saída 120ms, skeleton com
  shimmer, progresso indeterminado, lazy loading mantido (46 telas),
  `prefers-reduced-motion` respeitado. Sem dependência nova.
- Observabilidade: fachada `src/lib/observability.ts` desligada por padrão,
  ligada ao ErrorBoundary/relatório mínimo existente e aos handlers globais
  no `main.tsx`. Nenhum serviço contratado, nenhuma chave, nenhum dado pessoal.
- Qualidade: decisões sobre Biome, Knip, Stryker, Archcontract e Comilint em
  `docs/qualidade-observabilidade.md`; gate continua typecheck + ESLint +
  Vitest + build, local e sem custo.
- Testes: Playwright já existia; novo spec de movimento reduzido em `e2e/`.
  Codecov só como `codecov.yml` preparado, sem envio.
- Deploy: só front e documentação, sem migration nem Edge Function.
