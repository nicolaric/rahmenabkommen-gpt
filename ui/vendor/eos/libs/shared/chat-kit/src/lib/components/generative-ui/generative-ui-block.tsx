import * as React from 'react';
import Markdown from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { maskIncompleteInlineMarkup } from '../streaming-markdown';
import { getUiIcon, UI_ICON_FALLBACK } from './icons';
import { ChartBlock } from './chart-block';
import { ChecklistBlock } from './checklist-block';
import { EmailBlock } from './email-block';
import { ImageBlock } from './image-block';
import { MapBlock } from './map-block';
import { ResourceBlock } from './resource-block';
import { SwatchBlock } from './swatch-block';
import {
  APP_ONLY_TAGS,
  nodeText,
  parseUiBlock,
  type UiElementNode,
  type UiNode,
  type UiPropValue,
  type UiTextNode,
} from './parse';
import {
  badgeClasses,
  boxClasses,
  boxStyle,
  gridClasses,
  ICON_TILE_CLASSES,
  iconClasses,
  METER_CLASSES,
  meterFillClasses,
  meterPercent,
  resolveProps,
  rowClasses,
  STAT_CLASSES,
  textClasses,
  textStyle,
} from './registry';

export type MarkdownComponents = React.ComponentProps<
  typeof Markdown
>['components'];

// The app runtime (and its parser) is only fetched when an answer has an app.
const AppBlock = React.lazy(() => import('./app-block'));

type GenerativeUiBlockProps = {
  source: string;
  components?: MarkdownComponents;
  /** True while the block is still streaming in. */
  streaming?: boolean;
};

function lastTextNode(nodes: UiNode[]): UiTextNode | null {
  for (let index = nodes.length - 1; index >= 0; index -= 1) {
    const node = nodes[index];
    if (node.type === 'text') return node;
    const nested = lastTextNode(node.children);
    if (nested) return nested;
  }
  return null;
}

/**
 * Text inside a block is inline Markdown. Paragraphs are unwrapped so the text
 * sits inside rows and badges, but the message's own paragraph renderer still
 * runs on the children, which is what turns `[Doc 2]` into a citation.
 */
function useInlineComponents(components?: MarkdownComponents) {
  return React.useMemo<MarkdownComponents>(() => {
    const paragraph = components?.p;
    return {
      ...components,
      p: (props: any) => {
        const rendered =
          typeof paragraph === 'function'
            ? (paragraph as (props: any) => React.ReactElement<any>)(props)
            : null;
        return <>{rendered ? rendered.props.children : props.children}</>;
      },
    };
  }, [components]);
}

// Text in a block is inline. A line that starts like a list item, heading or
// quote ("1. Ziele definieren") is meant as text, so its marker is escaped
// before Markdown can turn it into an indented block.
const LIST_LINE = /^\s*(?:\d+[.)]|[-*+])\s/;

/** Two or more list items on lines of their own: a list, not a title. */
function isList(text: string): boolean {
  return text.split('\n').filter((line) => LIST_LINE.test(line)).length >= 2;
}

export function escapeBlockMarkdown(text: string): string {
  if (isList(text)) {
    return text.replace(/^(\s*)(>|#{1,6})(?=\s)/gm, '$1\\$2');
  }
  return (
    text
      .replace(/^(\s*)(\d+)([.)])(?=\s)/gm, '$1$2\\$3')
      .replace(/^(\s*)([-*+>]|#{1,6})(?=\s)/gm, '$1\\$2')
      // Lines the model broke stay lines, as it wrote them.
      .replace(/([^\n])\n(?=[^\n])/g, '$1  \n')
  );
}

// Lists inside a block are styled here: a block is not always in prose.
const LIST_COMPONENTS: MarkdownComponents = {
  ol: ({ node: _node, ...props }) => (
    <ol className="my-1 list-decimal space-y-0.5 pl-5" {...props} />
  ),
  ul: ({ node: _node, ...props }) => (
    <ul className="my-1 list-disc space-y-0.5 pl-5" {...props} />
  ),
};

export function InlineText({
  text,
  components,
}: {
  text: string;
  components: MarkdownComponents;
}) {
  return (
    // Math like `$\rightarrow$` renders as in the message text around it.
    <Markdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[rehypeKatex]}
      components={
        isList(text) ? { ...components, ...LIST_COMPONENTS } : components
      }
    >
      {escapeBlockMarkdown(text)}
    </Markdown>
  );
}

const isLeadingMedia = (node: UiNode) =>
  node.type === 'element' && (node.tag === 'icon' || node.tag === 'image');

/** One or more icons or images followed by exactly one piece of content. */
function isIconLedRow(children: UiNode[]): boolean {
  const content = children.filter((child) => !isLeadingMedia(child));
  return (
    content.length === 1 &&
    isLeadingMedia(children[0]) &&
    children[children.length - 1] === content[0]
  );
}

/**
 * How many icons or images lead a row whose rest is only texts, such as an
 * icon, a title and its detail. The prompt asks for a box around the texts;
 * when the model leaves it out, the texts are stacked as that box would stack
 * them, instead of the detail wrapping beside the title or under the icon.
 * A row that sets `justify` lays its texts out on purpose and is left alone.
 */
function stackedTextsStart(
  children: UiNode[],
  props: Record<string, UiPropValue>,
): number {
  if (props['justify'] !== undefined) return 0;
  const start = children.findIndex((child) => !isLeadingMedia(child));
  if (start < 1 || children.length - start < 2) return 0;
  const textsOnly = children
    .slice(start)
    .every((child) => child.type === 'element' && child.tag === 'text');
  return textsOnly ? start : 0;
}

/** How an `<app>` takes part in rendering its children. */
export type AppRenderContext = {
  /** The text with its `{…}` expressions replaced by their values. */
  interpolate: (text: string) => string;
  /** Literal props merged with the evaluated `{…}` props. */
  props: (node: UiElementNode) => Record<string, UiPropValue>;
  /** Chart rows from a `data={…}` expression, as JSON, if there is one. */
  chartData: (node: UiElementNode) => string | undefined;
  /** Renders the tags that only exist inside an app. */
  renderTag: (
    node: UiElementNode,
    index: number,
    context: RenderContext,
  ) => React.ReactNode;
};

export type RenderContext = {
  components: MarkdownComponents;
  maskedNode: UiTextNode | null;
  inRow: boolean;
  streaming: boolean;
  app?: AppRenderContext;
};

function AppSkeleton() {
  return (
    <div
      aria-hidden
      className="h-48 w-full animate-pulse rounded-xl border bg-muted/40"
    />
  );
}

export function renderNodes(
  nodes: UiNode[],
  context: RenderContext,
): React.ReactNode[] {
  return nodes.map((node, index) => {
    if (node.type === 'text') {
      const interpolated = context.app
        ? context.app.interpolate(node.text)
        : node.text;
      const text =
        node === context.maskedNode
          ? maskIncompleteInlineMarkup(interpolated)
          : interpolated;
      const content = (
        <InlineText text={text} components={context.components} />
      );
      return context.inRow ? (
        <span key={index} className="min-w-0">
          {content}
        </span>
      ) : (
        <div key={index} className="min-w-0">
          {content}
        </div>
      );
    }

    if (node.tag === 'app') {
      if (context.app) return null;
      return (
        <React.Suspense key={index} fallback={<AppSkeleton />}>
          <AppBlock node={node} context={context} />
        </React.Suspense>
      );
    }
    if (APP_ONLY_TAGS.has(node.tag)) {
      return context.app ? context.app.renderTag(node, index, context) : null;
    }

    const props = resolveProps(
      node.tag,
      context.app ? context.app.props(node) : node.props,
    );
    const inline = (text: string) => (
      <InlineText text={text} components={context.components} />
    );
    switch (node.tag) {
      case 'box':
        return (
          <div
            key={index}
            className={boxClasses(props)}
            style={boxStyle(props)}
          >
            {renderNodes(node.children, { ...context, inRow: false })}
          </div>
        );
      case 'row': {
        const stackFrom = stackedTextsStart(node.children, props);
        const iconLed = stackFrom > 0 || isIconLedRow(node.children);
        const children = renderNodes(node.children, {
          ...context,
          inRow: true,
        });
        return (
          <div key={index} className={rowClasses(props, { iconLed })}>
            {stackFrom > 0 ? (
              <>
                {children.slice(0, stackFrom)}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  {children.slice(stackFrom)}
                </div>
              </>
            ) : iconLed ? (
              children.map((child, position) =>
                position === children.length - 1 ? (
                  <div key={position} className="min-w-0 flex-1">
                    {child}
                  </div>
                ) : (
                  child
                ),
              )
            ) : (
              children
            )}
          </div>
        );
      }
      case 'text':
        return (
          <div
            key={index}
            className={textClasses(props)}
            style={textStyle(props)}
          >
            {renderNodes(node.children, { ...context, inRow: true })}
          </div>
        );
      case 'badge':
        return (
          <span key={index} className={badgeClasses(props)}>
            {renderNodes(node.children, { ...context, inRow: true })}
          </span>
        );
      case 'icon': {
        // One line tall, so the icon centres on the first line of the text
        // next to it. An unknown name gets a neutral glyph instead of an
        // empty tile.
        const Icon = getUiIcon(props.name) ?? UI_ICON_FALLBACK;
        const glyph = <Icon className={iconClasses(props)} />;
        return props.tile === true ? (
          <span key={index} aria-hidden className={ICON_TILE_CLASSES}>
            {glyph}
          </span>
        ) : (
          <span
            key={index}
            aria-hidden
            className="inline-flex h-[1lh] shrink-0 items-center"
          >
            {glyph}
          </span>
        );
      }
      case 'image':
        return (
          <ImageBlock
            key={index}
            props={props}
            inRow={context.inRow}
            inline={inline}
          />
        );
      case 'chart':
        return (
          <ChartBlock
            key={index}
            props={props}
            raw={context.app?.chartData(node) ?? nodeText(node.children)}
            pending={Boolean(node.open) && context.streaming}
            inline={inline}
          />
        );
      case 'map':
        return (
          <MapBlock
            key={index}
            props={props}
            raw={nodeText(node.children)}
            pending={Boolean(node.open) && context.streaming}
            inline={inline}
          />
        );
      case 'checklist':
        return (
          <ChecklistBlock
            key={index}
            props={props}
            raw={nodeText(node.children)}
            inline={inline}
          />
        );
      case 'resource':
        return (
          <ResourceBlock
            key={index}
            props={props}
            raw={nodeText(node.children)}
            inline={inline}
          />
        );
      case 'email':
        return (
          <EmailBlock
            key={index}
            props={props}
            raw={nodeText(node.children)}
            pending={Boolean(node.open) && context.streaming}
          />
        );
      case 'swatch':
        return <SwatchBlock key={index} props={props} inline={inline} />;
      case 'grid':
        return (
          <div key={index} className="@container min-w-0">
            <div className={gridClasses(props)}>
              {renderNodes(node.children, { ...context, inRow: false })}
            </div>
          </div>
        );
      case 'stat': {
        const { label, value, hint } = props;
        // A tile without a value says nothing; its label still reads as text.
        if (typeof value !== 'string' || !value) {
          return typeof label === 'string' && label ? (
            <div key={index} className="min-w-0">
              {inline(label)}
            </div>
          ) : null;
        }
        return (
          <div key={index} className={STAT_CLASSES.tile}>
            {typeof label === 'string' && label ? (
              <div className={STAT_CLASSES.label}>{inline(label)}</div>
            ) : null}
            <div
              className={
                typeof props.tone === 'string' && props.tone !== 'default'
                  ? STAT_CLASSES.value.replace(
                      'text-foreground',
                      textClasses({ tone: props.tone }),
                    )
                  : STAT_CLASSES.value
              }
            >
              {inline(value)}
            </div>
            {typeof hint === 'string' && hint ? (
              <div className={STAT_CLASSES.hint}>{inline(hint)}</div>
            ) : null}
          </div>
        );
      }
      case 'meter': {
        const { label, value, max, display, hint } = props;
        const hasLabel = typeof label === 'string' && label !== '';
        // Without a number there is no bar; the label still reads as text.
        if (typeof value !== 'number') {
          return hasLabel ? (
            <div key={index} className="min-w-0">
              {inline(label)}
            </div>
          ) : null;
        }
        const limit = typeof max === 'number' ? max : undefined;
        const shown =
          typeof display === 'string' && display ? display : String(value);
        return (
          <div key={index} className={METER_CLASSES.root}>
            <div className={METER_CLASSES.head}>
              <div className={METER_CLASSES.label}>
                {hasLabel ? inline(label) : null}
              </div>
              <div className={METER_CLASSES.display}>{inline(shown)}</div>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={limit ?? 100}
              aria-valuenow={value}
              aria-valuetext={shown}
              aria-label={hasLabel ? label : undefined}
              className={METER_CLASSES.track}
            >
              <div
                className={meterFillClasses(props)}
                style={{ width: `${meterPercent(value, limit)}%` }}
              />
            </div>
            {typeof hint === 'string' && hint ? (
              <div className={METER_CLASSES.hint}>{inline(hint)}</div>
            ) : null}
          </div>
        );
      }
      case 'divider':
        return (
          <div
            key={index}
            role="separator"
            // Margin on top of the box gap, so a divider separates groups
            // more than the gap between a heading and its own body.
            className="my-2 h-px w-full shrink-0 bg-border"
          />
        );
      default:
        // `app` and the app-only tags are handled above.
        return null;
    }
  });
}

/** Renders one UI block from the assistant's message as native components. */
export function GenerativeUiBlock({
  source,
  components,
  streaming = false,
}: GenerativeUiBlockProps) {
  const nodes = React.useMemo(() => parseUiBlock(source), [source]);
  const inlineComponents = useInlineComponents(components);
  const maskedNode = streaming ? lastTextNode(nodes) : null;

  return (
    <div
      data-generative-ui=""
      className="my-4 flex min-w-0 flex-col gap-3 [&_p]:my-0"
    >
      {renderNodes(nodes, {
        components: inlineComponents,
        maskedNode,
        inRow: false,
        streaming,
      })}
    </div>
  );
}
