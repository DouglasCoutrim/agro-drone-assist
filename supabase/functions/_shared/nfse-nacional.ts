// Regras puras da NFS-e Nacional (Emissor Nacional / DPS, contrato Focus NFe /v2/nfsen).
// Sem chamadas de rede ou APIs do Deno: pode ser importado por testes e pelo front.
import { dataEmissaoBrasil, onlyDigits } from './focus-nfe.ts';

/** Tradução do código local de tributação do ISSQN para a tabela da NFS-e Nacional (tribISSQN). */
export function tributacaoIss(codigo: unknown): number {
  switch (String(codigo || '1')) {
    case '2': return 2; // Imunidade
    case '3': return 3; // Exportação de serviço
    case '4': return 4; // Não incidência
    default: return 1;  // Operação tributável
  }
}

/** Data de competência (AAAA-MM-DD) no fuso de Brasília. */
export function dataHojeBrasil(): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function validarNfseNacional(config: any, os: any, srv: any): string[] {
  const p: string[] = [];
  if (!config) return ['Configure os dados fiscais da empresa em Fiscal → Configuração.'];
  if (!config.nfse_habilitado) p.push('A emissão de NFS-e está desativada nas configurações fiscais.');
  if (onlyDigits(config.cnpj).length !== 14) p.push('CNPJ do prestador inválido.');
  if (onlyDigits(config.codigo_municipio).length !== 7) p.push('Código IBGE do município do prestador não informado.');
  const cTribNac = onlyDigits(srv.codigo_tributacao_nacional);
  if (cTribNac.length !== 6) p.push('Código de tributação nacional (cTribNac) deve ter 6 dígitos. Informe em Fiscal → Configuração.');
  const classTrib = onlyDigits(config.nfse_ibs_cbs_class_trib || '000001');
  if (classTrib.length !== 6) p.push('Classificação tributária IBS/CBS deve ter 6 dígitos.');
  const cst = onlyDigits(config.nfse_ibs_cbs_cst || '000');
  if (cst.length !== 3) p.push('CST IBS/CBS deve ter 3 dígitos.');
  const itemLista = onlyDigits(srv.item_lista_servico);
  const nbs = onlyDigits(config.nfse_codigo_nbs || '');
  if (itemLista === '0716' && nbs && nbs !== '119011000') {
    p.push('Correlação fiscal inválida: o item LC 116 07.16 exige o NBS agrícola 1.1901.10.00 (119011000).');
  }
  if (nbs === '119011000' && itemLista && itemLista !== '0716') {
    p.push('Correlação fiscal inválida: o NBS agrícola 1.1901.10.00 deve ser usado com o item LC 116 07.16.');
  }
  if (srv.valor_servicos <= 0) p.push('Valor dos serviços deve ser maior que zero.');
  const descricao = String(srv.discriminacao || '').trim();
  if (!descricao) p.push('Discriminação do serviço não informada.');
  else if (descricao.length > 1000) p.push('Discriminação do serviço deve ter até 1000 caracteres (limite da NFS-e Nacional).');
  const cli = os.clientes;
  if (!cli) { p.push('A OS precisa ter um cliente cadastrado.'); return p; }
  if (![11, 14].includes(onlyDigits(cli.cpf_cnpj).length)) p.push('CPF/CNPJ do tomador inválido.');
  if (!String(cli.nome || '').trim()) p.push('Tomador sem nome/razão social.');
  return p;
}

/**
 * Payload da NFS-e Nacional (DPS) conforme o contrato /v2/nfsen da Focus NFe.
 * Endereço do tomador, NBS e indicador de operação são opcionais no ambiente nacional;
 * a alíquota do ISS é calculada pelo município (não vai no payload).
 */
export function buildPayloadNacional(config: any, os: any, srv: any, serieDps: number, numeroDps: number) {
  const cli = os.clientes;
  const doc = onlyDigits(cli.cpf_cnpj);
  const municipio = onlyDigits(config.codigo_municipio);
  const cnpj = onlyDigits(config.cnpj);
  const simples = config.regime_tributario === 1 || config.regime_tributario === 2;
  const opSimpNac = config.mei ? '2' : simples ? '3' : '1';
  const cTribMun = onlyDigits(srv.codigo_tributario_municipio);
  const nbs = onlyDigits(config.nfse_codigo_nbs || '');
  const indop = onlyDigits(config.nfse_codigo_indop || '');
  const cliMunicipio = onlyDigits(cli.codigo_municipio);
  const cliCep = onlyDigits(cli.cep);
  const cliTelefone = onlyDigits(cli.telefone);
  return {
    serie_dps: serieDps,
    numero_dps: numeroDps,
    data_emissao: dataEmissaoBrasil(),
    data_competencia: dataHojeBrasil(),
    emitente_dps: 1,
    codigo_municipio_emissora: Number(municipio),
    cnpj_prestador: cnpj,
    ...(onlyDigits(config.inscricao_municipal) ? { inscricao_municipal_prestador: onlyDigits(config.inscricao_municipal) } : {}),
    codigo_opcao_simples_nacional: opSimpNac,
    regime_especial_tributacao: String(config.nfse_regime_especial_tributacao ?? '0'),
    ...(doc.length === 14 ? { cnpj_tomador: doc } : { cpf_tomador: doc }),
    razao_social_tomador: cli.nome,
    ...(cli.email ? { email_tomador: cli.email } : {}),
    ...(cliTelefone ? { telefone_tomador: cliTelefone } : {}),
    ...(cli.endereco ? { logradouro_tomador: cli.endereco } : {}),
    ...(cli.numero ? { numero_tomador: String(cli.numero) } : {}),
    ...(cli.complemento ? { complemento_tomador: cli.complemento } : {}),
    ...(cli.bairro ? { bairro_tomador: cli.bairro } : {}),
    ...(cliMunicipio.length === 7 ? { codigo_municipio_tomador: cliMunicipio } : {}),
    ...(cliCep.length === 8 ? { cep_tomador: cliCep } : {}),
    codigo_municipio_prestacao: municipio,
    codigo_tributacao_nacional_iss: onlyDigits(srv.codigo_tributacao_nacional),
    ...(cTribMun.length === 3 ? { codigo_tributacao_municipal_iss: cTribMun } : {}),
    descricao_servico: String(srv.discriminacao).trim().slice(0, 1000),
    valor_servico: srv.valor_servicos,
    tributacao_iss: tributacaoIss(config.nfse_natureza_operacao),
    tipo_retencao_iss: srv.iss_retido ? 2 : 1,
    ...(nbs ? { codigo_nbs: nbs } : {}),
    ...(indop ? { codigo_indicador_operacao: indop } : {}),
    ibs_cbs_classificacao_tributaria: onlyDigits(config.nfse_ibs_cbs_class_trib || '000001'),
    ibs_cbs_situacao_tributaria: onlyDigits(config.nfse_ibs_cbs_cst || '000'),
    finalidade_emissao: 0,
    ...(config.informacoes_complementares ? { informacoes_complementares: String(config.informacoes_complementares).slice(0, 2000) } : {}),
  };
}
