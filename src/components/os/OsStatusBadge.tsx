import { cn } from "@/lib/utils";
import { getStatusLabel } from "./StatusPipeline";

/**
 * Status da OS em formato de pílula.
 *
 * Padrão da referência: a maioria dos status é **verde cheio com texto branco em
 * negrito**; os status de espera (aguardando diagnóstico/aprovação/peça) ficam em
 * **verde claro com texto verde**; cancelada usa o vermelho.
 */
type Tone = "solid" | "soft" | "danger";

const TONES: Record<Tone, string> = {
  solid: "bg-primary text-primary-foreground",
  soft: "bg-secondary text-secondary-foreground",
  danger: "bg-destructive text-destructive-foreground",
};

const STATUS_TONE: Record<string, Tone> = {
  aguardando_diagnostico: "soft",
  aguardando_aprovacao: "soft",
  aguardando_peca: "soft",
  cancelada: "danger",
};

export function OsStatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = STATUS_TONE[status] ?? "solid";
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center whitespace-nowrap rounded-full px-3 py-1 text-xs font-bold",
        TONES[tone],
        className,
      )}
    >
      {getStatusLabel(status)}
    </span>
  );
}
