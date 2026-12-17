import { Code2, Workflow } from 'lucide-react';
import * as React from 'react';
import {
  CodeBlock,
  codeBlockActionClass,
  type CodeBlockLabels,
} from './code-block';

// Mermaid is large: it is only fetched once a diagram shows.
const MermaidDiagram = React.lazy(() => import('./mermaid-diagram'));

export type MermaidBlockLabels = { label: string; showCode: string };

const DEFAULT_MERMAID_BLOCK_LABELS: MermaidBlockLabels = {
  label: 'Diagram',
  showCode: 'Show code',
};

/**
 * A ```mermaid fence: a code block that shows the drawn diagram, with its
 * source one click away. The source shows until the diagram is drawn (also
 * during server rendering, as Mermaid needs the browser).
 */
export function MermaidBlock({
  code,
  labels = DEFAULT_MERMAID_BLOCK_LABELS,
  codeLabels,
}: {
  code: string;
  labels?: MermaidBlockLabels;
  codeLabels?: CodeBlockLabels;
}) {
  const [showCode, setShowCode] = React.useState(false);
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  return (
    <CodeBlock
      code={code}
      // No Prism grammar for Mermaid: its source shows as plain code.
      language={null}
      labels={codeLabels}
      title={labels.label}
      icon={Workflow}
      wrapToggle={showCode}
      actions={
        <button
          type="button"
          className={codeBlockActionClass}
          aria-pressed={showCode}
          aria-label={labels.showCode}
          title={labels.showCode}
          onClick={() => setShowCode((value) => !value)}
        >
          <Code2 className="size-4" />
        </button>
      }
      renderBody={(pane) =>
        showCode || !mounted ? (
          pane
        ) : (
          <React.Suspense fallback={pane}>
            <MermaidDiagram code={code.replace(/\n$/, '')} fallback={pane} />
          </React.Suspense>
        )
      }
    />
  );
}
