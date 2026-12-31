import { describe, expect, it } from "vitest";
import {
  buildWorkSteps,
  countFieldErrors,
  fieldKeyboardProps,
  firstErrorField,
  formBlockStates,
  progressPercent,
  validateAccessKey,
  validateCep,
  validateDocument,
  validateEmail,
  validatePassword,
  validatePhone,
  validatePositiveNumber,
} from "./ux-feedback";

describe("validação na hora", () => {
  it("explica o que falta sem apagar o digitado", () => {
    expect(validatePhone("(61) 9999", true)).toContain("faltam");
    expect(validateCep("73850", true)).toContain("5 de 8");
    expect(validateAccessKey("123")).toContain("3 de 44");
    expect(validatePassword("abc")).toContain("faltam 5");
  });

  it("aceita campo opcional vazio e rejeita formato inválido", () => {
    expect(validateEmail("")).toBeUndefined();
    expect(validateEmail("loja@")).toContain("Confira o e-mail");
    expect(validateDocument("123")).toContain("CPF tem 11");
    expect(validatePositiveNumber(0, "o valor")).toContain("maior que zero");
  });

  it("aponta o primeiro campo com erro", () => {
    expect(firstErrorField({ nome: undefined, telefone: "Informe" })).toBe("telefone");
  });

  it("respeita a ordem visual do formulário ao apontar o primeiro erro", () => {
    const errors = { senha: "Curta", empresa: "Informe" };
    expect(firstErrorField(errors, ["empresa", "senha"])).toBe("empresa");
    expect(countFieldErrors(errors)).toBe(2);
    expect(countFieldErrors({ empresa: undefined })).toBe(0);
  });

  it("progresso por blocos só marca pronto o bloco sem erro", () => {
    const blocks = [
      { label: "Empresa", fields: ["empresa", "cnpj"] },
      { label: "Endereço", fields: ["cep", "cidade"] },
      { label: "Acesso", fields: ["senha"] },
    ] as const;
    const progress = formBlockStates(
      blocks,
      { cep: "CEP incompleto", senha: "Senha curta" },
      { cep: true },
    );
    expect(progress.blocks.map((block) => block.state)).toEqual(["done", "error", "current"]);
    expect(progress.done).toBe(1);
    expect(progress.percent).toBe(33);
  });

  it("teclado mobile e preenchimento automático por tipo de campo", () => {
    expect(fieldKeyboardProps("phone")).toMatchObject({ type: "tel", inputMode: "tel" });
    expect(fieldKeyboardProps("cep")).toMatchObject({ inputMode: "numeric", autoComplete: "postal-code" });
    expect(fieldKeyboardProps("email")).toMatchObject({ type: "email", inputMode: "email" });
    expect(fieldKeyboardProps("password-new")).toMatchObject({ autoComplete: "new-password" });
  });
});

describe("ilusão do trabalho honesta", () => {
  it("calcula progresso real limitado", () => {
    expect(progressPercent(3, 4)).toBe(75);
    expect(progressPercent(9, 4)).toBe(100);
    expect(progressPercent(1, 0)).toBe(0);
  });

  it("marca etapas concluídas, atual e pendentes", () => {
    expect(buildWorkSteps(["Ler", "Validar", "Salvar"], 1, "12 registros")).toEqual([
      { label: "Ler", state: "done", detail: undefined },
      { label: "Validar", state: "current", detail: "12 registros" },
      { label: "Salvar", state: "pending", detail: undefined },
    ]);
  });
});
