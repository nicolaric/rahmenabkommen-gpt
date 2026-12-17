import {
  getDocumentDownloadUrl,
  type CitedFileMetadata,
} from '@yeos/data-access/api';
import { TableCell, TableHead, TableRow } from '@yeos/shared/ui';
import { cn } from '@yeos/utils';
import { FileText } from 'lucide-react';
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import { useCodeBlockLabels, useMermaidBlockLabels } from './block-labels';
import { ChatMarkdownTable } from './chat-markdown-table';
import { useCitationViewer } from './citation-viewer';
import {
  citationOpenAction,
  cleanSnippet,
  fileTypeLabel,
  formatPageRanges,
  shortSourceName,
  SPREADSHEET_EXTENSION,
  splitClaim,
  webCitationHost,
} from './citations';
import { CodeBlock, hastText, languageFromClassName } from './code-block';
import { MermaidBlock } from './mermaid-block';
import {
  InlineCitation,
  InlineCitationAction,
  InlineCitationCard,
  InlineCitationCardBody,
  InlineCitationCardTrigger,
  InlineCitationClaim,
  InlineCitationFavicon,
  InlineCitationGroup,
  InlineCitationGroupItem,
  type InlineCitationKind,
  InlineCitationKindIcon,
  InlineCitationPassages,
  InlineCitationQuote,
  InlineCitationSection,
  InlineCitationSource,
} from './inline-citation';
import { MarkdownImage } from './generative-ui/image-block';
import { extractedImageUrl } from './message-content';

const DOC_CITATION_RUN = /^(?:\[Doc \d+\][\s,;]*)*\[Doc \d+\]$/i;
// Cells wrap between words, never inside one: `overflow-wrap: anywhere` let a
// narrow column split "Zahlungsbedingungen" letter by letter. A table whose
// words do not fit scrolls sideways in its container instead. `break-normal`
// also undoes the `break-words` the answer inherits from its prose wrapper.
const chatTableCellClass = 'align-top whitespace-normal break-normal';

function SourceChipLabel({
  kind,
  name,
  faviconUrl,
  more = 0,
}: {
  kind: InlineCitationKind;
  name: string;
  faviconUrl?: string | null;
  more?: number;
}) {
  return (
    <>
      <InlineCitationFavicon src={faviconUrl} kind={kind} />
      <span className="min-w-0 truncate">{name}</span>
      {more > 0 ? <span className="shrink-0 opacity-70">+{more}</span> : null}
    </>
  );
}

// Chips show the full source name and only truncate when it doesn't fit the
// line or container (e.g. a stat tile): `min-w-0` lets the chip shrink inside
// the `max-w-full` wrapper. No percentage max-width, as that makes the wrapper
// reserve the untruncated width and leaves a gap after the chip.
// A working rule the answer follows: `[Rule N]` once saved, the rule's id
// (`[r-3f2a]`, several in one pair) while the answer streams. Leading space
// goes with it, so a rule that resolves to nothing leaves no gap.
const WORKING_RULE_MARKER =
  /^\s*\[(?:Rule \d+|r-[0-9a-f]{4,32}(?:\s*[,;]\s*r-[0-9a-f]{4,32})*)\]$/i;

const SOURCE_CHIP_CLASSES = 'min-w-0 gap-1 font-medium align-[-0.2em]';

/**
 * The Markdown renderers of an answer: `[Doc N]` and `[Brain N]` markers
 * become source chips whose hover card quotes the cited passages and opens
 * the source.
 */
export function useMarkdownComponents({
  organizationId,
  workspaceId,
  files: fileMetadata,
}: {
  organizationId?: string;
  workspaceId?: string;
  files: Record<string, CitedFileMetadata>;
}) {
  const { t } = useTranslation('chatKit');
  const citationViewer = useCitationViewer();
  const codeBlockLabels = useCodeBlockLabels();
  const mermaidBlockLabels = useMermaidBlockLabels();

  const describeDocCitation = (citation: any) => {
    // A web page has a URL but no file; it is named by its domain. Its
    // favicon comes from the search provider (Staan), which already saw the
    // query; pages without one keep the globe icon.
    const webHost = webCitationHost(citation);
    const sourceTitle: string =
      webHost ??
      fileMetadata[citation.file_id]?.name ??
      citation.document_name ??
      citation.source ??
      citation.file_name ??
      citation.filename ??
      String(citation.display_ref ?? citation.file_id ?? '').replace(
        /^\[|\]$/g,
        '',
      );
    const isImage = citation.content_type === 'image';
    const kind: InlineCitationKind = webHost
      ? 'web'
      : isImage
        ? 'image'
        : SPREADSHEET_EXTENSION.test(sourceTitle)
          ? 'sheet'
          : 'file';
    let webPath: string | null = null;
    if (webHost) {
      try {
        const { pathname } = new URL(citation.source_url);
        webPath = pathname.length > 1 ? decodeURIComponent(pathname) : null;
      } catch {
        webPath = null;
      }
    }

    return {
      // Passages from one document count as one source in a group.
      key: String(citation.file_id ?? webHost ?? sourceTitle),
      kind,
      name: webHost ?? shortSourceName(sourceTitle),
      title: sourceTitle,
      // Under the name: the file type, or the page path for a website.
      detail: webHost ? webPath : fileTypeLabel(sourceTitle),
      faviconUrl:
        webHost &&
        typeof citation.favicon_url === 'string' &&
        citation.favicon_url.startsWith('https://')
          ? citation.favicon_url
          : null,
    };
  };

  const citationPages = (citation: any): number[] =>
    Array.isArray(citation.page_numbers)
      ? citation.page_numbers
          .map(Number)
          .filter((page: number) => Number.isInteger(page) && page > 0)
      : [];

  const pagesLabel = (pages: number[]) =>
    pages.length
      ? `${pages.length === 1 ? t('sourceDetails.page') : t('sourceDetails.pages')} ${formatPageRanges(pages)}`
      : undefined;

  const renderCitationAction = (citation: any) => {
    const action = citationOpenAction(
      citation,
      citation.file_id ? fileMetadata[citation.file_id] : undefined,
      (fileId) =>
        getDocumentDownloadUrl(fileId, organizationId, { workspaceId }),
    );
    if (!action) return null;

    if (action.type === 'viewer') {
      const [page] = action.viewer.pages;
      return (
        <InlineCitationAction
          label={
            page
              ? t('sourceDetails.openAtPage', { page })
              : t('sourceDetails.openFile')
          }
          onClick={() => citationViewer.open(action.viewer)}
        />
      );
    }
    return (
      <InlineCitationAction
        label={
          webCitationHost(citation)
            ? t('sourceDetails.openWebsite')
            : t('sourceDetails.openFile')
        }
        href={action.href}
        download={action.download}
      />
    );
  };

  const renderCitationPassage = (citation: any, labelled: boolean) => {
    const imageUrl = extractedImageUrl(citation, organizationId, workspaceId);
    const snippet =
      typeof citation.snippet === 'string'
        ? cleanSnippet(citation.snippet)
        : '';
    if (!imageUrl && !snippet) return null;

    return (
      <React.Fragment key={String(citation.display_ref)}>
        {imageUrl ? (
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block overflow-hidden rounded-lg border border-border/60 bg-muted/40"
          >
            <img
              src={imageUrl}
              alt="Extracted image"
              className="h-auto max-h-40 w-full object-contain"
              loading="lazy"
            />
          </a>
        ) : null}
        {snippet ? (
          <InlineCitationQuote
            label={labelled ? pagesLabel(citationPages(citation)) : undefined}
          >
            {snippet}
          </InlineCitationQuote>
        ) : null}
      </React.Fragment>
    );
  };

  /** The passages cited from one source, then the way to open it. */
  const renderSourceBody = (sourceCitations: any[]) => {
    const passages = sourceCitations
      .map((citation) =>
        renderCitationPassage(citation, sourceCitations.length > 1),
      )
      .filter(Boolean);
    return (
      <>
        {passages.length ? (
          <InlineCitationPassages>{passages}</InlineCitationPassages>
        ) : null}
        {renderCitationAction(sourceCitations[0])}
      </>
    );
  };

  const renderSourceSummary = (
    source: ReturnType<typeof describeDocCitation>,
    sourceCitations: any[],
  ) => (
    <InlineCitationSource
      kind={source.kind}
      faviconUrl={source.faviconUrl}
      title={source.name}
      fullTitle={source.title}
      meta={
        [
          source.detail,
          pagesLabel(
            sourceCitations.flatMap((citation) => citationPages(citation)),
          ),
        ]
          .filter(Boolean)
          .join(' · ') || undefined
      }
    />
  );

  const renderBrainCitation = (
    citation: any,
    number: string,
    index: number,
  ) => {
    const content =
      citation?.extracted_content ?? citation?.summary ?? citation?.snippet;
    const kindLabel = !citation
      ? undefined
      : citation.source_type === 'brain_claim' ||
          citation.entry_kind === 'claim'
        ? t('sourceDetails.brainClaim')
        : t('sourceDetails.brainSignal');
    const created = citation?.created_at ? new Date(citation.created_at) : null;
    const date =
      created && !Number.isNaN(created.getTime())
        ? created.toLocaleDateString(undefined, { dateStyle: 'medium' })
        : undefined;
    const meta = [kindLabel, date].filter(Boolean).join(' · ') || undefined;

    return (
      <InlineCitation key={`brain-citation-${index}`}>
        <InlineCitationCard>
          <InlineCitationCardTrigger
            aria-label={`Brain ${number}`}
            className={SOURCE_CHIP_CLASSES}
          >
            <InlineCitationKindIcon kind="brain" />
            <span>Brain</span>
          </InlineCitationCardTrigger>
          <InlineCitationCardBody>
            <InlineCitationSection>
              <InlineCitationSource kind="brain" title="Brain" meta={meta} />
            </InlineCitationSection>
            {typeof content === 'string' && content.trim() ? (
              <InlineCitationPassages>
                <InlineCitationQuote>
                  {cleanSnippet(content)}
                </InlineCitationQuote>
              </InlineCitationPassages>
            ) : null}
          </InlineCitationCardBody>
        </InlineCitationCard>
      </InlineCitation>
    );
  };

  const renderRuleCitation = (citation: any, index: number) => {
    const meta =
      typeof citation.version_no === 'number'
        ? t('sourceDetails.workingRuleVersion', {
            version: citation.version_no,
          })
        : undefined;
    const label = t('sourceDetails.workingRule');
    return (
      <InlineCitation key={`rule-citation-${index}`}>
        <InlineCitationCard>
          <InlineCitationCardTrigger
            aria-label={label}
            className={SOURCE_CHIP_CLASSES}
          >
            <InlineCitationKindIcon kind="rule" />
            <span>{label}</span>
          </InlineCitationCardTrigger>
          <InlineCitationCardBody>
            <InlineCitationSection>
              <InlineCitationSource kind="rule" title={label} meta={meta} />
            </InlineCitationSection>
            {typeof citation.summary === 'string' && citation.summary.trim() ? (
              <InlineCitationPassages>
                <InlineCitationQuote>{citation.summary}</InlineCitationQuote>
              </InlineCitationPassages>
            ) : null}
          </InlineCitationCardBody>
        </InlineCitationCard>
      </InlineCitation>
    );
  };

  /** One chip, or null when the marker resolves to nothing to show. */
  const renderCitationPart = (
    part: string,
    index: number,
    citations: any[] | undefined,
  ): React.ReactNode => {
    if (WORKING_RULE_MARKER.test(part)) {
      // `[Rule N]` in a saved answer, `[r-3f2a]` while it streams; a rule
      // that resolves to no citation is left out rather than shown as an id.
      const refs = part.match(/Rule \d+|r-[0-9a-f]+/gi) ?? [];
      const found = refs
        .map((ref) =>
          citations?.find(
            (item) =>
              item?.source_type === 'working_rule' &&
              (item.display_ref?.toLowerCase() === `[${ref.toLowerCase()}]` ||
                item.short_id?.toLowerCase() === ref.toLowerCase()),
          ),
        )
        .filter(Boolean);
      if (found.length === 0) return null;
      return (
        <React.Fragment key={`rule-citations-${index}`}>
          {/^\s/.test(part) ? ' ' : null}
          {found.map((citation, offset) =>
            renderRuleCitation(citation, index * 10 + offset),
          )}
        </React.Fragment>
      );
    }

    const brainMatch = part.match(/^\[Brain (\d+)\]$/i);
    if (brainMatch) {
      const refId = `[Brain ${brainMatch[1]}]`;
      const citation = citations?.find(
        (item) => item.display_ref?.toLowerCase() === refId.toLowerCase(),
      );
      return renderBrainCitation(citation, brainMatch[1], index);
    }

    const numbers = [...part.matchAll(/\[Doc (\d+)\]/gi)].map(
      (docMatch) => docMatch[1],
    );

    // While the answer streams (no citation list yet), source names are
    // not known: show a quiet placeholder. A finished answer whose
    // citations never arrived drops the marker; its sources stay
    // reachable through the message's source details.
    if (citations && citations.length === 0) return null;
    if (!citations) {
      return (
        <span
          key={`citation-pending-${index}`}
          data-testid="citation-pending-badge"
          aria-hidden="true"
          className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full border border-primary/20 bg-primary/5 px-1.5 align-[-0.2em] text-primary/60"
        >
          <FileText className="size-3" />
        </span>
      );
    }

    // Only markers that resolve to a known citation are shown; unknown
    // ones are dropped, as for a single marker.
    const resolved = numbers.flatMap((number) => {
      const refId = `[Doc ${number}]`;
      const citation = citations.find(
        (c) => c.display_ref?.toLowerCase() === refId.toLowerCase(),
      );
      return citation ? [citation] : [];
    });
    if (resolved.length === 0) return null;

    const groups: {
      source: ReturnType<typeof describeDocCitation>;
      citations: any[];
    }[] = [];
    for (const citation of resolved) {
      const source = describeDocCitation(citation);
      const group = groups.find((other) => other.source.key === source.key);
      if (group) group.citations.push(citation);
      else groups.push({ source, citations: [citation] });
    }
    const [first] = groups;

    return (
      <InlineCitation key={`citation-${index}`}>
        <InlineCitationCard>
          <InlineCitationCardTrigger
            aria-label={groups.map(({ source }) => source.title).join(', ')}
            className={SOURCE_CHIP_CLASSES}
          >
            <SourceChipLabel
              kind={first.source.kind}
              name={first.source.name}
              faviconUrl={first.source.faviconUrl}
              more={groups.length - 1}
            />
          </InlineCitationCardTrigger>
          <InlineCitationCardBody>
            {groups.length === 1 ? (
              <>
                <InlineCitationSection>
                  {renderSourceSummary(first.source, first.citations)}
                </InlineCitationSection>
                {renderSourceBody(first.citations)}
              </>
            ) : (
              <>
                <InlineCitationSection className="border-b border-border/60 py-2 text-xs font-medium text-muted-foreground">
                  {t('sourceDetails.sourceCount', { count: groups.length })}
                </InlineCitationSection>
                <InlineCitationGroup defaultValue={first.source.key}>
                  {groups.map(({ source, citations: sourceCitations }) => (
                    <InlineCitationGroupItem
                      key={source.key}
                      value={source.key}
                      summary={renderSourceSummary(source, sourceCitations)}
                    >
                      {renderSourceBody(sourceCitations)}
                    </InlineCitationGroupItem>
                  ))}
                </InlineCitationGroup>
              </>
            )}
          </InlineCitationCardBody>
        </InlineCitationCard>
      </InlineCitation>
    );
  };

  const renderInlineCitations = (
    node: React.ReactNode,
    citations?: any[],
  ): React.ReactNode => {
    if (!node) {
      return node;
    }

    if (typeof node === 'string') {
      // Hide an in-progress citation tag while it is still streaming in; it
      // reappears as plain text if the trailing characters form another token.
      const text = node.replace(
        /\[(?:(?:d|do|doc|b|br|bra|brai|brain|r|ru|rul|rule)(?: ?\d*)?|r-[0-9a-f]*(?:\s*[,;]\s*r?-?[0-9a-f]*)*)?$/i,
        '',
      );
      // Adjacent `[Doc N]` markers (only spaces, commas or semicolons between
      // them) are split out as one run and render as a single grouped chip.
      // Odd entries are the markers, even ones the text between them.
      const parts = text.split(
        /(\[Brain \d+\]|\s*\[Rule \d+\]|\s*\[r-[0-9a-f]{4,32}(?:\s*[,;]\s*r-[0-9a-f]{4,32})*\]|(?:\[Doc \d+\][\s,;]*)*\[Doc \d+\])/gi,
      );
      const chips = parts.map((part, index) =>
        index % 2 === 1 &&
        (/^\[Brain \d+\]$/i.test(part) ||
          WORKING_RULE_MARKER.test(part) ||
          DOC_CITATION_RUN.test(part))
          ? renderCitationPart(part, index, citations)
          : undefined,
      );

      return parts.map((part, index) => {
        if (index % 2 === 1) return chips[index] ?? '';
        // The sentence right before a chip lights up while it is hovered.
        const next = chips[index + 1];
        if (!React.isValidElement(next) || next.type !== InlineCitation) {
          return part;
        }
        const [before, claim, trail] = splitClaim(part);
        if (!claim) return part;
        return (
          <React.Fragment key={`claim-${index}`}>
            {before}
            <InlineCitationClaim>{claim}</InlineCitationClaim>
            {trail}
          </React.Fragment>
        );
      });
    }

    if (Array.isArray(node)) {
      return node.map((child, index) => (
        <React.Fragment key={`citation-node-${index}`}>
          {renderInlineCitations(child, citations)}
        </React.Fragment>
      ));
    }

    if (React.isValidElement(node)) {
      if (node.type === 'pre') {
        return node;
      }

      const element = node as React.ReactElement<{
        children?: React.ReactNode;
      }>;

      if (
        node.type === 'code' &&
        typeof element.props.children === 'string' &&
        /\[(?:Doc|Brain|Rule) \d+\]/i.test(element.props.children)
      ) {
        return renderInlineCitations(element.props.children, citations);
      }

      return React.cloneElement(element, {
        children: renderInlineCitations(element.props.children, citations),
      });
    }

    return node;
  };

  const renderMarkdownChildren = (props: any, citations?: any[]) =>
    renderInlineCitations(props.children, citations);

  const getMarkdownComponents = (citations?: any[]) => ({
    table: ChatMarkdownTable,
    tr: ({ node: _node, ...props }: any) => <TableRow {...props} />,
    th: ({ node: _node, className, ...props }: any) => (
      <TableHead {...props} className={cn(chatTableCellClass, className)}>
        {renderMarkdownChildren(props, citations)}
      </TableHead>
    ),
    td: ({ node: _node, className, ...props }: any) => (
      <TableCell {...props} className={cn(chatTableCellClass, className)}>
        {renderMarkdownChildren(props, citations)}
      </TableCell>
    ),
    hr: (props: any) => <hr {...props} />,
    // Never a URL from the answer: only cited images, served by yeos.
    img: ({ src, alt }: any) => <MarkdownImage src={src} alt={alt} />,
    pre: ({ node }: any) => {
      const code = node?.children?.find(
        (child: any) => child.type === 'element' && child.tagName === 'code',
      );
      const className = code?.properties?.className;
      const language = languageFromClassName(
        Array.isArray(className) ? className.join(' ') : className,
      );
      const text = hastText(code ?? node);
      if (language === 'mermaid') {
        return (
          <MermaidBlock
            code={text}
            labels={mermaidBlockLabels}
            codeLabels={codeBlockLabels}
          />
        );
      }
      return (
        <CodeBlock code={text} language={language} labels={codeBlockLabels} />
      );
    },
    ul: (props: any) => (
      <ul className="ml-6 list-disc" {...props}>
        {renderMarkdownChildren(props, citations)}
      </ul>
    ),
    ol: (props: any) => (
      <ol className="ml-6 list-decimal" {...props}>
        {renderMarkdownChildren(props, citations)}
      </ol>
    ),
    h1: (props: any) => (
      <h1 {...props}>{renderMarkdownChildren(props, citations)}</h1>
    ),
    h2: (props: any) => (
      <h2 {...props}>{renderMarkdownChildren(props, citations)}</h2>
    ),
    h3: (props: any) => (
      <h3 {...props}>{renderMarkdownChildren(props, citations)}</h3>
    ),
    a: (props: any) => (
      <a
        {...props}
        target="_blank"
        rel="noopener noreferrer"
        className={`break-words [overflow-wrap:anywhere] ${props.className ?? ''}`}
      >
        {renderMarkdownChildren(props, citations)}
      </a>
    ),
    p: (props: any) => (
      <p {...props}>{renderMarkdownChildren(props, citations)}</p>
    ),
    li: (props: any) => (
      <li {...props}>{renderMarkdownChildren(props, citations)}</li>
    ),
    blockquote: (props: any) => (
      <blockquote {...props}>
        {renderMarkdownChildren(props, citations)}
      </blockquote>
    ),
  });

  return getMarkdownComponents;
}
