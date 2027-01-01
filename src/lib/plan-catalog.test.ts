import { describe, it, expect } from 'vitest';
import {
  BILLING_CYCLES,
  FEATURE_GLOSSARY,
  FALLBACK_PLAN_NUMBERS,
  GLOSSARY_GROUPS,
  NOTAS_FISCAIS_INFO,
  NOTAS_FISCAIS_MODULE,
  NOT_INCLUDED_CELL,
  PLAN_CATALOG,
  PLAN_COMPARISON_NOTES,
  PLAN_COMPARISON_ROWS,
  PUBLIC_FAQ,
  PUBLIC_PLAN_SLUGS,
  comparisonCellLabel,
  computePlanPrice,
  cycleDiscountText,
  cyclePeriodLabel,
  formatPlanPrice,
  getBillingCycle,
  groupGlossaryItems,
  includedSummary,
  isBillingCycle,
  isNotIncludedCell,
  isPublicPlanSlug,
  mergePublicPlans,
  osLimitLabel,
  peopleCountLabel,
  planDisplayName,
} from './plan-catalog';

describe('plan-catalog: nomes e conteúdo da matriz 2027', () => {
  it('mapeia os slugs do banco para os nomes públicos', () => {
    expect(PLAN_CATALOG.mei.name).toBe('MEI');
    expect(PLAN_CATALOG.bronze.name).toBe('Essencial');
    expect(PLAN_CATALOG.prata.name).toBe('Profissional');
    expect(PLAN_CATALOG.ouro.name).toBe('Escala');
    expect(planDisplayName('mei')).toBe('MEI');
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

  it('não promete recurso que o sistema ainda não entrega', () => {
    const catalogo = JSON.stringify({ PLAN_CATALOG, PLAN_COMPARISON_ROWS, FEATURE_GLOSSARY, PUBLIC_FAQ });
    expect(catalogo).not.toMatch(
      /tags e organização|agenda e rotas|propostas comerciais|pedidos de venda|prioridade de análise|suporte prioritário|relatórios avançados|quando (o módulo|o fluxo) estiver|quando liberados/i,
    );
    const suporte = PLAN_COMPARISON_ROWS.find((row) => row.feature === 'Suporte');
    expect(suporte).toMatchObject({ mei: 'Incluído', bronze: 'Incluído', prata: 'Incluído', ouro: 'Incluído' });
  });

  it('traz a oferta exata do módulo de notas fiscais e o valor mensal', () => {
    expect(NOTAS_FISCAIS_INFO.offer).toBe('Até 100 notas fiscais emitidas ou recebidas por mês, para 1 empresa.');
    expect(NOTAS_FISCAIS_INFO.types.length).toBeGreaterThanOrEqual(4);
    expect(NOTAS_FISCAIS_MODULE.monthly_price).toBe(79.9);
    expect(NOTAS_FISCAIS_MODULE.priceLabel).toBe('R$ 79,90/mês por CNPJ');
    expect(NOTAS_FISCAIS_INFO.priceLabel).toBe(NOTAS_FISCAIS_MODULE.priceLabel);
    const nfRow = PLAN_COMPARISON_ROWS.find((row) => row.feature === 'Notas fiscais');
    expect(nfRow?.mei).toBe('Apoio à NFS-e pelo Portal Nacional');
    expect(nfRow?.bronze).toContain('R$ 79,90/mês');
    expect(nfRow?.prata).toContain('R$ 79,90/mês');
    expect(nfRow?.ouro).toContain('R$ 79,90/mês');
  });

  it('mostra o limite de pessoas de cada plano, com 50 no Escala', () => {
    expect(PLAN_CATALOG.mei.youCan).toContain('Trabalhar sozinho, com 1 acesso');
    expect(PLAN_CATALOG.bronze.youCan).toContain('Ter 2 pessoas da equipe com acesso');
    expect(PLAN_CATALOG.prata.youCan).toContain('Ter 5 pessoas da equipe com acesso');
    expect(PLAN_CATALOG.ouro.youCan).toContain('Ter 50 pessoas da equipe com acesso');
    const peopleRow = PLAN_COMPARISON_ROWS.find((row) => row.feature === 'Pessoas da equipe com acesso');
    expect(peopleRow).toMatchObject({ mei: '1 (só você)', bronze: '2', prata: '5', ouro: '50' });
    expect(FALLBACK_PLAN_NUMBERS.ouro.max_users).toBe(50);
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
    expect(features).toContain('Sistema com a marca da empresa');
    expect(features).toContain('Notas fiscais');

    const osRow = PLAN_COMPARISON_ROWS.find((row) => row.feature === 'Quantidade de Ordens de Serviço');
    expect(osRow).toMatchObject({ mei: '50 por mês', bronze: '30 por mês', prata: '100 por mês', ouro: 'Uso normal da empresa' });
  });

  it('traz as notas de rodapé da comparação', () => {
    expect(PLAN_COMPARISON_NOTES.join(' ')).toMatch(/2\.000 por mês/);
    expect(PLAN_COMPARISON_NOTES.join(' ')).toMatch(/notas fiscais é contratado separadamente/i);
  });

  it('glossário explica todos os recursos listados na matriz', () => {
    const terms = FEATURE_GLOSSARY.map((item) => item.term);
    expect(FEATURE_GLOSSARY.length).toBeGreaterThanOrEqual(16);
    for (const expected of ['Clientes', 'Ordens de Serviço', 'Financeiro', 'Cobranças', 'Anexos', 'Checklists', 'Notas fiscais']) {
      expect(terms).toContain(expected);
    }
    for (const item of FEATURE_GLOSSARY) {
      expect(item.description.length).toBeGreaterThan(20);
    }
  });

  it('agrupa o glossário nas abas da Landing sem perder nem duplicar termos', () => {
    const groups = groupGlossaryItems(FEATURE_GLOSSARY);
    expect(groups.map((group) => group.label)).toEqual(GLOSSARY_GROUPS.map((group) => group.label));
    expect(groups.map((group) => group.id)).toEqual(['cadastros', 'vendas', 'atendimento', 'financeiro', 'gestao']);

    const groupedTerms = groups.flatMap((group) => group.items.map((item) => item.term));
    expect(groupedTerms.sort()).toEqual(FEATURE_GLOSSARY.map((item) => item.term).sort());
    expect(groups.find((group) => group.id === 'atendimento')?.items.map((item) => item.term)).toContain(
      'Ordens de Serviço',
    );
    expect(groups.find((group) => group.id === 'gestao')?.items.map((item) => item.term)).toContain('Notas fiscais');
    expect(groupGlossaryItems([])).toEqual([]);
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
    expect(formatPlanPrice(49.9)).toBe('R$ 49,90');
    expect(formatPlanPrice(99.9)).toBe('R$ 99,90');
    expect(formatPlanPrice(199.9)).toBe('R$ 199,90');
    expect(formatPlanPrice(NOTAS_FISCAIS_MODULE.monthly_price)).toBe('R$ 79,90');
  });

  it('descreve pessoas e Ordens de Serviço sem prometer ilimitado', () => {
    expect(peopleCountLabel(2)).toBe('2 pessoas da equipe');
    expect(peopleCountLabel(50)).toBe('50 pessoas da equipe');
    expect(osLimitLabel(30)).toBe('até 30 Ordens de Serviço por mês');
    expect(osLimitLabel(100)).toBe('até 100 Ordens de Serviço por mês');
    expect(osLimitLabel(2000)).toBe('Ordens de Serviço no uso normal da empresa');
    expect(includedSummary(5, 100)).toBe('5 pessoas da equipe e até 100 Ordens de Serviço por mês');
    expect(includedSummary(50, 2000)).toBe('50 pessoas da equipe e Ordens de Serviço no uso normal da empresa');
  });

  it('aplica os ciclos mensal, semestral (-10%) e anual (-20%)', () => {
    expect(BILLING_CYCLES.map((c) => c.value)).toEqual(['mensal', 'semestral', 'anual']);
    expect(BILLING_CYCLES.map((c) => c.months)).toEqual([1, 6, 12]);
    expect(getBillingCycle('semestral').discount).toBe(0.1);
    expect(getBillingCycle('anual').discount).toBe(0.2);
    expect(isBillingCycle('mensal')).toBe(true);
    expect(isBillingCycle('semestral')).toBe(true);
    expect(isBillingCycle('anual')).toBe(true);
    expect(isBillingCycle('trimestral')).toBe(false);
    expect(isBillingCycle(null)).toBe(false);
    expect(cyclePeriodLabel('mensal')).toBe('por mês');
    expect(cyclePeriodLabel('semestral')).toBe('a cada 6 meses');
    expect(cyclePeriodLabel('anual')).toBe('por ano');
    expect(cycleDiscountText('mensal')).toBe('sem desconto');
    expect(cycleDiscountText('semestral')).toBe('10% de desconto');
    expect(cycleDiscountText('anual')).toBe('20% de desconto');
  });

  it('calcula o valor do plano por ciclo e soma o módulo de notas fiscais quando marcado', () => {
    const mensal = computePlanPrice(49.9, 'mensal');
    expect(mensal.total).toBe(49.9);
    expect(mensal.monthlyEquivalent).toBe(49.9);
    expect(mensal.addonTotal).toBe(0);

    const semestral = computePlanPrice(99.9, 'semestral');
    expect(semestral.planTotal).toBe(539.46);
    expect(semestral.monthlyEquivalent).toBe(89.91);

    const anual = computePlanPrice(199.9, 'anual');
    expect(anual.planTotal).toBe(1919.04);
    expect(anual.monthlyEquivalent).toBe(159.92);

    const mensalComModulo = computePlanPrice(49.9, 'mensal', true);
    expect(mensalComModulo.addonMonthly).toBe(79.9);
    expect(mensalComModulo.addonTotal).toBe(79.9);
    expect(mensalComModulo.total).toBe(129.8);
    expect(mensalComModulo.monthlyEquivalent).toBe(129.8);

    const semestralComModulo = computePlanPrice(99.9, 'semestral', true);
    expect(semestralComModulo.addonTotal).toBe(479.4);
    expect(semestralComModulo.total).toBe(1018.86);
    expect(semestralComModulo.monthlyEquivalent).toBe(169.81);

    const anualComModulo = computePlanPrice(199.9, 'anual', true);
    expect(anualComModulo.addonTotal).toBe(958.8);
    expect(anualComModulo.total).toBe(2877.84);
    expect(anualComModulo.monthlyEquivalent).toBe(239.82);
  });

  it('Plano MEI: R$ 49,90, 1 acesso, 50 OS e descontos de ciclo coerentes', () => {
    expect(FALLBACK_PLAN_NUMBERS.mei).toEqual({ monthly_price: 49.9, max_users: 1, max_os_per_month: 50 });
    expect(computePlanPrice(49.9, 'mensal', false).total).toBe(49.9);
    expect(computePlanPrice(49.9, 'semestral', false).total).toBe(269.46);
    expect(computePlanPrice(49.9, 'anual', false).total).toBe(479.04);
    expect(peopleCountLabel(1)).toBe('1 acesso, só você');
    const faq = PUBLIC_FAQ.find((item) => /Plano MEI, a NFS-e/i.test(item.question));
    expect(faq?.answer).toMatch(/^Não\./);
    expect(faq?.answer).toMatch(/Portal Nacional/i);
  });

  it('reconhece apenas slugs públicos', () => {
    expect(isPublicPlanSlug('mei')).toBe(true);
    expect(isPublicPlanSlug('bronze')).toBe(true);
    expect(isPublicPlanSlug('PRATA')).toBe(true);
    expect(isPublicPlanSlug('piloto')).toBe(false);
    expect(isPublicPlanSlug('trial')).toBe(false);
    expect(isPublicPlanSlug(null)).toBe(false);
  });

  it('usa preços e limites do banco quando disponíveis', () => {
    const plans = mergePublicPlans([
      { id: 'id-m', slug: 'mei', monthly_price: '49.90', max_users: 1, max_os_per_month: 50 },
      { id: 'id-b', slug: 'bronze', monthly_price: '49.90', max_users: 2, max_os_per_month: 30 },
      { id: 'id-p', slug: 'prata', monthly_price: '99.90', max_users: 5, max_os_per_month: 100 },
      { id: 'id-o', slug: 'ouro', monthly_price: '199.90', max_users: 50, max_os_per_month: 2000 },
    ]);
    expect(plans.map((p) => p.name)).toEqual(['MEI', 'Essencial', 'Profissional', 'Escala']);
    expect(plans.map((p) => p.monthly_price)).toEqual([49.9, 49.9, 99.9, 199.9]);
    expect(plans.map((p) => p.max_users)).toEqual([1, 2, 5, 50]);
    expect(plans[0].max_os_per_month).toBe(50);
    expect(plans[3].max_os_per_month).toBe(2000);
    expect(plans.every((p) => p.fromDatabase)).toBe(true);
  });

  it('cai no fallback quando o banco não responde ou vem incompleto', () => {
    const plans = mergePublicPlans(null);
    expect(plans).toHaveLength(4);
    expect(plans.every((p) => p.fromDatabase === false)).toBe(true);
    expect(plans.map((p) => p.monthly_price)).toEqual([49.9, 49.9, 99.9, 199.9]);
    expect(plans[0].monthly_price).toBe(FALLBACK_PLAN_NUMBERS.mei.monthly_price);
    expect(plans[3].max_users).toBe(FALLBACK_PLAN_NUMBERS.ouro.max_users);

    const incomplete = mergePublicPlans([{ slug: 'prata', monthly_price: 'abc', max_users: null }]);
    const prata = incomplete.find((p) => p.slug === 'prata')!;
    expect(prata.monthly_price).toBe(FALLBACK_PLAN_NUMBERS.prata.monthly_price);
    expect(prata.max_users).toBe(FALLBACK_PLAN_NUMBERS.prata.max_users);
    expect(prata.fromDatabase).toBe(true);
  });
});
