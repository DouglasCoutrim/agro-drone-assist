import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { Loader2, Lock, ShieldCheck, Mail, ArrowLeft } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";
import { FieldError, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError } from "@/lib/ux-feedback";

const emailSchema = z.string().email("E-mail inválido");
const passwordSchema = z.string().min(6, "Senha é obrigatória");

export default function AdminAuth() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [forgotMode, setForgotMode] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginAttempted, setLoginAttempted] = useState(false);
  const [forgotAttempted, setForgotAttempted] = useState(false);
  const adminFieldErrors = {
    email: emailSchema.safeParse(email).success ? undefined : "Informe um e-mail válido.",
    senha: passwordSchema.safeParse(password).success ? undefined : "Informe a senha com pelo menos 6 caracteres.",
  };
  const adminLoginIds = { email: "admin-email", senha: "admin-password" } as const;
  const adminLoginOrder = ["email", "senha"] as const;
  const adminForgotIds = { email: "admin-forgot-email" } as const;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase.auth.getSession();
      const session = data?.session;
      if (!session) return;
      const { data: isPlatformAdmin, error } = await supabase.rpc("is_platform_admin", {
        _user_id: session.user.id,
      });
      if (error) {
        console.error("Erro ao verificar acesso administrativo:", error);
        return;
      }
      if (!cancelled && isPlatformAdmin) navigate("/admin/dashboard", { replace: true });
    })();
    return () => { cancelled = true; };
  }, [navigate]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginAttempted(true);
    if (Object.values(adminFieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(adminFieldErrors, adminLoginIds, adminLoginOrder));
      return;
    }
      
          setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (!error) { try { localStorage.setItem("livreos:lastActivityAt", String(Date.now())); } catch { /* localStorage indisponível: segue sem persistir */ } }
      if (error || !data.user) throw error || new Error("Credenciais inválidas");

      const { data: isPlatformAdmin, error: permissionError } = await supabase.rpc("is_platform_admin", {
        _user_id: data.user.id,
      });
      if (permissionError) {
        await supabase.auth.signOut();
        throw new Error("Não foi possível verificar a permissão do painel. Tente novamente.");
      }
      if (!isPlatformAdmin) {
        await supabase.auth.signOut();
        toast.error("Esta conta não está autorizada para o painel administrativo.");
        return;
      }

      toast.success("Bem-vindo, administrador!");
      navigate("/admin/dashboard", { replace: true });
    } catch (err: any) {
      toast.error(err?.message || "Usuário ou senha incorretos");
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotAttempted(true);
    if (adminFieldErrors.email) {
      requestAnimationFrame(() => focusFirstError({ email: adminFieldErrors.email }, adminForgotIds, ["email"]));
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
    setForgotMode(false);
    setEmail("");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0a0a] p-4 font-sans text-white">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/20 via-transparent to-transparent" />
      
      <Card className="w-full max-w-md shadow-2xl relative z-10 border-blue-500/20 bg-[#111111] text-white">
        <CardHeader className="text-center space-y-4">
          <div className="flex justify-center flex-col items-center gap-2">
            <LivreOSLogo size="lg" tone="onDark" />
            <div className="flex items-center gap-2 text-blue-400 font-mono text-sm tracking-widest uppercase">
              <ShieldCheck className="h-4 w-4" />
              Portal Administrativo
            </div>
          </div>
          <CardDescription className="text-gray-400">
            Acesso exclusivo para administradores da plataforma LivreOS
          </CardDescription>
        </CardHeader>
        <CardContent>
          {forgotMode ? (
            <form noValidate onSubmit={handleForgot} className="space-y-6">
              {forgotAttempted ? <FormErrorSummary errors={{ email: adminFieldErrors.email }} idByField={adminForgotIds} order={["email"]} /> : null}
              <div className="space-y-2">
                <Label htmlFor="admin-forgot-email" className="text-gray-300">
                  E-mail
                </Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                  <Input
                    id="admin-forgot-email"
                    type="email"
                    {...fieldKeyboardProps("email")}
                    {...fieldErrorProps(forgotAttempted ? adminFieldErrors.email : undefined, "admin-forgot-email-erro")}
                    placeholder="admin@livreos.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-11 pl-10 bg-black/50 border-gray-800 focus:border-[#009b3c] text-white"
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-900/20 h-11"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  "Enviar link de recuperação"
                )}
              </Button>

              <button
                type="button"
                onClick={() => setForgotMode(false)}
                className="flex min-h-11 w-full items-center justify-center gap-1 text-xs text-gray-400 hover:text-blue-400"
              >
                <ArrowLeft className="h-3 w-3" /> Voltar para o login
              </button>
            </form>
          ) : (
            <form noValidate onSubmit={handleLogin} className="space-y-6">
              {loginAttempted ? <FormErrorSummary errors={adminFieldErrors} idByField={adminLoginIds} order={adminLoginOrder} /> : null}
              <div className="space-y-2">
                <Label htmlFor="admin-email" className="text-gray-300">
                  E-mail
                </Label>
                <div className="relative">
                  <Input
                    id="admin-email"
                    type="email"
                    {...fieldKeyboardProps("email")}
                    {...fieldErrorProps(loginAttempted ? adminFieldErrors.email : undefined, "admin-email-erro")}
                    placeholder="admin@livreos.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="min-h-11 pl-10 bg-black/50 border-gray-800 focus:border-[#009b3c] text-white"
                    required
                  />
                </div>
                <FieldError id="admin-email-erro" error={loginAttempted ? adminFieldErrors.email : undefined} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="admin-password" className="text-gray-300">
                  Senha
                </Label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-500" />
                  <Input
                    id="admin-password"
                    type="password"
                    {...fieldKeyboardProps("password-current")}
                    {...fieldErrorProps(loginAttempted ? adminFieldErrors.senha : undefined, "admin-password-erro")}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="min-h-11 pl-10 bg-black/50 border-gray-800 focus:border-[#009b3c] text-white"
                    required
                  />
                </div>
                <FieldError id="admin-password-erro" error={loginAttempted ? adminFieldErrors.senha : undefined} />
              </div>

              <div className="flex justify-end -mt-2">
                <button
                  type="button"
                  onClick={() => setForgotMode(true)}
                  className="min-h-11 text-xs text-blue-400 hover:underline"
                >
                  Esqueci minha senha
                </button>
              </div>

              <Button
                type="submit"
                className="w-full bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-900/20 h-11"
                disabled={loading}
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Autenticando...
                  </>
                ) : (
                  "Entrar no Sistema"
                )}
              </Button>

              <div className="text-center">
                <p className="text-[10px] text-gray-500 uppercase tracking-tighter">
                  Sua atividade está sendo monitorada por razões de segurança
                </p>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
      
      <div className="fixed bottom-4 text-gray-600 text-[10px] font-mono">LIVREOS ADMIN v2.1.0 • PWA STANDALONE</div>
    </div>
  );
}
