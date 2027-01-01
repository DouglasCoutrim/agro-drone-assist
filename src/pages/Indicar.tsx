import { useState } from "react";
import { Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useOrganization } from "@/hooks/useOrganization";
import { referralLink, referralMessage } from "@/lib/ux20";
import { toast } from "sonner";

/** Página de indicação honesta (item 17): link compartilhável, sem recompensa inventada. */
export default function Indicar() {
  const { organization, loading: orgLoading } = useOrganization();
  const [copiado, setCopiado] = useState(false);
  const link = referralLink("https://www.livreos.net", organization?.slug);
  const mensagem = referralMessage(link);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      toast.success("Link copiado.");
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.error("Não foi possível copiar. Selecione o link e copie manualmente.");
    }
  };

  const compartilhar = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: "LivreOS", text: mensagem, url: link }); } catch { /* cancelado */ }
    } else {
      await copiar();
    }
  };

  return (
    <MainLayout>
      <div className="mx-auto max-w-2xl space-y-5">
        <PageHeader
          eyebrow="Ajuda"
          title="Indicar o LivreOS"
          subtitle="Conhece outra assistência que ainda controla tudo no caderno? Mande o link do teste grátis."
        />
        <div className="space-y-4 rounded-2xl border border-emerald-950/[0.07] bg-card p-5 shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)]">
          <p className="text-sm text-muted-foreground">
            Quem abrir o link pode testar o LivreOS por <strong className="text-foreground">7 dias grátis, sem cartão</strong>,
            com ordens de serviço, estoque e financeiro no mesmo lugar.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input value={orgLoading ? "Carregando seu link…" : link} readOnly disabled={orgLoading} aria-label="Link de indicação" onFocus={(e) => e.target.select()} className="min-h-11 flex-1" />
            <Button type="button" onClick={copiar} disabled={orgLoading} className="min-h-11 gradient-primary">
              {copiado ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
              {copiado ? "Copiado" : "Copiar link"}
            </Button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="min-h-11 flex-1" asChild>
              <a href={`https://wa.me/?text=${encodeURIComponent(mensagem)}`} target="_blank" rel="noreferrer">
                <MessageCircle className="mr-2 h-4 w-4" /> Enviar pelo WhatsApp
              </a>
            </Button>
            <Button type="button" variant="outline" disabled={orgLoading} className="min-h-11 flex-1" onClick={compartilhar}>
              <Share2 className="mr-2 h-4 w-4" /> Compartilhar
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Sem letras miúdas: hoje a indicação não gera desconto nem recompensa automática.
            É só um jeito rápido de apresentar o sistema para quem pode se beneficiar.
          </p>
        </div>
      </div>
    </MainLayout>
  );
}
