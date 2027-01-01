import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  BookOpen,
  Building2,
  FileText,
  Globe,
  LayoutDashboard,
  Loader2,
  Megaphone,
  MessageCircle,
  Package,
  Phone,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { EstadoErro } from '@/components/listagem/EstadoErro';
import { useConfirm } from '@/hooks/useConfirm';
import { getErrorMessage } from '@/lib/formatters';
import {
  GLOSSARY_GROUPS,
  PUBLIC_PLAN_SLUGS,
  type GlossaryItem,
  type PlanComparisonRow,
  type PublicPlanSlug,
} from '@/lib/plan-catalog';
import {
  DEFAULT_SITE_CONFIG,
  SITE_CONFIG_KEYS,
  SITE_CONFIG_ROW_KEYS,
  readSiteConfig,
  serializeSiteSection,
  type LandingFaqConfig,
  type LandingPricingConfig,
  type ModuleCardConfig,
  type NavLinkConfig,
  type PillarConfig,
  type PlanOverrideConfig,
  type PricingNotasConfig,
  type SegmentItemConfig,
  type SiteConfig,
  type SiteConfigRow,
  type SiteConfigSectionKey,
} from '@/lib/site-config';
import { RecordListEditor, StringListEditor, TextField, type RecordFieldDef } from './site/SiteFieldEditors';

interface SectionMeta {
  key: SiteConfigSectionKey;
  label: string;
  title: string;
  description: string;
  icon: LucideIcon;
}

const SECTIONS: SectionMeta[] = [
  {
    key: 'hero',
    label: 'Hero',
    title: 'Primeira dobra (hero)',
    description: 'Selo, título, destaque, descrição, botões, selos de confiança e legenda da demonstração.',
    icon: Sparkles,
  },
  {
    key: 'seo',
    label: 'SEO',
    title: 'Título e descrição para buscadores',
    description: 'Título da aba do navegador e descrição usados nas meta tags da página inicial.',
    icon: Search,
  },
  {
    key: 'nav',
    label: 'Menu',
    title: 'Menu do topo e botões fixos do celular',
    description: 'Links do menu superior e textos dos botões de acesso (topo e barra fixa do celular).',
    icon: Globe,
  },
  {
    key: 'segments',
    label: 'Segmentos',
    title: 'Faixa de segmentos',
    description: 'Bloco escuro com os tipos de empresa atendidos pelo sistema.',
    icon: Building2,
  },
  {
    key: 'modules',
    label: 'Módulos',
    title: 'Módulos em destaque (bento)',
    description: 'Títulos e textos dos cards de módulos. As ilustrações de cada card são fixas.',
    icon: LayoutDashboard,
  },
  {
    key: 'glossary',
    label: 'Recursos',
    title: 'O que cada recurso significa (glossário)',
    description: 'Cabeçalho e termos do glossário exibido em abas na página inicial.',
    icon: BookOpen,
  },
  {
    key: 'system',
    label: 'O sistema',
    title: 'Amplitude do sistema',
    description: 'Chips de módulos, card central da base única e os três pilares.',
    icon: Package,
  },
  {
    key: 'pricing',
    label: 'Planos',
    title: 'Planos, notas fiscais e comparação',
    description: 'Textos da seção de planos, catálogo de cada plano, módulo de notas fiscais e tabela de comparação.',
    icon: Wallet,
  },
  {
    key: 'faq',
    label: 'FAQ',
    title: 'Dúvidas frequentes',
    description: 'Chamada da seção e a lista de perguntas e respostas.',
    icon: MessageCircle,
  },
  {
    key: 'cta',
    label: 'Chamada final',
    title: 'Chamada final (CTA)',
    description: 'Faixa escura de conversão antes do rodapé.',
    icon: Megaphone,
  },
  {
    key: 'footer',
    label: 'Rodapé',
    title: 'Rodapé do site',
    description: 'Descrição, colunas de links, textos de acesso e linha de direitos autorais.',
    icon: FileText,
  },
  {
    key: 'contact',
    label: 'Contatos',
    title: 'Contatos no rodapé',
    description: 'Canais exibidos no rodapé. Campos em branco não aparecem.',
    icon: Phone,
  },
];

const GLOSSARY_GROUP_OPTIONS = GLOSSARY_GROUPS.map((group) => ({ value: group.id, label: group.label }));

const MODULE_CARD_FIELDS: RecordFieldDef[] = [
  { key: 'title', label: 'Título do card' },
  { key: 'text', label: 'Texto do card', type: 'textarea' },
];

const SEGMENT_FIELDS: RecordFieldDef[] = [
  { key: 'title', label: 'Título' },
  { key: 'text', label: 'Texto', type: 'textarea' },
];

const PILLAR_FIELDS: RecordFieldDef[] = [
  { key: 'title', label: 'Título' },
  { key: 'text', label: 'Texto', type: 'textarea' },
];

const GLOSSARY_FIELDS: RecordFieldDef[] = [
  { key: 'term', label: 'Termo' },
  { key: 'group', label: 'Categoria (aba)', type: 'select', options: GLOSSARY_GROUP_OPTIONS },
  { key: 'description', label: 'Descrição', type: 'textarea' },
];

const FAQ_FIELDS: RecordFieldDef[] = [
  { key: 'question', label: 'Pergunta' },
  { key: 'answer', label: 'Resposta', type: 'textarea' },
];

const LINK_FIELDS: RecordFieldDef[] = [
  { key: 'label', label: 'Texto do link' },
  { key: 'href', label: 'Destino', placeholder: '#modulos' },
];

const comparisonFieldsFor = (pricing: LandingPricingConfig): RecordFieldDef[] => [
  { key: 'feature', label: 'Recurso' },
  { key: 'mei', label: pricing.plans.mei.name || 'MEI' },
  { key: 'bronze', label: pricing.plans.bronze.name || 'Essencial' },
  { key: 'prata', label: pricing.plans.prata.name || 'Profissional' },
  { key: 'ouro', label: pricing.plans.ouro.name || 'Escala' },
];

function SectionActions({
  section,
  saving,
  restoring,
  onSave,
  onRestore,
}: {
  section: SiteConfigSectionKey;
  saving: boolean;
  restoring: boolean;
  onSave: () => void;
  onRestore: () => void;
}) {
  const busy = saving || restoring;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
      <Button type="button" variant="outline" onClick={onRestore} disabled={busy}>
        {restoring ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
        Restaurar padrão
      </Button>
      <Button type="button" onClick={onSave} disabled={busy} data-testid={`site-save-${section}`}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Salvar seção
      </Button>
    </div>
  );
}

const cloneDefault = <K extends SiteConfigSectionKey>(section: K): SiteConfig[K] =>
  JSON.parse(JSON.stringify(DEFAULT_SITE_CONFIG[section])) as SiteConfig[K];

export default function SiteTab() {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState(false);
  const [saving, setSaving] = useState<SiteConfigSectionKey | null>(null);
  const [restoring, setRestoring] = useState<SiteConfigSectionKey | null>(null);
  const [draft, setDraft] = useState<SiteConfig>(
    () => JSON.parse(JSON.stringify(DEFAULT_SITE_CONFIG)) as SiteConfig,
  );
  const [activeTab, setActiveTab] = useState<SiteConfigSectionKey>('hero');

  const fetchConfig = useCallback(async () => {
    setLoading(true);
    setErro(false);
    try {
      const { data, error } = await supabase
        .from('site_config')
        .select('key,value')
        .in('key', SITE_CONFIG_ROW_KEYS);
      if (error) throw error;
      setDraft(readSiteConfig((data ?? []) as SiteConfigRow[]));
    } catch (err) {
      console.error('Erro ao carregar configurações do site:', err);
      toast.error(getErrorMessage(err));
      setErro(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConfig();
  }, [fetchConfig]);

  const updateSection = <K extends SiteConfigSectionKey>(key: K, patch: Partial<SiteConfig[K]>) => {
    setDraft((prev) => ({ ...prev, [key]: { ...prev[key], ...patch } }));
  };

  const updatePricing = (patch: Partial<LandingPricingConfig>) => {
    setDraft((prev) => ({ ...prev, pricing: { ...prev.pricing, ...patch } }));
  };

  const updateNotas = (patch: Partial<PricingNotasConfig>) => {
    setDraft((prev) => ({
      ...prev,
      pricing: { ...prev.pricing, notas: { ...prev.pricing.notas, ...patch } },
    }));
  };

  const updatePlan = (slug: PublicPlanSlug, patch: Partial<PlanOverrideConfig>) => {
    setDraft((prev) => ({
      ...prev,
      pricing: {
        ...prev.pricing,
        plans: { ...prev.pricing.plans, [slug]: { ...prev.pricing.plans[slug], ...patch } },
      },
    }));
  };

  const validate = (section: SiteConfigSectionKey): string | null => {
    if (section === 'hero') {
      if (!draft.hero.title.trim()) return 'Informe o título principal da página inicial.';
      if (!draft.hero.description.trim()) return 'Informe o texto de descrição do hero.';
      if (!draft.hero.ctaPrimary.trim()) return 'Informe o texto do botão principal.';
    }
    if (section === 'seo' && !draft.seo.title.trim()) return 'Informe o título da página (SEO).';
    if (section === 'contact' && draft.contact.email && !draft.contact.email.includes('@')) {
      return 'Informe um e-mail de contato válido.';
    }
    return null;
  };

  const handleSave = async (section: SiteConfigSectionKey) => {
    const problema = validate(section);
    if (problema) {
      toast.error(problema);
      return;
    }
    const meta = SECTIONS.find((item) => item.key === section);
    setSaving(section);
    const { error } = await supabase.from('site_config').upsert(
      {
        key: SITE_CONFIG_KEYS[section],
        value: serializeSiteSection(section, draft[section]) as any,
        description: meta ? `${meta.title} — editado no painel` : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'key' },
    );
    setSaving(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    toast.success(`${meta?.title ?? 'Seção'} atualizada.`);
  };

  const handleRestore = async (section: SiteConfigSectionKey) => {
    const meta = SECTIONS.find((item) => item.key === section);
    const ok = await confirm({
      title: `Restaurar padrão — ${meta?.title ?? section}`,
      description: 'Os textos personalizados desta seção serão substituídos pelo conteúdo padrão do site.',
      confirmText: 'Restaurar padrão',
      variant: 'destructive',
    });
    if (!ok) return;

    setRestoring(section);
    const { error } = await supabase.from('site_config').delete().eq('key', SITE_CONFIG_KEYS[section]);
    setRestoring(null);
    if (error) {
      toast.error(getErrorMessage(error));
      return;
    }
    setDraft((prev) => ({ ...prev, [section]: cloneDefault(section) }));
    toast.success(`${meta?.title ?? 'Seção'} restaurada para o padrão.`);
  };

  if (loading) {
    return <div className="flex justify-center py-20"><Loader2 className="animate-spin text-muted-foreground" /></div>;
  }
  if (erro) {
    return <EstadoErro mensagem="Não foi possível carregar as configurações do site." aoTentarNovamente={fetchConfig} />;
  }

  const activeMeta = SECTIONS.find((item) => item.key === activeTab) ?? SECTIONS[0];
  const ActiveIcon = activeMeta.icon;
  const actionsFor = (key: SiteConfigSectionKey) => (
    <SectionActions
      section={key}
      saving={saving === key}
      restoring={restoring === key}
      onSave={() => handleSave(key)}
      onRestore={() => handleRestore(key)}
    />
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Site público</h2>
        <p className="text-sm text-muted-foreground">
          Edite todos os textos, listas e blocos da página inicial pública do LivreOS. Cada seção é salva
          separadamente e entra no ar assim que salva.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SiteConfigSectionKey)}>
        <div className="overflow-x-auto pb-1">
          <TabsList className="h-auto w-max justify-start gap-1">
            {SECTIONS.map(({ key, label, icon: Icon }) => (
              <TabsTrigger key={key} value={key} className="gap-1.5" data-testid={`site-tab-${key}`}>
                <Icon className="h-4 w-4" />
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ActiveIcon className="h-5 w-5 text-primary" />
                {activeMeta.title}
              </CardTitle>
              <CardDescription>{activeMeta.description}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* HERO */}
              <TabsContent value="hero" className="mt-0 space-y-4">
                <TextField
                  id="site-hero-badge"
                  label="Selo superior (opcional)"
                  value={draft.hero.badge}
                  onChange={(v) => updateSection('hero', { badge: v })}
                  placeholder="Deixe em branco para ocultar o selo"
                />
                <TextField
                  id="site-hero-title"
                  label="Título principal"
                  value={draft.hero.title}
                  onChange={(v) => updateSection('hero', { title: v })}
                />
                <TextField
                  id="site-hero-highlight"
                  label="Destaque colorido (linha abaixo do título)"
                  value={draft.hero.highlight}
                  onChange={(v) => updateSection('hero', { highlight: v })}
                  placeholder="Deixe em branco para exibir só o título"
                />
                <TextField
                  id="site-hero-description"
                  label="Descrição"
                  value={draft.hero.description}
                  onChange={(v) => updateSection('hero', { description: v })}
                  multiline
                  rows={4}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-hero-cta"
                    label="Botão principal (leva para o cadastro)"
                    value={draft.hero.ctaPrimary}
                    onChange={(v) => updateSection('hero', { ctaPrimary: v })}
                  />
                  <TextField
                    id="site-hero-cta-secondary"
                    label="Botão secundário (entrar no sistema)"
                    value={draft.hero.ctaSecondary}
                    onChange={(v) => updateSection('hero', { ctaSecondary: v })}
                  />
                </div>
                <StringListEditor
                  label="Selos abaixo dos botões"
                  items={draft.hero.trustItems}
                  onChange={(items) => updateSection('hero', { trustItems: items })}
                  addLabel="Adicionar selo"
                  placeholder="Sem cartão de crédito"
                />
                <TextField
                  id="site-hero-mockup-caption"
                  label="Legenda da demonstração do painel"
                  value={draft.hero.mockupCaption}
                  onChange={(v) => updateSection('hero', { mockupCaption: v })}
                />
                {actionsFor('hero')}
              </TabsContent>

              {/* SEO */}
              <TabsContent value="seo" className="mt-0 space-y-4">
                <TextField
                  id="site-seo-title"
                  label="Título da página (aba do navegador e redes sociais)"
                  value={draft.seo.title}
                  onChange={(v) => updateSection('seo', { title: v })}
                />
                <TextField
                  id="site-seo-description"
                  label="Descrição para buscadores"
                  value={draft.seo.description}
                  onChange={(v) => updateSection('seo', { description: v })}
                  multiline
                  rows={4}
                />
                {actionsFor('seo')}
              </TabsContent>

              {/* NAV */}
              <TabsContent value="nav" className="mt-0 space-y-5">
                <RecordListEditor<NavLinkConfig>
                  label="Links do menu superior"
                  items={draft.nav.links}
                  onChange={(links) => updateSection('nav', { links })}
                  fields={LINK_FIELDS}
                  newItem={() => ({ label: '', href: '' })}
                  addLabel="Adicionar link"
                  itemTitle={(link) => link.label || 'Novo link'}
                  hint="O destino pode ser uma âncora da página (#modulos, #recursos, #planos, #faq)."
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-nav-login"
                    label="Botão entrar (topo)"
                    value={draft.nav.loginLabel}
                    onChange={(v) => updateSection('nav', { loginLabel: v })}
                  />
                  <TextField
                    id="site-nav-signup"
                    label="Botão criar conta (topo)"
                    value={draft.nav.signupLabel}
                    onChange={(v) => updateSection('nav', { signupLabel: v })}
                  />
                  <TextField
                    id="site-nav-app"
                    label="Botão para quem já está logado"
                    value={draft.nav.appLabel}
                    onChange={(v) => updateSection('nav', { appLabel: v })}
                  />
                  <TextField
                    id="site-nav-mobile-login"
                    label="Botão entrar (barra do celular)"
                    value={draft.nav.mobileLoginLabel}
                    onChange={(v) => updateSection('nav', { mobileLoginLabel: v })}
                  />
                  <TextField
                    id="site-nav-mobile-signup"
                    label="Botão testar grátis (barra do celular)"
                    value={draft.nav.mobileSignupLabel}
                    onChange={(v) => updateSection('nav', { mobileSignupLabel: v })}
                  />
                </div>
                {actionsFor('nav')}
              </TabsContent>

              {/* SEGMENTS */}
              <TabsContent value="segments" className="mt-0 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-segments-title"
                    label="Título da faixa"
                    value={draft.segments.title}
                    onChange={(v) => updateSection('segments', { title: v })}
                  />
                  <TextField
                    id="site-segments-subtitle"
                    label="Texto de apoio"
                    value={draft.segments.subtitle}
                    onChange={(v) => updateSection('segments', { subtitle: v })}
                  />
                </div>
                <RecordListEditor<SegmentItemConfig>
                  label="Segmentos"
                  items={draft.segments.items}
                  onChange={(items) => updateSection('segments', { items })}
                  fields={SEGMENT_FIELDS}
                  newItem={() => ({ title: '', text: '' })}
                  addLabel="Adicionar segmento"
                  itemTitle={(item, index) => item.title || `Segmento ${index + 1}`}
                />
                {actionsFor('segments')}
              </TabsContent>

              {/* MODULES */}
              <TabsContent value="modules" className="mt-0 space-y-5">
                <TextField
                  id="site-modules-badge"
                  label="Selo da seção"
                  value={draft.modules.badge}
                  onChange={(v) => updateSection('modules', { badge: v })}
                />
                <TextField
                  id="site-modules-title"
                  label="Título"
                  value={draft.modules.title}
                  onChange={(v) => updateSection('modules', { title: v })}
                />
                <TextField
                  id="site-modules-description"
                  label="Descrição"
                  value={draft.modules.description}
                  onChange={(v) => updateSection('modules', { description: v })}
                  multiline
                  rows={3}
                />
                <RecordListEditor<ModuleCardConfig>
                  label="Cards de módulos"
                  items={draft.modules.cards}
                  onChange={(cards) => updateSection('modules', { cards })}
                  fields={MODULE_CARD_FIELDS}
                  newItem={() => ({ id: 'vendas', title: '', text: '' })}
                  canAdd={false}
                  canRemove={false}
                  itemTitle={(card, index) => `Card ${index + 1} · ${card.id}`}
                  hint="A ordem e a ilustração de cada card são fixas; edite apenas título e texto."
                />
                {actionsFor('modules')}
              </TabsContent>

              {/* GLOSSARY */}
              <TabsContent value="glossary" className="mt-0 space-y-5">
                <TextField
                  id="site-glossary-badge"
                  label="Selo da seção"
                  value={draft.glossary.badge}
                  onChange={(v) => updateSection('glossary', { badge: v })}
                />
                <TextField
                  id="site-glossary-title"
                  label="Título"
                  value={draft.glossary.title}
                  onChange={(v) => updateSection('glossary', { title: v })}
                />
                <TextField
                  id="site-glossary-description"
                  label="Descrição"
                  value={draft.glossary.description}
                  onChange={(v) => updateSection('glossary', { description: v })}
                  multiline
                  rows={3}
                />
                <RecordListEditor<GlossaryItem>
                  label="Termos do glossário"
                  items={draft.glossary.items}
                  onChange={(items) => updateSection('glossary', { items })}
                  fields={GLOSSARY_FIELDS}
                  newItem={() => ({ term: '', description: '', group: 'cadastros' })}
                  addLabel="Adicionar termo"
                  itemTitle={(item, index) => item.term || `Termo ${index + 1}`}
                  hint="As abas são fixas (Cadastros e estoque, Vendas, Atendimento, Financeiro e Gestão)."
                />
                {actionsFor('glossary')}
              </TabsContent>

              {/* SYSTEM */}
              <TabsContent value="system" className="mt-0 space-y-5">
                <TextField
                  id="site-system-badge"
                  label="Selo da seção"
                  value={draft.system.badge}
                  onChange={(v) => updateSection('system', { badge: v })}
                />
                <TextField
                  id="site-system-title"
                  label="Título"
                  value={draft.system.title}
                  onChange={(v) => updateSection('system', { title: v })}
                />
                <TextField
                  id="site-system-description"
                  label="Descrição"
                  value={draft.system.description}
                  onChange={(v) => updateSection('system', { description: v })}
                  multiline
                  rows={3}
                />
                <div className="grid gap-5 sm:grid-cols-2">
                  <StringListEditor
                    label="Chips à esquerda"
                    items={draft.system.modulesLeft}
                    onChange={(items) => updateSection('system', { modulesLeft: items })}
                  />
                  <StringListEditor
                    label="Chips à direita"
                    items={draft.system.modulesRight}
                    onChange={(items) => updateSection('system', { modulesRight: items })}
                  />
                </div>
                <div className="rounded-xl border bg-muted/20 p-4 space-y-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Card central</p>
                  <TextField
                    id="site-system-base-title"
                    label="Título do card central"
                    value={draft.system.baseTitle}
                    onChange={(v) => updateSection('system', { baseTitle: v })}
                  />
                  <TextField
                    id="site-system-base-text"
                    label="Texto do card central"
                    value={draft.system.baseText}
                    onChange={(v) => updateSection('system', { baseText: v })}
                    multiline
                    rows={2}
                  />
                  <StringListEditor
                    label="Etiquetas do card central"
                    items={draft.system.baseTags}
                    onChange={(items) => updateSection('system', { baseTags: items })}
                    addLabel="Adicionar etiqueta"
                  />
                </div>
                <RecordListEditor<PillarConfig>
                  label="Pilares"
                  items={draft.system.pillars}
                  onChange={(items) => updateSection('system', { pillars: items })}
                  fields={PILLAR_FIELDS}
                  newItem={() => ({ title: '', text: '' })}
                  addLabel="Adicionar pilar"
                  itemTitle={(item, index) => item.title || `Pilar ${index + 1}`}
                  hint="Os ícones seguem a ordem dos pilares (base, ativação e acesso)."
                />
                {actionsFor('system')}
              </TabsContent>

              {/* PRICING */}
              <TabsContent value="pricing" className="mt-0 space-y-5">
                <TextField
                  id="site-pricing-badge"
                  label="Selo da seção"
                  value={draft.pricing.badge}
                  onChange={(v) => updatePricing({ badge: v })}
                />
                <TextField
                  id="site-pricing-title"
                  label="Título"
                  value={draft.pricing.title}
                  onChange={(v) => updatePricing({ title: v })}
                />
                <TextField
                  id="site-pricing-description"
                  label="Descrição"
                  value={draft.pricing.description}
                  onChange={(v) => updatePricing({ description: v })}
                  multiline
                  rows={3}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-pricing-cycle-hint"
                    label="Texto de apoio do seletor de ciclo"
                    value={draft.pricing.cycleHint}
                    onChange={(v) => updatePricing({ cycleHint: v })}
                    multiline
                    rows={2}
                  />
                  <TextField
                    id="site-pricing-featured"
                    label="Selo do plano em destaque"
                    value={draft.pricing.featuredBadge}
                    onChange={(v) => updatePricing({ featuredBadge: v })}
                  />
                  <TextField
                    id="site-pricing-youcan-label"
                    label="Título da lista de recursos do plano"
                    value={draft.pricing.youCanLabel}
                    onChange={(v) => updatePricing({ youCanLabel: v })}
                  />
                  <TextField
                    id="site-pricing-compare-link"
                    label="Link 'ver todos os recursos'"
                    value={draft.pricing.compareLinkLabel}
                    onChange={(v) => updatePricing({ compareLinkLabel: v })}
                  />
                  <TextField
                    id="site-pricing-addon-title"
                    label="Título da opção de notas fiscais"
                    value={draft.pricing.addonTitle}
                    onChange={(v) => updatePricing({ addonTitle: v })}
                  />
                  <TextField
                    id="site-pricing-addon-text"
                    label="Texto da opção de notas fiscais"
                    value={draft.pricing.addonText}
                    onChange={(v) => updatePricing({ addonText: v })}
                    hint="Use {preco_notas} para inserir o preço do módulo."
                  />
                </div>
                <TextField
                  id="site-pricing-footnote"
                  label="Nota de rodapé dos planos"
                  value={draft.pricing.footnote}
                  onChange={(v) => updatePricing({ footnote: v })}
                  multiline
                  rows={3}
                  hint="Use {preco_notas} para inserir o preço do módulo de notas fiscais."
                />

                <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Módulo de notas fiscais (bloco abaixo dos planos)
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="site-pricing-notas-title"
                      label="Título do bloco"
                      value={draft.pricing.notas.title}
                      onChange={(v) => updateNotas({ title: v })}
                    />
                    <TextField
                      id="site-pricing-notas-title-suffix"
                      label="Complemento do título"
                      value={draft.pricing.notas.titleSuffix}
                      onChange={(v) => updateNotas({ titleSuffix: v })}
                    />
                  </div>
                  <TextField
                    id="site-pricing-notas-offer"
                    label="Oferta em destaque"
                    value={draft.pricing.notas.offer}
                    onChange={(v) => updateNotas({ offer: v })}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                      id="site-pricing-notas-summary"
                      label="Resumo"
                      value={draft.pricing.notas.summary}
                      onChange={(v) => updateNotas({ summary: v })}
                    />
                    <TextField
                      id="site-pricing-notas-coverage"
                      label="Título da lista 'o módulo cobre'"
                      value={draft.pricing.notas.coverageTitle}
                      onChange={(v) => updateNotas({ coverageTitle: v })}
                    />
                  </div>
                  <TextField
                    id="site-pricing-notas-note"
                    label="Texto explicativo"
                    value={draft.pricing.notas.note}
                    onChange={(v) => updateNotas({ note: v })}
                    multiline
                    rows={2}
                  />
                  <StringListEditor
                    label="O que o módulo cobre"
                    items={draft.pricing.notas.types}
                    onChange={(types) => updateNotas({ types })}
                    addLabel="Adicionar item"
                  />
                </div>

                <div className="space-y-4">
                  <p className="text-sm font-semibold">Planos</p>
                  {PUBLIC_PLAN_SLUGS.map((slug) => {
                    const plan = draft.pricing.plans[slug];
                    return (
                      <div key={slug} className="space-y-4 rounded-xl border bg-muted/20 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Plano {plan.name || slug}
                        </p>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <TextField
                            id={`site-plan-${slug}-name`}
                            label="Nome do plano"
                            value={plan.name}
                            onChange={(v) => updatePlan(slug, { name: v })}
                          />
                          <TextField
                            id={`site-plan-${slug}-cta`}
                            label="Texto do botão do plano"
                            value={plan.ctaLabel}
                            onChange={(v) => updatePlan(slug, { ctaLabel: v })}
                          />
                        </div>
                        <TextField
                          id={`site-plan-${slug}-tagline`}
                          label="Descrição curta"
                          value={plan.tagline}
                          onChange={(v) => updatePlan(slug, { tagline: v })}
                        />
                        <StringListEditor
                          label="O que o cliente pode fazer"
                          items={plan.youCan}
                          onChange={(items) => updatePlan(slug, { youCan: items })}
                          addLabel="Adicionar recurso"
                        />
                        <TextField
                          id={`site-plan-${slug}-not-included-label`}
                          label="Título do bloco de itens não incluídos"
                          value={plan.notIncludedLabel}
                          onChange={(v) => updatePlan(slug, { notIncludedLabel: v })}
                        />
                        <StringListEditor
                          label="Itens não incluídos"
                          items={plan.notIncluded}
                          onChange={(items) => updatePlan(slug, { notIncluded: items })}
                          addLabel="Adicionar item"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-4 rounded-xl border bg-muted/20 p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Tabela de comparação
                  </p>
                  <TextField
                    id="site-pricing-compare-title"
                    label="Título da comparação"
                    value={draft.pricing.compareTitle}
                    onChange={(v) => updatePricing({ compareTitle: v })}
                  />
                  <TextField
                    id="site-pricing-compare-description"
                    label="Descrição da comparação"
                    value={draft.pricing.compareDescription}
                    onChange={(v) => updatePricing({ compareDescription: v })}
                    multiline
                    rows={2}
                  />
                  <RecordListEditor<PlanComparisonRow>
                    label="Linhas da comparação"
                    items={draft.pricing.comparisonRows}
                    onChange={(comparisonRows) => updatePricing({ comparisonRows })}
                    fields={comparisonFieldsFor(draft.pricing)}
                    newItem={() => ({ feature: '', mei: '', bronze: '', prata: '', ouro: '' })}
                    addLabel="Adicionar linha"
                    itemTitle={(row, index) => row.feature || `Linha ${index + 1}`}
                    hint="Use — (travessão) para indicar recurso não incluído no plano."
                  />
                  <StringListEditor
                    label="Notas abaixo da tabela"
                    items={draft.pricing.comparisonNotes}
                    onChange={(comparisonNotes) => updatePricing({ comparisonNotes })}
                    addLabel="Adicionar nota"
                  />
                </div>
                {actionsFor('pricing')}
              </TabsContent>

              {/* FAQ */}
              <TabsContent value="faq" className="mt-0 space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-faq-eyebrow"
                    label="Rótulo acima do título"
                    value={draft.faq.eyebrow}
                    onChange={(v) => updateSection('faq', { eyebrow: v })}
                  />
                  <TextField
                    id="site-faq-cta"
                    label="Texto do botão"
                    value={draft.faq.ctaLabel}
                    onChange={(v) => updateSection('faq', { ctaLabel: v })}
                  />
                </div>
                <TextField
                  id="site-faq-title"
                  label="Título"
                  value={draft.faq.title}
                  onChange={(v) => updateSection('faq', { title: v })}
                />
                <TextField
                  id="site-faq-description"
                  label="Descrição"
                  value={draft.faq.description}
                  onChange={(v) => updateSection('faq', { description: v })}
                  multiline
                  rows={3}
                />
                <RecordListEditor<LandingFaqConfig['items'][number]>
                  label="Perguntas e respostas"
                  items={draft.faq.items}
                  onChange={(items) => updateSection('faq', { items })}
                  fields={FAQ_FIELDS}
                  newItem={() => ({ question: '', answer: '' })}
                  addLabel="Adicionar pergunta"
                  itemTitle={(item, index) => item.question || `Pergunta ${index + 1}`}
                />
                {actionsFor('faq')}
              </TabsContent>

              {/* CTA */}
              <TabsContent value="cta" className="mt-0 space-y-5">
                <TextField
                  id="site-cta-badge"
                  label="Selo da chamada"
                  value={draft.cta.badge}
                  onChange={(v) => updateSection('cta', { badge: v })}
                />
                <TextField
                  id="site-cta-title"
                  label="Título"
                  value={draft.cta.title}
                  onChange={(v) => updateSection('cta', { title: v })}
                />
                <TextField
                  id="site-cta-description"
                  label="Descrição"
                  value={draft.cta.description}
                  onChange={(v) => updateSection('cta', { description: v })}
                  multiline
                  rows={3}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-cta-primary"
                    label="Botão principal"
                    value={draft.cta.ctaLabel}
                    onChange={(v) => updateSection('cta', { ctaLabel: v })}
                  />
                  <TextField
                    id="site-cta-secondary"
                    label="Link secundário (entrar)"
                    value={draft.cta.secondaryLabel}
                    onChange={(v) => updateSection('cta', { secondaryLabel: v })}
                  />
                </div>
                {actionsFor('cta')}
              </TabsContent>

              {/* FOOTER */}
              <TabsContent value="footer" className="mt-0 space-y-5">
                <TextField
                  id="site-footer-description"
                  label="Descrição ao lado da logo"
                  value={draft.footer.description}
                  onChange={(v) => updateSection('footer', { description: v })}
                  multiline
                  rows={3}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-footer-product-title"
                    label="Título da coluna de links"
                    value={draft.footer.productTitle}
                    onChange={(v) => updateSection('footer', { productTitle: v })}
                  />
                  <TextField
                    id="site-footer-access-title"
                    label="Título da coluna de acesso"
                    value={draft.footer.accessTitle}
                    onChange={(v) => updateSection('footer', { accessTitle: v })}
                  />
                </div>
                <RecordListEditor<NavLinkConfig>
                  label="Links da coluna de produto"
                  items={draft.footer.productLinks}
                  onChange={(productLinks) => updateSection('footer', { productLinks })}
                  fields={LINK_FIELDS}
                  newItem={() => ({ label: '', href: '' })}
                  addLabel="Adicionar link"
                  itemTitle={(link) => link.label || 'Novo link'}
                />
                <div className="grid gap-4 sm:grid-cols-3">
                  <TextField
                    id="site-footer-login"
                    label="Link entrar no sistema"
                    value={draft.footer.loginLabel}
                    onChange={(v) => updateSection('footer', { loginLabel: v })}
                  />
                  <TextField
                    id="site-footer-signup"
                    label="Link criar minha conta"
                    value={draft.footer.signupLabel}
                    onChange={(v) => updateSection('footer', { signupLabel: v })}
                  />
                  <TextField
                    id="site-footer-password"
                    label="Link recuperar senha"
                    value={draft.footer.passwordLabel}
                    onChange={(v) => updateSection('footer', { passwordLabel: v })}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-footer-copyright"
                    label="Direitos autorais"
                    value={draft.footer.copyright}
                    onChange={(v) => updateSection('footer', { copyright: v })}
                    hint="Use {ano} para inserir o ano atual automaticamente."
                  />
                  <TextField
                    id="site-footer-tagline"
                    label="Frase final"
                    value={draft.footer.tagline}
                    onChange={(v) => updateSection('footer', { tagline: v })}
                  />
                </div>
                {actionsFor('footer')}
              </TabsContent>

              {/* CONTACT */}
              <TabsContent value="contact" className="mt-0 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <TextField
                    id="site-contact-whatsapp"
                    label="WhatsApp (com DDD e DDI)"
                    value={draft.contact.whatsapp}
                    onChange={(v) => updateSection('contact', { whatsapp: v })}
                    placeholder="5511999999999"
                  />
                  <TextField
                    id="site-contact-email"
                    label="E-mail de contato"
                    value={draft.contact.email}
                    onChange={(v) => updateSection('contact', { email: v })}
                    placeholder="contato@seudominio.com"
                  />
                  <TextField
                    id="site-contact-instagram"
                    label="Instagram"
                    value={draft.contact.instagram}
                    onChange={(v) => updateSection('contact', { instagram: v })}
                    placeholder="@seuperfil"
                  />
                  <TextField
                    id="site-contact-address"
                    label="Endereço / localização"
                    value={draft.contact.address}
                    onChange={(v) => updateSection('contact', { address: v })}
                    placeholder="Cidade, Estado"
                  />
                </div>
                {actionsFor('contact')}
              </TabsContent>
            </CardContent>
          </Card>
        </div>
      </Tabs>
    </div>
  );
}
