import { beforeEach, describe, expect, it } from "vitest";
import {
  concluirChaveIdempotencia,
  obterChaveIdempotencia,
} from "./idempotencia";
import {
  alvoDaReferenciaExterna,
  chaveIdempotenciaValida,
  decisaoClaimExistente,
  hashConteudoOperacao,
  mensagemErroOperacao,
  referenciaExternaIdempotente,
  type OperacaoIdempotente,
} from "../../supabase/functions/_shared/idempotencia-operacao";

const operacao = (patch: Partial<OperacaoIdempotente> = {}): OperacaoIdempotente => ({
  id: "op-1",
  organization_id: "org-1",
  user_id: "user-1",
  operacao: "cobranca_cliente",
  chave_idempotencia: "123e4567-e89b-12d3-a456-426614174000",
  hash_conteudo: "hash-1",
  status: "processando",
  claim_token: "token-1",
  lease_until: new Date(Date.now() + 60_000).toISOString(),
  recurso_tipo: null,
  recurso_id: null,
  resultado: null,
  ...patch,
});

describe("intenção idempotente na tela", () => {
  beforeEach(() => {
    const dados = new Map<string, string>();
    Object.defineProperty(globalThis, "sessionStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => dados.get(k) ?? null,
        setItem: (k: string, v: string) => dados.set(k, v),
        removeItem: (k: string) => dados.delete(k),
        clear: () => dados.clear(),
      },
    });
  });

  it("repetir o mesmo conteúdo reaproveita a chave; mudar o conteúdo gera outra", () => {
    const conteudo = { cliente_id: "c1", valor: 100, itens: [{ id: "i1", qtd: 2 }] };
    const primeira = obterChaveIdempotencia("venda", conteudo);
    expect(obterChaveIdempotencia("venda", { itens: [{ qtd: 2, id: "i1" }], valor: 100, cliente_id: "c1" }))
      .toBe(primeira);
    expect(obterChaveIdempotencia("venda", { ...conteudo, valor: 101 })).not.toBe(primeira);
    expect(obterChaveIdempotencia("recebimento", conteudo)).not.toBe(primeira);
  });

  it("depois do sucesso, operação nova idêntica ganha chave nova", () => {
    const conteudo = { os_id: "os-1", valor: 50 };
    const primeira = obterChaveIdempotencia("recebimento-os", conteudo);
    concluirChaveIdempotencia("recebimento-os", conteudo);
    expect(obterChaveIdempotencia("recebimento-os", conteudo)).not.toBe(primeira);
  });
});

describe("claim idempotente no servidor", () => {
  it("valida chave e hash muda com o conteúdo", async () => {
    expect(chaveIdempotenciaValida("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(chaveIdempotenciaValida("curta")).toBe(false);
    await expect(hashConteudoOperacao({ b: 2, a: 1 })).resolves.toBe(
      await hashConteudoOperacao({ a: 1, b: 2 }),
    );
    await expect(hashConteudoOperacao({ a: 1 })).resolves.not.toBe(
      await hashConteudoOperacao({ a: 2 }),
    );
  });

  it("concluída devolve já executado e processando com lease não executa de novo", () => {
    expect(decisaoClaimExistente(operacao({ status: "concluida" }), "hash-1").tipo).toBe("ja_executado");
    expect(decisaoClaimExistente(operacao(), "hash-1").tipo).toBe("processando");
  });

  it("lease expirado e falha definitiva permitem retomar; conteúdo divergente não", () => {
    expect(decisaoClaimExistente(
      operacao({ lease_until: new Date(Date.now() - 1000).toISOString() }),
      "hash-1",
    ).tipo).toBe("executar");
    expect(decisaoClaimExistente(operacao({ status: "falhou" }), "hash-corrigido").tipo).toBe("executar");
    expect(decisaoClaimExistente(operacao({ status: "concluida" }), "outro").tipo)
      .toBe("conteudo_divergente");
  });

  it("referência externa é determinística e preserva o alvo do webhook", () => {
    const alvo = "123e4567-e89b-12d3-a456-426614174000";
    const ref = referenciaExternaIdempotente("cobranca", "a".repeat(64), alvo);
    expect(ref).toBe(`livreos:cobranca:${"a".repeat(32)}:${alvo}`);
    expect(alvoDaReferenciaExterna(ref)).toBe(alvo);
    expect(alvoDaReferenciaExterna(alvo)).toBe(alvo);
    expect(alvoDaReferenciaExterna("referencia-livre")).toBeNull();
  });

  it("erro interno vira português claro sem vazar detalhe", () => {
    expect(mensagemErroOperacao(new Error("duplicate key value violates unique constraint x"), "Falhou."))
      .toContain("já foi registrada");
    expect(mensagemErroOperacao(new Error("postgres relation secret_table does not exist"), "Não foi possível concluir."))
      .toBe("Não foi possível concluir.");
  });
});

describe("cobertura dos caminhos financeiros e fiscais", () => {
  it("tela, função e banco usam a intenção idempotente", async () => {
    const { readFileSync } = await import("node:fs");
    const ler = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    const esperado: Record<string, string[]> = {
      "src/hooks/useVendasData.ts": ["criar_venda_idempotente", "cancelar_venda_idempotente", "chave_idempotencia"],
      "src/components/os/AgruparOSDialog.tsx": ["registrar_venda_agrupada_idempotente"],
      "src/lib/os-billing.ts": [
        "registrar_recebimento_os_idempotente",
        "registrar_recebimento_os_lote_idempotente",
        "registrar_recebimento_conta_agrupada_idempotente",
        "registrar_recebimento_conta_avulsa_idempotente",
      ],
      "src/components/PayButton.tsx": ["chave_idempotencia"],
      "src/pages/Cobrancas.tsx": ["chave_idempotencia"],
      "src/pages/OrdensServico.tsx": ["chave_idempotencia"],
      "supabase/functions/create-customer-charge/index.ts": ["iniciarOperacaoIdempotente", "externalReference: referencia", "external_reference: referencia"],
      "supabase/functions/asaas/index.ts": ["iniciarOperacaoIdempotente", "externalReference: referencia"],
      "supabase/functions/emitir-nfe-venda/index.ts": ["iniciarOperacaoIdempotente", "livreos-nfe-"],
      "supabase/functions/emitir-nfse-os/index.ts": ["iniciarOperacaoIdempotente", "livreos-nfse-"],
      "supabase/functions/emitir-devolucao-venda/index.ts": ["iniciarOperacaoIdempotente", "livreos-devvenda-"],
      "supabase/functions/emitir-devolucao-compra/index.ts": ["iniciarOperacaoIdempotente", "livreos-devcompra-"],
      "supabase/functions/_shared/actions.ts": ["criar_venda_idempotente", "registrar_recebimento_os_idempotente", "cancelar_venda_idempotente"],
      "supabase/functions/_shared/payment-order-scope.ts": ["alvoDaReferenciaExterna"],
      "drizzle/migrations/0039_idempotencia_financeira_fiscal.sql": [
        "operacoes_idempotentes",
        "nota_fiscal_emitida_venda_ativa_key",
        "nota_fiscal_emitida_os_nfse_ativa_key",
        "revoke all on public.operacoes_idempotentes from public, anon, authenticated",
      ],
    };
    for (const [arquivo, trechos] of Object.entries(esperado)) {
      const texto = ler(arquivo);
      for (const trecho of trechos) expect(texto, `${arquivo}: ${trecho}`).toContain(trecho);
    }
  });

  it("migration casa com o schema real de produção (precheck 2026-12-31)", async () => {
    const { readFileSync } = await import("node:fs");
    const ler = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    for (const arquivo of [
      "drizzle/migrations/0039_idempotencia_financeira_fiscal.sql",
      "supabase/APROVACAO_idempotencia_financeira_fiscal.sql",
    ]) {
      const sql = ler(arquivo);
      // Devoluções em produção não têm nf_id: a migration cria antes do backfill.
      expect(sql).toContain("alter table public.devolucoes_venda\n  add column if not exists nf_id");
      expect(sql).toContain("alter table public.devolucoes_compra\n  add column if not exists nf_id");
      expect(sql.indexOf("add column if not exists nf_id")).toBeLessThan(sql.indexOf("where d.nf_id = nf.id"));
      // registrar_recebimento_os publicado tem 6 argumentos (sem p_obs).
      expect(sql).toContain(
        "public.registrar_recebimento_os(\n    p_os_id, p_valor, p_forma, p_equipamento, p_condicoes, p_vencimento);",
      );
      expect(sql).not.toContain("p_vencimento, p_obs);");
      // devolucoes_compra real: usuario_id e chave, sem itens/organization_id.
      expect(sql).toContain("add column if not exists organization_id uuid");
      expect(sql).toContain("add column if not exists itens jsonb");
      expect(sql).toContain("d.chave_nfe_devolucao");
    }
  });

  it("referência fiscal não depende do relógio e erro cru não volta ao usuário", async () => {
    const { readFileSync } = await import("node:fs");
    const ler = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    for (const fn of ["emitir-nfe-venda", "emitir-nfse-os", "emitir-devolucao-venda", "emitir-devolucao-compra"]) {
      const texto = ler(`supabase/functions/${fn}/index.ts`);
      expect(texto).not.toMatch(/referencia\s*=.*Date\.now/);
      expect(texto).not.toContain("e?.message || 'Erro interno'");
      expect(texto).toContain("mensagemErroOperacao");
    }
    for (const fn of ["create-customer-charge", "asaas"]) {
      const texto = ler(`supabase/functions/${fn}/index.ts`);
      expect(texto).not.toContain("'Unauthorized'");
      expect(texto).not.toContain("'Forbidden:");
      expect(texto).toContain("mensagemErroOperacao");
    }
  });
});

