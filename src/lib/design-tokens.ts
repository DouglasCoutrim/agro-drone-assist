/**
 * Tokens visuais do LivreOS — fonte única de tipografia, espaçamento, raio,
 * sombra e tamanhos de ícone/botão. Classes Tailwind nomeadas para telas e
 * diálogos novos não inventarem escala própria. Identidade: verde esmeralda
 * sobre canvas claro, cartões brancos, fonte display nos títulos.
 */
export const ds = {
  /** Título de página (h1) — só no PageHeader. */
  pageTitle: "font-display text-[22px] font-bold leading-tight tracking-[-0.025em] text-foreground md:text-[28px]",
  /** Módulo acima do título, em maiúsculas. */
  eyebrow: "text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700",
  /** Descrição curta abaixo do título. */
  pageSubtitle: "text-sm leading-relaxed text-muted-foreground",
  /** Título de seção dentro do conteúdo (h2). */
  sectionTitle: "font-display text-base font-semibold tracking-tight text-foreground",
  /** Título de diálogo. */
  dialogTitle: "font-display text-lg font-semibold leading-tight tracking-tight text-foreground",
  /** Texto de apoio em diálogos e cartões. */
  supportText: "text-sm leading-relaxed text-muted-foreground",
  /** Rótulo de campo de formulário. */
  fieldLabel: "text-sm font-medium text-foreground",
  /** Metadado pequeno; nunca abaixo de 12px para manter leitura no balcão. */
  meta: "text-xs text-muted-foreground",

  /** Faixa do cabeçalho de página: área própria, inconfundível com o conteúdo. */
  pageHeaderBand:
    "rounded-[var(--radius-feature)] border border-emerald-950/10 bg-gradient-to-br from-white via-emerald-50/70 to-lime-50/50 px-4 py-4 shadow-[var(--shadow-sm)] sm:px-5 sm:py-5",
  /** Cartão de conteúdo padrão. */
  card: "rounded-[var(--radius-card)] border border-border bg-card shadow-[var(--shadow-xs)]",
  /** Cabeçalho de diálogo padronizado. */
  dialogHeader: "border-b border-border pb-3 pr-8 text-left",
  /** Rodapé de diálogo: secundária antes, primária por último (direita). */
  dialogFooter: "border-t border-border pt-3",

  /** Ícone padrão em botões e listas. */
  icon: "h-4 w-4 shrink-0",
  /** Ícone de destaque em cabeçalhos. */
  iconLg: "h-5 w-5 shrink-0",
  /** Alvo mínimo confortável para o polegar. */
  touchTarget: "min-h-11 min-w-11",
} as const;

export type DesignToken = keyof typeof ds;
