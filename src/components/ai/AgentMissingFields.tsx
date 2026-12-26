import { useState, type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { getMissingFields, validateActionArgs, type ActionDefinition } from "@/lib/ai-agent-actions";

interface AgentMissingFieldsProps {
  action: ActionDefinition;
  args: Record<string, any>;
  onComplete: (validatedArgs: Record<string, any>) => void;
}

const TEXTO_LONGO = ["observacoes", "descricao", "descricao_problema", "diagnostico", "obs", "motivo"];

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
      mergedArgs[key] = tipo === "number" ? Number(raw) : tipo === "boolean" ? raw === "true" : raw;
    }
    const result = validateActionArgs(action.name, mergedArgs);
    if (!result.ok) {
      setErro((result as unknown as { error: string }).error);
      return;
    }
    setErro(null);
    onComplete((result as unknown as { data: any }).data);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-2">
        <span className="text-sm font-medium text-muted-foreground">
          Preencha os campos obrigatórios:
        </span>
        {missing.map((field) => {
          const fieldDef = action.schema[field];
          const isTextArea = fieldDef?.type === "string" && TEXTO_LONGO.includes(field);
          return (
            <div key={field} className="space-y-1">
              <Label htmlFor={`field-${field}`}>{fieldDef?.label || field}</Label>
              {isTextArea ? (
                <Textarea
                  id={`field-${field}`}
                  value={fieldValues[field] || ""}
                  onChange={(e) => setFieldValues({ ...fieldValues, [field]: e.target.value })}
                  rows={2}
                  placeholder={fieldDef?.placeholder || ""}
                />
              ) : (
                <Input
                  id={`field-${field}`}
                  type={fieldDef?.type === "number" ? "number" : "text"}
                  value={fieldValues[field] || ""}
                  onChange={(e) => setFieldValues({ ...fieldValues, [field]: e.target.value })}
                  placeholder={fieldDef?.placeholder || ""}
                />
              )}
            </div>
          );
        })}
      </div>
      {erro && <p className="text-sm text-destructive">{erro}</p>}
      <Button type="submit" className="w-full">
        Continuar com os dados preenchidos
      </Button>
    </form>
  );
}
