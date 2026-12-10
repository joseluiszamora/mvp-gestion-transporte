import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export function Avatar({
  initials,
  className,
  ...props
}: HTMLAttributes<HTMLDivElement> & { initials: string }) {
  return (
    <div
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-semibold text-primary',
        className,
      )}
      {...props}
    >
      {initials}
    </div>
  );
}
