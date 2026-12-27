import { describe, it, expect } from 'vitest';
import {
  DEFAULT_LANDING_HERO,
  DEFAULT_SITE_CONTACT,
  instagramUrl,
  parseLandingHero,
  parseSiteContact,
  readSiteConfig,
  whatsappUrl,
} from './site-config';

describe('site-config: conteúdo do site público', () => {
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
