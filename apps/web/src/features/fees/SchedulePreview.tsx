import { formatDate, formatLKR } from '@/lib/format';

interface Props {
  items: { seq: number; dueDate: string; amount: number }[];
  className?: string;
}

/** Due dates and amounts, e.g. "Down payment · 15 Jan 2026 · LKR 10,000". */
export function SchedulePreview({ items, className }: Props) {
  const hasDown = items[0]?.seq === 0 && items.length > 1;
  return (
    <ol className={className ?? 'flex flex-col divide-y text-sm'}>
      {items.map((i) => (
        <li key={i.seq} className="flex items-baseline gap-3 py-1.5">
          <span className="w-28 shrink-0 text-muted-foreground">
            {i.seq === 0
              ? hasDown
                ? 'Down payment'
                : 'Full payment'
              : `Payment ${i.seq}`}
          </span>
          <span className="flex-1">{formatDate(i.dueDate)}</span>
          <span className="font-medium tabular-nums">
            {formatLKR(i.amount)}
          </span>
        </li>
      ))}
    </ol>
  );
}
