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

export function validateMinLength(value: string, min: number, message: string): string | undefined {
  return value.length >= min ? undefined : message;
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

export function firstErrorField<T extends string>(
  errors: FieldErrors<T>,
  order?: readonly T[],
): T | undefined {
  const fields = order?.length ? order : (Object.keys(errors) as T[]);
  return fields.find((field) => Boolean(errors[field]));
}

export function countFieldErrors<T extends string>(errors: FieldErrors<T>): number {
  return Object.values(errors).filter(Boolean).length;
}

export interface FormBlock<T extends string = string> {
  label: string;
  fields: readonly T[];
}

export interface FormBlockState<T extends string = string> extends FormBlock<T> {
  state: "done" | "current" | "pending" | "error";
  errorCount: number;
  pendingCount: number;
}

/**
 * Progresso honesto de formulário longo: um bloco só fica "done" quando
 * nenhum campo dele tem erro. `touched` evita pintar erro em bloco que a
 * pessoa ainda nem alcançou; sem `touched`, todo erro conta.
 */
export function formBlockStates<T extends string>(
  blocks: readonly FormBlock<T>[],
  errors: FieldErrors<T>,
  touched?: Partial<Record<T, boolean>>,
): { blocks: FormBlockState<T>[]; done: number; total: number; percent: number } {
  let currentAssigned = false;
  const states = blocks.map((block) => {
    const visibleErrors = block.fields.filter(
      (field) => Boolean(errors[field]) && (!touched || touched[field]),
    );
    const pendingCount = block.fields.filter((field) => Boolean(errors[field])).length;
    let state: FormBlockState<T>["state"];
    if (visibleErrors.length > 0) {
      state = "error";
    } else if (pendingCount === 0) {
      state = "done";
    } else if (!currentAssigned) {
      state = "current";
      currentAssigned = true;
    } else {
      state = "pending";
    }
    return { ...block, state, errorCount: visibleErrors.length, pendingCount };
  });
  const done = states.filter((block) => block.state === "done").length;
  return { blocks: states, done, total: blocks.length, percent: progressPercent(done, blocks.length) };
}

/**
 * Leva a pessoa ao primeiro erro: rola até o campo e foca nele, em vez de
 * deixar um toast longe do problema. Retorna o campo focado, se houver.
 * Em aba/seção fechada, quem chama abre a aba antes e chama de novo no
 * próximo frame.
 */
export function focusFirstError<T extends string>(
  errors: FieldErrors<T>,
  idByField: Partial<Record<T, string>>,
  order?: readonly T[],
): T | undefined {
  const field = firstErrorField(errors, order);
  if (!field || typeof document === "undefined") return field;
  const id = idByField[field];
  if (!id) return field;
  const element = document.getElementById(id);
  if (!element) return field;
  element.scrollIntoView({ block: "center", behavior: "smooth" });
  if (element instanceof HTMLElement) element.focus({ preventScroll: true });
  return field;
}

export type FieldKeyboardKind =
  | "name"
  | "organization"
  | "email"
  | "phone"
  | "document"
  | "cep"
  | "street"
  | "city"
  | "password-new"
  | "password-current"
  | "decimal"
  | "numeric";

/** Teclado mobile e preenchimento automático certos por tipo de campo. */
export function fieldKeyboardProps(kind: FieldKeyboardKind) {
  switch (kind) {
    case "name":
      return { autoComplete: "name" } as const;
    case "organization":
      return { autoComplete: "organization" } as const;
    case "email":
      return { type: "email", inputMode: "email", autoComplete: "email" } as const;
    case "phone":
      return { type: "tel", inputMode: "tel", autoComplete: "tel" } as const;
    case "document":
      return { inputMode: "numeric", autoComplete: "off" } as const;
    case "cep":
      return { inputMode: "numeric", autoComplete: "postal-code" } as const;
    case "street":
      return { autoComplete: "street-address" } as const;
    case "city":
      return { autoComplete: "address-level2" } as const;
    case "password-new":
      return { type: "password", autoComplete: "new-password" } as const;
    case "password-current":
      return { type: "password", autoComplete: "current-password" } as const;
    case "decimal":
      return { inputMode: "decimal" } as const;
    case "numeric":
      return { inputMode: "numeric" } as const;
  }
}
