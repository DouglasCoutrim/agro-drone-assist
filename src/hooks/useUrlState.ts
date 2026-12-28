import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import type { RecordFilterDef } from "@/lib/record-list.types";

/**
 * Chave do sessionStorage usada para filtros sensíveis (não serializados na URL).
 * Formato: <route>|filters
 */
function sessionKey(route: string): string {
  return `${route}|filters`;
}

/**
 * Hook que sincroniza estado de listagem (busca, filtros, paginação, ordenação)
 * com os query params da URL.
 *
 * Filtros marcados como `sensitive` não vão para a URL; são persistidos em
 * sessionStorage sob a chave <route>|filters e restaurados ao voltar para a
 * listagem.
 *
 * @param route - rota atual (ex: "/servicos"), usada para isolar o sessionStorage
 * @param filterDefs - definições de filtro (para saber quais são sensíveis)
 * @param defaults - valores iniciais (page, pageSize, sort, sortDir, search, filters)
 */
export function useUrlState({
  route,
  filterDefs = [],
  defaults,
}: {
  route: string;
  filterDefs?: Array<Pick<RecordFilterDef, "key" | "sensitive" | "type">>;
  defaults: {
    page?: number;
    pageSize?: number;
    sort?: string;
    sortDir?: "asc" | "desc";
    search?: string;
    filters?: Record<string, string | number | boolean | null>;
  };
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const sensitiveKeys = useMemo(
    () => new Set(filterDefs.filter((f) => f.sensitive).map((f) => f.key)),
    [filterDefs]
  );

  // Estado local espelhando a URL
  const [state, setState] = useState({
    page: defaults.page ?? 1,
    pageSize: defaults.pageSize ?? 10,
    sort: defaults.sort ?? "",
    sortDir: defaults.sortDir ?? "asc",
    search: defaults.search ?? "",
    filters: { ...defaults.filters },
  });

  // Ref para evitar loops infinitos ao gravar na URL
  const writingRef = useRef(false);
  // Ref para detectar montagem inicial (evita reset de página no primeiro render)
  const mountedRef = useRef(false);

  // --- Leitura inicial da URL (montagem) ---
  useEffect(() => {
    const page = (Number(searchParams.get("page")) || defaults.page) ?? 1;
    const pageSize = (Number(searchParams.get("pageSize")) || defaults.pageSize) ?? 10;
    const sort = (searchParams.get("sort") || defaults.sort) ?? "";
    const sortDir = ((searchParams.get("sortDir") as "asc" | "desc") || defaults.sortDir) ?? "asc";
    const search = (searchParams.get("search") || defaults.search) ?? "";

    const filters: Record<string, string | number | boolean | null> = {};
    for (const def of filterDefs) {
      const param = searchParams.get(`f_${def.key}`);
      if (param === null) continue;
      if (def.type === "boolean") filters[def.key] = param === "true";
      else if (def.type === "number") filters[def.key] = Number(param);
      else filters[def.key] = param;
    }

    // Restaura filtros sensíveis do sessionStorage
    const stored = sessionStorage.getItem(sessionKey(route));
    if (stored) {
      try {
        const parsed = JSON.parse(stored);
        for (const key of sensitiveKeys) {
          if (parsed[key] !== undefined) filters[key] = parsed[key];
        }
      } catch {
        // ignora sessionStorage corrompido
      }
    }

    setState({ page, pageSize, sort, sortDir, search, filters });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Gravação na URL sempre que o estado muda ---
  useEffect(() => {
    if (writingRef.current) return;
    writingRef.current = true;

    const next = new URLSearchParams(searchParams.toString());

    // page e pageSize
    next.set("page", String(state.page));
    next.set("pageSize", String(state.pageSize));

    // ordenação
    if (state.sort) {
      next.set("sort", state.sort);
      next.set("sortDir", state.sortDir);
    } else {
      next.delete("sort");
      next.delete("sortDir");
    }

    // busca
    if (state.search) {
      next.set("search", state.search);
    } else {
      next.delete("search");
    }

    // filtros não sensíveis
    for (const def of filterDefs) {
      const param = `f_${def.key}`;
      const value = state.filters[def.key];
      if (def.sensitive) {
        next.delete(param);
      } else if (value === null || value === undefined || value === "") {
        next.delete(param);
      } else {
        next.set(param, String(value));
      }
    }

    // Persiste filtros sensíveis no sessionStorage
    const sensitiveFilters: Record<string, string | number | boolean | null> = {};
    for (const key of sensitiveKeys) {
      if (state.filters[key] !== undefined) sensitiveFilters[key] = state.filters[key];
    }
    if (sensitiveFilters && Object.keys(sensitiveFilters).length > 0) {
      sessionStorage.setItem(sessionKey(route), JSON.stringify(sensitiveFilters));
    } else {
      sessionStorage.removeItem(sessionKey(route));
    }

    // Só navega se a query mudou de fato. `navigate` muda de identidade a cada
    // navegação no React Router e, sem esta checagem, gravar a mesma URL
    // re-disparava o efeito em loop (page_view a cada volta, página travada).
    const nextQuery = next.toString();
    if (nextQuery !== searchParams.toString()) {
      navigate(`?${nextQuery}`, { replace: true });
    }
    writingRef.current = false;
  }, [state, searchParams, navigate, route, filterDefs, sensitiveKeys]);

  // --- Reset de página quando busca/filtros/ordenação mudam ---
  useEffect(() => {
    // Não resetamos na montagem inicial; apenas quando valores mudam após o primeiro render
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (state.page !== 1) {
      setState((prev) => ({ ...prev, page: 1 }));
    }
  }, [state.search, state.sort, state.sortDir, JSON.stringify(state.filters)]);

  // --- Setters ---
  const setPage = useCallback((page: number) => {
    setState((prev) => ({ ...prev, page }));
  }, []);

  const setPageSize = useCallback((size: number) => {
    setState((prev) => ({ ...prev, pageSize: size, page: 1 }));
  }, []);

  const setSort = useCallback((sort: string, dir: "asc" | "desc") => {
    setState((prev) => ({ ...prev, sort, sortDir: dir, page: 1 }));
  }, []);

  const setSearch = useCallback((value: string) => {
    setState((prev) => ({ ...prev, search: value, page: 1 }));
  }, []);

  const setFilters = useCallback(
    (filters: Record<string, string | number | boolean | null>) => {
      setState((prev) => ({ ...prev, filters: { ...prev.filters, ...filters }, page: 1 }));
    },
    []
  );

  const setFilter = useCallback((key: string, value: string | number | boolean | null) => {
    setState((prev) => ({ ...prev, filters: { ...prev.filters, [key]: value }, page: 1 }));
  }, []);

  const clearFilters = useCallback(() => {
    setState((prev) => ({ ...prev, filters: {}, page: 1 }));
  }, []);

  return {
    page: state.page,
    pageSize: state.pageSize,
    sort: state.sort,
    sortDir: state.sortDir,
    search: state.search,
    filters: state.filters,
    setPage,
    setPageSize,
    setSort,
    setSearch,
    setFilters,
    setFilter,
    clearFilters,
  };
}
