import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { groupGlossaryItems, type GlossaryItem } from '@/lib/plan-catalog';
import { cn } from '@/lib/utils';

interface GlossaryTabsProps {
  items: GlossaryItem[];
  className?: string;
}

/**
 * Glossário da Landing dividido em abas por categoria: a seção mantém sempre
 * a mesma altura, mostrando apenas os termos da categoria escolhida.
 */
export function GlossaryTabs({ items, className }: GlossaryTabsProps) {
  const groups = groupGlossaryItems(items);
  if (groups.length === 0) return null;

  return (
    <Tabs defaultValue={groups[0].id} className={cn('w-full', className)}>
      <div className="flex justify-center">
        <TabsList className="h-auto max-w-full justify-start gap-1 overflow-x-auto rounded-xl border border-emerald-950/10 bg-white p-1 shadow-sm">
          {groups.map((group) => (
            <TabsTrigger
              key={group.id}
              value={group.id}
              className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition-colors hover:bg-emerald-50 data-[state=active]:bg-[#06231a] data-[state=active]:text-white data-[state=active]:shadow-none sm:px-4 sm:text-sm"
            >
              {group.label}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>

      {groups.map((group) => (
        <TabsContent key={group.id} value={group.id} className="mt-5">
          <div className="grid gap-x-10 gap-y-6 rounded-2xl border border-emerald-950/[0.07] bg-white p-5 shadow-[0_18px_45px_-38px_rgba(3,20,15,0.45)] sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
            {group.items.map((item) => (
              <div key={item.term}>
                <h3 className="text-sm font-semibold text-[#06231a] sm:text-[0.95rem]">{item.term}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </TabsContent>
      ))}
    </Tabs>
  );
}
