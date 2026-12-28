// Faturas de assinatura da plataforma (`tenant_invoices`).
// Mantém no máximo uma cobrança em aberto por empresa/competência: ao gerar uma nova
// cobrança (checkout do painel ou link público) e ao confirmar um pagamento, as faturas
// pendentes/vencidas da mesma competência são canceladas — no Asaas (quando têm cobrança)
// e localmente. Sem isso, uma fatura antiga esquecida bloqueava o cliente adimplente
// no `check-overdue-tenants`.
export interface AsaasCredential {
  base: string;
  chave: string;
}

/**
 * Cancela as faturas em aberto (pendente/vencido) da empresa na competência.
 * Faturas com cobrança no Asaas só são marcadas como canceladas se o Asaas confirmar
 * a remoção (2xx) ou se a cobrança já não existir (404) — evita cobrança órfã.
 * Devolve quantas faturas foram canceladas localmente.
 */
export async function cancelarFaturasEmAberto(
  admin: any,
  asaas: AsaasCredential | null,
  orgId: string,
  competencia: string,
  opts: { exceptId?: string; motivo: string },
): Promise<number> {
  let query = admin
    .from('tenant_invoices')
    .select('id, asaas_charge_id')
    .eq('organization_id', orgId)
    .eq('competencia', competencia)
    .in('status', ['pendente', 'vencido']);
  if (opts.exceptId) query = query.neq('id', opts.exceptId);

  const { data: faturas, error } = await query;
  if (error) {
    // Erro de banco não pode virar "nenhuma fatura em aberto": quem chama
    // (checkout/webhook) precisa falhar e retentar, não seguir e duplicar.
    throw new Error(`falha ao listar faturas em aberto: ${error.message || error}`);
  }

  let canceladas = 0;
  for (const fatura of faturas || []) {
    const cobrancaId = typeof fatura.asaas_charge_id === 'string' ? fatura.asaas_charge_id.trim() : '';

    if (cobrancaId) {
      if (!asaas) continue;
      const res = await fetch(`${asaas.base}/payments/${encodeURIComponent(cobrancaId)}`, {
        method: 'DELETE',
        headers: { access_token: asaas.chave },
      }).catch(() => null);
      const removida = !!res && (res.ok || res.status === 404);
      if (!removida) {
        console.warn('[platform-invoices] cobrança não removida no Asaas; fatura mantida', {
          invoice_id: fatura.id,
          charge_id: cobrancaId,
          status: res?.status ?? 'sem resposta',
        });
        continue;
      }
    }

    const { data: atualizadas, error: updateError } = await admin
      .from('tenant_invoices')
      .update({ status: 'cancelado', failure_reason: opts.motivo })
      .eq('id', fatura.id)
      .in('status', ['pendente', 'vencido'])
      .select('id');
    if (updateError) {
      throw new Error(`falha ao cancelar fatura ${fatura.id}: ${updateError.message || updateError}`);
    }
    if (Array.isArray(atualizadas) && atualizadas.length > 0) canceladas += 1;
  }

  return canceladas;
}
