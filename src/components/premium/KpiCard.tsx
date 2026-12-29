import { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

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
  /** Durante a carga mostra placeholder, nunca zero. */
  loading?: boolean;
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
export function KpiCard({ label, value, trend, color, onClick, className, loading }: KpiCardProps) {
  const textoValor = String(value);
  const tamanhoValor = textoValor.length > 16 ? 'text-lg sm:text-xl' : textoValor.length > 12 ? 'text-xl sm:text-2xl' : 'text-2xl';
  return (
    <div
      className={cn(
        'min-w-0 rounded-2xl border border-emerald-950/[0.07] bg-card p-4 text-card-foreground shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)]',
        onClick && 'cursor-pointer transition-all duration-300 hover:-translate-y-0.5 hover:border-emerald-600/25 hover:shadow-[0_34px_70px_-34px_rgba(4,120,87,0.4)]',
        className,
      )}
      onClick={onClick}
    >
      <p className="text-[13px] font-medium leading-snug text-muted-foreground">{label}</p>
      {loading ? (
        <Skeleton className="mt-2 h-7 w-24" aria-label="Carregando indicador" />
      ) : (
        <p title={textoValor} className={cn('mt-1.5 whitespace-nowrap font-bold leading-none tabular-nums tracking-tight text-foreground', tamanhoValor)}>{value}</p>
      )}
      {!loading && trend && (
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
