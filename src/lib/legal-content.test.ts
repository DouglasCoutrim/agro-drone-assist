import { describe, expect, it } from 'vitest';
import {
  EMPRESA_DADOS_PENDENTES,
  LEGAL_DOCUMENTS,
  LEGAL_LINKS,
  legalDocument,
} from './legal-content';

const textoCompleto = LEGAL_DOCUMENTS.map((doc) =>
  [doc.title, doc.summary, ...doc.sections.flatMap((s) => [s.title, ...s.paragraphs, ...(s.bullets ?? [])])].join('\n'),
).join('\n');

describe('documentos de confiança', () => {
  it('cobre os seis documentos públicos com rota própria', () => {
    expect(LEGAL_DOCUMENTS.map((doc) => doc.path)).toEqual([
      '/privacidade',
      '/termos',
      '/reembolso',
      '/cookies',
      '/descadastro',
      '/excluir-dados',
    ]);
    expect(LEGAL_LINKS).toHaveLength(6);
    for (const doc of LEGAL_DOCUMENTS) {
      expect(legalDocument(doc.slug)).toBe(doc);
      expect(doc.sections.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('usa os dados jurídicos fornecidos, com endereço somente Cristalina-GO', () => {
    expect(EMPRESA_DADOS_PENDENTES).toEqual({
      razaoSocial: '69.506.589 Douglas Coutrim Silva',
      cnpj: '69.506.589/0001-09',
      porte: 'Microempreendedor Individual (MEI)',
      abertura: '07/10/2026',
      endereco: 'Cristalina-GO',
    });
    // O CNPJ mora na constante de dados da empresa, não solto nos textos.
    expect(textoCompleto).not.toMatch(/\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/);
  });

  it('privacidade lista as ferramentas de terceiros reais', () => {
    const privacidade = legalDocument('privacidade');
    const texto = JSON.stringify(privacidade);
    for (const terceiro of ['Supabase', 'Asaas', 'Focus NFe', 'ViaCEP', 'Google Fonts', 'OpenRouter']) {
      expect(texto).toContain(terceiro);
    }
    expect(texto).toContain('Não vendemos dados pessoais');
  });

  it('cookies declara só armazenamento essencial, sem banner', () => {
    const texto = JSON.stringify(legalDocument('cookies'));
    expect(texto).toContain('não exibimos banner de consentimento');
    expect(texto).toContain('nenhum script de medição de terceiros');
  });

  it('reembolso é honesto: teste sem cartão e sem promessa de prazo de terceiro', () => {
    const texto = JSON.stringify(legalDocument('reembolso'));
    expect(texto).toContain('7 dias');
    expect(texto).toContain('sem cadastrar cartão');
    expect(texto).toContain('Não prometemos prazo que depende de terceiros');
  });

  it('descadastro e exclusão não prometem automação que não existe', () => {
    expect(JSON.stringify(legalDocument('descadastro'))).toContain(
      'Ainda não existe um botão automático de descadastro',
    );
    expect(JSON.stringify(legalDocument('excluir-dados'))).toContain(
      'Ainda não existe um botão automático de exclusão total',
    );
  });

  it('sem avaliação falsa, promessa falsa ou taxa escondida no texto legal', () => {
    expect(textoCompleto).not.toMatch(/depoimento|5 estrelas|milhares de clientes|ilimitad/i);
    expect(textoCompleto).toContain('sem taxa escondida');
  });
});
