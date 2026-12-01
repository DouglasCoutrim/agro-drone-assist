import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  label: string;
  value: string | number;
  trend?: { value: number; label: string } | string;
  /** Mantido por compatibilidade: o padrão atual não exibe ícone no indicador. */
  icon?: LucideIcon;
  color?: 'blue' | 'green' | 'yellow' | 'red' | 'purple' | 'orange';
  onClick?: () => void;
  className?: string;
  delay?: number;
}

// Cor do rodapé do indicador (linha pequena abaixo do valor). Sempre por token,
// para o tema escuro continuar legível.
const toneText: Record<string, string> = {
  green: 'text-vc-green',
  blue: 'text-vc-blue',
  yellow: 'text-vc-amber',
  orange: 'text-vc-amber',
  purple: 'text-[hsl(var(--kp-tx))]',
  red: 'text-destructive',
};

/**
 * Indicador de topo das telas: rótulo em cinza, valor em destaque e uma linha
 * de apoio colorida. Sem ícone e sem fundo tonal — cartão branco com borda,
 * igual às demais superfícies do sistema.
 */
export function KpiCard({ label, value, trend, color, onClick, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-xl border border-border bg-card p-4 text-card-foreground shadow-sm',
        onClick && 'cursor-pointer transition-colors hover:border-primary/30',
        className,
      )}
      onClick={onClick}
    >
      <p className="text-[13px] font-medium leading-snug text-muted-foreground">{label}</p>
      <p className="mt-1.5 break-words text-2xl font-bold leading-none tabular-nums tracking-tight text-foreground">{value}</p>
      {trend && (
        <p className={cn('mt-1.5 text-xs', color ? toneText[color] : 'text-muted-foreground')}>
          {typeof trend === 'string' ? (
            trend
          ) : (
            <>
              <span className={trend.value >= 0 ? 'text-vc-green' : 'text-destructive'}>
                {trend.value >= 0 ? '↑' : '↓'} {Math.abs(trend.value)}%
              </span>{' '}
              {trend.label}
            </>
          )}
        </p>
      )}
    </div>
  );
}
