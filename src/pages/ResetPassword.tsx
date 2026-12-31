import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { HostLink } from "@/components/routing/HostLink";
import { loginUrlFor } from "@/lib/host-routing";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, Mail, Lock, ArrowLeft } from "lucide-react";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";
import { FieldError, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError, validateEmail, validateMinLength } from "@/lib/ux-feedback";

export default function ResetPassword() {
  const navigate = useNavigate();
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const loginHref = loginUrlFor(hostname);
  const [mode, setMode] = useState<"request" | "update">("request");
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [requestAttempted, setRequestAttempted] = useState(false);
  const [updateAttempted, setUpdateAttempted] = useState(false);
  const requestFieldErrors = { email: validateEmail(email) };
  const requestFieldIds = { email: "reset-email" } as const;
  const updateFieldErrors = {
    senha: validateMinLength(password, 6, "A senha deve ter no mínimo 6 caracteres."),
    confirmacao: password === confirmPassword ? undefined : "As senhas não conferem.",
  };
  const updateFieldIds = { senha: "new-password", confirmacao: "confirm-password" } as const;
  const updateFieldOrder = ["senha", "confirmacao"] as const;

  useEffect(() => {
    // Supabase recovery flow appends type=recovery in the URL hash
    const hash = window.location.hash;
    if (hash.includes("type=recovery") || hash.includes("access_token")) {
      setMode("update");
    }
  }, []);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestAttempted(true);
    if (requestFieldErrors.email) {
      requestAnimationFrame(() => focusFirstError(requestFieldErrors, requestFieldIds, ["email"]));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) {
      toast.error("Erro ao enviar email: " + error.message);
      return;
    }
    toast.success("Enviamos um link de recuperação para seu email.");
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdateAttempted(true);
    if (Object.values(updateFieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(updateFieldErrors, updateFieldIds, updateFieldOrder));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);
    if (error) {
      toast.error("Erro ao atualizar senha: " + error.message);
      return;
    }
    toast.success("Senha atualizada! Faça login com a nova senha.");
    await supabase.auth.signOut();
    if (loginHref !== "/auth") window.location.replace(loginHref);
    else navigate("/auth", { replace: true });
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-muted to-background p-4">
      <Card className="w-full max-w-md shadow-strong relative z-10 border-primary/20">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center">
            <LivreOSLogo size="lg" tone="onLight" />
          </div>
          <CardDescription>
            {mode === "request"
              ? "Informe seu email para receber o link de recuperação"
              : "Defina sua nova senha"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {mode === "request" ? (
            <form noValidate onSubmit={handleRequest} className="space-y-4">
              {requestAttempted ? <FormErrorSummary errors={requestFieldErrors} idByField={requestFieldIds} order={["email"]} /> : null}
              <div className="space-y-2">
                <Label htmlFor="reset-email">Email</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="reset-email"
                    type="email"
                    {...fieldKeyboardProps("email")}
                    {...fieldErrorProps(requestAttempted ? requestFieldErrors.email : undefined, "reset-email-erro")}
                    placeholder="seu@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-11 pl-10"
                    required
                  />
                </div>
                <FieldError id="reset-email-erro" error={requestAttempted ? requestFieldErrors.email : undefined} />
              </div>
              <Button type="submit" className="min-h-11 w-full gradient-primary" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Enviar link de recuperação"}
              </Button>
              <HostLink
                to={loginHref}
                className="w-full text-xs text-muted-foreground flex items-center justify-center gap-1 hover:text-primary"
              >
                <ArrowLeft className="h-3 w-3" /> Voltar para o login
              </HostLink>
            </form>
          ) : (
            <form noValidate onSubmit={handleUpdate} className="space-y-4">
              {updateAttempted ? <FormErrorSummary errors={updateFieldErrors} idByField={updateFieldIds} order={updateFieldOrder} /> : null}
              <div className="space-y-2">
                <Label htmlFor="new-password">Nova senha</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="new-password"
                    type="password"
                    {...fieldKeyboardProps("password-new")}
                    {...fieldErrorProps(updateAttempted ? updateFieldErrors.senha : undefined, "new-password-erro")}
                    placeholder="••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-h-11 pl-10"
                    required
                  />
                </div>
                <FieldError id="new-password-erro" error={updateAttempted ? updateFieldErrors.senha : undefined} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password">Confirmar senha</Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="confirm-password"
                    type="password"
                    {...fieldKeyboardProps("password-new")}
                    {...fieldErrorProps(updateAttempted ? updateFieldErrors.confirmacao : undefined, "confirm-password-erro")}
                    placeholder="••••••"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="min-h-11 pl-10"
                    required
                  />
                </div>
                <FieldError id="confirm-password-erro" error={updateAttempted ? updateFieldErrors.confirmacao : undefined} />
              </div>
              <Button type="submit" className="min-h-11 w-full gradient-primary" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Atualizar senha"}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
