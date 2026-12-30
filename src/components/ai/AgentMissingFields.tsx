import { useState, type FormEvent } from "react";
import { ClipboardList } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getMissingFields, validateActionArgs, type ActionDefinition } from "@/lib/ai-agent-actions";
import { fieldPresentation, sanitizeCopilotText } from "@/lib/copilot-presentation";

interface AgentMissingFieldsProps {
  action: ActionDefinition;
  args: Record<string, any>;
  onComplete: (validatedArgs: Record<string, any>) => void;
}

export function AgentMissingFields({ action, args, onComplete }: AgentMissingFieldsProps) {
  const missing = getMissingFields(action.name, args);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [erro, setErro] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const mergedArgs: Record<string, any> = { ...args };
    for (const key of missing) {
      const raw = fieldValues[key];
      if (raw === undefined || raw === "") continue;
      const tipo = action.schema[key]?.type;
      mergedArgs[key] = tipo === "number" ? Number(raw.replace(",", ".")) : tipo === "boolean" ? raw === "true" : raw;
    }
    const result = validateActionArgs(action.name, mergedArgs);
    if (!result.ok) {
      setErro(sanitizeCopilotText((result as unknown as { error: string }).error));
      return;
    }
    setErro(null);
    onComplete((result as unknown as { data: any }).data);
  };

  return (
    <form
      onSubmit={handleSubmit}
      aria-label={`Informações faltantes: ${action.label}`}
      className="overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-sm"
    >
      <div className="flex items-start gap-3 border-b border-border/70 bg-primary/[0.06] px-4 py-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <ClipboardList className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-foreground">Falta pouco</h3>
          <p className="text-sm text-muted-foreground">
            Complete para eu preparar: {action.label.toLowerCase()}.
          </p>
        </div>
      </div>

      <div className="space-y-4 px-4 py-4">
        {missing.map((field) => {
          const fieldDef = action.schema[field];
          const presentation = fieldPresentation(field, fieldDef);
          const inputId = `copilot-field-${field}`;
          const commonClass = "min-h-11 text-base sm:text-sm";
          return (
            <div key={field} className="space-y-1.5">
              <Label htmlFor={inputId}>{presentation.label}</Label>
              {presentation.type === "textarea" ? (
                <Textarea
                  id={inputId}
                  value={fieldValues[field] || ""}
                  onChange={(e) => setFieldValues({ ...fieldValues, [field]: e.target.value })}
                  rows={3}
                  placeholder={presentation.placeholder}
                  className="min-h-20 resize-y text-base sm:text-sm"
                />
              ) : presentation.type === "select" ? (
                <select
                  id={inputId}
                  value={fieldValues[field] || ""}
                  onChange={(e) => setFieldValues({ ...fieldValues, [field]: e.target.value })}
                  className={`${commonClass} flex w-full rounded-md border border-input bg-background px-3 py-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2`}
                >
                  <option value="">Selecione</option>
                  <option value="true">Sim</option>
                  <option value="false">Não</option>
                </select>
              ) : (
                <Input
                  id={inputId}
                  type={presentation.type}
                  inputMode={presentation.inputMode}
                  value={fieldValues[field] || ""}
                  onChange={(e) => setFieldValues({ ...fieldValues, [field]: e.target.value })}
                  placeholder={presentation.placeholder}
                  className={commonClass}
                />
              )}
              {presentation.helper && <p className="text-xs text-muted-foreground">{presentation.helper}</p>}
            </div>
          );
        })}

        {erro && (
          <p className="rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm text-destructive" role="alert">
            {erro}
          </p>
        )}

        <Button type="submit" className="min-h-11 w-full">
          Continuar
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          Você ainda vai conferir a prévia antes de qualquer alteração.
        </p>
      </div>
    </form>
  );
}
