import { useEffect } from "react";
import { Loader2 } from "lucide-react";

/** Redireciona a janela para uma URL absoluta controlada (ex.: subdomínio do app). */
export function ExternalRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);

  return (
    <div className="flex items-center justify-center min-h-screen">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}
