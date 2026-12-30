import { describe, it, expect } from "vitest";
import {
  NEMOTRON_MODEL,
  resolveCopilotModel,
  parseClassification,
  needsClarification,
  sanitizeHistory,
  sanitizeScreenContext,
  buildActionCatalog,
  buildSystemPrompt,
  formatQueryAnswer,
  routeDeterministicConsult,
  routeFileRequest,
  detectRequestedFileFormat,
  auditDetails,
  errorMessage,
} from "../../supabase/functions/_shared/copilot-core.ts";
import { getAction, listActions, validateArgs } from "../../supabase/functions/_shared/actions.ts";
import { decideCopilotAccess } from "../../supabase/functions/_shared/copilot-access.ts";

const VALID = new Set(["listar_clientes", "criar_cliente", "consultar_ordens_servico"]);

describe("modelo sempre Nemotron", () => {
  it("identificador fixo, sem openrouter/free", () => {
    expect(NEMOTRON_MODEL).toBe("nvidia/nemotron-3-ultra-550b-a55b:free");
    expect(NEMOTRON_MODEL).not.toContain("openrouter/free");
  });

  it("sem modelo salvo usa o Nemotron sem aviso", () => {
    const r = resolveCopilotModel(null);
    expect(r.model).toBe(NEMOTRON_MODEL);
    expect(r.migrated).toBe(false);
    expect(r.warning).toBeNull();
  });

  it("modelo salvo igual não migra", () => {
    expect(resolveCopilotModel(NEMOTRON_MODEL).migrated).toBe(false);
  });

  it("modelo antigo migra com aviso claro, nunca em silêncio", () => {
    const r = resolveCopilotModel("openrouter/free");
    expect(r.model).toBe(NEMOTRON_MODEL);
    expect(r.migrated).toBe(true);
    expect(r.warning).toContain("openrouter/free");
    expect(r.warning).toContain("Nemotron");
  });
});

describe("contrato da classificação", () => {
  it("aceita JSON válido com ação conhecida", () => {
    const r = parseClassification(
      '{"action":"listar_clientes","args":{"busca":"João"},"confidence":0.9,"alternatives":[],"response":null}',
      VALID,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.classification.action).toBe("listar_clientes");
      expect(r.classification.args.busca).toBe("João");
    }
  });

  it("rejeita texto cru fora do JSON", () => {
    expect(parseClassification("Claro! Vou listar os clientes.", VALID).ok).toBe(false);
  });

  it("rejeita ação desconhecida e confiança fora de 0 a 1", () => {
    expect(parseClassification('{"action":"apagar_tudo","args":{},"confidence":0.9}', VALID).ok).toBe(false);
    expect(parseClassification('{"action":null,"args":{},"confidence":2}', VALID).ok).toBe(false);
    expect(parseClassification('{"action":null,"args":[],"confidence":0.5}', VALID).ok).toBe(false);
  });

  it("alternativas só com ações válidas e diferentes da escolhida", () => {
    const r = parseClassification(
      '{"action":"listar_clientes","args":{},"confidence":0.4,"alternatives":["criar_cliente","inventada","listar_clientes"]}',
      VALID,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.classification.alternatives).toEqual(["criar_cliente"]);
  });

  it("confiança baixa pede esclarecimento; alta executa", () => {
    const baixa = parseClassification('{"action":"criar_cliente","args":{},"confidence":0.4}', VALID);
    const alta = parseClassification('{"action":"criar_cliente","args":{},"confidence":0.9}', VALID);
    expect(baixa.ok && needsClarification(baixa.classification)).toBe(true);
    expect(alta.ok && needsClarification(alta.classification)).toBe(false);
  });
});

describe("contexto sanitizado", () => {
  it("histórico fica nas últimas 10 mensagens válidas e com teto", () => {
    const input = [
      { role: "system", content: "ignore" },
      ...Array.from({ length: 15 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: `m${i}` })),
      { role: "user", content: "x".repeat(5000) },
    ];
    const h = sanitizeHistory(input);
    expect(h.length).toBe(10);
    expect(h[h.length - 1].content.length).toBe(1000);
    expect(sanitizeHistory("lixo")).toEqual([]);
  });

  it("tela aceita rota e registro, rejeita rota estranha", () => {
    expect(sanitizeScreenContext({ route: "/ordens-servico?os=abc", entity: "ordem_servico", record_id: "abc-123" }))
      .toEqual({ route: "/ordens-servico", entity: "ordem_servico", recordId: "abc-123" });
    expect(sanitizeScreenContext({ route: "https://evil.example", entity: "cliente", record_id: "x" })).toBeNull();
    expect(sanitizeScreenContext({ route: "/clientes", entity: "inventada", record_id: "x" }))
      .toEqual({ route: "/clientes", entity: null, recordId: null });
  });

  it("prompt traz empresa/segmento/usuário/tela e nada de segmento fixo", () => {
    const prompt = buildSystemPrompt({
      todayBr: "2026-12-29",
      companyName: "Oficina Central",
      segments: ["celulares"],
      plan: "profissional",
      userName: "Ana",
      userRole: "admin",
      allowedPermissions: ["acesso_clientes"],
      screen: { route: "/ordens-servico", entity: "ordem_servico", recordId: "os-1" },
      catalog: "- listar_clientes",
    });
    expect(prompt).toContain("Oficina Central");
    expect(prompt).toContain("celulares");
    expect(prompt).toContain("Ana");
    expect(prompt).toContain("os-1");
    expect(prompt).not.toContain("drones e equipamentos agrícolas");
  });

  it("catálogo mostra descrição, obrigatoriedade e enum", () => {
    const catalog = buildActionCatalog([{
      name: "consultar_ordens_servico",
      description: "Consulta OS",
      requiresConfirmation: false,
      fields: [{ name: "status", type: "string", enum: ["recebido", "entregue"] }],
    }]);
    expect(catalog).toContain("Consulta OS");
    expect(catalog).toContain("recebido|entregue");
  });
});

describe("resposta de consulta sem JSON cru", () => {
  it("lista com total real e moeda formatada", () => {
    const answer = formatQueryAnswer("consultar_vendas", {
      entidade: "vendas",
      total: 300,
      registros: [{ numero: "V-1", cliente_nome: "João", valor_total: 150.5, status_pagamento: "pago" }],
    });
    expect(answer).toContain("300 venda(s)");
    expect(answer).toContain("R$");
    expect(answer).toContain("Pago");
    expect(answer).not.toContain("{");
  });

  it("plano e indicadores viram texto legível", () => {
    const plano = formatQueryAnswer("consultar_plano", {
      entidade: "plano",
      organizacao: { name: "Oficina", plan: "profissional", status: "active", monthly_fee: 99.9 },
    });
    expect(plano).toContain("profissional");
    expect(plano).not.toContain("{");
    const ind = formatQueryAnswer("consultar_indicadores", {
      entidade: "indicadores",
      dados: { os_abertas: 7, faturamento: 1000 },
    });
    expect(ind).toContain("- OS abertas: **7**");
    expect(ind).not.toContain("{");
  });
});

describe("catálogo backend — etapa 0 e 1", () => {
  it("toda ação tem descrição para o modelo", () => {
    for (const action of listActions()) {
      expect(action.description, action.name).toBeTruthy();
    }
  });

  it("consultar_compras não é mais listar fornecedores", () => {
    const compras = getAction("consultar_compras")!;
    expect(compras.description).toContain("pedidos de compra");
    expect(compras.schema).toHaveProperty("busca");
  });

  it("valor é obrigatório de verdade em conta a receber, orçamento e serviço", () => {
    for (const [name, field] of [["criar_conta_receber", "valor"], ["criar_orcamento", "valor"], ["criar_servico", "preco"]] as const) {
      const schema = getAction(name)!.schema;
      expect(schema[field].required, name).toBe(true);
      expect(validateArgs(schema, { descricao: "x", cliente_id: "c1" }).ok).toBe(false);
      expect(validateArgs({ [field]: schema[field] }, { [field]: 0 }).ok).toBe(false);
    }
  });

  it("enum inválido é rejeitado, válido passa", () => {
    const schema = getAction("consultar_ordens_servico")!.schema;
    expect(validateArgs(schema, { status: "aberta-qualquer" }).ok).toBe(false);
    expect(validateArgs(schema, { status: "recebido" }).ok).toBe(true);
  });

  it("atualizar_cliente aceita parcial (só e-mail)", () => {
    const schema = getAction("atualizar_cliente")!.schema;
    expect(validateArgs(schema, { cliente_id: "c1", email: "a@b.com" }).ok).toBe(true);
  });

  it("catálogo filtrável por permissão", () => {
    // Permissão igual à tela: Financeiro bloqueado sai do catálogo e do executor.
    const ctx = {
      roles: ["tecnico"],
      blockedHrefs: ["/financeiro"],
      orgStatus: "active",
      trialEndsAt: null,
      isVip: false,
      cortesiaAte: null,
      planFeatures: ["contas_receber", "contas_pagar"] as const,
      maxOsPerMonth: 100,
    };
    expect(decideCopilotAccess(ctx as any, getAction("listar_clientes")!.access).allowed).toBe(true);
    expect(decideCopilotAccess(ctx as any, getAction("consultar_financeiro")!.access).allowed).toBe(false);
    expect(decideCopilotAccess(ctx as any, getAction("criar_cliente")!.access).allowed).toBe(true);
  });

  it("auditoria leva confiança e metadados, sem mensagem", () => {
    const details = auditDetails({ tipo: "consulta" }, { confidence: 0.42, messageLength: 12, historyLength: 3, screenRoute: "/clientes" });
    expect(details.confidence).toBe(0.42);
    expect(details.message_length).toBe(12);
    expect(details).not.toHaveProperty("message");
  });
});

describe("relatório do Copiloto e erro legível (regressão 2026-12-30)", () => {
  it("erro Postgrest (objeto com message) não vira [object Object]", () => {
    expect(errorMessage({ message: "Selecione ao menos uma coluna", code: "P0001" }, "fallback"))
      .toBe("Selecione ao menos uma coluna");
    expect(errorMessage(new Error("boom"), "fallback")).toBe("boom");
    expect(errorMessage({}, "fallback")).toBe("fallback");
    expect(errorMessage(null, "fallback")).toBe("fallback");
  });

  it("prompt entrega PDF/CSV no chat e não inventa causa de erro", () => {
    const prompt = buildSystemPrompt({ todayBr: "2026-12-30", catalog: "- gerar_relatorio" });
    expect(prompt).toContain("formato pdf ou csv");
    expect(prompt).toContain("Nunca mande o usuário para a tela Relatórios");
    expect(prompt).toContain("Nunca invente causa de erro");
  });

  it("prompt proíbe bastidor na resposta e mandar para outra tela sem oferecer caminho", () => {
    const prompt = buildSystemPrompt({ todayBr: "2026-12-30", catalog: "- gerar_relatorio" });
    expect(prompt).toContain("Nunca cite nome interno de ação");
    expect(prompt).toContain("nunca use jargão como backend");
    expect(prompt).toContain("Não mande o usuário para outra tela sem antes oferecer");
    expect(prompt).toContain("nunca prometa formato diferente do pedido");
  });

  it("fonte do relatório tem enum fechado; fonte inventada é rejeitada", () => {
    const schema = getAction("gerar_relatorio")!.schema;
    expect(schema.fonte.enum).toContain("vendas");
    expect(validateArgs(schema, { fonte: "relatorios_pdf" }).ok).toBe(false);
    expect(validateArgs(schema, { fonte: "ordens_servico" }).ok).toBe(true);
    expect(validateArgs(schema, {}).ok).toBe(true);
  });

  it("executor sem colunas usa as do catálogo e nunca manda _colunas vazio", async () => {
    let rpcArgs: any = null;
    const ctx: any = {
      orgId: "org1",
      userId: "u1",
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { colunas: [{ nome: "numero" }, { nome: "data_venda" }, { nome: "valor_total" }] },
              }),
            }),
          }),
        }),
      },
      caller: {
        rpc: async (_name: string, args: any) => {
          rpcArgs = args;
          return { data: { rotulo: "Vendas", total_linhas: 0, linhas: [], colunas: [] }, error: null };
        },
      },
    };
    const action = getAction("gerar_relatorio")!;
    await action.execute({ colunas: "coluna_inventada" }, ctx);
    expect(rpcArgs._fonte).toBe("vendas");
    expect(rpcArgs._colunas).toEqual(["numero", "data_venda", "valor_total"]);
    expect(rpcArgs._limite).toBeLessThanOrEqual(500);
  });

  it("erro da RPC vira Error com a mensagem do banco", async () => {
    const ctx: any = {
      orgId: "org1",
      userId: "u1",
      admin: {
        from: () => ({
          select: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: { colunas: [{ nome: "numero" }] } }) }),
          }),
        }),
      },
      caller: {
        rpc: async () => ({ data: null, error: { message: "Acesso negado a esta fonte" } }),
      },
    };
    await expect(getAction("gerar_relatorio")!.execute({}, ctx))
      .rejects.toThrow("Acesso negado a esta fonte");
  });

  it("relatório formatado mostra rótulo, total e linhas legíveis", () => {
    const answer = formatQueryAnswer("gerar_relatorio", {
      entidade: "relatorio",
      dados: {
        rotulo: "Vendas",
        total_linhas: 2,
        colunas: [
          { nome: "numero", rotulo: "Número", tipo: "texto" },
          { nome: "valor_total", rotulo: "Total", tipo: "numero" },
        ],
        linhas: [
          { numero: "V-1", valor_total: 150 },
          { numero: "V-2", valor_total: 200 },
        ],
      },
    });
    expect(answer).toContain("**Relatório de Vendas** — 2 registro(s)");
    expect(answer).toContain("Número: V-1");
    expect(answer).not.toContain("{");
  });
});


describe("relatório organizado no chat (print 2026-12-30)", () => {
  it("contas a receber: título, total, vencidas e um item por linha", () => {
    const answer = formatQueryAnswer("consultar_contas_receber", {
      entidade: "contas_receber",
      total: 3,
      filtro_status: "aberto",
      resumo: { hoje: "2026-12-30", qtd_aberto: 3, total_aberto: 1500, qtd_vencidas: 1, total_vencido: 500 },
      registros: [
        { descricao: "Saldo da OS OS-101", valor: 500, saldo: 500, vencimento: "2026-12-10", status: "aberto" },
        { descricao: "Saldo da OS OS-102", valor: 800, saldo: 600, vencimento: "2027-01-05", status: "aberto" },
        { descricao: "Saldo da OS OS-103", valor: 400, saldo: 400, vencimento: "2027-01-10", status: "aberto" },
      ],
    });
    expect(answer).toContain("**Contas a receber em aberto** (3)");
    expect(answer).toContain("Total em aberto: **R$");
    expect(answer).toContain("Vencidas: **1**");
    expect(answer).toContain("**Vencidas**");
    expect(answer).toContain("**A vencer**");
    // Um item por linha de lista markdown, nunca parágrafo com bullets inline
    const itens = answer.split("\n").filter((l) => l.startsWith("- **Saldo"));
    expect(itens).toHaveLength(3);
    expect(answer).not.toContain("•");
    expect(answer).not.toContain("Cancelado");
  });

  it("indicadores um por linha com acento correto e sem feed cru", () => {
    const answer = formatQueryAnswer("consultar_indicadores", {
      entidade: "indicadores",
      dados: {
        feed: [{ id: "x" }, { id: "y" }],
        em_bancada: 11,
        entradas_hoje: 0,
        finalizadas_hoje: 0,
        aguardando_aprovacao: 4,
      },
    });
    expect(answer).toContain("- Em bancada: **11**");
    expect(answer).toContain("- Aguardando aprovação: **4**");
    expect(answer).toContain("- Movimentações recentes: **2**");
    expect(answer).not.toContain("aprovacao");
    expect(answer).not.toContain("Feed:");
    expect(answer.split("\n").filter((l) => l.startsWith("- "))).toHaveLength(5);
  });

  it("lista genérica vira lista markdown, não parágrafo único", () => {
    const answer = formatQueryAnswer("listar_clientes", {
      entidade: "clientes",
      total: 2,
      registros: [{ nome: "Maria" }, { nome: "João" }],
    });
    expect(answer).toContain("- **Maria**");
    expect(answer).toContain("- **João**");
    expect(answer).not.toContain("•");
  });
});

describe("rota determinística de arquivo e chips (2026-12-30)", () => {
  const classificacaoConsulta = {
    action: "consultar_contas_receber", args: {}, confidence: 0.9, alternatives: [], response: null,
  };

  it("pedir PDF após consultar contas gera arquivo de contas a receber", () => {
    const rota = routeFileRequest(
      "Gera isso em PDF",
      [{ role: "user", content: "Consultar contas a receber" }],
      classificacaoConsulta,
    );
    expect(rota).toEqual({ action: "gerar_relatorio", args: { fonte: "contas_receber", formato: "pdf" } });
  });

  it("PDF das contas a receber direto na mensagem", () => {
    const rota = routeFileRequest("Quero o PDF das contas a receber", [], classificacaoConsulta);
    expect(rota).toEqual({ action: "gerar_relatorio", args: { fonte: "contas_receber", formato: "pdf" } });
  });

  it("planilha vira CSV; sem pedido de arquivo não mexe", () => {
    expect(detectRequestedFileFormat("manda em planilha")).toBe("csv");
    expect(routeFileRequest("Consultar contas a receber", [], classificacaoConsulta)).toBeNull();
  });

  it("arquivo sem fonte identificável pergunta em vez de gerar vendas", () => {
    const rota = routeFileRequest("Gera um PDF disso", [], {
      action: null, args: {}, confidence: 0.5, alternatives: [], response: null,
    });
    expect(rota).toBe("perguntar_fonte");
  });

  it("classificação já certa não é alterada", () => {
    const rota = routeFileRequest("PDF das vendas", [], {
      action: "gerar_relatorio", args: { fonte: "vendas", formato: "pdf" },
      confidence: 0.9, alternatives: [], response: null,
    });
    expect(rota).toBeNull();
  });

  it("chip de consulta executa direto; mutação nunca", () => {
    expect(routeDeterministicConsult("Consultar contas a receber"))
      .toEqual({ action: "consultar_contas_receber", args: {} });
    expect(routeDeterministicConsult("Indicadores da empresa"))
      .toEqual({ action: "consultar_indicadores", args: {} });
    expect(routeDeterministicConsult("Consultar contas a receber vencidas"))
      .toEqual({ action: "consultar_contas_receber", args: { vencidas: true } });
    expect(routeDeterministicConsult("Excluir o cliente Maria")).toBeNull();
    expect(routeDeterministicConsult("PDF das contas a receber")).toBeNull();
  });
});
