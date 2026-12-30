/**
 * Arquivo de relatório do Copiloto (Lote 2 do Copiloto operador).
 *
 * CSV e PDF são gerados no servidor a partir das linhas já autorizadas pela
 * RPC `gerar_relatorio` (chamada com o JWT do usuário) e entregues em bucket
 * privado, com URL assinada curta. Nada aqui decide permissão: quem chama já
 * validou papel, tela bloqueada, plano, empresa e fonte.
 *
 * O construtor do jsPDF é injetado para o módulo continuar testável fora do
 * Deno (a Edge Function importa de esm.sh; o teste usa o pacote do projeto).
 */

export const COPILOT_FILES_BUCKET = "copiloto-arquivos";
/** URL assinada vale 15 minutos: quem tiver o link baixa até expirar. */
export const COPILOT_FILE_URL_TTL_SECONDS = 15 * 60;
/** Objeto é removido na próxima geração do mesmo usuário após 24 horas. */
export const COPILOT_FILE_RETENTION_MS = 24 * 60 * 60 * 1000;
export const COPILOT_REPORT_LIMITS = { texto: 500, csv: 5000, pdf: 1000 } as const;
export const COPILOT_FILE_MAX_BYTES = 5 * 1024 * 1024;

export type ReportFormat = "texto" | "pdf" | "csv";

export interface ReportColumn {
  nome: string;
  rotulo: string;
  tipo: string;
}

export interface ReportData {
  fonte?: string;
  rotulo?: string;
  colunas?: ReportColumn[];
  linhas?: Record<string, unknown>[];
  total_linhas?: number;
  limitado?: boolean;
}

export interface CopilotFileMeta {
  nome: string;
  formato: "pdf" | "csv";
  tamanho_bytes: number;
  url: string;
  expira_em: string;
  linhas: number;
  total_linhas: number;
  limitado: boolean;
}

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const numberBr = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const decimalBr = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function dateBr(value: unknown): string {
  const iso = String(value ?? "").slice(0, 10);
  const [ano, mes, dia] = iso.split("-");
  return ano && mes && dia ? `${dia}/${mes}/${ano}` : String(value ?? "");
}

/** Valor legível em português, igual ao espírito da tela de Relatórios. */
export function formatReportValue(value: unknown, tipo: string, forCsv = false): string {
  if (value === null || value === undefined || value === "") return forCsv ? "" : "-";
  if (tipo === "booleano") return value ? "Sim" : "Não";
  if (tipo === "data") return dateBr(value);
  if (tipo === "moeda") {
    const n = Number(value);
    if (!Number.isFinite(n)) return String(value);
    // No CSV o valor vai como número pt-BR (1.234,56) para o Excel somar;
    // no PDF vai com R$, como na tela.
    return forCsv ? decimalBr.format(n) : money.format(n);
  }
  if (tipo === "numero") {
    const n = Number(value);
    return Number.isFinite(n) ? numberBr.format(n) : String(value);
  }
  return String(value);
}

/** Impede que valor iniciado por =, +, - ou @ vire fórmula na planilha. */
export function protectSpreadsheetCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function csvCell(value: string): string {
  const safe = protectSpreadsheetCell(value);
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV para Excel em português: BOM UTF-8, separador `;`, CRLF, escape de
 * aspas e proteção contra fórmula. Cabeçalho usa o rótulo da coluna.
 */
export function buildReportCsv(data: ReportData): string {
  const colunas = data.colunas ?? [];
  const linhas = data.linhas ?? [];
  const header = colunas.map((c) => csvCell(c.rotulo || c.nome)).join(";");
  const body = linhas.map((linha) =>
    colunas.map((c) => csvCell(formatReportValue(linha[c.nome], c.tipo, true))).join(";"),
  );
  return `\uFEFF${[header, ...body].join("\r\n")}\r\n`;
}

/** Totais das colunas de moeda, quando existirem valores numéricos. */
export function reportTotals(data: ReportData): { rotulo: string; valor: number }[] {
  const linhas = data.linhas ?? [];
  return (data.colunas ?? [])
    .filter((c) => c.tipo === "moeda")
    .map((c) => ({
      rotulo: `Total ${c.rotulo || c.nome}`,
      valor: linhas.reduce((sum, linha) => {
        const n = Number(linha[c.nome]);
        return Number.isFinite(n) ? sum + n : sum;
      }, 0),
    }));
}

export function reportFileName(fonte: string, formato: "pdf" | "csv", now = new Date()): string {
  const safeFonte = fonte.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "relatorio";
  const dia = now.toISOString().slice(0, 10);
  return `relatorio-${safeFonte}-${dia}.${formato}`;
}

export function assertReportFileSize(bytes: Uint8Array): void {
  if (bytes.byteLength > COPILOT_FILE_MAX_BYTES) {
    throw new Error(
      "Esse relatório ficou grande demais para baixar pelo chat. Reduza o período ou peça em CSV com menos colunas.",
    );
  }
}

export interface ReportPdfOptions {
  empresaNome: string;
  empresaDetalhes?: string[];
  periodoLabel: string;
  emitidoEm: string;
}

/**
 * PDF tabular em paisagem, no padrão visual do sistema: cabeçalho da empresa,
 * título, período, tabela paginada com cabeçalho repetido, totais de moeda e
 * rodapé com página. Sem logo buscada por URL (evita buscar endereço arbitrário
 * gravado na configuração a partir do servidor).
 */
export function buildReportPdfBytes(
  JsPdfCtor: any,
  data: ReportData,
  opts: ReportPdfOptions,
): Uint8Array {
  const colunas = data.colunas ?? [];
  const linhas = data.linhas ?? [];
  const rotulo = data.rotulo || "Relatório";
  const doc = new JsPdfCtor({ unit: "mm", format: "a4", orientation: "landscape" });
  const W = 297;
  const H = 210;
  const M = 15;
  const BOTTOM = H - 16;
  const usable = W - 2 * M;
  const GREEN: [number, number, number] = [11, 122, 85];

  const rows = linhas.map((linha) =>
    colunas.map((c) => formatReportValue(linha[c.nome], c.tipo)),
  );
  const aligns = colunas.map((c) => (c.tipo === "moeda" || c.tipo === "numero" ? "right" : "left"));

  // Largura por conteúdo amostrado, cabendo na página; corpo menor se precisar.
  let fontSize = 8.5;
  const measure = (text: string, size: number, bold = false) => {
    doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(size);
    return doc.getTextWidth(text || "");
  };
  const minWidths = (size: number) =>
    colunas.map((c, i) => {
      const header = measure(c.rotulo || c.nome, size, true);
      const sample = rows.slice(0, 200);
      const content = sample.reduce((max, row) => {
        const value = row[i] ?? "";
        if (aligns[i] === "right") return Math.max(max, measure(value, size));
        const words = value.split(/\s+/).filter(Boolean);
        return Math.max(max, ...(words.length ? words.map((w) => measure(w, size)) : [0]));
      }, 0);
      return Math.max(header, content) + 4;
    });
  let widths = minWidths(fontSize);
  for (const size of [8.5, 8, 7.5, 7, 6.5, 6]) {
    fontSize = size;
    widths = minWidths(size);
    if (widths.reduce((a, b) => a + b, 0) <= usable) break;
  }
  const sumWidths = widths.reduce((a, b) => a + b, 0) || usable;
  widths = widths.map((w) => (w / sumWidths) * usable);
  const xs: number[] = [];
  let acc = M;
  widths.forEach((w) => {
    xs.push(acc);
    acc += w;
  });
  const split = (text: string, width: number) => {
    doc.setFontSize(fontSize);
    return doc.splitTextToSize(text || "", Math.max(6, width - 4)) as string[];
  };

  let y = M;
  const headerBlock = () => {
    doc.setTextColor(30).setFont("helvetica", "bold").setFontSize(14)
      .text(opts.empresaNome || "Empresa", M, y + 5);
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(100);
    (opts.empresaDetalhes ?? []).filter(Boolean).slice(0, 2).forEach((line, i) => {
      doc.text(line, M, y + 10 + i * 4);
    });
    doc.setTextColor(30).setFont("helvetica", "bold").setFontSize(12)
      .text(rotulo.toUpperCase(), W - M, y + 5, { align: "right" });
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
    doc.text(`Emissão: ${opts.emitidoEm}`, W - M, y + 10, { align: "right" });
    doc.text(opts.periodoLabel, W - M, y + 14, { align: "right" });
    doc.text(
      `Registros: ${linhas.length}${data.limitado && data.total_linhas ? ` de ${data.total_linhas}` : ""}`,
      W - M,
      y + 18,
      { align: "right" },
    );
    y += 22;
    doc.setDrawColor(...GREEN).setLineWidth(0.7).line(M, y, W - M, y);
    y += 6;
  };
  const tableHeader = () => {
    const titles = colunas.map((c, i) => split(c.rotulo || c.nome, widths[i]));
    const height = Math.max(1, ...titles.map((t) => t.length));
    const advance = height <= 1 ? 5.5 : height * 3.5 + 1.5;
    doc.setFillColor(243, 244, 246).rect(M, y - 4, usable, height <= 1 ? 6 : advance, "F");
    doc.setTextColor(60).setFont("helvetica", "bold").setFontSize(fontSize);
    titles.forEach((lines, i) => {
      const x = aligns[i] === "right" ? xs[i] + widths[i] - 2 : xs[i] + 2;
      doc.text(lines, x, y, { align: aligns[i] });
    });
    y += advance;
  };

  headerBlock();
  tableHeader();
  if (!rows.length) {
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(130)
      .text("Nenhum registro encontrado com os critérios informados.", M + 2, y);
    y += 6;
  }
  const rowLine = Math.max(3.2, 4.2 * (fontSize / 8.5));
  for (const row of rows) {
    const cells = row.map((value, i) => split(value, widths[i]));
    const height = Math.max(6, Math.max(...cells.map((c) => c.length)) * rowLine + 1.8);
    if (y + height > BOTTOM) {
      doc.addPage();
      y = M;
      tableHeader();
    }
    doc.setFont("helvetica", "normal").setFontSize(fontSize).setTextColor(30);
    cells.forEach((lines, i) => {
      const x = aligns[i] === "right" ? xs[i] + widths[i] - 2 : xs[i] + 2;
      doc.text(lines, x, y, { align: aligns[i] });
    });
    doc.setDrawColor(235).setLineWidth(0.2).line(M, y + height - 4, W - M, y + height - 4);
    y += height;
  }

  const totals = reportTotals(data);
  if (totals.length) {
    if (y + totals.length * 6 + 8 > BOTTOM) {
      doc.addPage();
      y = M;
    }
    y += 4;
    doc.setDrawColor(200).setLineWidth(0.3).line(W - M - 85, y, W - M, y);
    y += 6;
    for (const total of totals) {
      doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(30);
      doc.text(`${total.rotulo}:`, W - M - 34, y, { align: "right" });
      doc.text(money.format(total.valor), W - M - 2, y, { align: "right" });
      y += 5.5;
    }
  }
  if (data.limitado && data.total_linhas && data.total_linhas > linhas.length) {
    if (y + 10 > BOTTOM) {
      doc.addPage();
      y = M;
    }
    y += 4;
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(90);
    doc.text(
      `Atenção: este arquivo traz as primeiras ${linhas.length} de ${data.total_linhas} linhas encontradas. Reduza o período ou o filtro para ver o restante.`,
      M,
      y,
    );
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setDrawColor(225).setLineWidth(0.2).line(M, H - 12, W - M, H - 12);
    doc.setFont("helvetica", "normal").setFontSize(7.5).setTextColor(140);
    doc.text(`${opts.empresaNome || ""} · Relatório de ${rotulo}`, M, H - 8);
    doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: "right" });
  }
  return new Uint8Array(doc.output("arraybuffer"));
}

/** Remove arquivos vencidos do mesmo usuário/empresa. Falha aqui não barra a geração. */
export async function cleanupExpiredReportFiles(
  admin: any,
  orgId: string,
  userId: string,
  now = new Date(),
): Promise<number> {
  try {
    const prefix = `${orgId}/${userId}`;
    const { data, error } = await admin.storage.from(COPILOT_FILES_BUCKET).list(prefix, { limit: 100 });
    if (error || !Array.isArray(data)) return 0;
    const expired = data
      .filter((item: any) => {
        const created = item?.created_at ? new Date(item.created_at).getTime() : NaN;
        return Number.isFinite(created) && now.getTime() - created > COPILOT_FILE_RETENTION_MS;
      })
      .map((item: any) => `${prefix}/${item.name}`);
    if (!expired.length) return 0;
    const { error: removeError } = await admin.storage.from(COPILOT_FILES_BUCKET).remove(expired);
    return removeError ? 0 : expired.length;
  } catch {
    return 0;
  }
}

/**
 * Sobe o arquivo no bucket privado e devolve URL assinada curta.
 * Caminho imprevisível por empresa/usuário/UUID; sem policy pública.
 */
export async function uploadReportFile(
  admin: any,
  input: {
    orgId: string;
    userId: string;
    filename: string;
    formato: "pdf" | "csv";
    bytes: Uint8Array;
    linhas: number;
    totalLinhas: number;
    limitado: boolean;
    now?: Date;
    uuid?: string;
  },
): Promise<CopilotFileMeta> {
  assertReportFileSize(input.bytes);
  const now = input.now ?? new Date();
  await cleanupExpiredReportFiles(admin, input.orgId, input.userId, now);
  const uuid = input.uuid ?? crypto.randomUUID();
  const path = `${input.orgId}/${input.userId}/${uuid}.${input.formato}`;
  const contentType = input.formato === "pdf" ? "application/pdf" : "text/csv;charset=utf-8";
  const { error: uploadError } = await admin.storage
    .from(COPILOT_FILES_BUCKET)
    .upload(path, input.bytes, { contentType, upsert: false });
  if (uploadError) {
    throw new Error("Não consegui preparar o arquivo para baixar agora. Tente novamente em instantes.");
  }
  const { data, error: signError } = await admin.storage
    .from(COPILOT_FILES_BUCKET)
    .createSignedUrl(path, COPILOT_FILE_URL_TTL_SECONDS, { download: input.filename });
  if (signError || !data?.signedUrl) {
    await admin.storage.from(COPILOT_FILES_BUCKET).remove([path]).catch(() => undefined);
    throw new Error("Não consegui preparar o arquivo para baixar agora. Tente novamente em instantes.");
  }
  return {
    nome: input.filename,
    formato: input.formato,
    tamanho_bytes: input.bytes.byteLength,
    url: data.signedUrl,
    expira_em: new Date(now.getTime() + COPILOT_FILE_URL_TTL_SECONDS * 1000).toISOString(),
    linhas: input.linhas,
    total_linhas: input.totalLinhas,
    limitado: input.limitado,
  };
}
