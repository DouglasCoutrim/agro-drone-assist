import { describe, expect, it } from "vitest";
import { calcularValorUnitarioNfe } from "./nfe-xml";

describe("valores de itens de NF-e", () => {
  it("deriva o unitário pelo valor total original da linha", () => {
    expect(calcularValorUnitarioNfe(1, 990, 190)).toBe(990);
    expect(calcularValorUnitarioNfe(5, 990, 190)).toBe(198);
  });

  it("usa vUnCom quando a NF-e não informa vProd válido", () => {
    expect(calcularValorUnitarioNfe(1, 0, 190)).toBe(190);
    expect(calcularValorUnitarioNfe(0, 990, 190)).toBe(190);
  });
});
