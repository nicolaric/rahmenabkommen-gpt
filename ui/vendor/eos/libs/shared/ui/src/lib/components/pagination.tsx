import * as React from 'react';
import {
    ChevronLeftIcon,
    ChevronRightIcon,
    MoreHorizontalIcon,
} from 'lucide-react';
import { cn } from '@yeos/utils';
import { Link, useInRouterContext } from 'react-router';
import { Button, buttonVariants } from './button';

function Pagination({ className, ...props }: React.ComponentProps<'nav'>) {
    return (
        <nav
            role="navigation"
            aria-label="pagination"
            data-slot="pagination"
            className={cn('mx-auto flex w-full justify-center', className)}
            {...props}
        />
    );
}

function PaginationContent({
    className,
    ...props
}: React.ComponentProps<'ul'>) {
    return (
        <ul
            data-slot="pagination-content"
            className={cn('flex flex-row items-center gap-1', className)}
            {...props}
        />
    );
}

function PaginationItem({ ...props }: React.ComponentProps<'li'>) {
    return <li data-slot="pagination-item" {...props} />;
}

type PaginationLinkProps = {
    isActive?: boolean;
} & Pick<React.ComponentProps<typeof Button>, 'size'> &
    React.ComponentProps<'a'>;

/**
 * Pass `href` (for example `?page=3`) so the page is a real link: reachable by
 * Tab and openable in a new tab. Inside a router it becomes a client-side
 * `Link`. Without `href` it is not focusable, so only use that for the
 * current page.
 */
function PaginationLink({
    className,
    isActive,
    size = 'icon',
    href,
    ...props
}: PaginationLinkProps) {
    const inRouter = useInRouterContext();
    const shared = {
        'aria-current': isActive ? ('page' as const) : undefined,
        'data-slot': 'pagination-link',
        'data-active': isActive,
        className: cn(
            buttonVariants({
                variant: isActive ? 'outline' : 'ghost',
                size,
            }),
            className,
        ),
    };

    if (inRouter && typeof href === 'string') {
        return <Link to={href} {...shared} {...props} />;
    }

    return <a href={href} {...shared} {...props} />;
}

function PaginationPrevious({
    className,
    label = 'Previous',
    ...props
}: React.ComponentProps<typeof PaginationLink> & {
    /** Visible text and accessible name; pass a translated string. */
    label?: string;
}) {
    return (
        <PaginationLink
            aria-label={label}
            size="default"
            className={cn('gap-1 px-2.5 sm:pl-2.5', className)}
            {...props}
        >
            <ChevronLeftIcon />
            <span className="hidden sm:block">{label}</span>
        </PaginationLink>
    );
}

function PaginationNext({
    className,
    label = 'Next',
    ...props
}: React.ComponentProps<typeof PaginationLink> & {
    /** Visible text and accessible name; pass a translated string. */
    label?: string;
}) {
    return (
        <PaginationLink
            aria-label={label}
            size="default"
            className={cn('gap-1 px-2.5 sm:pr-2.5', className)}
            {...props}
        >
            <span className="hidden sm:block">{label}</span>
            <ChevronRightIcon />
        </PaginationLink>
    );
}

function PaginationEllipsis({
    className,
    ...props
}: React.ComponentProps<'span'>) {
    return (
        <span
            aria-hidden
            data-slot="pagination-ellipsis"
            className={cn('flex size-9 items-center justify-center', className)}
            {...props}
        >
            <MoreHorizontalIcon className="size-4" />
            <span className="sr-only">More pages</span>
        </span>
    );
}

export {
    Pagination,
    PaginationContent,
    PaginationLink,
    PaginationItem,
    PaginationPrevious,
    PaginationNext,
    PaginationEllipsis,
};
