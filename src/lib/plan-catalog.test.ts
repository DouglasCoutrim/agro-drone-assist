import { describe, it, expect } from 'vitest';
import {
  FEATURE_GLOSSARY,
  FALLBACK_PLAN_NUMBERS,
  NOTAS_FISCAIS_INFO,
  NOT_INCLUDED_CELL,
  PLAN_CATALOG,
  PLAN_COMPARISON_NOTES,
  PLAN_COMPARISON_ROWS,
  PUBLIC_FAQ,
  PUBLIC_PLAN_SLUGS,
  comparisonCellLabel,
  formatPlanPrice,
  includedSummary,
  isNotIncludedCell,
  isPublicPlanSlug,
  mergePublicPlans,
  osLimitLabel,
  peopleCountLabel,
  planDisplayName,
} from './plan-catalog';

describe('plan-catalog: nomes e conteúdo da matriz 2027', () => {
  it('mapeia os slugs do banco para os nomes públicos', () => {
    expect(PLAN_CATALOG.bronze.name).toBe('Essencial');
    expect(PLAN_CATALOG.prata.name).toBe('Profissional');
    expect(PLAN_CATALOG.ouro.name).toBe('Escala');
    expect(planDisplayName('bronze')).toBe('Essencial');
    expect(planDisplayName('PRATA')).toBe('Profissional');
    expect(planDisplayName('ouro')).toBe('Escala');
    expect(planDisplayName('trial')).toBe('Teste grátis');
    expect(planDisplayName('piloto')).toBe('Piloto (cortesia)');
  });

  it('cada plano tem frase, lista completa de recursos, itens não incluídos e ação', () => {
    for (const slug of PUBLIC_PLAN_SLUGS) {
      const plan = PLAN_CATALOG[slug];
      expect(plan.tagline.length).toBeGreaterThan(10);
      expect(plan.youCan.length).toBeGreaterThanOrEqual(8);
      expect(plan.notIncluded.length).toBeGreaterThanOrEqual(4);
      expect(plan.notIncludedLabel.length).toBeGreaterThan(3);
      expect(plan.ctaLabel).not.toMatch(/assinar agora/i);
    }
  });

  it('não anuncia recursos proibidos antes da validação', () => {
    const allLists = PUBLIC_PLAN_SLUGS.flatMap((slug) => PLAN_CATALOG[slug].youCan).join(' | ');
    expect(allLists).not.toMatch(/OS ilimitadas|API REST|white[- ]?label|Mercado Livre|24 horas|WhatsApp/i);
  });

  it('traz a oferta exata do módulo de notas fiscais', () => {
    expect(NOTAS_FISCAIS_INFO.offer).toBe('Até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.');
    expect(NOTAS_FISCAIS_INFO.types.length).toBeGreaterThanOrEqual(4);
  });
});

describe('plan-catalog: comparação e glossário', () => {
  it('explica "—" como "Não incluído neste plano"', () => {
    expect(isNotIncludedCell(NOT_INCLUDED_CELL)).toBe(true);
    expect(comparisonCellLabel(NOT_INCLUDED_CELL)).toBe('Não incluído neste plano');
    expect(comparisonCellLabel('Incluído')).toBe('Incluído');
    expect(comparisonCellLabel('30 por mês')).toBe('30 por mês');
  });

  it('não deixa célula vazia na matriz de comparação', () => {
    for (const row of PLAN_COMPARISON_ROWS) {
      expect(row.feature.length).toBeGreaterThan(0);
      for (const slug of PUBLIC_PLAN_SLUGS) {
        expect(row[slug].length).toBeGreaterThan(0);
      }
    }
  });

  it('inclui linhas-chave da matriz', () => {
    const features = PLAN_COMPARISON_ROWS.map((row) => row.feature);
    expect(features).toContain('Pessoas da equipe com acesso');
    expect(features).toContain('Quantidade de Ordens de Serviço');
    expect(features).toContain('Financeiro');
    expect(features).toContain('Contas a receber');
    expect(features).toContain('Agenda e rotas');
    expect(features).toContain('Sistema com a marca da empresa');
    expect(features).toContain('Notas fiscais');

    const osRow = PLAN_COMPARISON_ROWS.find((row) => row.feature === 'Quantidade de Ordens de Serviço');
    expect(osRow).toMatchObject({ bronze: '30 por mês', prata: '100 por mês', ouro: 'Uso normal da empresa' });
  });

  it('traz as notas de rodapé da comparação', () => {
    expect(PLAN_COMPARISON_NOTES.join(' ')).toMatch(/2\.000 por mês/);
    expect(PLAN_COMPARISON_NOTES.join(' ')).toMatch(/notas fiscais é contratado separadamente/i);
  });

  it('glossário explica todos os recursos listados na matriz', () => {
    const terms = FEATURE_GLOSSARY.map((item) => item.term);
    expect(FEATURE_GLOSSARY.length).toBeGreaterThanOrEqual(18);
    for (const expected of ['Clientes', 'Ordens de Serviço', 'Financeiro', 'Cobranças', 'Anexos', 'Checklists', 'Tags', 'Notas fiscais']) {
      expect(terms).toContain(expected);
    }
    for (const item of FEATURE_GLOSSARY) {
      expect(item.description.length).toBeGreaterThan(20);
    }
  });

  it('FAQ responde notas fiscais, cancelamento, ajuda e exportação', () => {
    const questions = PUBLIC_FAQ.map((item) => item.question).join(' | ');
    expect(questions).toMatch(/notas fiscais/i);
    expect(questions).toMatch(/cancelo/i);
    expect(questions).toMatch(/ajuda/i);
    expect(questions).toMatch(/exportar/i);
  });
});

describe('plan-catalog: formatação e merge com o banco', () => {
  it('formata preço em reais', () => {
    expect(formatPlanPrice(79.9)).toBe('R$ 79,90');
    expect(formatPlanPrice(149.9)).toBe('R$ 149,90');
    expect(formatPlanPrice(299.9)).toBe('R$ 299,90');
  });

  it('descreve pessoas e Ordens de Serviço sem prometer ilimitado', () => {
    expect(peopleCountLabel(2)).toBe('2 pessoas da equipe');
    expect(peopleCountLabel(15)).toBe('15 pessoas da equipe');
    expect(osLimitLabel(30)).toBe('até 30 Ordens de Serviço por mês');
    expect(osLimitLabel(100)).toBe('até 100 Ordens de Serviço por mês');
    expect(osLimitLabel(2000)).toBe('Ordens de Serviço no uso normal da empresa');
    expect(includedSummary(5, 100)).toBe('5 pessoas da equipe e até 100 Ordens de Serviço por mês');
    expect(includedSummary(15, 2000)).toBe('15 pessoas da equipe e Ordens de Serviço no uso normal da empresa');
  });

  it('reconhece apenas slugs públicos', () => {
    expect(isPublicPlanSlug('bronze')).toBe(true);
    expect(isPublicPlanSlug('PRATA')).toBe(true);
    expect(isPublicPlanSlug('piloto')).toBe(false);
    expect(isPublicPlanSlug('trial')).toBe(false);
    expect(isPublicPlanSlug(null)).toBe(false);
  });

  it('usa preços e limites do banco quando disponíveis', () => {
    const plans = mergePublicPlans([
      { id: 'id-b', slug: 'bronze', monthly_price: '79.90', max_users: 2, max_os_per_month: 30 },
      { id: 'id-p', slug: 'prata', monthly_price: '149.90', max_users: 5, max_os_per_month: 100 },
      { id: 'id-o', slug: 'ouro', monthly_price: '299.90', max_users: 15, max_os_per_month: 2000 },
    ]);
    expect(plans.map((p) => p.name)).toEqual(['Essencial', 'Profissional', 'Escala']);
    expect(plans.map((p) => p.monthly_price)).toEqual([79.9, 149.9, 299.9]);
    expect(plans.map((p) => p.max_users)).toEqual([2, 5, 15]);
    expect(plans[2].max_os_per_month).toBe(2000);
    expect(plans.every((p) => p.fromDatabase)).toBe(true);
  });

  it('cai no fallback quando o banco não responde ou vem incompleto', () => {
    const plans = mergePublicPlans(null);
    expect(plans).toHaveLength(3);
    expect(plans.every((p) => p.fromDatabase === false)).toBe(true);
    expect(plans[0].monthly_price).toBe(FALLBACK_PLAN_NUMBERS.bronze.monthly_price);
    expect(plans[2].max_users).toBe(FALLBACK_PLAN_NUMBERS.ouro.max_users);

    const incomplete = mergePublicPlans([{ slug: 'prata', monthly_price: 'abc', max_users: null }]);
    const prata = incomplete.find((p) => p.slug === 'prata')!;
    expect(prata.monthly_price).toBe(FALLBACK_PLAN_NUMBERS.prata.monthly_price);
    expect(prata.max_users).toBe(FALLBACK_PLAN_NUMBERS.prata.max_users);
    expect(prata.fromDatabase).toBe(true);
  });
});
