# Confiança: os 20 itens (auditoria de 2026-12-29)

Lista enviada por Douglas em foto. Auditoria feita no código e na landing
(`origin/main` no PR #40), sem migration, Edge Function, serviço novo ou
mudança de preço, regra de negócio e permissão.

| # | Item | Antes | Agora |
|---|------|-------|-------|
| 1 | Política de privacidade | Não existia página nem link | `/privacidade` com coleta, uso, terceiros, retenção e direitos; link no rodapé da landing |
| 2 | Termos de uso | Não existia | `/termos` com teste, planos, limites, renovação e cancelamento |
| 3 | Regras de reembolso | Só menção solta de cancelamento | `/reembolso`: teste sem cartão, arrependimento de 7 dias, cobrança indevida, estorno pelo provedor sem promessa de prazo de terceiro |
| 4 | Política de cookies | Não existia | `/cookies`: só armazenamento essencial |
| 5 | Banner de cookies | Não existia | **Não precisa**: não há cookie não essencial nem script de medição carregado (`index.html` não carrega GA/Pixel; `track` só dispara se `gtag`/`fbq` existirem). Se um dia entrar medição de terceiros, a política manda atualizar a página e pedir consentimento antes |
| 6 | Revisar formulários | Cadastro/checkout com máscara, validação na hora e erro por campo; sem `autoComplete`, opcionais sem marca, sem aceite de termos | `autoComplete` nos campos públicos, “(opcional)” em telefone fixo e complemento, aceite com links para Termos e Privacidade no cadastro e para Termos e Reembolso no checkout |
| 7 | Só os dados necessários | Cadastro pede o necessário para conta e cobrança; marketing desmarcado por padrão | Texto explícito no cadastro e na privacidade; nenhum campo novo |
| 8 | Ferramentas de terceiros | Não eram declaradas ao público | Privacidade lista Supabase, Asaas, Focus NFe, ViaCEP, Google Fonts, OpenRouter (só com Copiloto ativado) e Mercado Pago (só se configurado) |
| 9 | Sem pegadinhas | Teste sem cartão, cancelamento na tela Assinatura sem multa, módulo fiscal “contratado separadamente” em landing, cadastro e checkout | Mantido e agora também nos Termos/Reembolso; nenhuma caixa pré-marcada de cobrança (módulo fiscal e marketing começam desmarcados) |
| 10 | Sem coisas inúteis | Menu unificado por assunto e uma ação principal por tela (PRs #38/#39) | Nada removido nesta rodada; item já atendido pelo trabalho anterior |
| 11 | Sem taxas escondidas | Preço, ciclo, desconto e módulo à parte aparecem antes de pagar; checkout mostra valor, vencimento e renovação | Checkout agora diz explicitamente que o total é o valor mostrado, sem taxa escondida do LivreOS |
| 12 | Sem avaliações falsas | Nenhum depoimento, estrela ou número de clientes na landing; mockup marcado “dados ilustrativos” | Mantido; teste trava depoimento/estrela/ilimitado no texto legal |
| 13 | Sem promessas falsas | Landing já auditada (honestidade de textos, PR #19); limites e “não incluído” visíveis | Mantido; textos novos não prometem automação inexistente (descadastro/exclusão) nem prazo de terceiro |
| 14 | Descrição nas imagens | 19 `<img>`, todas com `alt` (decorativas com `alt=""`); 3 descrições genéricas | “Preview”/“Logo” viraram descrições reais (foto da OS ampliada, logotipo da empresa) |
| 15 | Contraste do texto | `--muted-foreground` em 4,44:1 sobre o fundo (abaixo de 4,5:1); textos da landing em `emerald-100/35–45` entre 2,96:1 e 4,13:1 | Token escurecido para 5,0:1 no fundo e 5,3:1 no branco; textos fracos da landing subiram para `/60` (6,47:1) |
| 16 | Navegar pelo teclado | Atalhos Ctrl+K e `?`, foco de campo global; sem foco visível garantido em links/botões e sem pular o menu | Foco visível global em links, botões, abas e itens de menu; “Pular para o conteúdo” no app e nas páginas legais |
| 17 | Dados da empresa | Rodapé mostrava só o contato configurado no painel (padrão vazio no código) | Seção “Dados da empresa” em toda página legal com produto, site e contatos do painel; razão social `69.506.589 Douglas Coutrim Silva`, CNPJ `69.506.589/0001-09`, porte Microempreendedor Individual (MEI), abertura em 07/10/2026 e endereço somente `Cristalina-GO`, fornecidos por Douglas em 2026-12-29, sem rua, número, bairro ou CEP |
| 18 | Link de descadastro | Só o opt-in desmarcado no cadastro; nenhum caminho de saída publicado | `/descadastro` explica o pedido pelo suporte/contatos e o que continua chegando (avisos operacionais). **Pendente de backend**: botão automático e registro do opt-out |
| 19 | Licença de fontes e imagens | Fontes Plus Jakarta Sans e JetBrains Mono via Google Fonts (OFL); ícones lucide-react (ISC) | Documentado aqui. **Pendente de confirmação**: origem/licença das imagens próprias (`src/assets/logo*.png`, `copilot-mascot.gif`, fundos de login e `public/*.png`) — nada no repo registra a procedência |
| 20 | Excluir os dados | Exportação CSV/PDF existia; nenhum caminho publicado de exclusão | `/excluir-dados` com exportar antes, pedido pelo administrador, confirmação de identidade e retenção legal. **Pendente de backend**: exclusão automática total |

## Pendências que dependem de Douglas ou de backend

1. **Contato público no painel**: o padrão no código é vazio; e-mail, WhatsApp
   e Instagram exibidos vêm de `site_config`. Conferir se estão preenchidos em
   produção. O endereço jurídico exibido nas páginas legais é fixo no código,
   exatamente `Cristalina-GO`, como Douglas definiu.
2. **Descadastro automático** (link em e-mail/mensagem + registro de opt-out) e
   **exclusão automática de dados** exigem backend; por enquanto o fluxo é
   pedido atendido e confirmado pela equipe, dito com todas as letras nas
   páginas.
3. **Procedência das imagens próprias** (logo, mascote, fundos) para fechar o
   item 19 com evidência.
4. Revisão jurídica dos textos: eles foram escritos a partir do comportamento
   real do sistema, sem inventar dado, mas não substituem revisão de advogado.

## Arquivos desta rodada

- Novos: `src/lib/legal-content.ts`, `src/lib/legal-content.test.ts`,
  `src/pages/Legal.tsx`, este documento.
- Alterados: `src/App.tsx` (6 rotas públicas), `src/pages/Landing.tsx` (links
  legais no rodapé + contraste), `src/pages/CadastroEmpresa.tsx` e
  `src/pages/CheckoutPublico.tsx` (formulários e aceite), `src/index.css`
  (contraste e foco), `src/components/layout/MainLayout.tsx` (pular para o
  conteúdo), `src/components/os/OSAnexosDialog.tsx` e
  `src/pages/EmpresaConfig.tsx` (alt), `public/sitemap.xml`.
