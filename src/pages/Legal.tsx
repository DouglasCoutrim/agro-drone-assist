import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LivreOSLogo } from '@/components/brand/LivreOSLogo';
import { useSiteConfig } from '@/hooks/useSiteConfig';
import { instagramUrl, whatsappUrl } from '@/lib/site-config';
import {
  EMPRESA_DADOS_PENDENTES,
  LEGAL_ATUALIZADO_EM,
  LEGAL_DOCUMENTS,
  legalDocument,
  type LegalSlug,
} from '@/lib/legal-content';
import { cn } from '@/lib/utils';

/**
 * Página pública dos documentos de confiança (privacidade, termos, reembolso,
 * cookies, descadastro e exclusão). O texto mora em `src/lib/legal-content.ts`;
 * os contatos vêm do painel (`site_config`), sem dado inventado no código.
 */
export default function Legal({ slug }: { slug: LegalSlug }) {
  const doc = legalDocument(slug);
  const { contact } = useSiteConfig();
  const whatsappHref = whatsappUrl(contact.whatsapp);
  const instagramHref = instagramUrl(contact.instagram);

  useEffect(() => {
    document.title = `${doc.title} | LivreOS`;
  }, [doc.title]);

  const pendente = (valor: string | null) => valor ?? 'A preencher pela empresa responsável';

  return (
    <div className="min-h-screen bg-background text-foreground">
      <a
        href="#conteudo-legal"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Pular para o conteúdo
      </a>

      <header className="border-b border-white/[0.06] bg-[#03140f]">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between gap-4 px-5 sm:px-8">
          <Link to="/landing" aria-label="LivreOS - início" className="flex shrink-0 items-center">
            <LivreOSLogo size="sm" tone="onDark" />
          </Link>
          <Link to="/landing" className="text-sm font-medium text-emerald-50/80 transition-colors hover:text-white">
            Voltar ao site
          </Link>
        </div>
      </header>

      <main id="conteudo-legal" className="mx-auto max-w-4xl px-5 py-10 sm:px-8 sm:py-14">
        <nav aria-label="Documentos de confiança" className="flex flex-wrap gap-2">
          {LEGAL_DOCUMENTS.map((item) => (
            <Link
              key={item.slug}
              to={item.path}
              aria-current={item.slug === slug ? 'page' : undefined}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors',
                item.slug === slug
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {item.title}
            </Link>
          ))}
        </nav>

        <h1 className="mt-8 text-3xl font-bold tracking-tight sm:text-4xl">{doc.title}</h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-muted-foreground">{doc.summary}</p>
        <p className="mt-2 text-sm text-muted-foreground">Atualizado em {LEGAL_ATUALIZADO_EM}.</p>

        <div className="mt-10 space-y-10">
          {doc.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-lg font-semibold tracking-tight">{section.title}</h2>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph.slice(0, 40)} className="mt-3 text-sm leading-7 text-muted-foreground sm:text-base">
                  {paragraph}
                </p>
              ))}
              {section.bullets && (
                <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-muted-foreground sm:text-base">
                  {section.bullets.map((bullet) => (
                    <li key={bullet.slice(0, 40)}>{bullet}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          <section aria-labelledby="dados-empresa" className="rounded-2xl border border-border bg-card p-6">
            <h2 id="dados-empresa" className="text-lg font-semibold tracking-tight">
              Dados da empresa
            </h2>
            <dl className="mt-4 space-y-2 text-sm leading-6">
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Produto:</dt>
                <dd className="text-muted-foreground">LivreOS — sistema de gestão para empresas</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Site:</dt>
                <dd className="text-muted-foreground">www.livreos.net</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Razão social:</dt>
                <dd className="text-muted-foreground">{pendente(EMPRESA_DADOS_PENDENTES.razaoSocial)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">CNPJ:</dt>
                <dd className="text-muted-foreground">{pendente(EMPRESA_DADOS_PENDENTES.cnpj)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Porte:</dt>
                <dd className="text-muted-foreground">{pendente(EMPRESA_DADOS_PENDENTES.porte)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Data de abertura:</dt>
                <dd className="text-muted-foreground">{pendente(EMPRESA_DADOS_PENDENTES.abertura)}</dd>
              </div>
              <div className="flex flex-wrap gap-x-2">
                <dt className="font-semibold">Endereço:</dt>
                <dd className="text-muted-foreground">{pendente(EMPRESA_DADOS_PENDENTES.endereco)}</dd>
              </div>
              {contact.email && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-semibold">E-mail:</dt>
                  <dd>
                    <a href={`mailto:${contact.email}`} className="font-medium text-primary underline-offset-4 hover:underline">
                      {contact.email}
                    </a>
                  </dd>
                </div>
              )}
              {whatsappHref && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-semibold">WhatsApp:</dt>
                  <dd>
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {contact.whatsapp}
                    </a>
                  </dd>
                </div>
              )}
              {instagramHref && (
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-semibold">Instagram:</dt>
                  <dd>
                    <a
                      href={instagramHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary underline-offset-4 hover:underline"
                    >
                      {contact.instagram}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Quem já é cliente também pode falar pelo menu Suporte, dentro do sistema, onde o pedido fica registrado.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
