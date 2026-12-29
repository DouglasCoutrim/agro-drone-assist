import type { MouseEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ACTION_BUTTON_CLASS, ACTION_GROUP_CLASS, ACTION_ICONS, ACTION_ICON_CLASS,
  type ActionKind,
} from "@/lib/action-icons";

interface ActionIconButtonProps {
  kind: ActionKind;
  /** Sobrescreve o rótulo padrão do mapa (ex.: "Excluir cliente"). */
  label?: string;
  /** Mostra ícone + texto curto, para onde há espaço. */
  showLabel?: boolean;
  disabled?: boolean;
  className?: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
}

/**
 * Botão de ação padronizado: mesmo ícone, cor, tamanho, tooltip e
 * aria-label em todo o sistema, a partir do mapa em `action-icons.ts`.
 */
export function ActionIconButton({
  kind, label, showLabel = false, disabled, className, onClick,
}: ActionIconButtonProps) {
  const def = ACTION_ICONS[kind];
  const Icon = def.icon;
  const rotulo = label ?? def.label;
  if (showLabel) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled}
        onClick={onClick}
        aria-label={rotulo}
        title={rotulo}
        className={cn(
          "h-10 shrink-0 px-2.5 text-xs font-medium",
          def.sensitive && "text-destructive hover:text-destructive",
          className,
        )}
      >
        <Icon className={cn("mr-1.5", ACTION_ICON_CLASS, def.toneClass)} aria-hidden="true" />
        {rotulo}
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={disabled}
      onClick={onClick}
      aria-label={rotulo}
      title={rotulo}
      className={cn(ACTION_BUTTON_CLASS, className)}
    >
      <Icon className={cn(ACTION_ICON_CLASS, def.toneClass)} aria-hidden="true" />
    </Button>
  );
}

/** Conjunto de ações de linha/cartão com espaçamento único. */
export function ActionIconGroup({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(ACTION_GROUP_CLASS, className)}>{children}</div>;
}
