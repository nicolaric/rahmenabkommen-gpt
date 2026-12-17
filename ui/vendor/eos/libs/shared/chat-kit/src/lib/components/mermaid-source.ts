/** Class given to decision nodes, drawn as dashed rounded boxes. */
export const DECISION_CLASS = 'yeos-decision';

const FLOWCHART_HEADER = /^(\s*(?:flowchart|graph)[ \t]+)(?:LR|RL)\b/m;
const IS_FLOWCHART = /^\s*(?:%%.*\n\s*)*(?:flowchart|graph)\b/;
// `id{label}`, not a hexagon `id{{label}}`.
const DECISION_NODE = /(^|[\s;&>-])([\w-]+)\{(?!\{)([^{}\n]*)\}(?!\})/g;

/**
 * Answers sit in a narrow column, where sideways flowcharts shrink to
 * unreadable text: `flowchart LR`/`RL` (and `graph`) are drawn top-down.
 */
export function flowDownwards(code: string): string {
  return code.replace(FLOWCHART_HEADER, '$1TD');
}

/**
 * Flowchart decisions (`id{label}`) become rounded boxes with the decision
 * class: diamonds grow tall with their label and push the chart apart.
 */
export function softenDecisions(code: string): string {
  if (!IS_FLOWCHART.test(code)) return code;
  const ids = new Set<string>();
  const source = code.replace(
    DECISION_NODE,
    (_match, before: string, id: string, label: string) => {
      ids.add(id);
      const text = label
        .trim()
        .replace(/^"(.*)"$/, '$1')
        .replace(/"/g, '#quot;');
      return `${before}${id}("${text}")`;
    },
  );
  if (ids.size === 0) return code;
  return `${source}\nclass ${[...ids].join(',')} ${DECISION_CLASS}`;
}

/** The source as drawn: top-down, with soft decisions. */
export function prepareMermaidSource(code: string): string {
  return softenDecisions(flowDownwards(code));
}

/**
 * Flowchart arrowheads as open chevrons: the triangle's closing segment is
 * dropped (its fill is turned off in the diagram's CSS).
 */
export function openArrowheads(svg: string): string {
  return svg.replace(
    /(<marker[^>]*flowchart-v2-point[^>]*>\s*<path[^>]*?\sd="[^"]*?)\s*z"/g,
    '$1"',
  );
}
