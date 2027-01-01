/**
 * Apoio à NFS-e pelo Portal Nacional (Plano MEI).
 *
 * O LivreOS NÃO emite a nota neste fluxo e nunca pede login gov.br:
 * organiza os dados da OS concluída para copiar, abre o Emissor Nacional
 * oficial em nova aba e guarda o número/chave que o usuário registrar
 * depois de emitir lá. Emissão integrada continua sendo o módulo fiscal.
 */

export const PORTAL_NACIONAL_NFSE_URL = 'https://www.nfse.gov.br/EmissorNacional';

export const OS_CONCLUIDA_STATUSES = new Set([
  'pronto_retirada',
  'concluida',
  'entregue',
  'finalizada',
]);

export interface NfseAssistidaOs {
  numero?: string | null;
  status?: string | null;
  descricao_problema?: string | null;
  diagnostico?: string | null;
  solucao?: string | null;
  observacoes?: string | null;
  valor_final?: number | null;
  valor_orcamento?: number | null;
  desconto?: number | null;
  data_conclusao?: string | null;
  data_entrega?: string | null;
  tipo_equipamento?: string | null;
  modelo_equipamento?: string | null;
  marca?: string | null;
  numero_serie?: string | null;
}

export interface NfseAssistidaCliente {
  nome?: string | null;
  cpf_cnpj?: string | null;
  email?: string | null;
  telefone?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  cep?: string | null;
}

export interface NfseAssistidaItem {
  tipo?: string | null;
  descricao?: string | null;
  quantidade?: number | null;
  valor_total?: number | null;
}

export interface NfseAssistidaCampo {
  rotulo: string;
  valor: string;
}

const texto = (v: unknown) => String(v ?? '').trim();

export function formatarMoedaNfse(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/** Valor do serviço: final, senão orçamento menos desconto; nunca negativo. */
export function valorServicoNfse(os: NfseAssistidaOs, itens: NfseAssistidaItem[] = []): number {
  const servicos = itens
    .filter((i) => texto(i.tipo).toLowerCase() === 'servico')
    .reduce((soma, i) => soma + (Number(i.valor_total) || 0), 0);
  if (servicos > 0) return Math.max(0, servicos - (Number(os.desconto) || 0));
  const final = Number(os.valor_final) || 0;
  if (final > 0) return final;
  return Math.max(0, (Number(os.valor_orcamento) || 0) - (Number(os.desconto) || 0));
}

export function descricaoServicoNfse(os: NfseAssistidaOs, itens: NfseAssistidaItem[] = []): string {
  const servicos = itens
    .filter((i) => texto(i.tipo).toLowerCase() === 'servico' && texto(i.descricao))
    .map((i) => texto(i.descricao));
  const equipamento = [texto(os.marca), texto(os.modelo_equipamento)].filter(Boolean).join(' ');
  const partes = [
    servicos.length > 0 ? servicos.join('; ') : texto(os.solucao) || texto(os.diagnostico) || texto(os.descricao_problema),
    equipamento ? `Equipamento: ${equipamento}` : '',
    texto(os.numero_serie) ? `Nº de série: ${texto(os.numero_serie)}` : '',
    texto(os.numero) ? `Referente à OS ${texto(os.numero)}` : '',
  ].filter(Boolean);
  return partes.join('. ');
}

export function camposNfseAssistida(
  os: NfseAssistidaOs,
  cliente: NfseAssistidaCliente | null,
  itens: NfseAssistidaItem[] = [],
): NfseAssistidaCampo[] {
  const endereco = [
    [texto(cliente?.endereco), texto(cliente?.numero)].filter(Boolean).join(', '),
    texto(cliente?.complemento),
    texto(cliente?.bairro),
    [texto(cliente?.cidade), texto(cliente?.estado)].filter(Boolean).join('/'),
    texto(cliente?.cep) ? `CEP ${texto(cliente?.cep)}` : '',
  ].filter(Boolean).join(' - ');
  const data = texto(os.data_conclusao) || texto(os.data_entrega);
  const campos: NfseAssistidaCampo[] = [
    { rotulo: 'Tomador (cliente)', valor: texto(cliente?.nome) },
    { rotulo: 'CPF/CNPJ do tomador', valor: texto(cliente?.cpf_cnpj) },
    { rotulo: 'E-mail do tomador', valor: texto(cliente?.email) },
    { rotulo: 'Endereço do tomador', valor: endereco },
    { rotulo: 'Descrição do serviço', valor: descricaoServicoNfse(os, itens) },
    { rotulo: 'Valor do serviço', valor: formatarMoedaNfse(valorServicoNfse(os, itens)) },
    {
      rotulo: 'Data da conclusão',
      valor: data ? new Date(data).toLocaleDateString('pt-BR') : '',
    },
  ];
  return campos.filter((c) => c.valor.length > 0);
}

export function textoNfseAssistida(
  os: NfseAssistidaOs,
  cliente: NfseAssistidaCliente | null,
  itens: NfseAssistidaItem[] = [],
): string {
  return camposNfseAssistida(os, cliente, itens)
    .map((c) => `${c.rotulo}: ${c.valor}`)
    .join('\n');
}

export function normalizarChaveNfse(chave: string): string {
  return chave.replace(/[\s.-]/g, '').replace(/^NFS/i, '').toUpperCase();
}

export function validarRegistroNfse(numero: string, chave: string): string | null {
  const n = numero.trim();
  const c = normalizarChaveNfse(chave);
  if (!n && !c) return 'Informe o número ou a chave da NFS-e emitida no Portal Nacional.';
  if (n && (!/^\d+$/.test(n) || n.length > 13)) return 'Confira o número da NFS-e: use só os dígitos do número da nota.';
  if (c && c.length !== 50) return 'Confira a chave da NFS-e: a chave nacional completa tem 50 posições.';
  if (n && c) {
    const numeroNaChave = c.slice(23, 36).replace(/^0+/, '') || '0';
    if (numeroNaChave !== (n.replace(/^0+/, '') || '0')) {
      return 'O número informado não bate com o número dentro da chave. Confira os dois na nota emitida.';
    }
  }
  return null;
}
