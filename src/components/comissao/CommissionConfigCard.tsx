"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AlertTriangle, BadgeDollarSign, Info } from "lucide-react";
import { useNfseAliquota } from "@/hooks/useNfseAliquota";

/**
 * Regra da comissão: a base é o valor dos serviços da OS (peças e desconto do cabeçalho não
 * entram) e o imposto vem de `nfe_config.nfse_aliquota` (aba fiscal), aplicado só em OS com
 * nota emitida — como ele sai antes da divisão, metade é absorvida pela loja e metade pelo
 * técnico. A antiga "taxa sem nota" (empresa_config.commission_no_note_fee, padrão 3,5%) foi
 * retirada da regra: não há mais campo para configurar, porque não existe mais desconto em OS
 * sem nota.
 */
export function CommissionConfigCard() {
  const aliquota = useNfseAliquota();

  return (
    <Card className="shadow-soft max-w-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BadgeDollarSign className="h-5 w-5 text-primary" />
          Comissão dos técnicos
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          A comissão é: valor dos serviços − imposto da nota − custo do serviço repassado, dividido 50% entre
          empresa e técnico. As peças e o desconto dado no cabeçalho da OS não entram nessa conta.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
          <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            <Info className="h-3.5 w-3.5" />
            OS sem nota fiscal
          </p>
          <p className="text-sm font-semibold">Sem desconto</p>
          <p className="pt-1 text-xs text-muted-foreground">
            Quando a OS é concluída sem nota, a parte do técnico não sofre nenhuma taxa — ele recebe a metade
            exata do saldo. Havia antes um desconto de 3,5% sobre a parte do técnico nesse caso, e ele foi
            retirado da regra.
          </p>
        </div>

        <div className="space-y-1 rounded-lg border border-border bg-muted/30 p-3">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Alíquota do imposto (ISS)
          </p>
          <p className="text-sm font-semibold">
            {aliquota === null ? "Não configurada" : `${aliquota.toLocaleString("pt-BR")}%`}
          </p>
          <p className="flex items-start gap-1.5 pt-1 text-xs text-amber-600">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Esta alíquota é lida da configuração fiscal (Alíquota ISS em Configuração fiscal) e é a
            única fonte do imposto da comissão — só é aplicada em OS com nota emitida.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
