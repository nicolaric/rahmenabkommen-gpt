import { Table } from '@yeos/shared/ui';
import { cn } from '@yeos/utils';
import { useId, useState, type ComponentProps } from 'react';
import type { ExtraProps } from 'react-markdown';
import { useTranslation } from 'react-i18next';

const PREVIEW_ROWS = 8;

export function ChatMarkdownTable({
  node,
  className,
  ...props
}: ComponentProps<'table'> & ExtraProps) {
  const { t } = useTranslation('chatKit');
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const bodyRows = (node?.children ?? []).reduce((count, section) => {
    if (section.type !== 'element' || section.tagName !== 'tbody') return count;
    return (
      count +
      section.children.filter(
        (row) => row.type === 'element' && row.tagName === 'tr',
      ).length
    );
  }, 0);
  const hasPreview = bodyRows > PREVIEW_ROWS;
  const compact = hasPreview && !expanded;

  return (
    <>
      {hasPreview && (
        <button
          type="button"
          className="mb-1 rounded-sm px-2 py-1 text-sm font-medium underline-offset-4 hover:underline"
          aria-controls={id}
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t('chatTable.showLess') : t('chatTable.showAll')}
        </button>
      )}
      <Table
        {...props}
        className={cn(
          'table-auto',
          compact &&
            '[&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-background',
          className,
        )}
        containerProps={
          hasPreview
            ? {
                id,
                role: 'region',
                'aria-label': t('chatTable.label'),
                tabIndex: 0,
                className: compact
                  ? 'max-h-[min(22rem,60dvh)] overflow-y-auto'
                  : undefined,
              }
            : undefined
        }
      />
    </>
  );
}
