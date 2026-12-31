import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useOrganization } from "@/hooks/useOrganization";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import {
  Loader2,
  Mail,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  Wrench,
  Radar,
  Bike,
  Car,
  Tractor,
} from "lucide-react";
import { z } from "zod";
import { LivreOSLogo } from "@/components/brand/LivreOSLogo";
import { FieldError, FormErrorSummary, fieldErrorProps } from "@/components/ui/ux-feedback";
import { fieldKeyboardProps, focusFirstError } from "@/lib/ux-feedback";

const emailSchema = z.string().email("Email inválido");
const passwordSchema = z.string().min(6, "Senha deve ter no mínimo 6 caracteres");

/**
 * Segmentos de atuação exibidos na área institucional.
 * A ordem e os nomes sao os da composicao aprovada — nao trocar os cinco.
 */
const SEGMENTOS = [
  { label: "Assistência Técnica", Icon: Wrench },
  { label: "Drones Agrícolas", Icon: Radar },
  { label: "Mobilidade Elétrica", Icon: Bike },
  { label: "Carros Elétricos", Icon: Car },
  { label: "Máquinas Agrícolas", Icon: Tractor },
];

/**
 * Tela de login — mesma linguagem visual da landing page: base clara
 * (#f4f9f6) com grade e brilhos esmeralda, painel escuro da marca à esquerda
 * (logo em destaque, headline e os cinco segmentos) e o formulário em um
 * cartão claro à direita. No celular o painel escuro não existe: logo e
 * headline ficam sobre o fundo claro, com o formulário logo abaixo.
 */
export default function Auth() {
  const navigate = useNavigate();
  const { signIn, user } = useAuth();
  const { isPlatformAdmin, loading: orgLoading } = useOrganization();
  const [loading, setLoading] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const loginFieldErrors = {
    email: emailSchema.safeParse(loginEmail).success ? undefined : "Informe um e-mail válido.",
    senha: passwordSchema.safeParse(loginPassword).success ? undefined : "A senha deve ter no mínimo 6 caracteres.",
  };
  const loginFieldIds = { email: "login-email", senha: "login-password" } as const;
  const loginFieldOrder = ["email", "senha"] as const;

  useEffect(() => {
    try {
      const saved = localStorage.getItem("livreos:remember");
      if (saved) {
        const { email, senha } = JSON.parse(saved);
        setLoginEmail(email || "");
        setLoginPassword(senha || "");
        setRememberMe(!!senha);
      }
    } catch { /* dado salvo corrompido ou storage indisponível: começa sem lembrar */ }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("expired") === "1") {
      toast.error("Sua sessão expirou por inatividade. Por favor, faça login novamente.");
      const url = new URL(window.location.href);
      url.searchParams.delete("expired");
      window.history.replaceState({}, "", url.pathname + url.search);
    }
  }, []);

  useEffect(() => {
    if (user && !orgLoading) {
      if (isPlatformAdmin) {
        navigate("/admin/dashboard", { replace: true });
      } else {
        navigate("/dashboard", { replace: true });
      }
    }
  }, [user, isPlatformAdmin, orgLoading, navigate]);

  if (user && !orgLoading) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitAttempted(true);
    if (Object.values(loginFieldErrors).some(Boolean)) {
      requestAnimationFrame(() => focusFirstError(loginFieldErrors, loginFieldIds, loginFieldOrder));
      return;
    }
    setLoading(true);
    const { error } = await signIn(loginEmail, loginPassword);
    setLoading(false);
    if (error) {
      if (error.message.includes("Invalid login credentials")) {
        toast.error("Email ou senha incorretos");
      } else {
        toast.error("Erro ao fazer login: " + error.message);
      }
      return;
    }
    toast.success("Login realizado com sucesso!");
    try {
      if (rememberMe) {
        localStorage.setItem("livreos:remember", JSON.stringify({ email: loginEmail, senha: loginPassword }));
      } else {
        localStorage.removeItem("livreos:remember");
      }
    } catch { /* localStorage indisponível: login segue sem lembrar */ }
    // O useEffect acima cuida do redirecionamento conforme o perfil do usuário.
  };

  return (
    <div
      className="livreos-login relative isolate min-h-screen min-h-svh overflow-x-clip bg-[#f4f9f6] px-4 py-6 text-[#06231a] sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      data-testid="login-screen"
    >
      {/* Fundo claro: grade esmaecida + brilhos esmeralda */}
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="lp-grid absolute inset-0 opacity-70" />
        <div className="lp-glow absolute -left-32 -top-32 h-[440px] w-[440px] rounded-full bg-emerald-400/20 blur-[120px]" />
        <div className="absolute -bottom-40 -right-24 h-[480px] w-[480px] rounded-full bg-lime-300/20 blur-[120px]" />
      </div>

      <div className="livreos-login__layout relative mx-auto grid w-full max-w-[1180px] items-start gap-5 sm:gap-6 lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[minmax(0,1.08fr)_minmax(390px,0.92fr)] lg:grid-rows-[auto_auto_auto] lg:content-center lg:gap-x-7 lg:gap-y-0">
        {/* Painel escuro da marca (apenas desktop) */}
        <div
          aria-hidden
          className="lp-dark relative z-0 hidden overflow-hidden rounded-[2rem] border border-emerald-950/10 shadow-[0_40px_100px_-50px_rgba(3,20,15,0.85)] lg:col-start-1 lg:row-start-1 lg:row-span-3 lg:block lg:self-stretch"
        >
          <div className="lp-grid absolute inset-0 opacity-70" />
          <div className="lp-glow absolute -right-24 -top-28 h-[400px] w-[400px] rounded-full bg-emerald-500/25 blur-[110px]" />
          <div className="absolute -bottom-32 -left-16 h-[340px] w-[340px] rounded-full bg-lime-300/15 blur-[110px]" />
        </div>

        {/* Marca — logo em destaque */}
        <header className="livreos-login__brand relative z-10 flex justify-center lg:col-start-1 lg:row-start-1 lg:justify-start lg:px-10 lg:pt-10">
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[220px] w-[320px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400/20 blur-[70px] lg:left-[9.5rem] lg:h-[260px] lg:w-[440px] lg:bg-emerald-400/25"
          />
          <LivreOSLogo size="lg" tone="onLight" className="livreos-login__logo lg:hidden" />
          <LivreOSLogo size="xl" tone="onDark" className="livreos-login__logo hidden lg:flex" />
        </header>

        {/* Headline e descrição */}
        <div className="livreos-login__intro relative z-10 flex flex-col items-center text-center lg:col-start-1 lg:row-start-2 lg:mt-8 lg:items-start lg:px-10 lg:text-left">
          <span
            aria-hidden
            className="h-1.5 w-16 rounded-full bg-gradient-to-r from-emerald-500 to-lime-400 lg:w-24 lg:from-lime-300 lg:via-emerald-400 lg:to-emerald-400/0"
          />
          <h1 className="livreos-login__headline mt-5 text-[1.85rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-[#06231a] sm:text-4xl lg:text-[2.35rem] xl:text-[2.75rem] lg:text-white">
            ERP Completo para{" "}
            <br />
            <span className="bg-gradient-to-r from-emerald-600 to-emerald-500 bg-clip-text text-transparent lg:from-emerald-300 lg:via-emerald-400 lg:to-lime-300">
              Assistência Técnica
            </span>
          </h1>
          <p className="livreos-login__description mt-4 max-w-md text-sm leading-6 text-slate-600 sm:text-base sm:leading-7 lg:text-emerald-50/70">
            Gestão, atendimento, serviços, estoque e financeiro em um só lugar.
          </p>
        </div>

        {/* Painel de login — cartão claro */}
        <section
          className="livreos-login__panel relative z-10 flex flex-col justify-center rounded-[1.75rem] border border-emerald-950/[0.07] bg-white p-6 shadow-[0_1px_2px_rgba(3,20,15,0.04),0_34px_80px_-42px_rgba(3,20,15,0.4)] sm:rounded-[2rem] sm:p-9 lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:self-center lg:p-10"
          data-testid="login-panel"
        >
          <div className="livreos-login__form-head">
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.2em] text-emerald-700">
              Acesso ao sistema
            </p>
            <h2 className="mt-2.5 text-2xl font-extrabold tracking-[-0.02em] text-[#06231a]">
              Entre na sua conta
            </h2>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">
              Use o e-mail e a senha cadastrados na sua empresa.
            </p>
          </div>

          <form noValidate onSubmit={handleLogin} className="livreos-login__form mt-6 flex flex-col gap-4" data-testid="login-form">
            {submitAttempted ? <FormErrorSummary errors={loginFieldErrors} idByField={loginFieldIds} order={loginFieldOrder} /> : null}
            <div className="livreos-login__field flex flex-col gap-2">
              <Label htmlFor="login-email" className="livreos-login__label text-sm font-semibold text-[#06231a]">
                Email
              </Label>
              <div className="livreos-login__control relative">
                <Mail
                  aria-hidden="true"
                  className="livreos-login__field-icon pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/60"
                />
                <Input
                  id="login-email"
                  name="email"
                  type="email"
                  {...fieldKeyboardProps("email")}
                  {...fieldErrorProps(submitAttempted ? loginFieldErrors.email : undefined, "login-email-erro")}
                  placeholder="seu@email.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className="livreos-login__input h-12 rounded-xl border-emerald-950/10 bg-[#f4f9f6] pl-11 pr-4 text-[15px] text-[#06231a] placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                  required
                />
              </div>
              <FieldError id="login-email-erro" error={submitAttempted ? loginFieldErrors.email : undefined} />
            </div>

            <div className="livreos-login__field flex flex-col gap-2">
              <Label htmlFor="login-password" className="livreos-login__label text-sm font-semibold text-[#06231a]">
                Senha
              </Label>
              <div className="livreos-login__control relative">
                <Lock
                  aria-hidden="true"
                  className="livreos-login__field-icon pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-emerald-700/60"
                />
                <Input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  {...fieldKeyboardProps("password-current")}
                  {...fieldErrorProps(submitAttempted ? loginFieldErrors.senha : undefined, "login-password-erro")}
                  placeholder="••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="livreos-login__input livreos-login__input--password h-12 rounded-xl border-emerald-950/10 bg-[#f4f9f6] pl-11 pr-12 text-[15px] text-[#06231a] placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="livreos-login__reveal absolute right-1 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-lg p-2 text-slate-400 transition-colors hover:text-emerald-700"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="livreos-login__reveal-icon h-4 w-4" />
                  ) : (
                    <Eye aria-hidden="true" className="livreos-login__reveal-icon h-4 w-4" />
                  )}
                </button>
              </div>
              <FieldError id="login-password-erro" error={submitAttempted ? loginFieldErrors.senha : undefined} />
            </div>

            <div className="livreos-login__row flex flex-wrap items-center justify-between gap-2">
              <div className="livreos-login__remember flex items-center gap-2">
                <Checkbox
                  id="remember-me"
                  checked={rememberMe}
                  onCheckedChange={(checked) => setRememberMe(checked === true)}
                  className="border-emerald-950/20 data-[state=checked]:border-emerald-600 data-[state=checked]:bg-emerald-600"
                />
                <Label htmlFor="remember-me" className="livreos-login__remember-label cursor-pointer text-sm font-normal text-slate-600">
                  Lembrar-me
                </Label>
              </div>
              <a
                href="/reset-password"
                className="livreos-login__link text-sm font-semibold text-emerald-700 underline-offset-2 hover:underline"
              >
                Esqueci minha senha
              </a>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="livreos-login__submit mt-1 h-12 w-full rounded-xl bg-gradient-to-r from-emerald-400 to-lime-300 text-[15px] font-bold text-emerald-950 shadow-[0_16px_40px_-16px_rgba(16,185,129,0.8)] transition-all hover:-translate-y-0.5 hover:from-emerald-300 hover:to-lime-200 focus-visible:ring-0 focus-visible:ring-offset-0 disabled:translate-y-0 disabled:opacity-70"
              data-testid="login-submit"
            >
              {loading ? (
                <>
                  <Loader2 className="livreos-login__submit-icon mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  Entrando...
                </>
              ) : (
                <>
                  <LogIn className="livreos-login__submit-icon mr-2 h-4 w-4" aria-hidden="true" />
                  Entrar
                </>
              )}
            </Button>
          </form>

          <div className="livreos-login__footer mt-6 rounded-2xl border border-emerald-950/[0.06] bg-[#f4f9f6] px-4 py-3.5 text-center text-sm text-slate-600">
            Quer cadastrar sua empresa?{" "}
            <a
              href="/cadastro-empresa"
              className="livreos-login__link livreos-login__link--strong font-bold text-emerald-700 underline-offset-2 hover:underline"
            >
              Criar conta grátis
            </a>
          </div>
        </section>

        {/* Cinco segmentos */}
        <section
          className="livreos-login__segments relative z-10 lg:col-start-1 lg:row-start-3 lg:mt-7 lg:px-10 lg:pb-10"
          aria-label="Segmentos atendidos"
        >
          <ul
            className="livreos-login__segment-list grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-3 xl:grid-cols-5 lg:gap-2"
            data-testid="login-segments"
          >
            {SEGMENTOS.map(({ label, Icon }) => (
              <li
                key={label}
                className="livreos-login__segment flex min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-950/[0.06] bg-white px-2 py-4 text-center shadow-[0_14px_34px_-26px_rgba(3,20,15,0.55)] transition-colors hover:border-emerald-600/25 lg:rounded-xl lg:border-emerald-300/15 lg:bg-white/[0.06] lg:py-3.5 lg:shadow-none lg:backdrop-blur lg:hover:border-emerald-300/35 lg:hover:bg-emerald-400/[0.12]"
              >
                <Icon aria-hidden="true" className="livreos-login__segment-icon h-5 w-5 text-emerald-600 lg:text-lime-300" />
                <span className="livreos-login__segment-label text-[0.62rem] font-semibold uppercase leading-tight tracking-[0.08em] text-[#06231a] lg:text-emerald-50">
                  {label}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
