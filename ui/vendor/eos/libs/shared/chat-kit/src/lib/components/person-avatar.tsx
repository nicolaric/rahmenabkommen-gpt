import { Avatar, AvatarFallback } from '@yeos/shared/ui';
import { cn } from '@yeos/utils';

/** Up to two initials: of the first and last word of a name or an email. */
export function personInitials(name: string) {
  const parts = name.split(/[\s@]+/).filter(Boolean);
  const picked = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts;
  return picked.map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

/** A member's roundel; members have no photo, so it shows their initials. */
export function PersonAvatar({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <Avatar className={cn('size-5', className)}>
      <AvatarFallback className="text-[0.55rem] font-medium">
        {personInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
