# Sistema interno com a linguagem visual do login

Pedido: “a parte interna do sistema também pode seguir o mesmo estilo visual que você aplicou
no login?”

## Direção

O login (e a landing) usam: canvas claro `#f4f9f6`, verde profundo `#03140f` na marca, cartões
brancos arredondados com sombra suave e verde esmeralda como cor de ação (gradiente
esmeralda→lima nos CTAs). O sistema interno passou a usar exatamente essa paleta, em vez de
recriar tela por tela — quase tudo vem de tokens e dos componentes compartilhados.

## O que mudou

- **`src/index.css` (`:root`)**
  - `--background` `#f4f9f6`, `--foreground` `#06231a`.
  - `--primary` esmeralda (hsl 161 94% 25%), `--secondary`/`--accent`/`--muted` esverdeados,
    `--border`/`--input` com tinta esmeralda, `--ring` acompanhando o primary.
  - `--radius-card: 1rem`.
  - `--sidebar-*` no verde profundo `#03140f` (mesmo do painel da marca no login), com
    `--sidebar-primary` esmeralda claro e texto escuro em cima.
  - `--shadow-*` com tinta esmeralda, no formato dos cartões do login/landing.
  - `--gradient-brand` escuro (`#03140f → #06231a → #0b3b2c`).
  - **Criado `--primary-glow`** (emerald-400). Ele já era usado pelo dashboard e por gráficos
    (`hsl(var(--primary-glow))`), mas não existia — os preenchimentos/swatches ficavam inválidos.

- **Shell do sistema**
  - `MainLayout`: o conteúdo ganhou o mesmo fundo do login — grade esmaecida (`.lp-grid`) e
    brilhos `.lp-glow` esmeralda/lima presos à área de conteúdo (não rolam com a página).
  - `Header` (desktop): faixa translúcida `#f4f9f6/85` com blur, busca em pílula branca com
    sombra suave, `kbd` clara e avatar em gradiente esmeralda.
  - `Sidebar`: verde profundo `#03140f`, brilho esmeralda no topo, logo separado da navegação
    por um fio; hover do “Painel Admin Master” com texto escuro sobre o esmeralda claro.
  - `MobileHeader`: mesmo verde, com fio inferior e sombra.
  - `BottomNav`: barra branca translúcida; botão “Adicionar” e atalhos do menu no gradiente
    esmeralda→lima com texto escuro (igual ao CTA do login).
  - `AdminMaster`: fundo com grade/brilho e cabeçalho translúcido.

- **Componentes compartilhados** (valem para todas as telas)
  - `PremiumCard`, `KpiCard`, `DataTableShell`: cartão branco `rounded-2xl`, borda
    `emerald-950/[0.07]` e sombra `shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)]`;
    hover com `hover:-translate-y-0.5 hover:border-emerald-600/25` e sombra esmeralda.
  - `PremiumTable`: hover das linhas em esmeralda discreto.
  - `PageHeader`: travessão em gradiente esmeralda→lima antes do módulo (eyebrow).
  - `AlertBox`: cartão arredondado como os demais.

## O que não mudou

- Nenhuma regra de negócio, consulta, permissão, rota, texto ou fluxo.
- Tema continua forçado claro (`useTheme`); o bloco `.dark` não foi alterado.
- Componentes `src/components/ui/*` (shadcn) não foram editados; herdam os tokens.

## Pendente

- `npm run lint`, `tsc` / `npm run build` e conferência visual (desktop e celular) — sem runner
  de comandos nesta sessão.
- Telas com desenho próprio (PDV, Oficina ao Vivo, Central de Ajuda) herdam os tokens, mas
  podem merecer um passe dedicado depois.
