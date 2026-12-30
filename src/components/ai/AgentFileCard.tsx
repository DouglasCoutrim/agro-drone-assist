import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { CopilotFile } from "@/lib/copilot-chat";

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} KB`;
  return `${(bytes / (1024 * 1024)).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
}

function expiryLabel(expiraEm: string): string {
  const date = new Date(expiraEm);
  if (Number.isNaN(date.getTime())) return "Link temporário para baixar.";
  const hora = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `Link vale até ${hora}. Se expirar, peça o arquivo de novo.`;
}

/** Cartão de arquivo do Copiloto: nome, formato, tamanho e baixar. */
export function AgentFileCard({ arquivo }: { arquivo: CopilotFile }) {
  const isPdf = arquivo.formato === "pdf";
  const Icon = isPdf ? FileText : FileSpreadsheet;
  return (
    <section
      aria-label={`Arquivo ${isPdf ? "PDF" : "CSV"} para baixar`}
      className="overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-sm"
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="break-all text-sm font-bold text-foreground">{arquivo.nome}</h3>
          <p className="text-sm text-muted-foreground">
            {isPdf ? "PDF" : "CSV"} · {formatFileSize(arquivo.tamanho_bytes)} · {arquivo.linhas} registro(s)
            {arquivo.limitado && arquivo.total_linhas > arquivo.linhas
              ? ` de ${arquivo.total_linhas} encontrados`
              : ""}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">{expiryLabel(arquivo.expira_em)}</p>
        </div>
      </div>
      <div className="px-4 pb-4">
        <Button asChild className="min-h-11 w-full sm:w-auto">
          <a href={arquivo.url} download={arquivo.nome} target="_blank" rel="noreferrer">
            <Download className="h-4 w-4" aria-hidden="true" />
            Baixar {isPdf ? "PDF" : "CSV"}
          </a>
        </Button>
      </div>
    </section>
  );
}
