import {
  getDocumentDownloadUrl,
  citedImageUrl,
  type ConversationResponse,
  type CitedFileMetadata,
} from '@yeos/data-access/api';
import { useState, useMemo } from 'react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  useSidebar,
} from '@yeos/shared/ui';
import { Card, CardContent, Badge } from '@yeos/shared/ui';
import {
  FileText,
  ExternalLink,
  BookOpen,
  Download,
  Loader2,
  Globe,
  ImageIcon,
  ScrollText,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCitedFiles } from '../hooks/use-cited-files';
import { BrainCitationBadge } from './brain-citation-badge';
import { useCitationViewer } from './citation-viewer';
import { citationOpenAction, type CitedSource } from './citations';

type Source = CitedSource & {
  content_type?: string;
  image_id?: string;
};

type ToolWebTrace = NonNullable<
  ConversationResponse['messages'][number]['tool_web_traces']
>[number];

type BrainSource = {
  display_ref?: string | null;
  source_type?: string | null;
  evidence_kind?: string | null;
  entry_kind?: 'signal' | 'graph' | string | null;
  summary?: string | null;
  extracted_content?: string | null;
  signal_kind?: string | null;
  confidence?: number | null;
  origin?: string | null;
  signal_status?: string | null;
  applicability_conditions?: string[] | null;
  limitations?: string[] | null;
};

/** A working rule the answer named (`source_type: 'working_rule'`). */
type RuleSource = {
  display_ref?: string | null;
  rule_id?: string | null;
  version_no?: number | null;
  summary?: string | null;
};

type SourcesModalProps = {
  sources: Source[];
  brainSources?: BrainSource[];
  ruleSources?: RuleSource[];
  toolWebTraces?: ToolWebTrace[];
  organizationId?: string;
  workspaceId?: string;
};

export function SourcesModal({
  sources = [],
  brainSources = [],
  ruleSources = [],
  toolWebTraces = [],
  organizationId,
  workspaceId,
}: SourcesModalProps) {
  const { t } = useTranslation('chatKit');
  const { isMobile } = useSidebar();
  const sheetTransitionClassName = isMobile
    ? 'data-[state=open]:animate-none data-[state=closed]:animate-none transition-transform transition-opacity data-[state=open]:translate-y-0 data-[state=closed]:translate-y-[104%] data-[state=open]:opacity-100 data-[state=closed]:opacity-100 data-[state=open]:duration-[820ms] data-[state=closed]:duration-[560ms] data-[state=open]:ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=closed]:ease-[cubic-bezier(0.32,0,0.67,0)]'
    : 'data-[state=open]:animate-none data-[state=closed]:animate-none transition-transform transition-opacity data-[state=open]:translate-x-0 data-[state=closed]:translate-x-[104%] data-[state=open]:opacity-100 data-[state=closed]:opacity-100 data-[state=open]:duration-[780ms] data-[state=closed]:duration-[520ms] data-[state=open]:ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=closed]:ease-[cubic-bezier(0.32,0,0.67,0)]';
  const sheetClassName = isMobile
    ? 'h-[85vh] max-h-[85vh] p-0 gap-0 will-change-transform data-[state=open]:duration-700 data-[state=closed]:duration-500'
    : 'w-[92vw] sm:max-w-2xl p-0 gap-0 will-change-transform data-[state=open]:duration-700 data-[state=closed]:duration-500';
  const [open, setOpen] = useState(false);
  const citationViewer = useCitationViewer();
  const webTraces = useMemo(
    () => toolWebTraces.filter((trace) => trace.kind === 'web'),
    [toolWebTraces],
  );
  const toolTraces = useMemo(
    () => toolWebTraces.filter((trace) => trace.kind === 'tool'),
    [toolWebTraces],
  );

  const totalSources =
    sources.length +
    brainSources.length +
    ruleSources.length +
    toolWebTraces.length;

  const fileIds = useMemo(
    () =>
      sources.map((s) => s.file_id).filter((id): id is string => Boolean(id)),
    [sources],
  );

  const {
    files: metadata,
    loading,
    failed,
  } = useCitedFiles(fileIds, { organizationId, workspaceId }, open);

  const getFileInfo = (
    fileId?: string | null,
  ): Partial<CitedFileMetadata> & {
    name: string;
  } =>
    (fileId && metadata[fileId]) || {
      name: t('sourceDetails.fileNotAvailable'),
    };

  const openActionOf = (source: Source) =>
    citationOpenAction(
      source,
      source.file_id ? metadata[source.file_id] : undefined,
      (fileId) =>
        getDocumentDownloadUrl(fileId, organizationId, { workspaceId }),
    );

  const handleAction = (source: Source) => {
    const action = openActionOf(source);
    if (!action) return;
    if (action.type === 'viewer') {
      citationViewer.open({
        ...action.viewer,
        fileName: action.viewer.fileName || getFileInfo(source.file_id).name,
      });
    } else if (action.download === undefined) {
      window.open(action.href, '_blank', 'noopener,noreferrer');
    } else {
      const link = document.createElement('a');
      link.href = action.href;
      link.download = action.download || getFileInfo(source.file_id).name;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  const getStatusVariant = (status: string): 'default' | 'destructive' =>
    status === 'success' ? 'default' : 'destructive';

  const getStatusLabel = (status: string) =>
    t(`sourceDetails.status.${status}`, { defaultValue: status });

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <button className="flex items-center gap-2 px-3 py-1.5 rounded-full border bg-background hover:bg-muted text-muted-foreground text-xs font-medium transition-all shadow-sm border-primary/20 hover:border-primary/50">
            <FileText className="h-3.5 w-3.5 text-primary" />
            <span>
              {totalSources === 1
                ? t('sourcesOne')
                : t('sourcesOther', { count: totalSources })}
            </span>
          </button>
        </SheetTrigger>

        <SheetContent
          forceMount
          side={isMobile ? 'bottom' : 'right'}
          className={`${sheetClassName} ${sheetTransitionClassName}`}
        >
          <SheetHeader className="border-b p-6">
            <SheetTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-primary" />
              {t('sourceDetails.title')}
            </SheetTitle>
            <SheetDescription>
              {t('sourceDetails.description')}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto p-6 pt-4 no-scrollbar">
            {loading && Object.keys(metadata).length === 0 ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <div className="space-y-4 pb-8">
                {failed && (
                  <p role="alert" className="text-sm text-destructive">
                    {t('sourceDetails.metadataError')}
                  </p>
                )}
                {ruleSources.length > 0 && (
                  <section
                    className="space-y-3"
                    data-testid="working-rule-sources"
                  >
                    <div className="flex items-center gap-2 pt-1 pb-1">
                      <ScrollText className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium text-muted-foreground">
                        {t('sourceDetails.workingRules')}
                      </span>
                    </div>
                    {ruleSources.map((source, i) => (
                      <Card key={`${source.rule_id ?? 'rule'}-${i}`}>
                        <CardContent>
                          <div className="flex items-start justify-between gap-3">
                            <p className="min-w-0 text-sm">{source.summary}</p>
                            {typeof source.version_no === 'number' && (
                              <Badge
                                variant="outline"
                                className="shrink-0 text-[10px]"
                              >
                                {t('sourceDetails.workingRuleVersion', {
                                  version: source.version_no,
                                })}
                              </Badge>
                            )}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </section>
                )}
                {brainSources.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center gap-2 pt-1 pb-1">
                      <BookOpen className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium text-muted-foreground">
                        {t('sourceDetails.brainSources')}
                      </span>
                    </div>
                    {brainSources.map((source, i) => {
                      const content =
                        source.extracted_content ||
                        source.summary ||
                        t('sourceDetails.brainSourceUnavailable');
                      const conditions = source.applicability_conditions ?? [];
                      const limitations = source.limitations ?? [];
                      const status = source.signal_status;

                      return (
                        <Card key={`${source.display_ref ?? 'brain'}-${i}`}>
                          <CardContent>
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <BrainCitationBadge
                                    displayRef={source.display_ref}
                                    fallbackNumber={i + 1}
                                  />
                                  <span className="text-sm font-medium">
                                    {t('sourceDetails.unconfirmedSignal')}
                                  </span>
                                </div>
                                <p className="mt-3 text-sm text-muted-foreground">
                                  {content}
                                </p>
                              </div>
                              {typeof source.confidence === 'number' && (
                                <Badge
                                  variant="outline"
                                  className="shrink-0 text-[10px]"
                                >
                                  {Math.round(source.confidence * 100)}%{' '}
                                  {t('sourceDetails.confidence')}
                                </Badge>
                              )}
                            </div>

                            {(source.signal_kind ||
                              source.origin ||
                              status) && (
                              <div className="mt-3 flex flex-wrap gap-2">
                                {source.signal_kind && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px]"
                                  >
                                    {t(`signalKinds.${source.signal_kind}`, {
                                      defaultValue: source.signal_kind,
                                    })}
                                  </Badge>
                                )}
                                {source.origin && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px]"
                                  >
                                    {source.origin}
                                  </Badge>
                                )}
                                {status && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px]"
                                  >
                                    {status}
                                  </Badge>
                                )}
                              </div>
                            )}

                            {conditions.length > 0 && (
                              <div className="mt-3">
                                <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                  {t('sourceDetails.applicability')}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                  {conditions.join(', ')}
                                </p>
                              </div>
                            )}

                            {limitations.length > 0 && (
                              <div className="mt-3">
                                <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                  {t('sourceDetails.limitations')}
                                </div>
                                <p className="text-sm text-muted-foreground">
                                  {limitations.join(', ')}
                                </p>
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </section>
                )}

                {sources.map((source, i) => {
                  // A web page found or read during the answer has no file.
                  const name =
                    !source.file_id && source.source
                      ? source.source
                      : getFileInfo(source.file_id).name;
                  const snippet = source.snippet ?? '';
                  const action = openActionOf(source);
                  const websiteUrl =
                    action?.type === 'link' && action.download === undefined
                      ? action.href
                      : null;
                  const isWebsite = Boolean(websiteUrl);
                  const opensInViewer = action?.type === 'viewer';
                  const isImage = source.content_type === 'image';
                  const actionLabel = isWebsite
                    ? t('sourceDetails.openWebsite')
                    : opensInViewer
                      ? t('sourceDetails.view')
                      : t('sourceDetails.download');
                  const imageUrl =
                    isImage && source.image_id && source.file_id
                      ? citedImageUrl(
                          source.file_id,
                          source.image_id,
                          organizationId,
                          { workspaceId },
                        )
                      : null;

                  return (
                    <Card key={`${source.file_id}-${i}`}>
                      <CardContent>
                        <div className="flex items-start justify-between mb-2 gap-3">
                          <div className="min-w-0 flex-1">
                            <span className="truncate text-sm font-medium flex items-center gap-2">
                              {name}
                              {isImage && (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px]"
                                >
                                  <ImageIcon className="h-3 w-3 mr-1" />
                                  Image
                                </Badge>
                              )}
                            </span>
                            {isWebsite && websiteUrl ? (
                              <a
                                href={websiteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 block truncate text-xs text-primary underline-offset-2 hover:underline"
                                title={websiteUrl}
                              >
                                {websiteUrl}
                              </a>
                            ) : null}
                          </div>
                          <button
                            onClick={() => handleAction(source)}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 rounded transition-colors shrink-0"
                            title={actionLabel}
                            aria-label={actionLabel}
                          >
                            {isWebsite || opensInViewer ? (
                              <ExternalLink className="h-4 w-4" />
                            ) : (
                              <Download className="h-4 w-4" />
                            )}
                          </button>
                        </div>

                        {isImage && imageUrl ? (
                          <div className="space-y-3">
                            <a
                              href={imageUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block relative group"
                            >
                              <img
                                src={imageUrl}
                                alt="Extracted from document"
                                className="w-full h-auto max-h-48 object-contain rounded border bg-muted"
                                loading="lazy"
                              />
                              <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors rounded" />
                            </a>
                            <p className="text-sm text-muted-foreground italic line-clamp-2">
                              "{snippet}"
                            </p>
                          </div>
                        ) : (
                          <p className="text-sm text-muted-foreground italic line-clamp-3">
                            "{snippet}"
                          </p>
                        )}

                        {source.page_numbers?.length ? (
                          <div className="flex flex-wrap gap-2 mt-3">
                            {source.page_numbers.map((page) => (
                              <Badge
                                key={page}
                                variant="secondary"
                                className="text-[10px]"
                              >
                                {t('sourceDetails.page')} {page}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </CardContent>
                    </Card>
                  );
                })}

                {toolWebTraces.length > 0 && (
                  <>
                    <div className="flex items-center gap-2 pt-4 pb-2">
                      <ExternalLink className="h-4 w-4 text-muted-foreground" />
                      <span className="text-sm font-medium text-muted-foreground">
                        {t('sourceDetails.toolsAndWeb')}
                      </span>
                    </div>
                    {webTraces.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex items-center gap-2 pb-1">
                          <Globe className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-muted-foreground">
                            {t('sourceDetails.webRequests')}
                          </span>
                        </div>
                        {webTraces.map((trace, i) => (
                          <Card key={`webfetch-${i}`}>
                            <CardContent>
                              <div className="flex items-center justify-between mb-3 gap-3">
                                <div className="min-w-0 flex-1">
                                  <div
                                    className="truncate text-sm font-medium"
                                    title={trace.url || undefined}
                                  >
                                    {trace.url || t('sourceDetails.webRequest')}
                                  </div>
                                </div>
                                <Badge
                                  variant={getStatusVariant(trace.status)}
                                  className="text-[10px] capitalize"
                                >
                                  {getStatusLabel(trace.status)}
                                </Badge>
                              </div>

                              <TracePreviews trace={trace} />

                              {(trace.content_type || trace.bytes != null) && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {trace.content_type && (
                                    <Badge
                                      variant="secondary"
                                      className="text-[10px]"
                                    >
                                      {trace.content_type}
                                    </Badge>
                                  )}
                                  {trace.bytes != null && (
                                    <Badge
                                      variant="secondary"
                                      className="text-[10px]"
                                    >
                                      {trace.bytes.toLocaleString()} bytes
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}

                    {toolTraces.length > 0 && (
                      <div className="space-y-3 pt-2">
                        <div className="flex items-center gap-2 pb-1">
                          <ExternalLink className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-muted-foreground">
                            {t('sourceDetails.toolRequests')}
                          </span>
                        </div>
                        {toolTraces.map((trace, i) => (
                          <Card key={`external-tool-${i}`}>
                            <CardContent>
                              <div className="flex items-center justify-between mb-3 gap-3">
                                <div className="min-w-0 flex-1">
                                  <div
                                    className="truncate text-sm font-medium"
                                    title={
                                      trace.url || trace.tool_name || undefined
                                    }
                                  >
                                    {trace.tool_name ||
                                      t('sourceDetails.unknownTool')}
                                  </div>
                                  {trace.url && (
                                    <div
                                      className="truncate text-xs text-muted-foreground mt-1"
                                      title={trace.url}
                                    >
                                      {trace.url}
                                    </div>
                                  )}
                                </div>
                                <Badge
                                  variant={getStatusVariant(trace.status)}
                                  className="text-[10px] capitalize"
                                >
                                  {getStatusLabel(trace.status)}
                                </Badge>
                              </div>

                              <TracePreviews trace={trace} />

                              {trace.bytes != null && (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px]"
                                  >
                                    {trace.bytes.toLocaleString()} bytes
                                  </Badge>
                                </div>
                              )}
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function TracePreviews({ trace }: { trace: ToolWebTrace }) {
  const { t } = useTranslation('chatKit');
  return (
    <>
      {trace.request_preview && (
        <div className="mb-3">
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('sourceDetails.requestPreview')}
          </div>
          <p className="text-sm text-muted-foreground break-words">
            {trace.request_preview}
          </p>
        </div>
      )}

      {trace.response_preview && (
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('sourceDetails.responsePreview')}
          </div>
          <p className="text-sm text-muted-foreground break-words">
            {trace.response_preview}
          </p>
        </div>
      )}
    </>
  );
}
