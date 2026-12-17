import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import * as React from 'react';
import {
  AppError,
  compileAppScript,
  evaluateAppExpression,
  runAppProgram,
  type AppScope,
  type AppValue,
} from './app-runtime';
import { AppActionsContext, AppLabelsContext } from './app-context';
import {
  InlineText,
  renderNodes,
  type AppRenderContext,
  type RenderContext,
} from './generative-ui-block';
import {
  matchBrace,
  nodeText,
  type UiElementNode,
  type UiNode,
  type UiPropValue,
} from './parse';
import { resolveProps } from './registry';

/**
 * An interactive calculator: `<state/>` holds what the reader can change,
 * `<script>` derives values from it, and every `{…}` in the markup shows the
 * current result. State lives in the page only; the answer never changes.
 */

const MAX_EACH_ITEMS = 100;

// Props that are read by the app itself rather than shown as text.
const STRUCTURAL_PROPS = new Set(['data', 'test', 'items', 'options', 'bind']);

type State = Record<string, AppValue>;

function findChild(nodes: UiNode[], tag: string): UiElementNode | null {
  for (const node of nodes) {
    if (node.type === 'element' && node.tag === tag) return node;
  }
  return null;
}

function initialState(node: UiElementNode | null): State {
  if (!node) return {};
  const state: State = { ...node.props };
  for (const [name, code] of Object.entries(node.exprs ?? {})) {
    try {
      state[name] = evaluateAppExpression(code, new Map());
    } catch {
      // A starting value that is not a literal is left out.
    }
  }
  return state;
}

function displayValue(value: AppValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '–';
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return String(value);
  }
  return '';
}

type Option = { value: AppValue; label: string };

function toOptions(value: AppValue): Option[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((option): Option[] => {
    if (typeof option === 'string' || typeof option === 'number') {
      return [{ value: option, label: String(option) }];
    }
    if (option && typeof option === 'object' && 'value' in option) {
      const { value: optionValue, label } = option as {
        value: AppValue;
        label?: unknown;
      };
      return [
        {
          value: optionValue,
          label: typeof label === 'string' ? label : displayValue(optionValue),
        },
      ];
    }
    return [];
  });
}

const fieldLabel = 'min-w-0 text-sm';

function Slider({
  label,
  display,
  value,
  min,
  max,
  step,
  onChange,
  inline,
}: {
  label: string;
  display: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
  inline: (text: string) => React.ReactNode;
}) {
  const id = React.useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className="flex min-w-0 items-baseline justify-between gap-3">
        <label htmlFor={id} className={fieldLabel}>
          {inline(label)}
        </label>
        <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
          {inline(display)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-5 w-full cursor-pointer accent-foreground"
      />
    </div>
  );
}

function Choice({
  label,
  options,
  value,
  onChange,
  inline,
}: {
  label: string;
  options: Option[];
  value: AppValue;
  onChange: (value: AppValue) => void;
  inline: (text: string) => React.ReactNode;
}) {
  const id = React.useId();
  const selected = (option: Option) => String(option.value) === String(value);
  if (options.length <= 3) {
    return (
      <div className="flex min-w-0 flex-col gap-1.5">
        {label ? (
          <span id={`${id}-label`} className={fieldLabel}>
            {inline(label)}
          </span>
        ) : null}
        <div
          role="radiogroup"
          aria-labelledby={label ? `${id}-label` : undefined}
          className="inline-flex w-fit max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-0.5"
        >
          {options.map((option) => (
            <button
              key={String(option.value)}
              type="button"
              role="radio"
              aria-checked={selected(option)}
              onClick={() => onChange(option.value)}
              className={`rounded-md px-3 py-1 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                selected(option)
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      {label ? (
        <legend className={`${fieldLabel} mb-1.5`}>{inline(label)}</legend>
      ) : null}
      {options.map((option, index) => (
        <label
          key={String(option.value)}
          htmlFor={`${id}-${index}`}
          className="flex min-w-0 cursor-pointer items-center gap-2.5 text-sm"
        >
          <input
            id={`${id}-${index}`}
            type="radio"
            name={id}
            checked={selected(option)}
            onChange={() => onChange(option.value)}
            className="size-4 shrink-0 cursor-pointer accent-foreground"
          />
          <span className="min-w-0">{option.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function Toggle({
  label,
  checked,
  onChange,
  inline,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  inline: (text: string) => React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-w-0 items-center justify-between gap-3 rounded-md text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="min-w-0">{inline(label)}</span>
      <span
        aria-hidden
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors motion-reduce:transition-none ${
          checked ? 'bg-foreground' : 'bg-muted-foreground/30'
        }`}
      >
        <span
          className={`size-4 rounded-full bg-background shadow-sm transition-transform motion-reduce:transition-none ${
            checked ? 'translate-x-[18px]' : 'translate-x-0.5'
          }`}
        />
      </span>
    </button>
  );
}

const actionButton =
  'inline-flex w-fit items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40';

export default function AppBlock({
  node,
  context,
}: {
  node: UiElementNode;
  /** The surrounding render context, without an app. */
  context: RenderContext;
}) {
  const labels = React.useContext(AppLabelsContext);
  const actions = React.useContext(AppActionsContext);
  const { streaming } = context;
  const stateNode = findChild(node.children, 'state');
  const scriptNode = findChild(node.children, 'script');

  // While streaming, a failed value is most likely one that has not arrived.
  const placeholder = streaming ? '…' : '–';

  const initial = initialState(stateNode);
  const initialKey = JSON.stringify(initial);
  const [overrides, setOverrides] = React.useState<State>({});
  const state = React.useMemo<State>(() => {
    const merged: State = JSON.parse(initialKey);
    for (const [name, value] of Object.entries(overrides)) {
      if (name in merged) merged[name] = value;
    }
    return merged;
  }, [initialKey, overrides]);
  const changed = Object.keys(overrides).length > 0;
  const setValue = React.useCallback(
    (name: string, value: AppValue) =>
      setOverrides((current) => ({ ...current, [name]: value })),
    [],
  );

  const scriptSource =
    scriptNode && !scriptNode.open ? nodeText(scriptNode.children) : null;
  const program = React.useMemo(
    () => (scriptSource === null ? null : compileAppScript(scriptSource)),
    [scriptSource],
  );
  const run = React.useMemo(
    () =>
      program
        ? runAppProgram(program, state)
        : { scope: new Map(Object.entries(state)) as AppScope, errors: [] },
    [program, state],
  );
  // Counts what failed in this render: script errors plus every expression
  // that cannot be evaluated while the body renders below.
  const failures = { count: (program?.error ? 1 : 0) + run.errors.length };

  const inline = React.useCallback(
    (text: string) => (
      <InlineText text={text} components={context.components} />
    ),
    [context.components],
  );

  const make = (locals: State): AppRenderContext => {
    const evaluate = (code: string) => {
      try {
        return {
          ok: true as const,
          value: evaluateAppExpression(code, run.scope, locals),
        };
      } catch (error) {
        failures.count += 1;
        return {
          ok: false as const,
          error:
            error instanceof AppError ? error : new AppError(String(error)),
        };
      }
    };

    const interpolate = (text: string) => {
      let result = '';
      let index = 0;
      while (index < text.length) {
        const open = text.indexOf('{', index);
        if (open === -1) break;
        const close = matchBrace(text, open);
        if (close === -1) {
          // A `{` that never closes is still streaming in; hide it.
          if (streaming) return result + text.slice(index, open);
          break;
        }
        result += text.slice(index, open);
        const evaluated = evaluate(text.slice(open + 1, close - 1));
        result += evaluated.ok ? displayValue(evaluated.value) : placeholder;
        index = close;
      }
      return result + text.slice(index);
    };

    const props = (element: UiElementNode) => {
      const merged: Record<string, UiPropValue> = { ...element.props };
      for (const [key, code] of Object.entries(element.exprs ?? {})) {
        if (STRUCTURAL_PROPS.has(key)) continue;
        const evaluated = evaluate(code);
        if (!evaluated.ok) {
          merged[key] = placeholder;
          continue;
        }
        const { value } = evaluated;
        if (
          typeof value === 'string' ||
          typeof value === 'boolean' ||
          (typeof value === 'number' && Number.isFinite(value))
        ) {
          merged[key] = value;
        }
      }
      return merged;
    };

    const chartData = (element: UiElementNode) => {
      const code = element.exprs?.['data'];
      if (!code) return undefined;
      const evaluated = evaluate(code);
      return evaluated.ok && Array.isArray(evaluated.value)
        ? JSON.stringify(evaluated.value)
        : '';
    };

    const renderTag = (
      element: UiElementNode,
      index: number,
      renderContext: RenderContext,
    ): React.ReactNode => {
      const resolved = resolveProps(element.tag, props(element));
      const bind = typeof resolved.bind === 'string' ? resolved.bind : '';
      const label = typeof resolved.label === 'string' ? resolved.label : '';
      const bound = bind in state;
      switch (element.tag) {
        case 'state':
        case 'script':
          return null;
        case 'slider': {
          if (!bound) return null;
          const min = typeof resolved.min === 'number' ? resolved.min : 0;
          const max = typeof resolved.max === 'number' ? resolved.max : 100;
          const step =
            typeof resolved.step === 'number' && resolved.step > 0
              ? resolved.step
              : 1;
          const value = Number(state[bind]);
          return (
            <Slider
              key={index}
              label={label}
              display={
                typeof resolved.display === 'string'
                  ? resolved.display
                  : displayValue(value)
              }
              value={Number.isFinite(value) ? value : min}
              min={Math.min(min, max)}
              max={Math.max(min, max)}
              step={step}
              onChange={(next) => setValue(bind, next)}
              inline={inline}
            />
          );
        }
        case 'choice': {
          if (!bound) return null;
          const code = element.exprs?.['options'];
          const evaluated = code ? evaluate(code) : null;
          const options = evaluated?.ok ? toOptions(evaluated.value) : [];
          if (options.length === 0) return null;
          return (
            <Choice
              key={index}
              label={label}
              options={options}
              value={state[bind]}
              onChange={(next) => setValue(bind, next)}
              inline={inline}
            />
          );
        }
        case 'toggle':
          if (!bound) return null;
          return (
            <Toggle
              key={index}
              label={label}
              checked={Boolean(state[bind])}
              onChange={(next) => setValue(bind, next)}
              inline={inline}
            />
          );
        case 'if': {
          const code = element.exprs?.['test'];
          const shown = code
            ? (() => {
                const evaluated = evaluate(code);
                return evaluated.ok && Boolean(evaluated.value);
              })()
            : element.props['test'] === true;
          return shown ? (
            <React.Fragment key={index}>
              {renderNodes(element.children, renderContext)}
            </React.Fragment>
          ) : null;
        }
        case 'each': {
          const code = element.exprs?.['items'];
          const evaluated = code ? evaluate(code) : null;
          if (!evaluated?.ok || !Array.isArray(evaluated.value)) return null;
          const name =
            typeof element.props['as'] === 'string' &&
            /^[A-Za-z_$][\w$]*$/.test(element.props['as'])
              ? element.props['as']
              : 'item';
          return (
            <React.Fragment key={index}>
              {evaluated.value
                .slice(0, MAX_EACH_ITEMS)
                .map((item, position) => (
                  <React.Fragment key={position}>
                    {renderNodes(element.children, {
                      ...renderContext,
                      app: make({ ...locals, [name]: item }),
                    })}
                  </React.Fragment>
                ))}
            </React.Fragment>
          );
        }
        case 'button': {
          const content = renderNodes(element.children, {
            ...renderContext,
            inRow: true,
          });
          if (resolved.action === 'reset') {
            return (
              <button
                key={index}
                type="button"
                onClick={() => setOverrides({})}
                disabled={!changed}
                className={`${actionButton} border hover:bg-muted`}
              >
                {content}
              </button>
            );
          }
          if (resolved.action !== 'ask') return null;
          const prompt =
            typeof resolved.prompt === 'string' &&
            resolved.prompt !== placeholder
              ? resolved.prompt.trim()
              : '';
          const ask = actions.ask;
          return (
            <button
              key={index}
              type="button"
              onClick={() => ask && prompt && ask(prompt)}
              disabled={!ask || !prompt || streaming}
              className={`${actionButton} bg-foreground text-background hover:bg-foreground/90`}
            >
              {content}
            </button>
          );
        }
        default:
          return null;
      }
    };

    return { interpolate, props, chartData, renderTag };
  };

  const title =
    typeof node.props['title'] === 'string' ? node.props['title'] : '';
  const body = node.children.filter(
    (child) =>
      !(
        child.type === 'element' &&
        (child.tag === 'state' || child.tag === 'script')
      ),
  );
  const ready = Boolean(stateNode);
  // Rendered before the note below, so `failures` is complete when it is read.
  const content = ready
    ? renderNodes(body, { ...context, inRow: false, app: make({}) })
    : null;

  return (
    <section
      aria-label={title || labels.label}
      className="not-prose flex min-w-0 flex-col gap-4 rounded-xl border p-4"
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted"
          >
            <SlidersHorizontal className="size-4 text-muted-foreground" />
          </span>
          <span className="min-w-0 font-semibold">
            {title ? inline(title) : labels.label}
          </span>
        </div>
        <button
          type="button"
          data-print-hide=""
          onClick={() => setOverrides({})}
          disabled={!changed}
          title={labels.reset}
          aria-label={labels.reset}
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-0"
        >
          <RotateCcw aria-hidden className="size-4" />
        </button>
      </div>
      {ready ? (
        <div className="flex min-w-0 flex-col gap-3">{content}</div>
      ) : (
        <div className="text-sm text-muted-foreground">{labels.loading}</div>
      )}
      {!streaming && scriptSource !== null && failures.count > 0 ? (
        <div className="text-xs text-muted-foreground">
          {labels.partialError}
        </div>
      ) : null}
    </section>
  );
}
