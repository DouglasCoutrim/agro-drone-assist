import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LANDING_HERO,
  DEFAULT_LANDING_PRICING,
  DEFAULT_LANDING_SEGMENTS,
  DEFAULT_LANDING_SYSTEM,
  DEFAULT_LANDING_MODULES,
  DEFAULT_SITE_CONTACT,
  applySiteTokens,
  instagramUrl,
  parseLandingFaq,
  parseLandingHero,
  parseLandingModules,
  parseLandingPricing,
  parseLandingSegments,
  parseSiteContact,
  readSiteConfig,
  serializeSiteSection,
  whatsappUrl,
} from './site-config';

describe('site-config: conteúdo do site público', () => {
  it('não promete ativação de módulo nem selo sem base em dados', () => {
    const textos = JSON.stringify({ DEFAULT_LANDING_PRICING, DEFAULT_LANDING_SEGMENTS, DEFAULT_LANDING_SYSTEM });
    expect(textos).not.toMatch(/ative sob demanda|ligue novos módulos|mais escolhido|propostas, agenda/i);
    expect(DEFAULT_LANDING_PRICING.featuredBadge).toBe('Recomendado');
  });

  it('usa o conteúdo padrão quando o valor está ausente ou inválido', () => {
    expect(parseLandingHero(null)).toEqual(DEFAULT_LANDING_HERO);
    expect(parseLandingHero('texto')).toEqual(DEFAULT_LANDING_HERO);
    expect(parseLandingHero([1, 2])).toEqual(DEFAULT_LANDING_HERO);
    expect(parseSiteContact(undefined)).toEqual(DEFAULT_SITE_CONTACT);
  });

  it('mescla campos informados com o padrão e converte cta_primary', () => {
    const hero = parseLandingHero({ title: 'Novo título', cta_primary: 'Começar agora', badge: '' });
    expect(hero.title).toBe('Novo título');
    expect(hero.ctaPrimary).toBe('Começar agora');
    expect(hero.badge).toBe('');
    expect(hero.description).toBe(DEFAULT_LANDING_HERO.description);
  });

  it('lê os registros das duas chaves da tabela site_config', () => {
    const result = readSiteConfig([
      { key: 'landing_features', value: [] },
      { key: 'landing_hero', value: { title: 'Título configurado' } },
      { key: 'site_contact', value: { whatsapp: '61999998888', email: ' contato@site.com ' } },
    ]);
    expect(result.hero.title).toBe('Título configurado');
    expect(result.contact.whatsapp).toBe('61999998888');
    expect(result.contact.email).toBe('contato@site.com');
    expect(result.contact.instagram).toBe('');
  });

  it('monta link do WhatsApp apenas com números', () => {
    expect(whatsappUrl('(61) 98524-5726')).toBe('https://wa.me/61985245726');
    expect(whatsappUrl('  ')).toBeNull();
  });

  it('normaliza o Instagram a partir de @usuario ou do link completo', () => {
    expect(instagramUrl('@livreos')).toBe('https://instagram.com/livreos');
    expect(instagramUrl('https://www.instagram.com/livreos/?hl=pt')).toBe('https://instagram.com/livreos');
    expect(instagramUrl('')).toBeNull();
  });
});

describe('site-config: seções editáveis da Landing', () => {
  it('mantém os padrões quando as seções não existem no banco', () => {
    const config = readSiteConfig([]);
    expect(config.segments.items.length).toBe(4);
    expect(config.modules.cards.map((card) => card.id)).toEqual(DEFAULT_LANDING_MODULES.cards.map((card) => card.id));
    expect(config.glossary.items.length).toBeGreaterThanOrEqual(16);
    expect(config.faq.items.length).toBeGreaterThan(0);
    expect(config.system.pillars.length).toBe(3);
    expect(config.pricing.plans.mei.name).toBe('MEI');
    expect(config.pricing.plans.bronze.name).toBe('Essencial');
    expect(config.pricing.comparisonRows.length).toBeGreaterThan(10);
    expect(config.nav.links.length).toBe(4);
    expect(config.footer.productLinks.length).toBe(6);
  });

  it('lê as chaves novas gravadas pelo painel', () => {
    const config = readSiteConfig([
      { key: 'landing_segments', value: { title: 'Novo título', items: [{ title: 'Só um', text: 'Texto' }] } },
      { key: 'landing_faq', value: { title: 'Perguntas', items: [{ question: 'Q1', answer: 'A1' }] } },
      { key: 'landing_nav', value: { loginLabel: 'Entrar' } },
    ]);
    expect(config.segments.title).toBe('Novo título');
    expect(config.segments.subtitle).toBe(readSiteConfig([]).segments.subtitle);
    expect(config.segments.items).toEqual([{ title: 'Só um', text: 'Texto' }]);
    expect(config.faq.items).toEqual([{ question: 'Q1', answer: 'A1' }]);
    expect(config.nav.loginLabel).toBe('Entrar');
    expect(config.nav.signupLabel).toBe(readSiteConfig([]).nav.signupLabel);
  });

  it('filtra itens vazios e completa cards de módulos pela ordem fixa', () => {
    const segments = parseLandingSegments({ items: [{ title: 'A', text: '' }, { title: '', text: '' }] });
    expect(segments.items).toEqual([{ title: 'A', text: '' }]);

    const modules = parseLandingModules({ badge: 'Selo', cards: [{ id: 'estoque', title: 'Novo estoque', text: 'Texto' }] });
    expect(modules.badge).toBe('Selo');
    expect(modules.cards.find((card) => card.id === 'estoque')).toEqual({ id: 'estoque', title: 'Novo estoque', text: 'Texto' });
    expect(modules.cards.find((card) => card.id === 'vendas')).toEqual(DEFAULT_LANDING_MODULES.cards[0]);
  });

  it('mescla planos, notas fiscais e comparação com os padrões', () => {
    const pricing = parseLandingPricing({
      title: 'Planos novos',
      plans: { prata: { name: 'Pro', youCan: ['A', 'B'] } },
      comparisonRows: [{ feature: 'Recurso X', mei: 'Sim', bronze: 'Sim', prata: '—', ouro: 'Sim' }],
    });
    expect(pricing.title).toBe('Planos novos');
    expect(pricing.plans.prata.name).toBe('Pro');
    expect(pricing.plans.prata.youCan).toEqual(['A', 'B']);
    expect(pricing.plans.prata.notIncludedLabel).toBe(parseLandingPricing(null).plans.prata.notIncludedLabel);
    expect(pricing.comparisonRows).toEqual([{ feature: 'Recurso X', mei: 'Sim', bronze: 'Sim', prata: '—', ouro: 'Sim' }]);
    expect(pricing.comparisonNotes.length).toBeGreaterThan(0);
  });

  it('conteúdo salvo antes do MEI ganha a célula MEI sem apagar edições', () => {
    const pricing = parseLandingPricing({
      comparisonRows: [{ feature: 'Quantidade de Ordens de Serviço', bronze: '30 editado', prata: '100', ouro: 'Uso normal' }],
    });
    expect(pricing.comparisonRows[0]).toMatchObject({ mei: '50 por mês', bronze: '30 editado' });
    expect(pricing.plans.mei.name).toBe('MEI');
  });

  it('serializa o hero em snake_case e mantém as demais seções como estão', () => {
    const heroSaved = serializeSiteSection('hero', { ...DEFAULT_LANDING_HERO, ctaPrimary: 'Assinar' }) as Record<string, unknown>;
    expect(heroSaved.cta_primary).toBe('Assinar');
    expect(heroSaved.trust_items).toEqual(DEFAULT_LANDING_HERO.trustItems);
    expect(parseLandingHero(heroSaved).ctaPrimary).toBe('Assinar');

    const faq = parseLandingFaq({ title: 'Dúvidas' });
    const faqSaved = serializeSiteSection('faq', faq) as Record<string, unknown>;
    expect(faqSaved.title).toBe('Dúvidas');
  });

  it('substitui tokens configurados e preserva tokens desconhecidos', () => {
    expect(applySiteTokens('+ {preco_notas}/mês', { preco_notas: 'R$ 79,90' })).toBe('+ R$ 79,90/mês');
    expect(applySiteTokens('© {ano} LivreOS', { ano: '2027' })).toBe('© 2027 LivreOS');
    expect(applySiteTokens('{desconhecido}', {})).toBe('{desconhecido}');
  });
});
