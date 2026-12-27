import { describe, it, expect } from "vitest";
import { formatCep, formatCpfCnpj, formatPhone, validateCpfCnpj } from "./formatters";

describe("formatters: CEP", () => {
  it("formata 8 dígitos como 00000-000", () => {
    expect(formatCep("70040110")).toBe("70040-110");
    expect(formatCep("70040-110")).toBe("70040-110");
  });

  it("limita a 8 dígitos e não insere hífen em CEP incompleto", () => {
    expect(formatCep("1234567890")).toBe("12345-678");
    expect(formatCep("1234")).toBe("1234");
    expect(formatCep("abc")).toBe("");
  });
});

describe("formatters: documento e telefone do cadastro", () => {
  it("formata CPF (11 dígitos) e CNPJ (14 dígitos)", () => {
    expect(formatCpfCnpj("18382930786")).toBe("183.829.307-86");
    expect(formatCpfCnpj("11222333000181")).toBe("11.222.333/0001-81");
  });

  it("valida CPF e CNPJ pelos dígitos verificadores", () => {
    expect(validateCpfCnpj("183.829.307-86")).toBe(true);
    expect(validateCpfCnpj("11.222.333/0001-81")).toBe(true);
    expect(validateCpfCnpj("111.111.111-11")).toBe(false);
    expect(validateCpfCnpj("11.222.333/0001-80")).toBe(false);
    expect(validateCpfCnpj("123")).toBe(false);
  });

  it("formata celular (11) e telefone fixo (10)", () => {
    expect(formatPhone("27996675145")).toBe("(27) 99667-5145");
    expect(formatPhone("2733224455")).toBe("(27) 3322-4455");
  });
});
