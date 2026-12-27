import * as AccordionPrimitive from '@radix-ui/react-accordion';
import { ChevronDown } from 'lucide-react';
import type { GlossaryItem } from '@/lib/plan-catalog';

interface GlossaryAccordionProps {
  items: GlossaryItem[];
  /** Termo exibido aberto ao carregar a página. */
  defaultOpen?: string;
}

/**
 * Glossário da landing em accordion: um item aberto por vez, em cartões
 * compactos (1 coluna no celular, 2 no tablet e 3 no desktop).
 */
export function GlossaryAccordion({ items, defaultOpen }: GlossaryAccordionProps) {
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible
      defaultValue={defaultOpen}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {items.map((item) => (
        <AccordionPrimitive.Item
          key={item.term}
          value={item.term}
          className="group h-fit rounded-2xl border border-emerald-950/[0.07] bg-white shadow-[0_18px_45px_-38px_rgba(3,20,15,0.45)] transition-colors data-[state=open]:border-emerald-600/30"
        >
          <AccordionPrimitive.Header className="flex">
            <AccordionPrimitive.Trigger className="flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left text-sm font-semibold text-[#06231a] transition-colors hover:bg-emerald-50/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 sm:text-[0.95rem]">
              <span>{item.term}</span>
              <ChevronDown
                aria-hidden
                className="h-4 w-4 shrink-0 text-emerald-600 transition-transform duration-200 group-data-[state=open]:rotate-180"
              />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down">
            <p className="px-4 pb-4 text-sm leading-6 text-slate-600">{item.description}</p>
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
    </AccordionPrimitive.Root>
  );
}
