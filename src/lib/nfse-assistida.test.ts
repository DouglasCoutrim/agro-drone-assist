import { describe, expect, it } from 'vitest';
import {
  PORTAL_NACIONAL_NFSE_URL,
  camposNfseAssistida,
  textoNfseAssistida,
  validarRegistroNfse,
  valorServicoNfse,
} from './nfse-assistida';
import { validarAtualizacaoSessaoCheckout } from '../../supabase/functions/_shared/checkout-session-update';

const os = {
  numero: 'OS-42',
  status: 'concluida',
  solucao: 'Troca do conector de carga',
  marca: 'Motorola',
  modelo_equipamento: 'Edge 40',
  numero_serie: 'ABC123',
  valor_final: 250,
  desconto: 0,
  data_conclusao: '2027-01-01T12:00:00-03:00',
};
const cliente = {
  nome: 'Cliente Fictício',
  cpf_cnpj: '000.000.000-00',
  email: 'cliente@exemplo.com',
  endereco: 'Rua Exemplo',
  numero: '10',
  bairro: 'Centro',
  cidade: 'Cidade Exemplo',
  estado: 'GO',
  cep: '00000-000',
};

describe('NFS-e assistida pelo Portal Nacional', () => {
  it('aponta para o Emissor Nacional oficial', () => {
    expect(PORTAL_NACIONAL_NFSE_URL).toBe('https://www.nfse.gov.br/EmissorNacional');
  });

  it('organiza tomador, descrição e valor para copiar', () => {
    const campos = camposNfseAssistida(os, cliente, [
      { tipo: 'servico', descricao: 'Troca do conector de carga', valor_total: 250 },
      { tipo: 'produto', descricao: 'Peça', valor_total: 80 },
    ]);
    expect(campos).toContainEqual({ rotulo: 'Tomador (cliente)', valor: 'Cliente Fictício' });
    expect(campos.find((c) => c.rotulo === 'Descrição do serviço')?.valor).toContain('OS-42');
    expect(campos.find((c) => c.rotulo === 'Valor do serviço')?.valor).toContain('250');
    expect(textoNfseAssistida(os, cliente)).toContain('CPF/CNPJ do tomador:');
  });

  it('valor do serviço ignora peças e aplica desconto', () => {
    expect(valorServicoNfse({ ...os, desconto: 20 }, [
      { tipo: 'servico', descricao: 'Serviço', valor_total: 250 },
      { tipo: 'produto', descricao: 'Peça', valor_total: 80 },
    ])).toBe(230);
  });

  it('registro exige número ou chave completa', () => {
    expect(validarRegistroNfse('', '')).toMatch(/número ou a chave/);
    expect(validarRegistroNfse('123', '')).toBeNull();
    expect(validarRegistroNfse('', '123')).toMatch(/50 posições/);
    expect(validarRegistroNfse('', '1'.repeat(50))).toBeNull();
    const chaveComNumero = `${'1'.repeat(23)}${'123'.padStart(13, '0')}${'2'.repeat(14)}`;
    expect(validarRegistroNfse('123', chaveComNumero)).toBeNull();
    expect(validarRegistroNfse('124', chaveComNumero)).toMatch(/não bate/);
  });

  it('checkout aceita MEI e recusa módulo fiscal integrado com MEI', () => {
    const sessao = { status: 'created', asaas_charge_id: null };
    expect(validarAtualizacaoSessaoCheckout(sessao, {
      plan_slug: 'mei', cycle: 'anual', add_notas_fiscais: false,
    })).toMatchObject({ ok: true, atualizacao: { plan_slug: 'mei', billing_cycle: 'anual' } });
    const recusado = validarAtualizacaoSessaoCheckout(sessao, {
      plan_slug: 'mei', cycle: 'mensal', add_notas_fiscais: true,
    });
    expect(recusado).toMatchObject({ ok: false });
    if (recusado.ok === false) expect(recusado.erro).toMatch(/Portal Nacional/);
  });
});
