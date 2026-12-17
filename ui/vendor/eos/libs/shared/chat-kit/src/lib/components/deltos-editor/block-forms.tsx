import { Button } from '@yeos/shared/ui';
import { Plus, X } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  readChecklist,
  readStats,
  writeChecklist,
  writeStats,
  type ChecklistFields,
  type StatFields,
} from './block-source';

const INPUT_CLASS =
  'h-9 w-full min-w-0 rounded-md border border-border bg-background px-2 text-sm text-foreground';

type FormProps = {
  source: string;
  onApply: (source: string) => void;
  onCancel: () => void;
};

function FormShell({
  label,
  onSubmit,
  onCancel,
  children,
}: {
  label: string;
  onSubmit: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation('chatKit');
  return (
    <form
      aria-label={label}
      className="not-prose flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel}>
          {t('deltos.editor.cancel')}
        </Button>
        <Button type="submit" size="sm">
          {t('deltos.editor.apply')}
        </Button>
      </div>
    </form>
  );
}

function Field({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <input
        className={INPUT_CLASS}
        value={value}
        maxLength={200}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** Label, value and hint of each `<stat>` in a block. */
export function StatForm({ source, onApply, onCancel }: FormProps) {
  const { t } = useTranslation('chatKit');
  const [stats, setStats] = useState<StatFields[]>(() => readStats(source));
  const change = (index: number, field: keyof StatFields, value: string) =>
    setStats((current) =>
      current.map((stat, at) =>
        at === index ? { ...stat, [field]: value } : stat,
      ),
    );
  return (
    <FormShell
      label={t('deltos.editor.statForm')}
      onSubmit={() => onApply(writeStats(source, stats))}
      onCancel={onCancel}
    >
      {stats.map((stat, index) => (
        <fieldset
          key={index}
          className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-3"
        >
          <legend className="mb-1 text-xs font-medium text-foreground">
            {t('deltos.editor.statItem', { index: index + 1 })}
          </legend>
          <Field
            label={t('deltos.editor.statLabel')}
            value={stat.label}
            onChange={(value) => change(index, 'label', value)}
          />
          <Field
            label={t('deltos.editor.statValue')}
            value={stat.value}
            onChange={(value) => change(index, 'value', value)}
          />
          <Field
            label={t('deltos.editor.statHint')}
            value={stat.hint}
            onChange={(value) => change(index, 'hint', value)}
          />
        </fieldset>
      ))}
    </FormShell>
  );
}

/** Title and items of a `<checklist>`. */
export function ChecklistForm({ source, onApply, onCancel }: FormProps) {
  const { t } = useTranslation('chatKit');
  const [fields, setFields] = useState<ChecklistFields>(
    () => readChecklist(source) ?? { title: '', items: [] },
  );
  const items = fields.items;
  const setItems = (next: ChecklistFields['items']) =>
    setFields((current) => ({ ...current, items: next }));
  return (
    <FormShell
      label={t('deltos.editor.checklistForm')}
      onSubmit={() => onApply(writeChecklist(source, fields))}
      onCancel={onCancel}
    >
      <Field
        label={t('deltos.editor.checklistTitle')}
        value={fields.title}
        onChange={(title) => setFields((current) => ({ ...current, title }))}
      />
      <ul className="flex flex-col gap-2">
        {items.map((item, index) => (
          <li key={index} className="flex min-w-0 items-center gap-2">
            <input
              type="checkbox"
              className="size-4 shrink-0"
              aria-label={t('deltos.editor.checklistDone', {
                index: index + 1,
              })}
              checked={item.checked}
              onChange={(event) =>
                setItems(
                  items.map((entry, at) =>
                    at === index
                      ? { ...entry, checked: event.target.checked }
                      : entry,
                  ),
                )
              }
            />
            <input
              className={INPUT_CLASS}
              aria-label={t('deltos.editor.checklistItem', {
                index: index + 1,
              })}
              value={item.text}
              maxLength={300}
              onChange={(event) =>
                setItems(
                  items.map((entry, at) =>
                    at === index
                      ? { ...entry, text: event.target.value }
                      : entry,
                  ),
                )
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="shrink-0"
              aria-label={t('deltos.editor.checklistRemove', {
                index: index + 1,
              })}
              onClick={() => setItems(items.filter((_, at) => at !== index))}
            >
              <X className="pointer-events-none" />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() =>
          setItems([
            ...items,
            {
              text: '',
              checked: false,
              group: items[items.length - 1]?.group ?? null,
            },
          ])
        }
      >
        <Plus className="pointer-events-none" />
        {t('deltos.editor.checklistAdd')}
      </Button>
    </FormShell>
  );
}
