import mermaid from 'mermaid';
import * as React from 'react';
import { useDarkTheme } from '../hooks/use-dark-theme';
import {
  DECISION_CLASS,
  openArrowheads,
  prepareMermaidSource,
} from './mermaid-source';

// Mermaid keeps global configuration, so renders run one after another and
// the theme is set right before each one that needs another.
let queue: Promise<unknown> = Promise.resolve();
let configuredTheme: string | null = null;
let renderCount = 0;

// While an answer streams, the source grows line by line; drawing waits for a
// short pause instead of re-rendering on every token.
const RENDER_DELAY_MS = 200;

type Palette = {
  background: string;
  fill: string;
  border: string;
  text: string;
  line: string;
  soft: string;
};

// Light red nodes with a hairline border on the code block's background.
const LIGHT: Palette = {
  background: '#f8fafc',
  fill: '#fdecec',
  border: '#f8cfcf',
  text: '#991b1b',
  line: '#94a3b8',
  soft: '#fef6f6',
};

const DARK: Palette = {
  background: '#0f172a',
  fill: '#3a1519',
  border: '#5e252b',
  text: '#fca5a5',
  line: '#64748b',
  soft: '#261114',
};

function themeVariables(p: Palette, dark: boolean) {
  return {
    darkMode: dark,
    background: p.background,
    primaryColor: p.fill,
    primaryBorderColor: p.border,
    nodeBorder: p.border,
    primaryTextColor: p.text,
    nodeTextColor: p.text,
    secondaryColor: p.soft,
    tertiaryColor: p.soft,
    clusterBkg: p.soft,
    clusterBorder: p.border,
    lineColor: p.line,
    edgeLabelBackground: p.soft,
    fontSize: '15px',
  };
}

// Rounded nodes without shadows, decisions as dashed boxes, edge labels as
// pills and thin lines ending in open chevrons (see openArrowheads).
function themeCSS(p: Palette) {
  return `
.node rect, .node polygon, .node circle, .node ellipse, .node path { stroke-width: 1px !important; filter: none !important; }
.node rect { rx: 16px; ry: 16px; }
.nodeLabel, .nodeLabel p { font-weight: 600 !important; }
.node.${DECISION_CLASS} rect { stroke-dasharray: 4 3; fill: ${p.soft} !important; }
.flowchart-link { stroke-width: 1.25px !important; }
.marker.flowchart-v2 .arrowMarkerPath { fill: none !important; stroke: ${p.line} !important; stroke-width: 1.5px !important; stroke-linecap: round; stroke-linejoin: round; }
.labelBkg, .edgeLabel { background: transparent !important; }
.edgeLabel p { margin: 0; }
span.edgeLabel { display: inline-block; padding: 1px 10px; border: 1px solid ${p.border}; border-radius: 999px; background: ${p.soft} !important; color: ${p.text}; font-weight: 600; }
`;
}

async function parses(source: string) {
  return Boolean(await mermaid.parse(source, { suppressErrors: true }));
}

async function renderDiagram(code: string, dark: boolean) {
  const theme = dark ? 'dark' : 'light';
  if (configuredTheme !== theme) {
    mermaid.initialize({
      startOnLoad: false,
      // Labels are text only: no HTML, scripts or click handlers from the answer.
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: themeVariables(dark ? DARK : LIGHT, dark),
      themeCSS: themeCSS(dark ? DARK : LIGHT),
      flowchart: { padding: 20, nodeSpacing: 40, rankSpacing: 50 },
      fontFamily: getComputedStyle(document.body).fontFamily,
    });
    configuredTheme = theme;
  }
  // The restyled source, or the answer's own if the rewrite broke it.
  const prepared = prepareMermaidSource(code);
  const source = (await parses(prepared))
    ? prepared
    : prepared !== code && (await parses(code))
      ? code
      : null;
  if (!source) return null;
  renderCount += 1;
  const { svg } = await mermaid.render(
    `mermaid-diagram-${renderCount}`,
    source,
  );
  return openArrowheads(svg);
}

/**
 * A Mermaid diagram drawn as SVG. Until the source first parses (still
 * streaming, or not valid Mermaid), `fallback` shows instead; a later
 * invalid version keeps the last diagram that worked.
 */
export default function MermaidDiagram({
  code,
  fallback,
}: {
  code: string;
  fallback: React.ReactNode;
}) {
  const dark = useDarkTheme();
  const [svg, setSvg] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      queue = queue
        .then(async () => {
          if (cancelled) return;
          const next = await renderDiagram(code, dark);
          if (!cancelled && next) setSvg(next);
        })
        .catch((error) => {
          console.warn('Mermaid diagram could not be drawn:', error);
        });
    }, RENDER_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code, dark]);

  if (!svg) return <>{fallback}</>;
  return (
    <div
      data-mermaid-diagram=""
      className="flex justify-center px-4 pb-4 [&_svg]:h-auto [&_svg]:max-w-full"
      // Mermaid's own output in strict mode, sanitized by its DOMPurify pass.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
