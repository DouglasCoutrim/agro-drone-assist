import { Link, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { ArrowLeft, Home, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Página de erro 404 amigável (item 18): explica, busca e mostra o caminho de volta. */
const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [termo, setTermo] = useState("");

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl border border-emerald-950/[0.07] bg-card p-6 text-center shadow-[0_1px_2px_rgba(3,20,15,0.04),0_24px_60px_-38px_rgba(3,20,15,0.35)] sm:p-8">
        <p className="text-sm font-bold uppercase tracking-widest text-primary">Erro 404</p>
        <h1 className="mt-2 text-2xl font-bold text-foreground">Esta página não existe</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          O endereço <span className="break-all font-mono text-foreground">{location.pathname}</span> não foi encontrado.
          Pode ter sido movido ou digitado com erro.
        </p>
        <form
          className="mt-5 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            navigate(termo.trim() ? `/clientes?search=${encodeURIComponent(termo.trim())}` : "/dashboard");
          }}
        >
          <Input value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Buscar cliente pelo nome, telefone ou documento…" aria-label="Buscar cliente" className="min-h-11 flex-1" />
          <Button type="submit" className="min-h-11 gradient-primary"><Search className="mr-2 h-4 w-4" /> Buscar</Button>
        </form>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => navigate(-1)}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
          </Button>
          <Button type="button" variant="outline" className="min-h-11 flex-1" asChild>
            <Link to="/dashboard"><Home className="mr-2 h-4 w-4" /> Ir para o início</Link>
          </Button>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">
          Dentro do sistema, <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono">Ctrl + K</kbd> busca OS, clientes e peças.
        </p>
      </div>
    </main>
  );
};

export default NotFound;
