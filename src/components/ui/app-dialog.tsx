import { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  /** Ação secundária (ex.: Cancelar) — sempre antes da primária. */
  secondaryAction?: ReactNode;
  /** Ação primária (ex.: Salvar) — sempre por último, à direita. */
  primaryAction?: ReactNode;
  className?: string;
  preventOutsideClose?: boolean;
}

/**
 * Diálogo padronizado do LivreOS: cabeçalho com título/descrição e fechar,
 * conteúdo rolável e rodapé com secundária antes e primária por último.
 * Diálogos novos usam este componente em vez de montar Dialog na mão.
 */
export function AppDialog({
  open, onOpenChange, title, description, icon, children,
  secondaryAction, primaryAction, className, preventOutsideClose,
}: AppDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn("max-w-lg", className)}
        onInteractOutside={preventOutsideClose ? (e) => e.preventDefault() : undefined}
        onEscapeKeyDown={preventOutsideClose ? (e) => e.preventDefault() : undefined}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {icon}
            {title}
          </DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto">{children}</div>
        {(secondaryAction || primaryAction) && (
          <DialogFooter>
            {secondaryAction}
            {primaryAction}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
