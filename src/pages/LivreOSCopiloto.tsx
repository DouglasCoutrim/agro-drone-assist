import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { MainLayout } from "@/components/layout/MainLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCopilotEnabledState } from "@/hooks/useCopilotEnabled";
import { openCopilotChat } from "@/lib/copilot-chat";
import copilotMascot from "@/assets/copilot-mascot.gif";

/**
 * `/copiloto` não é mais uma página de chat: o Copiloto abre na janelinha
 * flutuante. Esta rota existe para atender link direto/permissões — quando o
 * Copiloto está habilitado, abre a janela e devolve o usuário ao Dashboard.
 */
export default function LivreOSCopiloto() {
  const { enabled, loading } = useCopilotEnabledState();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading || !enabled) return;
    openCopilotChat();
    navigate("/dashboard", { replace: true });
  }, [enabled, loading, navigate]);

  if (loading) {
    return (
      <MainLayout>
        <div className="flex h-64 items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </MainLayout>
    );
  }

  if (enabled) return null;

  return (
    <MainLayout>
      <div className="space-y-6">
        <PageHeader title="LivreOS Copiloto" subtitle="Assistente da empresa" />
        <Card className="shadow-soft max-w-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <img src={copilotMascot} alt="" className="h-7 w-7 object-contain" />
              Copiloto não habilitado
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm text-muted-foreground">
            <p>O LivreOS Copiloto está desabilitado para esta empresa.</p>
            <p>
              Um administrador precisa configurar a chave da API e ativar o Copiloto em{" "}
              <strong>Empresa e fiscal → LivreOS Copiloto</strong>.
            </p>
          </CardContent>
        </Card>
      </div>
    </MainLayout>
  );
}
