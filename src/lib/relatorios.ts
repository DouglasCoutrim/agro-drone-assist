export type PeriodoRelatorio = "semana" | "mes" | "trimestre" | "ano";

/** Início (00:00 local) do período selecionado na tela de Relatórios. */
export function inicioPeriodoRelatorio(periodo: PeriodoRelatorio, agora = new Date()): Date {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  if (periodo === "semana") d.setDate(d.getDate() - 7);
  else if (periodo === "mes") d.setDate(1);
  else if (periodo === "trimestre") d.setMonth(d.getMonth() - 3);
  else { d.setMonth(0); d.setDate(1); }
  return d;
}

/** Fim exclusivo: início do dia seguinte, para incluir o dia inteiro de hoje. */
export function fimExclusivoRelatorio(agora = new Date()): Date {
  const d = new Date(agora);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d;
}

/** Borda inicial inclusiva, borda final exclusiva; datas inválidas ficam fora. */
export function dentroDoPeriodo(data: string | Date | null | undefined, inicio: Date, fimExclusivo: Date): boolean {
  if (!data) return false;
  const t = (data instanceof Date ? data : new Date(data)).getTime();
  return Number.isFinite(t) && t >= inicio.getTime() && t < fimExclusivo.getTime();
}

export interface LancamentoRelatorio {
  tipo: string;
  valor: number | string | null;
  categoria?: string | null;
  estornado_em?: string | null;
}

/** Estornados não contam como receita nem despesa no relatório. */
export function resumirFinanceiro(lancamentos: LancamentoRelatorio[]) {
  const validos = lancamentos.filter((f) => !f.estornado_em);
  const receitas = validos.filter((f) => f.tipo === "receita").reduce((a, f) => a + Number(f.valor || 0), 0);
  const despesas = validos.filter((f) => f.tipo !== "receita").reduce((a, f) => a + Number(f.valor || 0), 0);
  const porCategoria: Record<string, { receita: number; despesa: number }> = {};
  for (const f of validos) {
    const cat = f.categoria || "Outros";
    if (!porCategoria[cat]) porCategoria[cat] = { receita: 0, despesa: 0 };
    if (f.tipo === "receita") porCategoria[cat].receita += Number(f.valor || 0);
    else porCategoria[cat].despesa += Number(f.valor || 0);
  }
  return { receitas, despesas, porCategoria };
}

function celulaCsv(valor: unknown): string {
  let texto = String(valor ?? "");
  // Evita que planilha interprete texto do usuário como fórmula.
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return `"${texto.replace(/"/g, '""')}"`;
}

export interface DadosCsvRelatorio {
  periodo: string;
  geradoEm: string;
  stats: { osAbertas: number; osConcluidas: number; faturamento: number; despesas: number; totalClientes: number; totalItensEstoque: number };
  osByStatus: { name: string; value: number }[];
  osByEquip: { name: string; value: number }[];
  finData: { name: string; receita: number; despesa: number }[];
  lowStock: { descricao: string; quantidade: number; estoque_minimo: number }[];
  topClientes: { nome: string; total: number }[];
}

/** CSV (separador ;) com as mesmas seções do relatório impresso em PDF. */
export function gerarCsvRelatorio(d: DadosCsvRelatorio): string {
  const linhas: string[][] = [
    ["Relatórios - LivreOS"],
    ["Gerado em", d.geradoEm],
    ["Período", d.periodo],
    [],
    ["Indicador", "Valor"],
    ["OS abertas", String(d.stats.osAbertas)],
    ["OS concluídas", String(d.stats.osConcluidas)],
    ["Faturamento", d.stats.faturamento.toFixed(2).replace(".", ",")],
    ["Despesas", d.stats.despesas.toFixed(2).replace(".", ",")],
    ["Clientes", String(d.stats.totalClientes)],
    ["Itens em estoque", String(d.stats.totalItensEstoque)],
    [],
    ["OS por status", "Quantidade"],
    ...d.osByStatus.map((s) => [s.name, String(s.value)]),
    [],
    ["OS por equipamento", "Quantidade"],
    ...d.osByEquip.map((s) => [s.name, String(s.value)]),
    [],
    ["Financeiro por categoria", "Receita", "Despesa"],
    ...d.finData.map((f) => [f.name, f.receita.toFixed(2).replace(".", ","), f.despesa.toFixed(2).replace(".", ",")]),
    [],
    ["Estoque baixo", "Quantidade atual", "Mínimo"],
    ...d.lowStock.map((i) => [i.descricao, String(i.quantidade), String(i.estoque_minimo)]),
    [],
    ["Top clientes por OS", "Total de OS"],
    ...d.topClientes.map((c) => [c.nome, String(c.total)]),
  ];
  return linhas.map((l) => l.map(celulaCsv).join(";")).join("\r\n");
}

/** Parâmetro exato da RPC public.reverter_alteracao(_audit_id uuid). */
export function parametrosDesfazerAuditoria(auditId: string): { _audit_id: string } {
  return { _audit_id: auditId };
}

export interface ConfigOperacionalEmpresa {
  taxa_bancada: string;
  prazo_diagnostico: string;
  garantia: string;
}

/**
 * Valida e normaliza taxa de bancada, prazo de diagnóstico e garantia.
 * Retorna os valores prontos para persistir ou a mensagem de erro.
 */
export function validarConfigOperacional(
  entrada: ConfigOperacionalEmpresa,
): { ok: true; valores: ConfigOperacionalEmpresa } | { ok: false; erro: string } {
  const taxa = entrada.taxa_bancada.trim();
  const prazo = entrada.prazo_diagnostico.trim();
  const garantia = entrada.garantia.trim();
  if (taxa) {
    const numero = Number(taxa.replace(/^R\$\s*/i, "").replace(/\./g, "").replace(",", "."));
    if (!Number.isFinite(numero) || numero < 0) {
      return { ok: false, erro: "Taxa de bancada inválida: informe um valor maior ou igual a zero, ex.: R$ 50,00." };
    }
  }
  if (prazo.length > 120) return { ok: false, erro: "Prazo de diagnóstico muito longo (máximo de 120 caracteres)." };
  if (garantia.length > 240) return { ok: false, erro: "Garantia muito longa (máximo de 240 caracteres)." };
  return { ok: true, valores: { taxa_bancada: taxa, prazo_diagnostico: prazo, garantia } };
}
