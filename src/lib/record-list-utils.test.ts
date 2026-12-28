import { describe, test, expect } from "vitest";
import { applyFilters, applySort, paginate, computeSelectionState } from "./record-list-utils";

interface Item {
  id: string;
  nome: string;
  status: string;
  valor: number;
}

const ITEMS: Item[] = [
  { id: "1", nome: "João Silva", status: "ativo", valor: 100 },
  { id: "2", nome: "Maria Souza", status: "inativo", valor: 200 },
  { id: "3", nome: "Joana Pereira", status: "ativo", valor: 50 },
  { id: "4", nome: "Carlos Lima", status: "pendente", valor: 300 },
];

describe("record-list utils", () => {
  describe("applyFilters", () => {
    test("filtra por busca textual", () => {
      const result = applyFilters(ITEMS, "joão", {}, []);
      expect(result.length).toBe(1);
      expect(result[0].id).toBe("1");
    });

    test("busca é case-insensitive", () => {
      const result = applyFilters(ITEMS, "JOAO", {}, []);
      expect(result.length).toBe(1);
    });

    test("filtro estruturado por status", () => {
      const result = applyFilters(ITEMS, "", { status: "ativo" }, []);
      expect(result.length).toBe(2);
      expect(result.every((i) => i.status === "ativo")).toBe(true);
    });

    test("combina busca e filtro", () => {
      const result = applyFilters(ITEMS, "joao", { status: "ativo" }, []);
      expect(result.length).toBe(1);
      expect(result[0].id).toBe("1");
    });

    test("filtro nulo não exclui", () => {
      const result = applyFilters(ITEMS, "", { status: null }, []);
      expect(result.length).toBe(ITEMS.length);
    });

    test("filtro vazio não exclui", () => {
      const result = applyFilters(ITEMS, "", { status: "" }, []);
      expect(result.length).toBe(ITEMS.length);
    });
  });

  describe("applySort", () => {
    test("ordena ascendente por nome", () => {
      const result = applySort(ITEMS, "nome", "asc");
      expect(result[0].id).toBe("4"); // Carlos
      expect(result[1].id).toBe("3"); // Joana
      expect(result[2].id).toBe("1"); // João
      expect(result[3].id).toBe("2"); // Maria
    });

    test("ordena descendente por nome", () => {
      const result = applySort(ITEMS, "nome", "desc");
      expect(result[0].id).toBe("2"); // Maria
      expect(result[3].id).toBe("4"); // Carlos
    });

    test("ordena por valor numérico", () => {
      const result = applySort(ITEMS, "valor", "asc");
      expect(result[0].id).toBe("3"); // 50
      expect(result[1].id).toBe("1"); // 100
      expect(result[2].id).toBe("2"); // 200
      expect(result[3].id).toBe("4"); // 300
    });

    test("sem campo de ordenação retorna original", () => {
      const result = applySort(ITEMS, "", "asc");
      expect(result[0].id).toBe("1");
      expect(result[1].id).toBe("2");
    });
  });

  describe("paginate", () => {
    test("pagina corretamente", () => {
      const result = paginate(ITEMS, 1, 2);
      expect(result.items.length).toBe(2);
      expect(result.page).toBe(1);
      expect(result.pageCount).toBe(2);
      expect(result.total).toBe(4);
      expect(result.first).toBe(1);
      expect(result.last).toBe(2);
    });

    test("página 2", () => {
      const result = paginate(ITEMS, 2, 2);
      expect(result.items.length).toBe(2);
      expect(result.page).toBe(2);
      expect(result.first).toBe(3);
      expect(result.last).toBe(4);
    });

    test("clampa página além do limite", () => {
      const result = paginate(ITEMS, 10, 2);
      expect(result.page).toBe(2);
      expect(result.items.length).toBe(2);
    });

    test("lista vazia", () => {
      const result = paginate([], 1, 10);
      expect(result.items.length).toBe(0);
      expect(result.pageCount).toBe(1);
      expect(result.first).toBe(0);
      expect(result.last).toBe(0);
    });
  });

  describe("computeSelectionState", () => {
    const getRowId = (item: Item) => item.id;

    test("nenhum selecionado", () => {
      const state = computeSelectionState(ITEMS, new Set(), getRowId);
      expect(state.allSelected).toBe(false);
      expect(state.indeterminate).toBe(false);
      expect(state.selectedCount).toBe(0);
    });

    test("todos selecionados", () => {
      const ids = new Set(ITEMS.map((i) => i.id));
      const state = computeSelectionState(ITEMS, ids, getRowId);
      expect(state.allSelected).toBe(true);
      expect(state.indeterminate).toBe(false);
      expect(state.selectedCount).toBe(4);
    });

    test("parcialmente selecionado", () => {
      const ids = new Set(["1", "2"]);
      const state = computeSelectionState(ITEMS, ids, getRowId);
      expect(state.allSelected).toBe(false);
      expect(state.indeterminate).toBe(true);
      expect(state.selectedCount).toBe(2);
    });

    test("lista vazia", () => {
      const state = computeSelectionState([], new Set(["1"]), getRowId);
      expect(state.allSelected).toBe(false);
      expect(state.indeterminate).toBe(false);
      expect(state.selectedCount).toBe(0);
    });
  });
});
