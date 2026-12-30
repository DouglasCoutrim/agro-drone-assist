import { AlertTriangle, TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";

/** Dados mínimos do item para o cartão do celular (Produtos e Inventário). */
export interface ItemEstoqueCardData {
  codigo: string;
  descricao: string;
  categoria: string;
  quantidade: number;
  estoque_minimo: number;
  custo_unitario: number;
  preco_venda: number;
  fornecedor?: string | null;
  localizacao?: string | null;
  finalidade?: string | null;
}

const formatBRL = (v: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);

function statusInfo(item: ItemEstoqueCardData) {
  if (item.quantidade <= 0) return { status: "Sem Estoque", classe: "bg-red-50 text-red-700", Icon: TrendingDown };
  if (item.quantidade <= item.estoque_minimo) return { status: "Baixo", classe: "bg-red-50 text-red-700", Icon: AlertTriangle };
  if (item.quantidade <= item.estoque_minimo * 1.5) return { status: "Atenção", classe: "bg-yellow-50 text-yellow-700", Icon: AlertTriangle };
  return { status: "Ok", classe: "bg-green-50 text-green-700", Icon: TrendingUp };
}

/**
 * Cartão do celular para Produtos e Peças / Inventário: descrição em
 * destaque, código e categoria como detalhe quieto, estoque e preço
 * visíveis sem rolagem lateral. Seleção e ações (alvo de 44px) são do
 * RecordList, no mesmo padrão de OS e Clientes.
 */
export function ItemEstoqueMobileCard({
  item,
  mostrarPrecoVenda,
  finalidadeRotulo,
}: {
  item: ItemEstoqueCardData;
  mostrarPrecoVenda: boolean;
  finalidadeRotulo?: string;
}) {
  const { status, classe, Icon } = statusInfo(item);
  return (
    <div className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-base font-bold leading-snug">{item.descricao}</h3>
        {mostrarPrecoVenda && (
          <p className="shrink-0 text-base font-bold tabular-nums text-green-700">
            {formatBRL(item.preco_venda)}
          </p>
        )}
      </div>
      <p className="mt-1 break-words text-sm text-muted-foreground">
        <span className="break-all font-mono">{item.codigo}</span>
        {item.categoria ? <> · {item.categoria}</> : null}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={`gap-1 ${classe}`}>
          <Icon className="h-3 w-3" /> {status}
        </Badge>
        {finalidadeRotulo && <Badge variant="outline">{finalidadeRotulo}</Badge>}
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estoque</dt>
          <dd className="font-bold tabular-nums">
            {item.quantidade} un.
            <span className="ml-1 text-xs font-normal text-muted-foreground">mín: {item.estoque_minimo}</span>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {mostrarPrecoVenda ? "Custo" : "Custo unitário"}
          </dt>
          <dd className="font-medium tabular-nums">{formatBRL(item.custo_unitario)}</dd>
        </div>
        {item.localizacao && (
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Localização</dt>
            <dd className="break-words text-muted-foreground">{item.localizacao}</dd>
          </div>
        )}
        {item.fornecedor && (
          <div className="min-w-0">
            <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fornecedor</dt>
            <dd className="break-words text-muted-foreground">{item.fornecedor}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}
