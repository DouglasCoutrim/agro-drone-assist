import { supabase } from "@/integrations/supabase/client";
import { valorCobradoOS, type OsValorInput } from "./os-valor";
import { concluirChaveIdempotencia, obterChaveIdempotencia } from "./idempotencia";

export interface OsCobranca {
  id: string;
  numero: string;
  status: string;
  cliente_id: string;
  cliente_nome: string;
  cliente_telefone: string | null;
  equipamento: string;
  data_entrada: string | null;
  data_conclusao: string | null;
  data_entrega: string | null;
  valor: number;
  totalPago: number;
  saldo: number;
  pago: boolean;
}

/** Busca as OS da organização com o valor consolidado (valor_final > orçamento > soma dos itens - desconto)
 * e marca quais já possuem lançamento de recebimento no Financeiro.
 * Usa a função calcular_valores_os como fonte única do valor da OS.
 */
export async function fetchOsComValores(orgId: string, clienteId?: string): Promise<OsCobranca[]> {
  if (!orgId) return [];

  let query = supabase
    .from("ordens_servico")
    .select("id, numero, status, cliente_id, data_entrada, data_conclusao, data_entrega, valor_final, valor_orcamento, desconto, tipo_equipamento, modelo_equipamento, clientes(nome, telefone)")
    .eq("organization_id", orgId)
    .order("data_entrada", { ascending: false });

  if (clienteId) query = query.eq("cliente_id", clienteId);

  const { data: osData, error } = await query;
  if (error) throw error;

  const ordens = (osData || []).filter((o: any) => !["cancelada"].includes(o.status));
  if (ordens.length === 0) return [];

  const ids = ordens.map((o: any) => o.id);

  const [finRes, itensRes] = await Promise.all([
    supabase
      .from("financeiro")
      .select("ordem_servico_id, valor, tipo")
      .eq("organization_id", orgId)
      .in("ordem_servico_id", ids)
      .is("estornado_em", null),
    supabase
      .from("itens_os")
      .select("ordem_servico_id, valor_total")
      .in("ordem_servico_id", ids),
  ]);

  if (finRes.error) throw finRes.error;
  if (itensRes.error) throw itensRes.error;

  const finData = finRes.data;
  const itensData = itensRes.data;

  const pagoPorOS = new Map<string, number>();
  (finData || [])
    .filter((f: any) => f.tipo === "receita" && f.ordem_servico_id)
    .forEach((f: any) => {
      pagoPorOS.set(f.ordem_servico_id, (pagoPorOS.get(f.ordem_servico_id) || 0) + Number(f.valor || 0));
    });

  const totalItens = new Map<string, number>();
  (itensData || []).forEach((i: any) => {
    totalItens.set(i.ordem_servico_id, (totalItens.get(i.ordem_servico_id) || 0) + Number(i.valor_total || 0));
  });

  return ordens.map((o: any) => {
    // Usa a fonte única: calcular_valores_os para o valor da OS
    const valorFinal = Number(o.valor_final ?? 0);
    const desconto = Number(o.desconto ?? 0);
    const totalItensOS = totalItens.get(o.id) || 0;

    // Valor cobrado: valor_final > (itens - desconto) > valor_orcamento
    let valorCobrado = 0;
    if (valorFinal > 0) {
      valorCobrado = valorFinal;
    } else if (totalItensOS > 0) {
      valorCobrado = Math.max(0, totalItensOS - desconto);
    } else {
      valorCobrado = Math.max(0, Number(o.valor_orcamento ?? 0));
    }

    const totalPago = pagoPorOS.get(o.id) || 0;
    const saldo = Math.max(0, Math.round((valorCobrado - totalPago) * 100) / 100);
    return {
      id: o.id,
      numero: o.numero,
      status: o.status,
      cliente_id: o.cliente_id,
      cliente_nome: o.clientes?.nome || "Cliente",
      cliente_telefone: o.clientes?.telefone || null,
      equipamento: o.modelo_equipamento || o.tipo_equipamento || "Equipamento",
      data_entrada: o.data_entrada,
      data_conclusao: o.data_conclusao,
      data_entrega: o.data_entrega,
      valor: valorCobrado,
      totalPago,
      saldo,
      pago: saldo <= 0.005,
    };
  });
}

export interface RecebimentoParams {
  osId: string;
  valor: number;
  formaPagamento?: string;
  equipamento?: string;
  condicoesPagamento?: string;
  vencimento?: string | null;
  observacoes?: string;
  /** Identificador do recebimento em grupo (mesmo id para todas as OS recebidas juntas). */
  grupoId?: string | null;
  chaveIdempotencia?: string;
  href?: "/ordens-servico" | "/financeiro" | "/contas-receber";
}

export interface RecebimentoResult {
  ja_executado?: boolean;
  status?: string;
  os_id: string;
  total: number;
  pago: number;
  saldo: number;
  conta_id: string | null;
  /** Status derivado do saldo: pago, parcial ou pendente. */
  status_pagamento?: string;
}

export interface RecebimentoLoteItem {
  osId: string;
  valor: number;
}

/**
 * Registra um recebimento (parcial ou total) de uma OS.
 *
 * A intenção é estável para o mesmo conteúdo até o servidor confirmar:
 * duplo clique e retry após timeout reaproveitam a chave e o banco devolve
 * o recebimento já criado, sem lançar outra receita.
 */
export async function registrarRecebimentoOS(p: RecebimentoParams): Promise<RecebimentoResult> {
  const conteudo = {
    os_id: p.osId,
    valor: p.valor,
    forma: p.formaPagamento ?? null,
    equipamento: p.equipamento ?? null,
    condicoes: p.condicoesPagamento ?? null,
    vencimento: p.vencimento ?? null,
    obs: p.observacoes ?? null,
  };
  const chave = p.chaveIdempotencia || obterChaveIdempotencia("recebimento-os", conteudo);
  const { data, error } = await supabase.rpc("registrar_recebimento_os_idempotente" as any, {
      p_os_id: p.osId,
      p_valor: p.valor,
      p_forma: p.formaPagamento ?? null,
      p_equipamento: p.equipamento ?? null,
      p_condicoes: p.condicoesPagamento ?? null,
      p_vencimento: p.vencimento ?? null,
      p_obs: p.observacoes ?? null,
      p_chave_idempotencia: chave,
      p_href: p.href ?? "/ordens-servico",
    });
  if (error) throw error;
  concluirChaveIdempotencia("recebimento-os", conteudo);
  const res = data as unknown as RecebimentoResult;
  const saldo = Number(res.saldo) || 0;
  const pago = Number(res.pago) || 0;
  if (saldo <= 0.005) res.status_pagamento = "pago";
  else if (pago > 0) res.status_pagamento = "parcial";
  else res.status_pagamento = "pendente";
  return res;
}

/**
 * Registra várias OS do mesmo cliente em uma única transação no banco.
 * A chave da intenção fica estável até confirmar; ela não é mais gerada a
 * cada chamada, que era o que anulava a proteção numa repetição.
 */
export async function registrarRecebimentoOSLote(params: {
  itens: RecebimentoLoteItem[];
  formaPagamento?: string;
  condicoesPagamento?: string;
  vencimento?: string | null;
  observacoes?: string;
  chaveIdempotencia?: string;
}): Promise<RecebimentoResult & { os_ids?: RecebimentoLoteItem[] }> {
  const conteudo = {
    itens: params.itens,
    forma: params.formaPagamento ?? null,
    vencimento: params.vencimento ?? null,
    condicoes: params.condicoesPagamento ?? null,
    obs: params.observacoes ?? null,
  };
  const chave = params.chaveIdempotencia || obterChaveIdempotencia("recebimento-os-lote", conteudo);
  const { data, error } = await supabase.rpc("registrar_recebimento_os_lote_idempotente" as any, {
    p_itens: params.itens.map((item) => ({ os_id: item.osId, valor: item.valor })),
    p_forma: params.formaPagamento ?? null,
    p_vencimento: params.vencimento ?? null,
    p_condicoes: params.condicoesPagamento ?? null,
    p_obs: params.observacoes ?? null,
    p_chave_idempotencia: chave,
  });
  if (error) throw error;
  concluirChaveIdempotencia("recebimento-os-lote", conteudo);
  const res = data as unknown as RecebimentoResult & { os_ids?: RecebimentoLoteItem[] };
  const saldo = Number(res.saldo) || 0;
  const pago = Number(res.pago) || 0;
  res.status_pagamento = saldo <= 0.005 ? "pago" : pago > 0 ? "parcial" : "pendente";
  return res;
}

/** Baixa uma conta agrupada e distribui a baixa nas OS vinculadas. */
export async function registrarRecebimentoContaAgrupada(params: {
  contaId: string;
  valor: number;
  formaPagamento?: string;
  observacoes?: string;
  chaveIdempotencia?: string;
}): Promise<RecebimentoResult> {
  const conteudo = {
    conta_id: params.contaId,
    valor: params.valor,
    forma: params.formaPagamento ?? null,
    obs: params.observacoes ?? null,
  };
  const chave = params.chaveIdempotencia || obterChaveIdempotencia("recebimento-conta-agrupada", conteudo);
  const { data, error } = await supabase.rpc("registrar_recebimento_conta_agrupada_idempotente" as any, {
    p_conta_id: params.contaId,
    p_valor: params.valor,
    p_forma: params.formaPagamento ?? null,
    p_obs: params.observacoes ?? null,
    p_chave_idempotencia: chave,
  });
  if (error) throw error;
  concluirChaveIdempotencia("recebimento-conta-agrupada", conteudo);
  const res = data as unknown as RecebimentoResult;
  const saldo = Number(res.saldo) || 0;
  const pago = Number(res.pago) || 0;
  res.status_pagamento = saldo <= 0.005 ? "pago" : pago > 0 ? "parcial" : "pendente";
  return res;
}

/** Baixa uma conta avulsa sem duplicar receita em repetição. */
export async function registrarRecebimentoContaAvulsa(params: {
  contaId: string;
  valor: number;
  descricao: string;
  observacoes?: string;
  chaveIdempotencia?: string;
}): Promise<RecebimentoResult> {
  const conteudo = {
    conta_id: params.contaId,
    valor: params.valor,
    descricao: params.descricao,
    observacoes: params.observacoes ?? null,
  };
  const chave = params.chaveIdempotencia || obterChaveIdempotencia("recebimento-conta-avulsa", conteudo);
  const { data, error } = await supabase.rpc("registrar_recebimento_conta_avulsa_idempotente" as any, {
    _conta_id: params.contaId,
    _valor: params.valor,
    _descricao: params.descricao,
    _observacoes: params.observacoes ?? null,
    _chave_idempotencia: chave,
  });
  if (error) throw error;
  concluirChaveIdempotencia("recebimento-conta-avulsa", conteudo);
  return data as unknown as RecebimentoResult;
}

/** Estorna um lançamento de recebimento sem apagar seu registro auditável. */
export async function cancelarRecebimentoFinanceiro(financeiroId: string, motivo?: string): Promise<void> {
  const { error } = await supabase.rpc("cancelar_recebimento_financeiro" as any, {
    p_financeiro_id: financeiroId,
    p_motivo: motivo ?? null,
  });
  if (error) throw error;
}

/** Cancela a conta e estorna atomicamente todos os recebimentos que a compõem. */
export async function cancelarRecebimentoConta(contaId: string, motivo?: string): Promise<void> {
  const { error } = await supabase.rpc("cancelar_recebimento_conta" as any, {
    p_conta_id: contaId,
    p_motivo: motivo ?? null,
  });
  if (error) throw error;
}

export interface PagamentoConfig {
  gateway: string;
  pix_key_type?: string;
  pix_key_value?: string;
  pix_receiver_name?: string;
}

export async function fetchPagamentoConfig(orgId: string): Promise<PagamentoConfig> {
  if (!orgId) return { gateway: "none" };
  const { data } = await supabase
    .from("empresa_config as any")
    .select("gateway_clientes, gateway_clientes_credentials")
    .eq("organization_id", orgId)
    .maybeSingle();
  const d = data as any;
  if (!d) return { gateway: "none" };
  const creds = typeof d.gateway_clientes_credentials === "string"
    ? (() => {
        try { return JSON.parse(d.gateway_clientes_credentials); } catch { return {}; }
      })()
    : (d.gateway_clientes_credentials || {});
  return {
    gateway: d.gateway_clientes || "none",
    pix_key_type: creds.pix_key_type,
    pix_key_value: creds.pix_key_value,
    pix_receiver_name: creds.pix_receiver_name,
  };
}
