import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { HostLink } from "@/components/routing/HostLink";
import { AlertTriangle, LogOut, ExternalLink, RefreshCw } from "lucide-react";
import { formatDate } from "@/lib/formatters";

export default function MensalidadeAtraso() {
  const { signOut } = useAuth();
  const { organization, loading: orgLoading } = useOrganization();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const carregarFaturas = useCallback(async () => {
    if (!organization) return;
    const { data } = await supabase
      .from("tenant_invoices" as any)
      .select("*")
      .eq("organization_id", organization.id)
      .in("status", ["pendente", "vencido"])
      .order("vencimento");
    setInvoices(data || []);
    setLoading(false);
  }, [organization]);

  useEffect(() => {
    carregarFaturas();
  }, [carregarFaturas]);

  const motivo = (organization?.blocked_reason || '').toLowerCase();
  const cancelada =
    organization?.status === 'canceled' ||
    organization?.subscription_status === 'canceled' ||
    motivo.includes('cancelad');
  const emTesteExpirado =
    !cancelada && (organization?.status === 'trial' || motivo.includes('teste'));

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Card className="max-w-lg w-full">
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <div>
              <CardTitle>{cancelada ? 'Assinatura cancelada' : 'Acesso suspenso'}</CardTitle>
              <p className="text-sm text-muted-foreground">{organization?.blocked_reason || 'Mensalidade em atraso'}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {loading || orgLoading ? (
            <p className="text-sm text-muted-foreground" role="status">Carregando sua assinatura…</p>
          ) : invoices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {cancelada
                ? motivo.includes('teste')
                  ? 'Sua assinatura foi cancelada durante o teste grátis. Escolha um plano para reativar o acesso.'
                  : 'Sua assinatura foi cancelada ao fim do período pago. Escolha um plano para reativar o acesso.'
                : emTesteExpirado
                  ? 'Seu período de teste terminou. Escolha um plano para reativar o acesso.'
                  : 'Nenhuma fatura em aberto encontrada. Escolha um plano ou fale com o suporte.'}
            </p>
          ) : (
            <>
              <p className="text-sm">
                {cancelada
                  ? 'Quite as faturas em aberto abaixo ou escolha um plano para reativar o acesso:'
                  : 'Para reativar sua conta, quite as faturas em aberto abaixo:'}
              </p>
              {invoices.map((inv) => (
                <div key={inv.id} className="border rounded-lg p-3 flex items-center justify-between">
                  <div>
                    <div className="font-medium">Competência {inv.competencia}</div>
                    <div className="text-sm text-muted-foreground">Vence: {formatDate(inv.vencimento)}</div>
                    <div className="text-lg font-bold text-primary">R$ {Number(inv.valor).toFixed(2)}</div>
                  </div>
                  {inv.payment_url && (
                    <Button size="sm" asChild>
                      <a href={inv.payment_url} target="_blank" rel="noreferrer">
                        Pagar <ExternalLink className="h-3 w-3 ml-1" />
                      </a>
                    </Button>
                  )}
                </div>
              ))}
            </>
          )}

          <Button className="w-full" asChild>
            <HostLink to="/assinatura">
              {cancelada || emTesteExpirado || invoices.length === 0 ? 'Escolher um plano e assinar' : 'Assinar / trocar de plano'}
            </HostLink>
          </Button>

          <Button variant="outline" className="w-full" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4 mr-2" /> Já paguei — atualizar acesso
          </Button>

          <Button variant="ghost" className="w-full" onClick={signOut}>
            <LogOut className="h-4 w-4 mr-2" /> Sair
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
