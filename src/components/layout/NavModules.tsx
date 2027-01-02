import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  activeHrefForPathname,
  openSectionTitles,
  sectionTitleForPathname,
  toggleManualSection,
  type NavItem,
  type NavSection,
} from './navConfig';
import { openCopilotChat } from '@/lib/copilot-chat';

const STORAGE_KEY = 'livreos:nav-tarefa-manual';

/** Grupo aberto manualmente pelo usuário, guardado no navegador. */
function lerGrupoManual(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Atalhos fixos do balcão no topo do menu: Nova OS, Nova venda, Clientes, Financeiro. */
export function NavQuickActions({ actions, onNavigate, dark }: { actions: NavItem[]; onNavigate?: () => void; dark?: boolean }) {
  const { pathname } = useLocation();
  if (actions.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-1.5" aria-label="Atalhos rápidos">
      {actions.map((action) => {
        const on = pathname === action.href;
        return (
          <Link
            key={action.href}
            to={action.href}
            onClick={onNavigate}
            aria-current={on ? 'page' : undefined}
            className={cn(
              'flex min-h-11 items-center gap-2 touch-manipulation rounded-xl px-2.5 py-2 text-[13px] font-semibold transition-colors duration-75 active:scale-[0.99]',
              dark
                ? on
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                  : 'bg-sidebar-accent/70 text-sidebar-accent-foreground hover:bg-sidebar-accent'
                : on
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-primary/10 text-primary hover:bg-primary/15',
            )}
          >
            <action.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{action.title}</span>
          </Link>
        );
      })}
    </div>
  );
}

interface ModuleProps {
  section: NavSection;
  open: boolean;
  activeHref: string | null;
  onToggle: (titulo: string) => void;
  onNavigate?: () => void;
  dark?: boolean;
}

function Module({ section, open, activeHref, onToggle, onNavigate, dark }: ModuleProps) {
  const active = section.items.some((i) => i.href === activeHref);
  const Icon = section.items[0]?.icon;
  // Itens inativos com contraste mais baixo: o destaque fica para o item ativo.
  const base = dark
    ? 'text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
    : 'text-foreground/80 hover:bg-muted hover:text-foreground';

  return (
    <div className="py-0.5">
      <Button
        variant="ghost"
        className={cn(
          'h-11 w-full justify-start gap-3 rounded-lg px-3 font-medium',
          active ? (dark ? 'text-sidebar-accent-foreground' : 'text-primary') : base,
        )}
        aria-expanded={open}
        onClick={() => onToggle(section.title)}
      >
        {Icon && <Icon className="h-[18px] w-[18px]" />}
        <span className="flex-1 text-left">{section.title}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 opacity-70 transition-transform', open && 'rotate-180')} />
      </Button>
      {open && (
        <div className={cn('ml-5 mt-1 space-y-0.5 border-l pl-2', dark ? 'border-sidebar-border' : 'border-border')}>
          {section.items.map((item) => {
            const on = item.href === activeHref;
            const itemClass = cn(
              'relative h-auto min-h-11 w-full justify-start gap-2.5 whitespace-normal rounded-lg px-3 py-2 text-left text-[14px] font-normal',
              on
                ? dark
                  ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                  : 'bg-primary/10 font-semibold text-primary'
                : base,
            );
            // O Copiloto não tem página: o item do menu abre a janelinha de chat.
            if (item.feature === 'copilot') {
              return (
                <Button asChild key={item.href} variant="ghost" className={itemClass}>
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate?.();
                      openCopilotChat();
                    }}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.title}</span>
                  </button>
                </Button>
              );
            }
            return (
              <Button asChild key={item.href} variant="ghost" className={itemClass}>
                <Link to={item.href} onClick={onNavigate} aria-current={on ? 'page' : undefined}>
                  {on && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full',
                        dark ? 'bg-sidebar-primary' : 'bg-primary',
                      )}
                    />
                  )}
                  <item.icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.title}</span>
                </Link>
              </Button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Menu fixo do computador: títulos dos grupos em maiúsculas e itens sempre visíveis. */
function FlatModule({ section, activeHref }: { section: NavSection; activeHref: string | null }) {
  return (
    <div className="pt-3">
      <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/70">{section.title}</p>
      <div className="space-y-0.5">
        {section.items.map((item) => {
          const on = item.href === activeHref;
          return (
            <Link
              key={item.href}
              to={item.href}
              aria-current={on ? 'page' : undefined}
              className={cn(
                'relative flex min-h-11 touch-manipulation items-center gap-3 rounded-xl px-3 py-2 text-[14px] transition-colors duration-75 active:scale-[0.99]',
                on
                  ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground'
                  : 'text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              )}
            >
              {on && (
                <span aria-hidden="true" className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-sidebar-primary" />
              )}
              <item.icon className="h-[18px] w-[18px] shrink-0" />
              <span className="truncate">{item.title}</span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function NavModules({ sections, onNavigate, dark, flat }: { sections: NavSection[]; onNavigate?: () => void; dark?: boolean; flat?: boolean }) {
  const { pathname } = useLocation();
  const [manual, setManual] = useState<string | null>(() => lerGrupoManual());
  const activeHref = activeHrefForPathname(sections, pathname);
  const activeTitle = sectionTitleForPathname(sections, pathname);
  const abertos = openSectionTitles(sections, pathname, manual);

  useEffect(() => {
    try {
      if (manual) localStorage.setItem(STORAGE_KEY, manual);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Navegador sem armazenamento (modo privado): o menu só não lembra a escolha.
    }
  }, [manual]);

  // Acordeão de verdade: abrir um grupo fecha o outro manual; o da rota atual fica aberto.
  const alternar = useCallback(
    (titulo: string) => setManual((atual) => toggleManualSection(atual, titulo, activeTitle)),
    [activeTitle],
  );

  if (flat) return <>{sections.map((section) => <FlatModule key={section.title} section={section} activeHref={activeHref} />)}</>;

  return (
    <>
      {sections.map((section) => (
        <Module
          key={section.title}
          section={section}
          open={abertos.includes(section.title)}
          activeHref={activeHref}
          onToggle={alternar}
          onNavigate={onNavigate}
          dark={dark}
        />
      ))}
    </>
  );
}
