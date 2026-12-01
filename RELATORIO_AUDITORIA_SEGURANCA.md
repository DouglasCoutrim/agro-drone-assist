# Relatório de auditoria de segurança — LivreOS

**Data:** 1º de dezembro de 2026  
**Branch:** `main`  
**Escopo:** dependências npm, build, testes, configuração Vite, Edge Functions Supabase, secrets, CORS, autenticação e padrões perigosos no código.

## Resumo executivo

A quantidade de 79 apontamentos informada pela Hostinger foi reconciliada com a árvore real do projeto. O número do scanner inclui duplicações, dependências transitivas e itens de desenvolvimento. O `npm audit` inicial encontrou 29 entradas: 13 moderadas, 14 altas e 2 críticas.

Foram aplicados `npm audit fix` sem `--force` e upgrades diretos validados. O estado final do `npm audit` é:

| Severidade | Inicial | Final |
|---|---:|---:|
| Crítica | 2 | 0 |
| Alta | 14 | 0 |
| Moderada | 13 | 4 |
| Baixa/Info | 0 | 0 |

As quatro moderadas restantes são transitivas da ferramenta de migração `drizzle-kit`, usada apenas no fluxo de migrações e não enviada ao bundle do navegador. Não foi usado `npm audit fix --force`, pois ele poderia introduzir uma troca major não validada na ferramenta de migração.

## Correções aplicadas

### Dependências

- `react-router-dom`: `6.30.1` → `7.18.7`.
- `zod`: `3.25.76` → `4.6.7`.
- `vite`: `5.4.21` → `8.4.0`.
- `vitest`: `3.2.4` → `5.1.2`.
- `@vitejs/plugin-react-swc`: `3.11.0` → `4.3.3`, compatível com Vite 8.
- `typescript-eslint`: `8.38.0` → `8.74.0`.
- Removido `@tailwindcss/typography`, que estava instalado mas não era usado na configuração nem no bundle.
- Mantido o override de `cross-spawn` em `^7.1.0`; a árvore resolve `7.1.2`.
- Executado `npm audit fix` sem `--force` após os upgrades.

### Configuração e build

- `vite.config.ts` deixou de usar `__dirname` e passou a usar `import.meta.dirname`, compatível com o carregador ESM do Vite 8.
- O import de `scripts/generate-pwa-icons` passou a ter extensão `.ts`.
- Alias `@` e geração dos ícones PWA continuam apontando para a raiz correta do projeto.
- As regras de negócio, RLS, permissões, `organization_id` e integrações não foram alteradas por esta frente.

### Testes

O script `npm test` agora executa somente a suíte unitária Vitest aplicável em `src`, sem capturar:

- E2E do Playwright (`e2e/` e `e2e-tests/`), que continuam no `npm run test:e2e`;
- arquivos legados escritos com `bun:test`;
- arquivos de integração/fixtures sem suíte Vitest.

Resultado: **12 arquivos e 97 testes Vitest aprovados**. Os arquivos excluídos não foram convertidos silenciosamente nem declarados como aprovados; permanecem pendência de uma futura suíte Bun/integração.

## Edge Functions, secrets e CORS

- Não foram encontrados secrets reais hard-coded no código auditado.
- `SUPABASE_SERVICE_ROLE_KEY`, tokens da Focus, Asaas e demais credenciais são lidos por `Deno.env` nas Edge Functions. A service role não é importada pelo frontend.
- As funções que usam service role primeiro validam o `Authorization` do usuário ou um segredo específico de webhook, conforme o fluxo. A service role fica restrita ao lado servidor para operações administrativas necessárias.
- O CORS compartilhado usa `Access-Control-Allow-Origin: *` sem cookies; isso não substitui autenticação. A proteção efetiva é o JWT/segredo validado pela função. Funções administrativas e webhooks sensíveis usam origem restrita e validação adicional.
- A chave pública `VITE_SUPABASE_PUBLISHABLE_KEY` presente no Vite é credencial pública de navegador, não service role. Mesmo assim, os valores devem continuar sendo fornecidos preferencialmente pelas variáveis `VITE_*` do ambiente de deploy.
- O deploy das Edge Functions e a configuração dos secrets dependem do projeto Supabase/Hostinger; o sandbox não possui as credenciais de produção para executar uma chamada real.

## Evidências de validação

- `npm audit`: 4 moderadas, 0 altas, 0 críticas.
- `npx tsc --noEmit`: aprovado.
- `npm run build`: aprovado; permanece apenas o aviso de chunks maiores que 500 kB.
- `npm test`: aprovado, 97 testes.
- `npm run test:e2e`: não executado nesta sessão porque requer navegador/ambiente de aplicação e credenciais de teste.

## Risco residual e ações recomendadas

1. **Drizzle Kit:** os quatro alertas restantes vêm de `@esbuild-kit/core-utils`, `@esbuild-kit/esm-loader`, `esbuild` antigo aninhado e `drizzle-kit`. Eles estão em dependências de desenvolvimento usadas para migrações. Manter `drizzle-kit` atualizado e executar o CLI apenas em ambiente de desenvolvimento/CI isolado; não expor `LOVABLE_DB_MIGRATION_URL` em logs ou no frontend.
2. **Hostinger:** reexecutar o scanner após o push e separar alertas de runtime dos de devDependencies. O scanner pode continuar contando as quatro transitivas como múltiplas ocorrências.
3. **Supabase:** confirmar no painel que os secrets de produção existem e, se algum valor foi exposto fora do ambiente seguro, rotacioná-lo. Conferir `verify_jwt` das funções administrativas/webhooks e manter as políticas RLS ativas.
4. **Testes legados:** decidir se os arquivos `bun:test` serão executados com Bun ou migrados para Vitest. Eles não fazem parte do gate atual e não devem ser apresentados como cobertura aprovada.
5. **Chunks:** a redução de chunks grandes é melhoria de performance, não vulnerabilidade bloqueante; pode ser tratada em uma frente separada.

## Arquivos alterados nesta frente

- `package.json`
- `package-lock.json`
- `vite.config.ts`
- `CONTEXTO.md`
- `TODO.md`
- `RELATORIO_AUDITORIA_SEGURANCA.md`

O arquivo não rastreado `0001-cortesia-piloto.patch` foi preservado fora do commit.

## Observação após o push

No push do commit `4c23e6a`, o GitHub informou que a branch padrão ainda possui 49 vulnerabilidades agregadas (2 críticas, 15 altas, 26 moderadas e 6 baixas). Esse número não é reproduzível com o único manifesto/lockfile versionado: `npm audit` atual retorna quatro moderadas somente em `devDependencies`, e `npm audit --omit=dev` retorna zero. A API de alertas do Dependabot disponível nesta sessão devolveu HTTP 403, portanto não foi possível obter os pacotes e ranges específicos para uma correção responsável.

A divergência deve ser conferida na aba **Security → Dependabot alerts** do repositório. Ela pode refletir alertas históricos ainda não reprocessados, a base de advisories do GitHub ou uma análise diferente da árvore npm local. Não se deve aplicar `npm audit fix --force` sem os nomes/ranges dos alertas, porque isso pode quebrar o runtime ou o fluxo de migrações. O próximo passo está registrado no `TODO.md`.

### Reprocessamento posterior do GitHub

Após o segundo push (`94ff080`), o GitHub reprocessou a branch e informou **1 vulnerabilidade moderada** em vez das 49 agregadas inicialmente. Isso confirma que o primeiro número era transitório. O alerta atual aparece em `security/dependabot/1`; seu pacote/range ainda precisa ser aberto no painel Security do repositório, pois a API retornou 403. O inventário local continua: quatro moderadas de desenvolvimento no `npm audit` e zero vulnerabilidades de produção.
