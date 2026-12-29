export type FieldErrors<T extends string> = Partial<Record<T, string>>;

export const onlyDigits = (value: string) => value.replace(/\D/g, "");

export function validateRequiredText(value: string, label: string, min = 1): string | undefined {
  const text = value.trim();
  if (!text) return `Informe ${label}.`;
  if (text.length < min) return `${label[0].toUpperCase()}${label.slice(1)} precisa ter pelo menos ${min} caracteres.`;
  return undefined;
}

export function validateEmail(value: string, required = false): string | undefined {
  const email = value.trim();
  if (!email) return required ? "Informe o e-mail." : undefined;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
    ? undefined
    : "Confira o e-mail: ele precisa ter @ e domínio, como nome@empresa.com.br.";
}

export function validatePhone(value: string, required = false): string | undefined {
  const digits = onlyDigits(value);
  if (!digits) return required ? "Informe o telefone com DDD." : undefined;
  if (digits.length < 10) return `Telefone incompleto: faltam ${10 - digits.length} número(s). Inclua o DDD.`;
  if (digits.length > 11) return "Telefone longo demais: confira o DDD e o número.";
  return undefined;
}

export function validateDocument(value: string, required = false): string | undefined {
  const digits = onlyDigits(value);
  if (!digits) return required ? "Informe o CPF ou CNPJ." : undefined;
  if (digits.length !== 11 && digits.length !== 14) {
    return "CPF tem 11 números e CNPJ tem 14. Confira o documento digitado.";
  }
  return undefined;
}

export function validateCep(value: string, required = false): string | undefined {
  const digits = onlyDigits(value);
  if (!digits) return required ? "Informe o CEP." : undefined;
  return digits.length === 8 ? undefined : `CEP incompleto: ${digits.length} de 8 números.`;
}

export function validatePositiveNumber(value: number, label: string): string | undefined {
  return Number.isFinite(value) && value > 0 ? undefined : `Informe ${label} maior que zero.`;
}

export function validateNonNegativeNumber(value: number, label: string): string | undefined {
  return Number.isFinite(value) && value >= 0 ? undefined : `${label} não pode ser negativo.`;
}

export function validatePassword(value: string): string | undefined {
  if (!value) return "Crie uma senha.";
  return value.length >= 8 ? undefined : `Senha curta: faltam ${8 - value.length} caractere(s) para chegar a 8.`;
}

export function validateAccessKey(value: string): string | undefined {
  const digits = onlyDigits(value);
  if (!digits) return "Cole ou digite a chave de acesso da nota.";
  return digits.length === 44 ? undefined : `Chave incompleta: ${digits.length} de 44 números.`;
}

export function progressPercent(done: number, total: number): number {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

export type WorkStepState = "done" | "current" | "pending";
export interface WorkStep {
  label: string;
  state: WorkStepState;
  detail?: string;
}

export function buildWorkSteps(labels: string[], currentIndex: number, detail?: string): WorkStep[] {
  return labels.map((label, index) => ({
    label,
    state: index < currentIndex ? "done" : index === currentIndex ? "current" : "pending",
    detail: index === currentIndex ? detail : undefined,
  }));
}

export function firstErrorField<T extends string>(errors: FieldErrors<T>): T | undefined {
  return (Object.keys(errors) as T[]).find((field) => Boolean(errors[field]));
}
