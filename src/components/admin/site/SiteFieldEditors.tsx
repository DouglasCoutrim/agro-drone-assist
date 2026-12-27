import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Plus, Trash2 } from 'lucide-react';

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  rows?: number;
}

/** Campo de texto simples (input ou textarea) usado nos formulários do site. */
export function TextField({ id, label, value, onChange, placeholder, hint, multiline, rows = 3 }: TextFieldProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows}
          className="min-h-[84px]"
        />
      ) : (
        <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      )}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

interface StringListEditorProps {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel?: string;
  placeholder?: string;
  hint?: string;
}

/** Lista de textos simples (bullets, selos, tags) com adicionar/remover. */
export function StringListEditor({ label, items, onChange, addLabel = 'Adicionar item', placeholder, hint }: StringListEditorProps) {
  const update = (index: number, value: string) => {
    onChange(items.map((item, idx) => (idx === index ? value : item)));
  };
  const remove = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="space-y-2">
        {items.map((item, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              aria-label={`${label} — item ${index + 1}`}
              value={item}
              placeholder={placeholder}
              onChange={(e) => update(index, e.target.value)}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remover item ${index + 1} de ${label}`}
              onClick={() => remove(index)}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          </div>
        ))}
      </div>
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...items, ''])}>
        <Plus className="mr-1.5 h-4 w-4" /> {addLabel}
      </Button>
    </div>
  );
}

export interface RecordFieldDef {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'select';
  options?: { value: string; label: string }[];
  placeholder?: string;
  hint?: string;
}

interface RecordListEditorProps<T extends object> {
  label: string;
  items: T[];
  onChange: (items: T[]) => void;
  fields: RecordFieldDef[];
  newItem: () => T;
  addLabel?: string;
  itemTitle?: (item: T, index: number) => string;
  canAdd?: boolean;
  canRemove?: boolean;
  emptyMessage?: string;
  hint?: string;
}

/** Lista de registros (cards, FAQ, links, linhas da comparação...) com campos configuráveis. */
export function RecordListEditor<T extends object>({
  label,
  items,
  onChange,
  fields,
  newItem,
  addLabel = 'Adicionar',
  itemTitle,
  canAdd = true,
  canRemove = true,
  emptyMessage = 'Nenhum item configurado.',
  hint,
}: RecordListEditorProps<T>) {
  const update = (index: number, key: string, value: string) => {
    onChange(items.map((item, idx) => (idx === index ? ({ ...item, [key]: value } as T) : item)));
  };
  const remove = (index: number) => {
    onChange(items.filter((_, idx) => idx !== index));
  };
  const add = () => {
    onChange([...items, newItem()]);
  };

  return (
    <div className="space-y-3">
      <div>
        <Label>{label}</Label>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>

      {items.length === 0 && (
        <p className="rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
          {emptyMessage}
        </p>
      )}

      {items.map((item, index) => (
        <div key={index} className="rounded-xl border bg-muted/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {itemTitle ? itemTitle(item, index) : `${label} ${index + 1}`}
            </p>
            {canRemove && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remover item ${index + 1} de ${label}`}
                onClick={() => remove(index)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((field) => {
              const value = String((item as Record<string, unknown>)[field.key] ?? '');
              const fieldId = `site-list-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${index}-${field.key}`;
              if (field.type === 'select') {
                return (
                  <div key={field.key} className="space-y-2">
                    <Label htmlFor={fieldId}>{field.label}</Label>
                    <Select value={value} onValueChange={(v) => update(index, field.key, v)}>
                      <SelectTrigger id={fieldId}>
                        <SelectValue placeholder={field.placeholder || 'Selecione'} />
                      </SelectTrigger>
                      <SelectContent>
                        {(field.options ?? []).map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                );
              }
              if (field.type === 'textarea') {
                return (
                  <div key={field.key} className="space-y-2 sm:col-span-2">
                    <Label htmlFor={fieldId}>{field.label}</Label>
                    <Textarea
                      id={fieldId}
                      value={value}
                      placeholder={field.placeholder}
                      onChange={(e) => update(index, field.key, e.target.value)}
                    />
                    {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
                  </div>
                );
              }
              return (
                <div key={field.key} className="space-y-2">
                  <Label htmlFor={fieldId}>{field.label}</Label>
                  <Input
                    id={fieldId}
                    value={value}
                    placeholder={field.placeholder}
                    onChange={(e) => update(index, field.key, e.target.value)}
                  />
                  {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {canAdd && (
        <Button type="button" variant="outline" size="sm" onClick={add}>
          <Plus className="mr-1.5 h-4 w-4" /> {addLabel}
        </Button>
      )}
    </div>
  );
}
