import { describe, expect, it } from "vitest";
import { jsPDF } from "jspdf";
import {
  COPILOT_FILE_URL_TTL_SECONDS,
  assertReportFileSize,
  buildReportCsv,
  buildReportPdfBytes,
  cleanupExpiredReportFiles,
  reportFileName,
  reportTotals,
  uploadReportFile,
  type ReportData,
} from "../../supabase/functions/_shared/copilot-report-file.ts";
import { getAction, validateArgs } from "../../supabase/functions/_shared/actions.ts";
import { formatQueryAnswer } from "../../supabase/functions/_shared/copilot-core.ts";
import { decideCopilotAccess } from "../../supabase/functions/_shared/copilot-access.ts";

const DADOS: ReportData = {
  fonte: "vendas",
  rotulo: "Vendas",
  colunas: [
    { nome: "numero", rotulo: "Número", tipo: "texto" },
    { nome: "cliente", rotulo: "Cliente", tipo: "texto" },
    { nome: "data_venda", rotulo: "Data", tipo: "data" },
    { nome: "valor_total", rotulo: "Total", tipo: "moeda" },
    { nome: "pago", rotulo: "Pago", tipo: "booleano" },
  ],
  linhas: [
    { numero: "V-1", cliente: "Maria; Silva", data_venda: "2026-12-01", valor_total: 1234.56, pago: true },
    { numero: "=2+2", cliente: 'João "Zé"', data_venda: "2026-12-02", valor_total: 200, pago: false },
  ],
  total_linhas: 2,
  limitado: false,
};

function mockStorage(existing: { name: string; created_at: string }[] = []) {
  const calls: { op: string; args: any[] }[] = [];
  const bucket = {
    list: async (prefix: string) => {
      calls.push({ op: "list", args: [prefix] });
      return { data: existing, error: null };
    },
    remove: async (paths: string[]) => {
      calls.push({ op: "remove", args: [paths] });
      return { data: paths, error: null };
    },
    upload: async (path: string, bytes: Uint8Array, opts: any) => {
      calls.push({ op: "upload", args: [path, bytes.byteLength, opts] });
      return { data: { path }, error: null };
    },
    createSignedUrl: async (path: string, ttl: number, opts: any) => {
      calls.push({ op: "sign", args: [path, ttl, opts] });
      return { data: { signedUrl: `https://example.supabase.co/sign/${path}?token=x` }, error: null };
    },
  };
  return { storage: { from: () => bucket }, calls };
}

function mockCtx(storage: any, rpcData: any = DADOS) {
  const rpcCalls: any[] = [];
  const admin = {
    storage,
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              table === "relatorio_fontes"
                ? { colunas: DADOS.colunas, filtros: ["cliente", "valor_total"] }
                : table === "empresa_config"
                  ? { nome_empresa: "Oficina Teste", cnpj: "00.000.000/0001-00", telefone: "(61) 99999-0000", endereco: "Rua A, 1" }
                  : { name: "Oficina Teste" },
            error: null,
          }),
        }),
      }),
    }),
  };
  const caller = {
    rpc: async (_name: string, args: any) => {
      rpcCalls.push(args);
      return { data: rpcData, error: null };
    },
  };
  return { ctx: { admin, caller, orgId: "org-1", userId: "user-1", reportPdfCtor: jsPDF } as any, rpcCalls };
}

describe("CSV do relatório", () => {
  it("Excel em português: BOM, ponto e vírgula, decimal com vírgula e escape", () => {
    const csv = buildReportCsv(DADOS);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("Número;Cliente;Data;Total;Pago");
    expect(csv).toContain('"Maria; Silva"');
    expect(csv).toContain("01/12/2026");
    expect(csv).toContain("1.234,56");
    expect(csv).toContain("Sim");
    expect(csv).toContain("\r\n");
  });

  it("protege contra fórmula e aspas", () => {
    const csv = buildReportCsv(DADOS);
    expect(csv).toContain("'=2+2");
    expect(csv).toContain('"João ""Zé"""');
  });
});

describe("PDF do relatório", () => {
  it("gera PDF válido com título, linhas e total de moeda", () => {
    const bytes = buildReportPdfBytes(jsPDF, DADOS, {
      empresaNome: "Oficina Teste",
      empresaDetalhes: ["CNPJ: 00.000.000/0001-00"],
      periodoLabel: "Período: 2026-12-01 a 2026-12-31",
      emitidoEm: "30/12/2026, 12:00",
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(reportTotals(DADOS)).toEqual([{ rotulo: "Total Total", valor: 1434.56 }]);
  });

  it("relatório grande pagina sem estourar", () => {
    const grande: ReportData = {
      ...DADOS,
      linhas: Array.from({ length: 300 }, (_, i) => ({
        numero: `V-${i + 1}`,
        cliente: `Cliente ${i + 1}`,
        data_venda: "2026-12-01",
        valor_total: 10,
        pago: true,
      })),
      total_linhas: 300,
    };
    const bytes = buildReportPdfBytes(jsPDF, grande, {
      empresaNome: "Oficina Teste",
      periodoLabel: "Período: todos os registros",
      emitidoEm: "30/12/2026, 12:00",
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(5000);
  });

  it("arquivo acima do teto vira erro em português", () => {
    expect(() => assertReportFileSize(new Uint8Array(5 * 1024 * 1024 + 1))).toThrow("grande demais");
  });
});

describe("entrega privada do arquivo", () => {
  it("sobe em caminho por empresa/usuário e assina por 15 minutos", async () => {
    const { storage, calls } = mockStorage();
    const now = new Date("2026-12-30T15:00:00-03:00");
    const meta = await uploadReportFile(
      { storage },
      {
        orgId: "org-1",
        userId: "user-1",
        filename: reportFileName("vendas", "csv", now),
        formato: "csv",
        bytes: new TextEncoder().encode("a;b\r\n1;2\r\n"),
        linhas: 1,
        totalLinhas: 1,
        limitado: false,
        now,
        uuid: "uuid-1",
      },
    );
    const upload = calls.find((c) => c.op === "upload")!;
    expect(upload.args[0]).toBe("org-1/user-1/uuid-1.csv");
    expect(upload.args[2].contentType).toContain("text/csv");
    const sign = calls.find((c) => c.op === "sign")!;
    expect(sign.args[1]).toBe(COPILOT_FILE_URL_TTL_SECONDS);
    expect(sign.args[2].download).toBe("relatorio-vendas-2026-12-30.csv");
    expect(meta.expira_em).toBe(new Date(now.getTime() + 15 * 60 * 1000).toISOString());
    expect(meta.url).toContain("org-1/user-1/uuid-1.csv");
  });

  it("limpeza remove só arquivo vencido do mesmo usuário", async () => {
    const now = new Date("2026-12-30T15:00:00-03:00");
    const { storage, calls } = mockStorage([
      { name: "velho.pdf", created_at: "2026-12-28T15:00:00-03:00" },
      { name: "novo.pdf", created_at: "2026-12-30T14:00:00-03:00" },
    ]);
    const removed = await cleanupExpiredReportFiles({ storage }, "org-1", "user-1", now);
    expect(removed).toBe(1);
    expect(calls.find((c) => c.op === "remove")!.args[0]).toEqual(["org-1/user-1/velho.pdf"]);
  });
});

describe("executor gerar_relatorio com arquivo", () => {
  it("formato tem enum fechado", () => {
    const schema = getAction("gerar_relatorio")!.schema;
    expect(schema.formato.enum).toEqual(["texto", "pdf", "csv"]);
    expect(validateArgs(schema, { formato: "xlsx" }).ok).toBe(false);
    expect(validateArgs(schema, { formato: "pdf" }).ok).toBe(true);
  });

  it("CSV: gera arquivo, respeita teto de linhas e não devolve as linhas", async () => {
    const { storage, calls } = mockStorage();
    const { ctx, rpcCalls } = mockCtx(storage);
    const result = await getAction("gerar_relatorio")!.execute(
      { fonte: "vendas", formato: "csv", limite: 99999 },
      ctx,
    );
    expect(rpcCalls[0]._limite).toBe(5000);
    expect(result.arquivo.formato).toBe("csv");
    expect(result.arquivo.nome).toMatch(/^relatorio-vendas-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.dados.linhas).toBeUndefined();
    expect(calls.some((c) => c.op === "upload")).toBe(true);
    const answer = formatQueryAnswer("gerar_relatorio", result);
    expect(answer).toContain("pronto em CSV");
    expect(answer).toContain("15 minutos");
    expect(answer).not.toContain("http");
  });

  it("PDF: gera arquivo com teto de 1000 linhas", async () => {
    const { storage } = mockStorage();
    const { ctx, rpcCalls } = mockCtx(storage);
    const result = await getAction("gerar_relatorio")!.execute(
      { fonte: "vendas", formato: "pdf", limite: 99999 },
      ctx,
    );
    expect(rpcCalls[0]._limite).toBe(1000);
    expect(result.arquivo.formato).toBe("pdf");
    expect(result.arquivo.tamanho_bytes).toBeGreaterThan(1000);
  });

  it("filtro válido vai à RPC; campo fora do catálogo é descartado", async () => {
    const { storage } = mockStorage();
    const { ctx, rpcCalls } = mockCtx(storage);
    await getAction("gerar_relatorio")!.execute(
      { fonte: "vendas", formato: "csv", filtro_campo: "cliente", filtro_operador: "ilike", filtro_valor: "Maria" },
      ctx,
    );
    expect(rpcCalls[0]._filtros).toEqual([{ campo: "cliente", operador: "ilike", valor: "Maria" }]);
    await getAction("gerar_relatorio")!.execute(
      { fonte: "vendas", formato: "csv", filtro_campo: "organization_id", filtro_valor: "outra" },
      ctx,
    );
    expect(rpcCalls[1]._filtros).toEqual([]);
  });

  it("relatório parcial avisa no texto e no cartão", async () => {
    const { storage } = mockStorage();
    const parcial = { ...DADOS, total_linhas: 9000, limitado: true };
    const { ctx } = mockCtx(storage, parcial);
    const result = await getAction("gerar_relatorio")!.execute({ fonte: "vendas", formato: "pdf" }, ctx);
    expect(result.arquivo.limitado).toBe(true);
    const answer = formatQueryAnswer("gerar_relatorio", result);
    expect(answer).toContain("primeiras 2 de 9000");
    expect(answer).toContain("peça em CSV");
  });

  it("permissão da fonte continua barrando quem tem a tela bloqueada", () => {
    const decision = decideCopilotAccess(
      {
        roles: ["tecnico"],
        blockedHrefs: ["/financeiro"],
        orgStatus: "active",
        trialEndsAt: null,
        isVip: false,
        cortesiaAte: null,
        planFeatures: ["relatorios_financeiros"] as any,
        maxOsPerMonth: null,
      },
      { href: "/financeiro", roles: ["admin", "tecnico", "consulta"], operation: "leitura", planFeature: "relatorios_financeiros" },
    );
    expect(decision.allowed).toBe(false);
  });
});


describe("fonte contas a receber no relatório (2026-12-30)", () => {
  function mockContasCtx() {
    const { storage, calls } = mockStorage();
    const filtros: any[] = [];
    const linhas = [
      { descricao: "Saldo da OS OS-101", valor: 500, saldo: 500, vencimento: "2026-12-10", status: "aberto" },
      { descricao: "Saldo da OS OS-102", valor: 800, saldo: 600, vencimento: "2027-01-05", status: "aberto" },
    ];
    const chain: any = {
      select: () => chain,
      eq: (campo: string, valor: any) => { filtros.push([campo, valor]); return chain; },
      gte: () => chain,
      lte: () => chain,
      ilike: () => chain,
      order: () => chain,
      limit: async () => ({ data: linhas, error: null, count: linhas.length }),
      maybeSingle: async () => ({ data: { nome_empresa: "Oficina Teste", name: "Oficina Teste" }, error: null }),
    };
    const admin = { storage, from: () => chain };
    const caller = { rpc: async () => { throw new Error("contas não usa a RPC do catálogo"); } };
    return { ctx: { admin, caller, orgId: "org-1", userId: "user-1", reportPdfCtor: jsPDF } as any, filtros, calls };
  }

  it("PDF das contas a receber gera arquivo só com em aberto por padrão", async () => {
    const { ctx, filtros } = mockContasCtx();
    const result = await getAction("gerar_relatorio")!.execute(
      { fonte: "contas_receber", formato: "pdf" }, ctx,
    );
    expect(result.arquivo.formato).toBe("pdf");
    expect(result.arquivo.nome).toMatch(/^relatorio-contas-receber-/);
    expect(result.arquivo.linhas).toBe(2);
    expect(filtros).toContainEqual(["organization_id", "org-1"]);
    expect(filtros).toContainEqual(["status", "aberto"]);
    const answer = formatQueryAnswer("gerar_relatorio", result);
    expect(answer).toContain("Contas a receber");
    expect(answer).toContain("PDF");
  });

  it("fonte contas entra no enum do schema", () => {
    const schema = getAction("gerar_relatorio")!.schema;
    expect(schema.fonte.enum).toContain("contas_receber");
    expect(schema.fonte.enum).toContain("contas_pagar");
    expect(validateArgs(schema, { fonte: "contas_receber", formato: "pdf" }).ok).toBe(true);
  });
});
