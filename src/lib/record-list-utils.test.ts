import { describe, test } from "node:test";
import assert from "node:assert/strict";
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
      assert.equal(result.length, 1);
      assert.equal(result[0].id, "1");
    });

    test("busca é case-insensitive", () => {
      const result = applyFilters(ITEMS, "JOAO", {}, []);
      assert.equal(result.length, 1);
    });

    test("filtro estruturado por status", () => {
      const result = applyFilters(ITEMS, "", { status: "ativo" }, []);
      assert.equal(result.length, 2);
      assert.ok(result.every((i) => i.status === "ativo"));
    });

    test("combina busca e filtro", () => {
      const result = applyFilters(ITEMS, "joao", { status: "ativo" }, []);
      assert.equal(result.length, 1);
      assert.equal(result[0].id, "1");
    });

    test("filtro nulo não exclui", () => {
      const result = applyFilters(ITEMS, "", { status: null }, []);
      assert.equal(result.length, ITEMS.length);
    });

    test("filtro vazio não exclui", () => {
      const result = applyFilters(ITEMS, "", { status: "" }, []);
      assert.equal(result.length, ITEMS.length);
    });
  });

  describe("applySort", () => {
    test("ordena ascendente por nome", () => {
      const result = applySort(ITEMS, "nome", "asc");
      assert.equal(result[0].id, "4"); // Carlos
      assert.equal(result[1].id, "1"); // João
      assert.equal(result[2].id, "3"); // Joana
      assert.equal(result[3].id, "2"); // Maria
    });

    test("ordena descendente por nome", () => {
      const result = applySort(ITEMS, "nome", "desc");
      assert.equal(result[0].id, "2"); // Maria
      assert.equal(result[3].id, "4"); // Carlos
    });

    test("ordena por valor numérico", () => {
      const result = applySort(ITEMS, "valor", "asc");
      assert.equal(result[0].id, "3"); // 50
      assert.equal(result[1].id, "1"); // 100
      assert.equal(result[2].id, "2"); // 200
      assert.equal(result[3].id, "4"); // 300
    });

    test("sem campo de ordenação retorna original", () => {
      const result = applySort(ITEMS, "", "asc");
      assert.equal(result[0].id, "1");
      assert.equal(result[1].id, "2");
    });
  });

  describe("paginate", () => {
    test("pagina corretamente", () => {
      const result = paginate(ITEMS, 1, 2);
      assert.equal(result.items.length, 2);
      assert.equal(result.page, 1);
      assert.equal(result.pageCount, 2);
      assert.equal(result.total, 4);
      assert.equal(result.first, 1);
      assert.equal(result.last, 2);
    });

    test("página 2", () => {
      const result = paginate(ITEMS, 2, 2);
      assert.equal(result.items.length, 2);
      assert.equal(result.page, 2);
      assert.equal(result.first, 3);
      assert.equal(result.last, 4);
    });

    test("clampa página além do limite", () => {
      const result = paginate(ITEMS, 10, 2);
      assert.equal(result.page, 2);
      assert.equal(result.items.length, 2);
    });

    test("lista vazia", () => {
      const result = paginate([], 1, 10);
      assert.equal(result.items.length, 0);
      assert.equal(result.pageCount, 1);
      assert.equal(result.first, 0);
      assert.equal(result.last, 0);
    });
  });

  describe("computeSelectionState", () => {
    const getRowId = (item: Item) => item.id;

    test("nenhum selecionado", () => {
      const state = computeSelectionState(ITEMS, new Set(), getRowId);
      assert.equal(state.allSelected, false);
      assert.equal(state.indeterminate, false);
      assert.equal(state.selectedCount, 0);
    });

    test("todos selecionados", () => {
      const ids = new Set(ITEMS.map((i) => i.id));
      const state = computeSelectionState(ITEMS, ids, getRowId);
      assert.equal(state.allSelected, true);
      assert.equal(state.indeterminate, false);
      assert.equal(state.selectedCount, 4);
    });

    test("parcialmente selecionado", () => {
      const ids = new Set(["1", "2"]);
      const state = computeSelectionState(ITEMS, ids, getRowId);
      assert.equal(state.allSelected, false);
      assert.equal(state.indeterminate, true);
      assert.equal(state.selectedCount, 2);
    });

    test("lista vazia", () => {
      const state = computeSelectionState([], new Set(["1"]), getRowId);
      assert.equal(state.allSelected, false);
      assert.equal(state.indeterminate, false);
      assert.equal(state.selectedCount, 0);
    });
  });
});
