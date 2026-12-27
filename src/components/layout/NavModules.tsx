import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { NavSection } from './navConfig';
import { openCopilotChat } from '@/lib/copilot-chat';

const STORAGE_KEY = 'livreos:nav-grupos-abertos';

/** Grupos que o usuário abriu ou fechou ficam guardados no navegador. */
function lerGruposSalvos(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

interface ModuleProps {
  section: NavSection;
  open: boolean;
  onToggle: (titulo: string, aberto: boolean) => void;
  onNavigate?: () => void;
  dark?: boolean;
}

function Module({ section, open, onToggle, onNavigate, dark }: ModuleProps) {
  const { pathname } = useLocation();
  const active = section.items.some(i => i.href === pathname);
  const Icon = section.items[0]?.icon;
  // Itens inativos com contraste mais baixo: o destaque fica para o item ativo.
  const base = dark
    ? 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
    : 'text-foreground/80 hover:bg-muted hover:text-foreground';

  return (
    <div className="py-0.5">
      <Button
        variant="ghost"
        className={cn(
          'h-10 w-full justify-start gap-3 rounded-lg px-3 font-medium',
          active ? (dark ? 'text-sidebar-accent-foreground' : 'text-primary') : base,
        )}
        aria-expanded={open}
        onClick={() => onToggle(section.title, open)}
      >
        {Icon && <Icon className="h-[18px] w-[18px]" />}
        <span className="flex-1 text-left">{section.title}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 opacity-70 transition-transform', open && 'rotate-180')} />
      </Button>
      {open && (
        <div className={cn('ml-5 mt-1 space-y-0.5 border-l pl-2', dark ? 'border-sidebar-border' : 'border-border')}>
          {section.items.map(item => {
            const on = pathname === item.href;
            const itemClass = cn(
              'relative h-auto min-h-9 w-full justify-start whitespace-normal rounded-lg px-3 py-2 text-left text-[13px] font-normal',
              on
                ? dark
                  ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                  : 'bg-primary/10 font-semibold text-primary'
                : base,
            );
            // O Copiloto não tem página: o item do menu abre a janelinha de chat.
            if (item.feature === 'copilot') {
              return (
                <Button
                  asChild
                  key={item.href}
                  variant="ghost"
                  className={itemClass}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate?.();
                      openCopilotChat();
                    }}
                  >
                    {item.title}
                  </button>
                </Button>
              );
            }
            return (
              <Button
                asChild
                key={item.href}
                variant="ghost"
                className={itemClass}
              >
                <Link to={item.href} onClick={onNavigate}>
                  {on && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        'absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full',
                        dark ? 'bg-sidebar-primary' : 'bg-primary',
                      )}
                    />
                  )}
                  {item.title}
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
function FlatModule({ section }: { section: NavSection }) {
  const { pathname } = useLocation();
  return (
    <div className="pt-3">
      <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60">{section.title}</p>
      <div className="space-y-0.5">
        {section.items.map(item => {
          const on = pathname === item.href;
          return (
            <Link key={item.href} to={item.href}
              className={cn('relative flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] transition-colors',
                on ? 'bg-sidebar-accent font-semibold text-sidebar-accent-foreground' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground')}>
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
  const [grupos, setGrupos] = useState<Record<string, boolean>>(() => lerGruposSalvos());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(grupos));
    } catch {
      // Navegador sem armazenamento (modo privado): o menu só não lembra a escolha.
    }
  }, [grupos]);

  const alternar = useCallback((titulo: string, aberto: boolean) => {
    setGrupos(atual => ({ ...atual, [titulo]: !aberto }));
  }, []);

  if (flat) return <>{sections.map(section => <FlatModule key={section.title} section={section} />)}</>;

  // O grupo do item ativo abre sozinho; a escolha do usuário, quando existe, manda.
  // A chave é só o título da seção — trocar de rota não remonta os grupos.
  return (
    <>
      {sections.map(section => (
        <Module
          key={section.title}
          section={section}
          open={grupos[section.title] ?? section.items.some(i => i.href === pathname)}
          onToggle={alternar}
          onNavigate={onNavigate}
          dark={dark}
        />
      ))}
    </>
  );
}
