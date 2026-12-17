import type { StreamTraceEvent } from '@yeos/data-access/api';
import type { useTranslation } from 'react-i18next';
import type en from '../../locales/en';

type ChatKitT = ReturnType<typeof useTranslation<'chatKit'>>['t'];

export type StepCategory =
  | 'search'
  | 'read'
  | 'list'
  | 'run'
  | 'edit'
  | 'plan'
  | 'check'
  | 'tool'
  | 'thinking'
  | 'clarification'
  | 'delegate'
  | 'web';

/**
 * Translated label per backend tool name. Tools missing here fall back to a
 * humanized version of their raw name, which reads as untranslated English in
 * a German or French conversation - so every built-in tool belongs in this map.
 * `category` only needs setting where the name-based heuristic guesses wrong.
 */
const BUILT_IN_TOOL_STEPS: Record<
  string,
  {
    labelKey: `thinking.${keyof typeof en.thinking}`;
    category?: StepCategory;
    iconCategory?: StepCategory;
  }
> = {
  search_knowledge_base: { labelKey: 'thinking.stepSearch' },
  search_brain_knowledge: { labelKey: 'thinking.stepSearchBrain' },
  fetch_full_section: { labelKey: 'thinking.stepRead', category: 'read' },
  fetch_documents: {
    labelKey: 'thinking.stepFetchDocuments',
    category: 'read',
  },
  query_table: { labelKey: 'thinking.stepQueryTable', category: 'read' },
  view_document_pages: {
    labelKey: 'thinking.stepViewPages',
    category: 'read',
  },
  read_pdf_form: { labelKey: 'thinking.stepReadPdfForm', category: 'read' },
  fill_pdf_form: { labelKey: 'thinking.stepFillPdfForm', category: 'edit' },
  edit_pdf_text: { labelKey: 'thinking.stepEditPdfText', category: 'edit' },
  edit_docx_text: { labelKey: 'thinking.stepEditDocxText', category: 'edit' },
  list_document_templates: { labelKey: 'thinking.stepListTemplates' },
  read_layout_guide: {
    labelKey: 'thinking.stepReadLayoutGuide',
    category: 'read',
  },
  create_document: {
    labelKey: 'thinking.stepCreateDocument',
    category: 'edit',
  },
  create_spreadsheet: {
    labelKey: 'thinking.stepCreateSpreadsheet',
    category: 'edit',
  },
  update_spreadsheet: {
    labelKey: 'thinking.stepUpdateSpreadsheet',
    category: 'edit',
  },
  create_image: {
    labelKey: 'thinking.stepCreateImage',
    category: 'edit',
  },
  web: {
    labelKey: 'thinking.stepWeb',
    category: 'read',
    iconCategory: 'web',
  },
  // Earlier conversations ran separate web fetch and search tools.
  webfetch: {
    labelKey: 'thinking.stepWebfetch',
    category: 'read',
    iconCategory: 'web',
  },
  websearch: {
    labelKey: 'thinking.stepWebsearch',
    category: 'read',
    iconCategory: 'web',
  },
  sandbox_execute: {
    labelKey: 'thinking.stepSandboxExecute',
    category: 'run',
  },
  external_tool: { labelKey: 'thinking.stepExternalTool' },
  ask_user_for_clarification: {
    labelKey: 'thinking.stepAskClarification',
    category: 'clarification',
  },
  delegate_to_subagent: {
    labelKey: 'thinking.stepDelegate',
    category: 'delegate',
  },
  // Its own icon, without the terminal output a `run` step collects.
  execute_workflow: { labelKey: 'thinking.stepScript', iconCategory: 'run' },
  context_check: { labelKey: 'thinking.stepCheck', category: 'check' },
  plan_query: { labelKey: 'thinking.stepPlan', category: 'plan' },
  // No category override: 'thinking' would make the reasoning handler fold
  // subsequent reasoning text into this step.
  synthesize_final_answer: {
    labelKey: 'thinking.stepThink',
    iconCategory: 'thinking',
  },
};

export type ToolStep = {
  label: string;
  detail: string;
  category?: StepCategory;
  iconCategory?: StepCategory;
  logs: string[];
  /** Right-aligned result summary, e.g. "10 results". */
  meta?: string;
  /** Distinct search queries, shown as a chip and listed when expanded. */
  queries?: string[];
  /** The tool call behind the step, to match later events to it. */
  toolCallId?: string;
  /**
   * Set on steps whose end is reported (delegations and the steps inside
   * them): several run side by side, so "the last row is the active one"
   * does not hold for them.
   */
  done?: boolean;
  failed?: boolean;
  /** A delegation: the brief, what the sub-agent did and what it returned. */
  task?: string;
  children?: ToolStep[];
  result?: string;
  /** A script instead of a sub-agent: `task` is its code. */
  script?: boolean;
};

const DELEGATE_TOOL = 'delegate_to_subagent';
const SCRIPT_TOOL = 'execute_workflow';
/**
 * Tools whose work is other tool calls: a sub-agent, a script. Their step
 * holds those calls as children and reports its own end.
 */
const CONTAINER_TOOLS = new Set([DELEGATE_TOOL, SCRIPT_TOOL]);

const textField = (source: unknown, key: string) => {
  if (!source || typeof source !== 'object') return '';
  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'string' ? value.trim() : '';
};

export const formatTiming = (seconds: number | null | undefined) => {
  if (seconds == null || Number.isNaN(seconds)) {
    return '-';
  }

  if (seconds < 1) {
    return `${Math.round(seconds * 1000)}ms`;
  }

  return `${seconds.toFixed(2)}s`;
};

type ThinkingStepOptions = {
  hideWorkingStatus?: boolean;
};

/**
 * Turns raw trace events into the rows a thinking panel shows. Bound to the
 * active translation so every label and placeholder resolves in the
 * conversation's language.
 */
export function createThinkingStepTools(
  t: ChatKitT,
  { hideWorkingStatus = false }: ThinkingStepOptions = {},
) {
  const getToolCategory = (event: StreamTraceEvent) => {
    if (event?.type !== 'tool_start' && event?.type !== 'bash_output') {
      return null;
    }

    if (event?.type === 'bash_output') return 'run';

    const tool = (event?.tool || '').toLowerCase();
    const desc = (event?.short_description || '').toLowerCase();

    if (tool.includes('bash') || tool === 'run_command') return 'run';
    if (tool.includes('edit') || tool.includes('write')) return 'edit';
    if (desc.includes('search') || tool.includes('search')) return 'search';
    if (desc.includes('read') || tool.includes('read')) return 'read';
    if (desc.includes('list') || tool.includes('list')) return 'list';

    return null;
  };

  /**
   * Turns a raw backend tool name into a readable label, so unknown tools read
   * as "Fetch documents" instead of a generic "Using tool".
   */
  const humanizeToolName = (toolName: string) => {
    const words = toolName
      .replace(/[_\-.]+/g, ' ')
      .replace(/([a-z\d])([A-Z])/g, '$1 $2')
      .trim()
      .toLowerCase();
    if (!words) return '';
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  /**
   * `thinking.working` is the placeholder the event builders assign when the
   * backend sent no description. Later events in the same step may replace it
   * with something real, so treat it as "still empty".
   */
  const isPlaceholderDetail = (detail: string | undefined) => {
    const trimmed = (detail ?? '').trim();
    return !trimmed || trimmed === String(t('thinking.working'));
  };

  /**
   * `hideWorkingStatus` keeps the bare "Arbeite..." status row out of embedded
   * conversations. Every tool step carries the placeholder until the backend
   * fills in a description, and a step with its own label reads fine on the
   * label alone, so only labelless ones go.
   */
  const isHiddenWorkingStep = (step: ToolStep) =>
    hideWorkingStatus &&
    isPlaceholderDetail(step.detail) &&
    !(step.label ?? '').trim();

  /**
   * Splits a step into the primary phrase and the monospaced argument beside
   * it. The placeholder must never reach the user, so the label carries the
   * row on its own in that case.
   */
  const getStepPresentation = (step: ToolStep) => {
    const placeholder = String(t('thinking.working'));
    const detail = (step.detail ?? '').trim();
    const isPlaceholder = isPlaceholderDetail(detail);
    const label = (step.label ?? '').trim();

    if (isPlaceholder) {
      return { primary: label || placeholder, argument: '' };
    }
    if (!label || detail === label) {
      return { primary: detail, argument: '' };
    }
    return { primary: label, argument: detail };
  };

  const formatToolStep = (
    event: Extract<StreamTraceEvent, { type: 'tool_start' }>,
  ): Omit<ToolStep, 'logs'> => {
    const toolName = event?.tool as string | undefined;
    const rawDescription = (event?.short_description || '').toString().trim();

    const category = (getToolCategory(event) ?? 'tool') as ToolStep['category'];
    const isRun = category === 'run';
    const isEdit = category === 'edit';

    if (isRun) {
      return {
        label: String(t('thinking.stepRun')),
        detail: rawDescription || String(t('thinking.working')),
        category,
      };
    }

    if (isEdit) {
      return {
        label: String(t('thinking.stepEdit')),
        detail: rawDescription || String(t('thinking.working')),
        category,
      };
    }

    const builtInStep = toolName ? BUILT_IN_TOOL_STEPS[toolName] : undefined;
    if (builtInStep) {
      return {
        label: String(t(builtInStep.labelKey)),
        detail: rawDescription || String(t('thinking.working')),
        category: builtInStep.category ?? category,
        iconCategory: builtInStep.iconCategory,
      };
    }

    return {
      label: toolName
        ? humanizeToolName(toolName) || String(t('thinking.stepTool'))
        : String(t('thinking.stepTool')),
      detail: rawDescription || String(t('thinking.working')),
      category,
    };
  };

  /** The latest step of a tool call; ids are unique within an answer. */
  const findStep = (steps: ToolStep[], toolCallId: string) => {
    for (let index = steps.length - 1; index >= 0; index -= 1) {
      if (steps[index].toolCallId === toolCallId) return steps[index];
    }
    return undefined;
  };

  const buildThinkingSteps = (traceEvents: StreamTraceEvent[]) => {
    const steps: ToolStep[] = [];

    traceEvents
      .filter((event) =>
        [
          'tool_start',
          'tool_end',
          'retrieval_info',
          'fetch_section_info',
          'context_check_info',
          'plan_info',
          'subagent_results',
          'subagent_step',
          'reasoning',
        ].includes(event?.type),
      )
      // Status events ("Agent wird ausgewählt...", "Nächster Schritt wird
      // entschieden...", "Antwort wird erstellt...") are bookkeeping of the
      // pipeline, and the live header already says the model is working, so
      // they never become steps.
      .forEach((event) => {
        if (event.type === 'reasoning') {
          const content = String(event.content ?? '').trim();
          if (!content) return;

          const currentStep = steps[steps.length - 1];
          if (currentStep?.category === 'thinking') {
            currentStep.logs.push(content);
          } else {
            steps.push({
              label: String(t('thinking.stepThink')),
              detail: content,
              category: 'thinking',
              logs: [],
            });
          }
          return;
        }

        if (event.type === 'tool_start') {
          const logs: string[] = [];
          const details = event?.details;
          if (details != null) {
            logs.push(
              typeof details === 'string'
                ? details
                : JSON.stringify(details, null, 2),
            );
          }

          if (event.tool === SCRIPT_TOOL) {
            // One row for the script; its calls arrive as steps under it,
            // and its code is what opens when the row is clicked.
            const formatted = formatToolStep(event);
            const code =
              (event.subagent_task ?? '').trim() ||
              textField(event.details, 'code');
            const script: ToolStep = {
              ...formatted,
              label: String(t('thinking.stepScript')),
              detail: String(t('thinking.working')),
              logs: [],
              toolCallId: event.tool_call_id,
              done: false,
              task: code || undefined,
              script: true,
              children: [],
            };
            const known = event.tool_call_id
              ? findStep(steps, event.tool_call_id)
              : undefined;
            if (known) {
              Object.assign(known, {
                ...script,
                done: known.done,
                children: known.children ?? [],
                result: known.result,
              });
            } else {
              steps.push(script);
            }
            return;
          }

          if (event.tool === DELEGATE_TOOL) {
            // The delegation is told apart by what it is for: the title the
            // agent gave it, with the brief behind it.
            const formatted = formatToolStep(event);
            const title =
              (event.subagent_title ?? '').trim() ||
              textField(event.details, 'title');
            const task =
              (event.subagent_task ?? '').trim() ||
              textField(event.details, 'task');
            const delegation: ToolStep = {
              ...formatted,
              label: title || formatted.label,
              detail:
                title && isPlaceholderDetail(formatted.detail) && task
                  ? task
                  : formatted.detail,
              // The brief is shown in full when the row is opened.
              logs: [],
              toolCallId: event.tool_call_id,
              done: false,
              task: task || undefined,
              children: [],
            };
            const known = event.tool_call_id
              ? findStep(steps, event.tool_call_id)
              : undefined;
            if (known) {
              // The same call, reported by the stream and by the worker.
              Object.assign(known, {
                ...delegation,
                done: known.done,
                children: known.children ?? [],
                result: known.result,
              });
            } else {
              steps.push(delegation);
            }
            return;
          }

          steps.push({ ...formatToolStep(event), logs });
          return;
        }

        if (event.type === 'subagent_step') {
          const parent = event.parent_tool_call_id
            ? findStep(steps, event.parent_tool_call_id)
            : undefined;
          if (!parent || !event.tool_call_id) return;
          const children = (parent.children ??= []);
          const child = children.find(
            (step) => step.toolCallId === event.tool_call_id,
          );
          if (event.phase === 'end') {
            if (child) {
              child.done = true;
              child.failed = event.status === 'error';
            }
            return;
          }
          if (child) return;
          children.push({
            ...formatToolStep({
              type: 'tool_start',
              tool: event.tool,
              short_description: event.short_description ?? undefined,
            }),
            logs: [],
            toolCallId: event.tool_call_id,
            done: false,
          });
          return;
        }

        if (
          event.type === 'tool_end' &&
          CONTAINER_TOOLS.has(event.tool ?? '')
        ) {
          const delegation = event.tool_call_id
            ? findStep(steps, event.tool_call_id)
            : undefined;
          if (delegation) {
            delegation.done = true;
            delegation.failed = event.status === 'error';
            // A sub-agent that has returned has no step still running.
            delegation.children?.forEach((child) => {
              child.done = true;
            });
            if (typeof event.result === 'string' && event.result.trim()) {
              delegation.result = event.result.trim();
            }
            return;
          }
        }

        const currentStep = steps[steps.length - 1];

        if (event.type === 'tool_end' && !currentStep) {
          const toolName = event?.tool ? String(event.tool) : '';
          const builtInStep = BUILT_IN_TOOL_STEPS[toolName];
          const derivedCategory = (getToolCategory({
            ...event,
            type: 'tool_start',
          }) ?? 'tool') as StepCategory;
          const category = builtInStep?.category ?? derivedCategory;
          const label = builtInStep
            ? String(t(builtInStep.labelKey))
            : category === 'run'
              ? String(t('thinking.stepRun'))
              : category === 'edit'
                ? String(t('thinking.stepEdit'))
                : toolName
                  ? humanizeToolName(toolName) || String(t('thinking.stepTool'))
                  : String(t('thinking.stepTool'));

          const logs: string[] = [];

          if (toolName === 'sandbox_execute' && event?.code) {
            logs.push('Code:');
            logs.push(event.code);
            if (event?.input) {
              logs.push('Input:');
              logs.push(JSON.stringify(event.input, null, 2));
            }
          }

          const details = event?.details;
          if (details && typeof details === 'string' && details.trim()) {
            if (toolName === 'sandbox_execute') {
              logs.push('Result:');
              logs.push(details.trim());
            } else {
              logs.push(details.trim());
            }
          } else if (details) {
            if (toolName === 'sandbox_execute') {
              logs.push('Result:');
              logs.push(String(details));
            } else {
              logs.push(String(details));
            }
          }

          steps.push({
            label,
            detail: String(event?.summary || t('thinking.working')),
            category,
            iconCategory: builtInStep?.iconCategory,
            logs,
          });
          return;
        }

        if (event.type === 'retrieval_info') {
          if (!currentStep) {
            steps.push({
              label: String(t('thinking.stepSearch')),
              // Left as the placeholder so the query below can claim the row.
              detail: String(t('thinking.working')),
              category: 'search',
              logs: [],
            });
          }
          const activeStep = steps[steps.length - 1];
          if (!activeStep) return;
          const queries = Array.isArray(event.queries)
            ? event.queries.filter(Boolean)
            : event.queries
              ? [String(event.queries)]
              : [];
          if (queries.length > 0) {
            // Promote the queries onto the row itself; the search tool_start
            // rarely carries a short_description, so this is the only place
            // the user can see what was actually searched for. The rewrites
            // often repeat a query, so keep each one once.
            const known = activeStep.queries ?? [];
            const seen = new Set(known.map((query) => query.toLowerCase()));
            for (const raw of queries) {
              const query = String(raw).trim();
              if (!query || seen.has(query.toLowerCase())) continue;
              seen.add(query.toLowerCase());
              known.push(query);
            }
            activeStep.queries = known;
            if (isPlaceholderDetail(activeStep.detail)) {
              activeStep.detail = known.join(', ');
            }
          }
          if (event.vector_alpha != null) {
            activeStep.logs.push(
              `${String(t('thinking.alphaLabel'))}: ${event.vector_alpha}`,
            );
          }
          if (event.avg_score != null) {
            activeStep.logs.push(
              `${String(t('thinking.avgScoreLabel'))}: ${event.avg_score}`,
            );
          }

          if (event.count != null) {
            activeStep.meta = `${event.count} ${String(t('thinking.chunksLabel'))}`;
            const files = Array.isArray(event.top_sources)
              ? event.top_sources.filter(Boolean).length
              : 0;
            if (files > 0) {
              activeStep.logs.push(
                String(
                  t('thinking.foundChunksInFiles', {
                    count: event.count,
                    files,
                  }),
                ),
              );
            } else {
              activeStep.logs.push(
                `${String(t('thinking.foundPrefix'))} ${event.count} ${String(t('thinking.chunksLabel'))}`,
              );
            }
          }
          return;
        }

        if (event.type === 'fetch_section_info') {
          if (!currentStep) {
            steps.push({
              label: String(t('thinking.stepRead')),
              detail: String(t('thinking.sectionExpansion')),
              category: 'read',
              logs: [],
            });
          }
          const activeStep = steps[steps.length - 1];
          if (!activeStep) return;
          const isReadStep = activeStep.category === 'read';
          if (
            isReadStep &&
            event.file_filter &&
            (!activeStep.detail ||
              activeStep.detail === String(t('thinking.working')))
          ) {
            activeStep.detail = event.file_filter;
          }

          const addedChunks = event.added_chunks;
          if (addedChunks != null) {
            activeStep.logs.push(
              `${String(t('thinking.sectionExpansion'))}: +${addedChunks} ${String(t('thinking.chunksLabel'))}`,
            );
          }
          if (event.status && event.status !== 'ok') {
            activeStep.logs.push(`Status: ${event.status}`);
          }
          return;
        }

        if (event.type === 'context_check_info') {
          if (!currentStep) {
            steps.push({
              label: String(t('thinking.stepCheck')),
              detail: String(t('thinking.contextCheckPrefix')),
              category: 'check',
              logs: [],
            });
          }
          const activeStep = steps[steps.length - 1];
          if (!activeStep) return;
          activeStep.category = 'check';
          if (event.status) {
            activeStep.logs.push(
              `${String(t('thinking.contextCheckPrefix'))}: ${event.status}`,
            );
          }
          const gaps = Array.isArray(event.gaps)
            ? event.gaps.filter(Boolean)
            : [];
          if (gaps.length > 0) {
            activeStep.logs.push(
              `${String(t('thinking.missingLabel'))}: ${gaps.join(', ')}`,
            );
            activeStep.logs.push(
              `${String(t('thinking.vectorSearch'))} ${String(t('thinking.queriesLabel'))} ${gaps.join(', ')}`,
            );
          }
          return;
        }

        if (event.type === 'plan_info') {
          if (!currentStep) {
            steps.push({
              label: String(t('thinking.stepPlan')),
              detail: event.plan_summary
                ? String(event.plan_summary)
                : String(t('thinking.working')),
              category: 'plan',
              logs: [],
            });
          }
          const activeStep = steps[steps.length - 1];
          if (!activeStep) return;
          activeStep.category = 'plan';
          if (event.plan_summary) {
            const summary = String(event.plan_summary);
            if (
              !activeStep.detail ||
              activeStep.detail === String(t('thinking.working'))
            ) {
              activeStep.detail = summary;
            } else if (activeStep.detail !== summary) {
              activeStep.logs.push(summary);
            }
          }
          const checklist = Array.isArray(event.checklist)
            ? event.checklist.filter(Boolean).map(String)
            : [];
          const checklistStepIndex =
            typeof event.checklist_step_index === 'number'
              ? event.checklist_step_index
              : null;
          const checklistCurrentStep = event.checklist_current_step
            ? String(event.checklist_current_step)
            : null;
          if (checklist.length > 0) {
            activeStep.logs.push('Checklist:');
            checklist.forEach((item: string, index: number) => {
              const isCurrent = checklistStepIndex === index;
              const prefix = isCurrent ? '→ ' : '';
              activeStep.logs.push(`${prefix}${index + 1}. ${item}`);
            });
            if (
              checklistCurrentStep &&
              (checklistStepIndex == null || checklistStepIndex < 0)
            ) {
              activeStep.logs.push(`Current: ${checklistCurrentStep}`);
            }
          }
          if (event.task_graph_length != null) {
            activeStep.logs.push(
              `${String(t('thinking.tasksLabel'))}: ${event.task_graph_length}`,
            );
          }
          return;
        }

        if (event.type === 'subagent_results') {
          if (!currentStep) {
            steps.push({
              label: String(t('thinking.stepDelegate')),
              detail: String(t('thinking.subagentResultsReceived')),
              category: 'delegate',
              logs: [],
            });
          }
          const activeStep = steps[steps.length - 1];
          if (!activeStep) return;
          if (
            !activeStep.detail ||
            activeStep.detail === String(t('thinking.working'))
          ) {
            activeStep.detail = String(
              event.summary || t('thinking.subagentResultsReceived'),
            );
          }
          const results = Array.isArray(event.results)
            ? event.results.filter(Boolean)
            : [];
          results.forEach((result) => {
            const question = result?.question ? String(result.question) : null;
            const count = result?.retrieved_count;
            if (question) {
              const suffix =
                count != null
                  ? ` (${count} ${String(t('thinking.chunksLabel'))})`
                  : '';
              activeStep.logs.push(`${question}${suffix}`);
            }
            const queries = Array.isArray(result?.queries)
              ? result.queries.filter(Boolean)
              : [];
            if (queries.length > 0) {
              activeStep.logs.push(
                `${String(t('thinking.queriesLabel'))} ${queries.join(', ')}`,
              );
            }
          });
        }
      });

    return steps;
  };

  return { buildThinkingSteps, isHiddenWorkingStep, getStepPresentation };
}
