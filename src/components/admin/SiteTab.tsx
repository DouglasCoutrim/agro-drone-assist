import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, Save, Phone, Mail, Instagram, MapPin, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import { getErrorMessage } from '@/lib/formatters';
import {
  DEFAULT_LANDING_HERO,
  DEFAULT_SITE_CONTACT,
  parseLandingHero,
  parseSiteContact,
  type LandingHeroConfig,
  type SiteContactConfig,
} from '@/lib/site-config';

type SavingSection = 'hero' | 'contact' | null;

export default function SiteTab() {
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [saving, setSaving] = useState<SavingSection>(null);
  const [hero, setHero] = useState<LandingHeroConfig>(DEFAULT_LANDING_HERO);
  const [contact, setContact] = useState<SiteContactConfig>(DEFAULT_SITE_CONTACT);

  const fetchConfig = async () => {
    setLoading(true);
    setErro(false);
    try {
      const { data, error } = await supabase
        .from('site_config')
        .select('key,value')
        .in('key', ['landing_hero', 'site_contact']);
      if (error) throw error;
      const rows = data ?? [];
      setHero(parseLandingHero(rows.find((row) => row.key === 'landing_hero')?.value));
      setContact(parseSiteContact(rows.find((row) => row.key === 'site_contact')?.value));
    } catch (err) {
      console.error('Erro ao carregar configurações do site:', err);
      toast.error(getErrorMessage(err));
      setErro(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleSaveHero = async () => {
    if (!hero.title.trim()) return toast.error('Informe o título principal da página inicial.');
    if (!hero.description.trim()) return toast.error('Informe o texto de descrição do hero.');
    if (!hero.ctaPrimary.trim()) return toast.error('Informe o texto do botão principal.');

    setSaving('hero');
    const { error } = await supabase.from('site_config').upsert({
      key: 'landing_hero',
      value: {
        badge: hero.badge.trim(),
        title: hero.title.trim(),
        highlight: hero.highlight.trim(),
        description: hero.description.trim(),
        cta_primary: hero.ctaPrimary.trim(),
      },
      updated_at: new Date().toISOString(),
    });
    setSaving(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    toast.success('Seção principal da página inicial atualizada.');
  };

  const handleSaveContact = async () => {
    if (contact.email && !contact.email.includes('@')) {
      return toast.error('Informe um e-mail de contato válido.');
    }

    setSaving('contact');
    const { error } = await supabase.from('site_config').upsert({
      key: 'site_contact',
      value: {
        whatsapp: contact.whatsapp.trim(),
        email: contact.email.trim(),
        instagram: contact.instagram.trim(),
        address: contact.address.trim(),
      },
      updated_at: new Date().toISOString(),
    });
    setSaving(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    toast.success('Informações de contato atualizadas.');
  };

  if (loading) return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  if (erro) return <EstadoErro mensagem="Não foi possível carregar as configurações do site." aoTentarNovamente={fetchConfig} />;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Site público</h2>
        <p className="text-sm text-muted-foreground">
          Textos e contatos exibidos na página inicial pública do LivreOS.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary">
              <Sparkles className="h-5 w-5" />
              <CardTitle>Primeira dobra (hero)</CardTitle>
            </div>
            <CardDescription>
              Título, destaque e chamada exibidos no topo da página inicial.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="site-hero-badge">Selo superior (opcional)</Label>
              <Input
                id="site-hero-badge"
                value={hero.badge}
                onChange={(e) => setHero({ ...hero, badge: e.target.value })}
                placeholder="Deixe em branco para ocultar o selo"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-hero-title">Título principal</Label>
              <Input
                id="site-hero-title"
                value={hero.title}
                onChange={(e) => setHero({ ...hero, title: e.target.value })}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-hero-highlight">Destaque colorido (linha abaixo do título)</Label>
              <Input
                id="site-hero-highlight"
                value={hero.highlight}
                onChange={(e) => setHero({ ...hero, highlight: e.target.value })}
                placeholder="Deixe em branco para exibir só o título"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-hero-description">Descrição</Label>
              <Textarea
                id="site-hero-description"
                value={hero.description}
                onChange={(e) => setHero({ ...hero, description: e.target.value })}
                className="min-h-[110px]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-hero-cta">Botão principal (leva para o cadastro)</Label>
              <Input
                id="site-hero-cta"
                value={hero.ctaPrimary}
                onChange={(e) => setHero({ ...hero, ctaPrimary: e.target.value })}
              />
            </div>
            <Button onClick={handleSaveHero} disabled={saving !== null} className="mt-4 w-full">
              {saving === 'hero' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Salvar seção Hero
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-primary">
              <Phone className="h-5 w-5" />
              <CardTitle>Contatos no rodapé</CardTitle>
            </div>
            <CardDescription>
              Canais de atendimento exibidos no rodapé do site. Campos em branco não aparecem.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="site-contact-whatsapp">WhatsApp (com DDD e DDI)</Label>
              <div className="relative">
                <Phone className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="site-contact-whatsapp"
                  value={contact.whatsapp}
                  onChange={(e) => setContact({ ...contact, whatsapp: e.target.value })}
                  className="pl-10"
                  placeholder="5511999999999"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-contact-email">E-mail de contato</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="site-contact-email"
                  type="email"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  className="pl-10"
                  placeholder="contato@seudominio.com"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-contact-instagram">Instagram</Label>
              <div className="relative">
                <Instagram className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="site-contact-instagram"
                  value={contact.instagram}
                  onChange={(e) => setContact({ ...contact, instagram: e.target.value })}
                  className="pl-10"
                  placeholder="@seuperfil"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="site-contact-address">Endereço / localização</Label>
              <div className="relative">
                <MapPin className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="site-contact-address"
                  value={contact.address}
                  onChange={(e) => setContact({ ...contact, address: e.target.value })}
                  className="pl-10"
                  placeholder="Cidade, Estado"
                />
              </div>
            </div>
            <Button onClick={handleSaveContact} disabled={saving !== null} className="mt-4 w-full">
              {saving === 'contact' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Salvar contatos
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
