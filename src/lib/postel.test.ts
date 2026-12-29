import { describe, expect, it } from "vitest";
import {
  chaveComparavel,
  normalizarCabecalhoCsv,
  normalizarCep,
  normalizarDataISO,
  normalizarDocumento,
  normalizarEmail,
  normalizarEnum,
  normalizarTelefoneBR,
  parseBooleanoTolerante,
  parseValorTolerante,
  valorOuPadrao,
} from "../../supabase/functions/_shared/postel";
import { formatCep, formatPhone, parseDate, toDateOnly } from "./formatters";
import { parseNumberBR } from "@/components/CsvImportExport";

describe("Lei de Postel: entrada liberal, saída canônica", () => {
  it("telefone com +55, zero de operadora e máscara vira DDD+número", () => {
    expect(normalizarTelefoneBR("+55 (61) 99114-7599")).toBe("61991147599");
    expect(normalizarTelefoneBR("061 99114 7599")).toBe("61991147599");
    expect(formatPhone("+55 61 99114-7599")).toBe("(61) 99114-7599");
  });

  it("documento, CEP e e-mail normalizam", () => {
    expect(normalizarDocumento("11.222.333/0001-81")).toBe("11222333000181");
    expect(normalizarCep("73.850-000")).toBe("73850000");
    expect(formatCep("73850000")).toBe("73850-000");
    expect(normalizarEmail("  Contato@LivreOS.NET ")).toBe("contato@livreos.net");
  });

  it("valor aceita vírgula, ponto, milhar e R$ sem multiplicar por 100", () => {
    expect(parseValorTolerante("150,00")).toBe(150);
    expect(parseValorTolerante("150.00")).toBe(150);
    expect(parseValorTolerante("R$ 1.234,56")).toBe(1234.56);
    expect(parseValorTolerante("1,234.56")).toBe(1234.56);
    expect(parseValorTolerante("1.234")).toBe(1234);
    expect(parseNumberBR("150.00")).toBe(150);
    expect(valorOuPadrao("lixo", 7)).toBe(7);
  });

  it("data brasileira e ISO viram yyyy-mm-dd; data impossível é recusada", () => {
    expect(normalizarDataISO("29/12/2026")).toBe("2026-12-29");
    expect(normalizarDataISO("2026/12/29")).toBe("2026-12-29");
    expect(normalizarDataISO("31/02/2026")).toBeNull();
    expect(toDateOnly("29-12-2026")).toBe("2026-12-29");
    expect(parseDate("29/12/2026").getDate()).toBe(29);
  });

  it("enum e booleano aceitam variação e devolvem conjunto fechado", () => {
    expect(normalizarEnum(" Profissional ", ["bronze", "prata", "ouro"], "bronze", { profissional: "prata" })).toBe("prata");
    expect(normalizarEnum("desconhecido", ["bronze", "prata", "ouro"], "bronze")).toBe("bronze");
    expect(parseBooleanoTolerante("sim")).toBe(true);
    expect(parseBooleanoTolerante("NÃO")).toBe(false);
  });

  it("cabeçalho CSV aceita acento, caixa e sinônimo", () => {
    expect(normalizarCabecalhoCsv(" Nome Completo ", ["nome", "telefone"], { nome_completo: "nome" })).toBe("nome");
    expect(normalizarCabecalhoCsv("WhatsApp", ["nome", "telefone"], { whatsapp: "telefone" })).toBe("telefone");
    expect(normalizarCabecalhoCsv("coluna estranha", ["nome"])).toBeNull();
    expect(chaveComparavel("  Ordem   de Serviço ")).toBe("ordem_de_servico");
  });
});
