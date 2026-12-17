import { cn } from '@yeos/utils';
import type { StreamTraceEvent } from '@yeos/data-access/api';
import {
  BookOpen,
  Brain,
  ChevronDown,
  ClipboardCheck,
  FileEdit,
  GitFork,
  Globe,
  Layers,
  ListChecks,
  MessageCircleQuestion,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import * as React from 'react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getPanelElapsed, getStreamingOutput } from './thinking-placement';
import {
  createThinkingStepTools,
  formatTiming,
  type ToolStep,
} from './thinking-steps';

const ansiRegex = new RegExp(String.raw`\x1b\[[0-9;]*m`, 'g');
const ansiColorMap: Record<number, string> = {
  30: 'text-gray-600 dark:text-gray-400',
  31: 'text-rose-600 dark:text-rose-400',
  32: 'text-emerald-700 dark:text-emerald-400',
  33: 'text-amber-700 dark:text-amber-400',
  34: 'text-sky-700 dark:text-sky-400',
  35: 'text-fuchsia-700 dark:text-fuchsia-400',
  36: 'text-cyan-700 dark:text-cyan-400',
  37: 'text-gray-700 dark:text-gray-200',
  90: 'text-gray-500 dark:text-gray-400',
  91: 'text-rose-600 dark:text-rose-300',
  92: 'text-emerald-600 dark:text-emerald-300',
  93: 'text-amber-600 dark:text-amber-300',
  94: 'text-sky-600 dark:text-sky-300',
  95: 'text-fuchsia-600 dark:text-fuchsia-300',
  96: 'text-cyan-600 dark:text-cyan-300',
  97: 'text-foreground',
};

const renderAnsiText = (input: string) => {
  const parts: Array<{ text: string; className?: string }> = [];
  let lastIndex = 0;
  let currentClass: string | undefined;
  let dimmed = false;
  let isBold = false;

  const regex = new RegExp(ansiRegex);
  let match = regex.exec(input);
  while (match) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      const text = input.slice(lastIndex, index);
      const classNames = [
        currentClass,
        dimmed ? 'opacity-70' : '',
        isBold ? 'font-semibold' : '',
      ]
        .filter(Boolean)
        .join(' ');
      parts.push({ text, className: classNames || undefined });
    }

    const codes = match[0]
      .slice(2, -1)
      .split(';')
      .map((value: string) => Number(value));
    for (const code of codes) {
      if (code === 0) {
        currentClass = undefined;
        dimmed = false;
        isBold = false;
      } else if (code === 1) {
        isBold = true;
      } else if (code === 2) {
        dimmed = true;
      } else if (ansiColorMap[code]) {
        currentClass = ansiColorMap[code];
      }
    }

    lastIndex = index + match[0].length;
    match = regex.exec(input);
  }

  if (lastIndex < input.length) {
    const text = input.slice(lastIndex);
    const classNames = [
      currentClass,
      dimmed ? 'opacity-70' : '',
      isBold ? 'font-semibold' : '',
    ]
      .filter(Boolean)
      .join(' ');
    parts.push({ text, className: classNames || undefined });
  }

  return parts.map((part, index) => (
    <span key={`ansi-${index}`} className={part.className}>
      {part.text}
    </span>
  ));
};

function BashLine({ line }: { line: string }) {
  const timingRegex = /(\d+(?:\.\d+)?(?:ms|s))/g;
  const timing = line.match(timingRegex)?.[0];

  return (
    <div className="font-mono text-[12px] leading-relaxed w-full flex justify-between items-baseline opacity-80 group">
      <span className="truncate text-gray-600 dark:text-gray-400">
        {renderAnsiText(line.replace(/^>\s*/, ''))}
      </span>
      {timing && (
        <span className="text-[10px] text-muted-foreground font-mono ml-4 shrink-0">
          {timing}
        </span>
      )}
    </div>
  );
}

const EASE_OUT_QUINT = [0.23, 1, 0.32, 1] as const;

/** Each cell lights up as a chevron wavefront driving right. */
const DRIVE_DELAYS = Array.from({ length: 9 }, (_, index) => {
  const row = Math.floor(index / 3);
  const column = index % 3;
  return (column + Math.abs(row - 1)) * 0.09;
});

/**
 * A 3×3 pixel grid with a chevron wave sweeping through it. The 650ms cycle is
 * shorter than the sweep, so two fronts are always in flight.
 */
function DriveLoader() {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 grid-cols-[repeat(3,4px)] gap-[1.5px] text-slate-700 dark:text-slate-200"
    >
      {DRIVE_DELAYS.map((delay, index) => (
        <motion.span
          key={index}
          className="size-[4px] rounded-[1px] bg-current"
          initial={{ opacity: 0.15 }}
          animate={{ opacity: [0.15, 1, 0.15] }}
          transition={{
            duration: 0.65,
            ease: 'easeInOut',
            delay,
            repeat: Infinity,
          }}
        />
      ))}
    </span>
  );
}

/** Seconds since mount, ticking every tenth of a second. */
function LiveElapsed() {
  const [tenths, setTenths] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTenths((value) => value + 1), 100);
    return () => clearInterval(timer);
  }, []);
  const seconds = tenths / 10;
  return (
    <span className="font-mono text-[12px] font-normal tabular-nums text-slate-400 dark:text-slate-500">
      {seconds < 60
        ? `${seconds.toFixed(1)}s`
        : `${Math.floor(seconds / 60)}m ${(seconds % 60).toFixed(1)}s`}
    </span>
  );
}

/**
 * A highlight sweeping through muted text. The gradient tile is twice the
 * text's width and repeats, so moving it by exactly one tile loops seamlessly.
 */
function ShimmerText({ children }: { children: React.ReactNode }) {
  return (
    <motion.span
      className="whitespace-nowrap bg-[linear-gradient(90deg,var(--shimmer-base)_35%,var(--shimmer-highlight)_50%,var(--shimmer-base)_65%)] bg-[length:200%_100%] bg-clip-text text-transparent [--shimmer-base:var(--color-slate-400)] [--shimmer-highlight:var(--color-slate-800)] dark:[--shimmer-base:var(--color-slate-500)] dark:[--shimmer-highlight:var(--color-slate-100)]"
      initial={{ backgroundPosition: '100% 0' }}
      animate={{ backgroundPosition: '-100% 0' }}
      transition={{ duration: 1.4, ease: 'linear', repeat: Infinity }}
    >
      {children}
    </motion.span>
  );
}

function StepIcon({
  category,
  active,
}: {
  category: ToolStep['category'];
  active: boolean;
}) {
  if (active) {
    return (
      <span className="size-3 animate-spin rounded-full border-[1.5px] border-slate-300 border-t-slate-600 dark:border-white/15 dark:border-t-slate-300" />
    );
  }
  const cls = 'size-3.5 text-slate-400 dark:text-slate-500';
  switch (category) {
    case 'search':
      return <Search className={cls} />;
    case 'read':
      return <BookOpen className={cls} />;
    case 'list':
      return <Layers className={cls} />;
    case 'run':
      return <Terminal className={cls} />;
    case 'edit':
      return <FileEdit className={cls} />;
    case 'plan':
      return <ListChecks className={cls} />;
    case 'check':
      return <ClipboardCheck className={cls} />;
    case 'thinking':
      return <Brain className={cls} />;
    case 'clarification':
      return <MessageCircleQuestion className={cls} />;
    case 'delegate':
      return <GitFork className={cls} />;
    case 'web':
      return <Globe className={cls} />;
    default:
      return <Wrench className={cls} />;
  }
}

const SUBAGENT_TEXT =
  'max-h-56 overflow-y-auto text-[12px] leading-[1.55] break-words whitespace-pre-wrap text-slate-500 dark:text-slate-400';

/**
 * What a delegation holds when opened: the brief the agent wrote, the steps
 * the sub-agent took (live while it runs) and the result it handed back.
 */
function SubagentDetail({
  step,
  working,
  getStepPresentation,
  briefLabel,
  resultLabel,
}: {
  step: ToolStep;
  working: boolean;
  getStepPresentation: (step: ToolStep) => {
    primary: string;
    argument: string;
  };
  briefLabel: string;
  resultLabel: string;
}) {
  const heading =
    'text-[10.5px] font-medium tracking-wide text-slate-400 uppercase dark:text-slate-500';
  return (
    <div
      className="mt-0.5 mb-1.5 ml-[7px] flex flex-col gap-1.5 border-l border-slate-200 py-0.5 pl-3.5 dark:border-white/10"
      data-testid="subagent-detail"
    >
      {step.task ? (
        <div className="flex flex-col gap-0.5">
          <span className={heading}>{briefLabel}</span>
          <p
            className={cn(
              SUBAGENT_TEXT,
              step.script && 'font-mono text-[11px]',
            )}
          >
            {step.task}
          </p>
        </div>
      ) : null}
      {(step.children ?? []).length > 0 ? (
        <div className="flex flex-col">
          {(step.children ?? []).map((child, childIndex) => {
            const { primary, argument } = getStepPresentation(child);
            const active = working && child.done === false;
            return (
              <div
                key={child.toolCallId ?? childIndex}
                role={active ? 'status' : undefined}
                className={cn(
                  'flex h-6 min-w-0 items-center gap-2 text-[12.5px]',
                  active
                    ? 'text-slate-800 dark:text-slate-100'
                    : 'text-slate-500 dark:text-slate-400',
                )}
              >
                <span
                  aria-hidden="true"
                  className="flex size-3.5 shrink-0 items-center justify-center"
                >
                  <StepIcon
                    category={child.iconCategory ?? child.category}
                    active={active}
                  />
                </span>
                <span className="shrink-0 whitespace-nowrap">{primary}</span>
                {argument ? (
                  <span
                    className="min-w-0 truncate font-mono text-[11.5px] text-slate-400 dark:text-slate-500"
                    title={argument}
                  >
                    {argument}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}
      {step.result ? (
        <div className="flex flex-col gap-0.5">
          <span className={heading}>{resultLabel}</span>
          <p className={SUBAGENT_TEXT}>{step.result}</p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The shimmering "Thinking" line with its timer, shown while yeos works and
 * has no steps to show yet; also where an answer is about to start, e.g.
 * right after a member approves an action in the chat.
 */
export function ThinkingIndicator({
  className,
  'data-testid': testId = 'thinking-indicator',
}: {
  className?: string;
  'data-testid'?: string;
}) {
  const { t } = useTranslation('chatKit');
  return (
    <div
      className={cn(
        'not-prose mb-4 animate-in fade-in duration-300',
        className,
      )}
      data-testid={testId}
    >
      <div
        role="status"
        className="flex w-fit items-center gap-2.5 px-0.5 py-1 text-[13px] font-medium"
      >
        <DriveLoader />
        <ShimmerText>{t('thinking.label')}</ShimmerText>
        <LiveElapsed />
      </div>
    </div>
  );
}

type ThinkingPanelProps = {
  panelKey: string;
  /** The trace events this panel covers. */
  events: StreamTraceEvent[];
  /** The message's whole trace, used to time where this panel starts. */
  traceEvents: StreamTraceEvent[];
  /** Whether this is the panel the model is currently working in. */
  isActive: boolean;
  isSending: boolean;
  /**
   * Elapsed time to show when the events carry none. The live status timings
   * keep ticking after the last trace event, so they fit the active panel.
   */
  fallbackElapsed?: number | null;
  hideWorkingStatus?: boolean;
};

/**
 * The agent's trace for one stretch of work: a shimmering "Thinking" header
 * while the model works, then a "Worked for Xs" disclosure over the steps it
 * took. The steps unfold while the panel is live and fold away once it
 * settles; an explicit toggle by the user wins over both.
 */
export function ThinkingPanel({
  panelKey,
  events,
  traceEvents,
  isActive,
  isSending,
  fallbackElapsed = null,
  hideWorkingStatus = false,
}: ThinkingPanelProps) {
  const { t } = useTranslation('chatKit');
  const [openOverride, setOpenOverride] = useState<boolean | null>(null);
  const [expandedSteps, setExpandedSteps] = useState<Record<number, boolean>>(
    {},
  );
  const { buildThinkingSteps, isHiddenWorkingStep, getStepPresentation } =
    createThinkingStepTools(t, { hideWorkingStatus });
  const steps = buildThinkingSteps(events).filter(
    (step) => !isHiddenWorkingStep(step),
  );
  const working = isActive && isSending;

  if (steps.length === 0) {
    // A finished answer without steps needs no panel at all.
    if (!working) return null;
    return <ThinkingIndicator data-testid={`thinking-panel-${panelKey}`} />;
  }

  const lastStepIndex = steps.length - 1;
  const lastRunIndex = steps.reduce(
    (lastIndex, step, stepIndex) =>
      step.category === 'run' ? stepIndex : lastIndex,
    -1,
  );
  const streamingOutput = getStreamingOutput(events);
  const elapsed =
    getPanelElapsed(events, traceEvents) ?? (isActive ? fallbackElapsed : null);
  const isOpen = openOverride ?? working;

  return (
    <div
      className="not-prose mb-4 animate-in fade-in duration-300"
      data-testid={`thinking-panel-${panelKey}`}
    >
      <button
        type="button"
        onClick={() => setOpenOverride(!isOpen)}
        aria-expanded={isOpen}
        className="-mx-1.5 flex w-fit items-center gap-1.5 rounded-md px-1.5 py-1 text-[13px] font-medium transition-colors duration-100 hover:bg-slate-100 dark:hover:bg-white/5"
        data-testid={`thinking-summary-${panelKey}`}
      >
        {working ? (
          <>
            <DriveLoader />
            <ShimmerText>{t('thinking.label')}</ShimmerText>
            <LiveElapsed />
          </>
        ) : (
          <>
            {/* A size-4 box keeps the chevron centred over the step rail. */}
            <span className="flex size-4 shrink-0 items-center justify-center text-slate-400 dark:text-slate-500">
              <ChevronDown
                aria-hidden="true"
                strokeWidth={2.2}
                className={cn(
                  'size-3 transition-transform duration-200',
                  !isOpen && '-rotate-90',
                )}
              />
            </span>
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.35, ease: 'easeOut' }}
              className="whitespace-nowrap text-slate-600 dark:text-slate-300"
            >
              {elapsed != null
                ? t('thinking.workedFor', {
                    defaultValue: 'Worked for {{duration}}',
                    duration: formatTiming(elapsed),
                  })
                : t('thinking.agentStepsCount', { count: steps.length })}
            </motion.span>
          </>
        )}
      </button>
      {/* Collapsing rows from 1fr to 0fr animates to the content's real
          height, and keeping the steps mounted lets a reopen skip replaying
          every row's entrance. */}
      <div
        className={cn(
          'grid transition-[grid-template-rows,opacity] duration-400 ease-[cubic-bezier(0.23,1,0.32,1)]',
          isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
        inert={!isOpen}
      >
        <div className="overflow-hidden">
          <div className="relative mt-0.5 ml-[7px] pl-4">
            <span
              aria-hidden="true"
              className="absolute top-0 bottom-1 left-0 w-px bg-slate-200 dark:bg-white/10"
            />
            <div className="flex flex-col gap-0.5 py-1">
              {steps.map((step, stepIndex) => {
                // Delegations report their own end and run side by side;
                // for every other step the last row is the one in progress.
                const isActiveStep =
                  working &&
                  (step.done != null
                    ? !step.done
                    : stepIndex === lastStepIndex);
                const showRunOutput =
                  step.category === 'run' && stepIndex === lastRunIndex;
                const children = step.children ?? [];
                const isDelegation =
                  children.length > 0 || Boolean(step.task || step.result);
                // A sub-agent's steps show while it works and fold away
                // with its result once it is back.
                const showLogs =
                  expandedSteps[stepIndex] ?? (isDelegation && isActiveStep);
                const queries = step.queries ?? [];
                const isExpandable =
                  step.logs.length > 0 || queries.length > 1 || isDelegation;
                const toggleLogs = () =>
                  setExpandedSteps((prev) => ({
                    ...prev,
                    [stepIndex]: !showLogs,
                  }));
                const meta =
                  step.meta ??
                  (step.failed
                    ? t('thinking.subagentFailed')
                    : children.length > 0
                      ? t('thinking.subagentStepCount', {
                          count: children.length,
                        })
                      : undefined);
                const presentation = getStepPresentation(step);
                // Several searches collapse into a count; each query then
                // gets its own row when expanded.
                const primary =
                  queries.length > 1
                    ? t('thinking.ranSearches', {
                        count: queries.length,
                        defaultValue: 'Ran {{count}} searches',
                      })
                    : presentation.primary;
                const chip =
                  queries.length === 1
                    ? queries[0]
                    : queries.length > 1
                      ? ''
                      : presentation.argument;
                const monoChip =
                  queries.length === 1 ||
                  ['run', 'edit', 'web'].includes(
                    step.iconCategory ?? step.category ?? '',
                  );

                return (
                  <motion.div
                    key={stepIndex}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.3, ease: EASE_OUT_QUINT }}
                  >
                    <div
                      className={cn(
                        'group/row -mx-1.5 flex h-7 min-w-0 items-center gap-2 rounded-md px-1.5 text-[12.5px] transition-colors duration-200',
                        isActiveStep
                          ? 'text-slate-800 dark:text-slate-100'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100',
                        isExpandable &&
                          'cursor-pointer hover:bg-slate-100 dark:hover:bg-white/5',
                      )}
                      onClick={isExpandable ? toggleLogs : undefined}
                      onKeyDown={
                        isExpandable
                          ? (event) => {
                              if (event.key !== 'Enter' && event.key !== ' ') {
                                return;
                              }
                              event.preventDefault();
                              toggleLogs();
                            }
                          : undefined
                      }
                      role={
                        isExpandable
                          ? 'button'
                          : isActiveStep
                            ? 'status'
                            : undefined
                      }
                      aria-expanded={isExpandable ? showLogs : undefined}
                      tabIndex={isExpandable ? 0 : undefined}
                    >
                      {/* An expandable row trades its icon for a chevron on
                          hover and while open. */}
                      <span
                        aria-hidden="true"
                        className="relative flex size-3.5 shrink-0 items-center justify-center"
                      >
                        <span
                          className={cn(
                            'flex transition-opacity duration-100',
                            isExpandable &&
                              !isActiveStep &&
                              'group-hover/row:opacity-0',
                            isExpandable &&
                              !isActiveStep &&
                              showLogs &&
                              'opacity-0',
                          )}
                        >
                          <StepIcon
                            category={step.iconCategory ?? step.category}
                            active={isActiveStep}
                          />
                        </span>
                        {isExpandable && !isActiveStep ? (
                          <ChevronDown
                            strokeWidth={2.2}
                            className={cn(
                              'absolute size-3 text-slate-400 transition-[opacity,transform] duration-150 group-hover/row:opacity-100 dark:text-slate-500',
                              showLogs ? 'opacity-100' : '-rotate-90 opacity-0',
                            )}
                          />
                        ) : null}
                      </span>
                      <span className="shrink-0 whitespace-nowrap">
                        {primary}
                      </span>
                      {queries.length === 1 ? (
                        <span className="shrink-0 whitespace-nowrap">
                          {t('thinking.searchFor', { defaultValue: 'for' })}
                        </span>
                      ) : null}
                      {chip ? (
                        <span
                          className={cn(
                            'min-w-0 truncate text-[11.5px] text-slate-400 transition-colors group-hover/row:text-slate-500 dark:text-slate-500 dark:group-hover/row:text-slate-400',
                            monoChip && 'font-mono',
                          )}
                          title={chip}
                        >
                          {chip}
                        </span>
                      ) : null}
                      {meta ? (
                        <span className="ml-auto shrink-0 pl-2 text-[11.5px] font-normal text-slate-400 tabular-nums dark:text-slate-500">
                          {meta}
                        </span>
                      ) : null}
                    </div>
                    <AnimatePresence initial={false}>
                      {isExpandable && showLogs && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.2, ease: EASE_OUT_QUINT }}
                          className="overflow-hidden"
                        >
                          {queries.length > 1 ? (
                            <div className="mt-0.5 ml-[22px] flex flex-col">
                              {queries.map((query) => (
                                <div
                                  key={query}
                                  className="group/row flex h-6 min-w-0 items-center gap-1.5 text-[12.5px] text-slate-500 dark:text-slate-400"
                                >
                                  <Search
                                    aria-hidden="true"
                                    className="size-3.5 shrink-0 text-slate-400 dark:text-slate-500"
                                  />
                                  <span className="shrink-0 whitespace-nowrap transition-colors group-hover/row:text-slate-900 dark:group-hover/row:text-slate-100">
                                    {t('thinking.searchedKnowledgeBase', {
                                      defaultValue: 'Searched knowledge base',
                                    })}
                                  </span>
                                  <span className="shrink-0 whitespace-nowrap transition-colors group-hover/row:text-slate-900 dark:group-hover/row:text-slate-100">
                                    {t('thinking.searchFor', {
                                      defaultValue: 'for',
                                    })}
                                  </span>
                                  <span
                                    className="min-w-0 truncate font-mono text-[11.5px] text-slate-400 transition-colors group-hover/row:text-slate-500 dark:text-slate-500 dark:group-hover/row:text-slate-400"
                                    title={query}
                                  >
                                    {query}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : null}
                          {isDelegation ? (
                            <SubagentDetail
                              step={step}
                              working={working}
                              getStepPresentation={getStepPresentation}
                              briefLabel={
                                step.script
                                  ? t('thinking.scriptCode')
                                  : t('thinking.subagentBrief')
                              }
                              resultLabel={t('thinking.subagentResult')}
                            />
                          ) : null}
                          <div
                            className={cn(
                              'mt-0.5 mb-1 ml-[7px] flex flex-col gap-0.5 border-l border-slate-200 py-0.5 pl-3.5 dark:border-white/10',
                              step.logs.length === 0 && 'hidden',
                            )}
                          >
                            {step.logs.map((log, logIndex) => (
                              <span
                                key={logIndex}
                                className="font-mono text-[11px] leading-[1.6] break-words text-slate-400 dark:text-slate-500"
                              >
                                {log}
                              </span>
                            ))}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                    {showRunOutput && streamingOutput.length > 0 ? (
                      <div className="mt-0.5 ml-[22px] space-y-0.5">
                        {streamingOutput.map((line, lineIndex) => (
                          <BashLine key={lineIndex} line={line} />
                        ))}
                      </div>
                    ) : null}
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
