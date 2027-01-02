// Idempotência de operações financeiras/fiscais com provedor externo.
//
// A intenção nasce na tela (chave estável enquanto o conteúdo não muda) e o
// servidor faz claim atômico em `operacoes_idempotentes` antes de falar com
// Asaas/Mercado Pago/Focus. Repetição com a mesma chave e o mesmo conteúdo
// devolve o resultado já gravado; repetição durante o processamento não cria
// outra operação. Se o processo morrer depois do claim, o lease expira e a
// retomada primeiro procura o provedor pela referência externa determinística
// antes de criar qualquer coisa nova.

export const LEASE_IDEMPOTENCIA_MS = 2 * 60 * 1000;

export type StatusOperacaoIdempotente = 'processando' | 'concluida' | 'falhou';

export interface OperacaoIdempotente {
  id: string;
  organization_id: string;
  user_id: string;
  operacao: string;
  chave_idempotencia: string;
  hash_conteudo: string;
  status: StatusOperacaoIdempotente;
  claim_token: string;
  lease_until: string | null;
  recurso_tipo: string | null;
  recurso_id: string | null;
  resultado: Record<string, unknown> | null;
}

export type DecisaoClaim =
  | { tipo: 'executar' }
  | { tipo: 'ja_executado'; operacao: OperacaoIdempotente }
  | { tipo: 'processando'; operacao: OperacaoIdempotente }
  | { tipo: 'conteudo_divergente' };

export function chaveIdempotenciaValida(chave: unknown): chave is string {
  return typeof chave === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_-]{15,159}$/.test(chave.trim());
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

export async function hashConteudoOperacao(conteudo: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalJson(conteudo));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Referência externa determinística; preserva o alvo UUID para o webhook. */
export function referenciaExternaIdempotente(
  operacao: string,
  hashConteudo: string,
  alvoId?: string | null,
): string {
  const alvo = alvoId && /^[0-9a-f-]{36}$/i.test(alvoId) ? alvoId : '-';
  return `livreos:${operacao}:${hashConteudo.slice(0, 32)}:${alvo}`;
}

export function alvoDaReferenciaExterna(referencia: unknown): string | null {
  if (typeof referencia !== 'string') return null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(referencia)) {
    return referencia;
  }
  const partes = referencia.split(':');
  const alvo = partes[partes.length - 1];
  return alvo && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(alvo)
    ? alvo
    : null;
}

export function decisaoClaimExistente(
  existente: OperacaoIdempotente | null,
  hashConteudo: string,
  agora = Date.now(),
): DecisaoClaim {
  if (!existente) return { tipo: 'executar' };
  if (existente.hash_conteudo !== hashConteudo && existente.status !== 'falhou') {
    return { tipo: 'conteudo_divergente' };
  }
  if (existente.status === 'concluida') return { tipo: 'ja_executado', operacao: existente };
  if (existente.status === 'falhou') return { tipo: 'executar' };
  const lease = existente.lease_until ? new Date(existente.lease_until).getTime() : 0;
  if (lease > agora) return { tipo: 'processando', operacao: existente };
  return { tipo: 'executar' };
}

export class ErroOperacaoIdempotente extends Error {
  status: number;
  codigo: string;
  jaExecutado?: boolean;
  processando?: boolean;
  resultado?: Record<string, unknown> | null;
  recursoId?: string | null;

  constructor(
    mensagem: string,
    status = 409,
    codigo = 'operacao_idempotente',
    extra: Partial<ErroOperacaoIdempotente> = {},
  ) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    Object.assign(this, extra);
  }
}

interface ClaimParams {
  organizationId: string;
  userId: string;
  operacao: string;
  chave: string;
  conteudo: unknown;
}

export interface ClaimOperacao {
  id: string;
  token: string;
  hashConteudo: string;
  retomada: boolean;
  resultadoAnterior: Record<string, unknown> | null;
  recursoIdAnterior: string | null;
}

const COLUNAS = 'id,organization_id,user_id,operacao,chave_idempotencia,hash_conteudo,status,claim_token,lease_until,recurso_tipo,recurso_id,resultado';

async function buscarOperacao(admin: any, p: ClaimParams): Promise<OperacaoIdempotente | null> {
  const { data, error } = await admin
    .from('operacoes_idempotentes')
    .select(COLUNAS)
    .eq('organization_id', p.organizationId)
    .eq('user_id', p.userId)
    .eq('operacao', p.operacao)
    .eq('chave_idempotencia', p.chave)
    .maybeSingle();
  if (error) throw error;
  return data as OperacaoIdempotente | null;
}

function erroDaDecisao(decisao: Exclude<DecisaoClaim, { tipo: 'executar' }>): ErroOperacaoIdempotente {
  if (decisao.tipo === 'conteudo_divergente') {
    return new ErroOperacaoIdempotente(
      'Esta tentativa já foi usada com outros dados. Revise a operação e tente novamente.',
      409,
      'idempotencia_conteudo_divergente',
    );
  }
  if (decisao.tipo === 'processando') {
    return new ErroOperacaoIdempotente(
      'Esta operação já está em processamento. Aguarde alguns instantes e confira o resultado antes de repetir.',
      409,
      'operacao_em_processamento',
      {
        jaExecutado: true,
        processando: true,
        resultado: decisao.operacao.resultado,
        recursoId: decisao.operacao.recurso_id,
      },
    );
  }
  return new ErroOperacaoIdempotente(
    'Esta operação já foi executada.',
    200,
    'ja_executado',
    {
      jaExecutado: true,
      processando: false,
      resultado: decisao.operacao.resultado,
      recursoId: decisao.operacao.recurso_id,
    },
  );
}

/**
 * Faz o claim antes do provedor. Lança ErroOperacaoIdempotente com
 * jaExecutado/processando quando a repetição não deve executar de novo.
 */
export async function iniciarOperacaoIdempotente(
  admin: any,
  p: ClaimParams,
): Promise<ClaimOperacao> {
  if (!chaveIdempotenciaValida(p.chave)) {
    throw new ErroOperacaoIdempotente(
      'Não foi possível identificar esta tentativa. Recarregue a tela e tente novamente.',
      400,
      'chave_idempotencia_invalida',
    );
  }
  const hash = await hashConteudoOperacao({
    organization_id: p.organizationId,
    user_id: p.userId,
    operacao: p.operacao,
    conteudo: p.conteudo,
  });
  const token = crypto.randomUUID();
  const leaseUntil = new Date(Date.now() + LEASE_IDEMPOTENCIA_MS).toISOString();
  const { data, error } = await admin
    .from('operacoes_idempotentes')
    .insert({
      organization_id: p.organizationId,
      user_id: p.userId,
      operacao: p.operacao,
      chave_idempotencia: p.chave.trim(),
      hash_conteudo: hash,
      status: 'processando',
      claim_token: token,
      lease_until: leaseUntil,
    })
    .select(COLUNAS)
    .single();
  if (!error && data) {
    return { id: data.id, token, hashConteudo: hash, retomada: false, resultadoAnterior: null, recursoIdAnterior: null };
  }
  if (error?.code !== '23505') throw error;

  const existente = await buscarOperacao(admin, p);
  const decisao = decisaoClaimExistente(existente, hash);
  if (decisao.tipo !== 'executar') throw erroDaDecisao(decisao);
  if (!existente) throw new Error('claim idempotente não localizado');

  // Retomada só vence se ninguém retomou antes: update condicional pelo token.
  const { data: retomada, error: erroRetomada } = await admin
    .from('operacoes_idempotentes')
    .update({
      status: 'processando',
      hash_conteudo: hash,
      claim_token: token,
      lease_until: leaseUntil,
      erro_codigo: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', existente.id)
    .eq('claim_token', existente.claim_token)
    .select(COLUNAS)
    .maybeSingle();
  if (erroRetomada) throw erroRetomada;
  if (!retomada) {
    const atual = await buscarOperacao(admin, p);
    const novaDecisao = decisaoClaimExistente(atual, hash);
    if (novaDecisao.tipo !== 'executar') throw erroDaDecisao(novaDecisao);
    throw new ErroOperacaoIdempotente(
      'Esta operação já está em processamento. Aguarde alguns instantes e confira o resultado antes de repetir.',
      409,
      'operacao_em_processamento',
      { jaExecutado: true, processando: true },
    );
  }
  return {
    id: retomada.id,
    token,
    hashConteudo: hash,
    retomada: true,
    resultadoAnterior: existente.resultado,
    recursoIdAnterior: existente.recurso_id,
  };
}

export async function registrarRecursoOperacaoIdempotente(
  admin: any,
  claim: ClaimOperacao,
  recursoTipo: string,
  recursoId: string | null,
  resultadoParcial: Record<string, unknown>,
): Promise<void> {
  const { error } = await admin
    .from('operacoes_idempotentes')
    .update({
      recurso_tipo: recursoTipo,
      recurso_id: recursoId,
      resultado: resultadoParcial,
      updated_at: new Date().toISOString(),
    })
    .eq('id', claim.id)
    .eq('claim_token', claim.token);
  if (error) throw error;
}

export async function concluirOperacaoIdempotente(
  admin: any,
  claim: ClaimOperacao,
  recursoTipo: string,
  recursoId: string | null,
  resultado: Record<string, unknown>,
): Promise<void> {
  const { error } = await admin
    .from('operacoes_idempotentes')
    .update({
      status: 'concluida',
      lease_until: null,
      recurso_tipo: recursoTipo,
      recurso_id: recursoId,
      resultado,
      erro_codigo: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', claim.id)
    .eq('claim_token', claim.token);
  if (error) throw error;
}

/** Falha definitiva do provedor/validação: a mesma intenção pode ser corrigida e repetida. */
export async function falharOperacaoIdempotente(
  admin: any,
  claim: ClaimOperacao,
  codigo = 'falha_definitiva',
): Promise<void> {
  await admin
    .from('operacoes_idempotentes')
    .update({
      status: 'falhou',
      lease_until: null,
      erro_codigo: codigo.slice(0, 80),
      updated_at: new Date().toISOString(),
    })
    .eq('id', claim.id)
    .eq('claim_token', claim.token);
}

/** Mensagem segura em português; nunca devolve detalhe interno ao usuário. */
export function mensagemErroOperacao(erro: unknown, padrao: string): string {
  if (erro instanceof ErroOperacaoIdempotente) return erro.message;
  const bruto = erro instanceof Error ? erro.message : String((erro as any)?.message ?? '');
  const texto = bruto.toLowerCase();
  if (texto.includes('failed to fetch') || texto.includes('network') || texto.includes('timeout')) {
    return 'A conexão falhou durante a operação. Confira o resultado antes de repetir; a mesma tentativa não será duplicada.';
  }
  if (texto.includes('duplicate key') || texto.includes('unique constraint') || texto.includes('23505')) {
    return 'Esta operação já foi registrada. Confira o resultado antes de repetir.';
  }
  if (texto.includes('permission') || texto.includes('forbidden') || texto.includes('unauthorized')) {
    return 'Você não tem permissão para executar esta ação.';
  }
  // Mensagens próprias já escritas em português e curtas podem passar.
  if (/^[A-ZÀ-Ú][^<>]{0,180}[.!]$/.test(bruto) && !/(sql|postgres|supabase|edge function|stack|token|secret)/i.test(bruto)) {
    return bruto;
  }
  return padrao;
}
