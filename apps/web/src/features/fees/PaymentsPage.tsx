import { SearchIcon, WalletIcon } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router';
import { DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/EmptyState';
import { ListSkeleton, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useGetBatchesQuery } from '@/features/courses/courses-api';
import { StatTile } from '@/features/dashboard/parts';
import { formatDate, formatLKR } from '@/lib/format';
import { useDebounced } from '@/lib/use-debounced';
import { cn } from '@/lib/utils';
import { useGetPaymentsQuery } from './fees-api';
import { AccountStatusBadge } from './StatusBadges';
import { accountStatusLabels, planLabels, type AccountStatus } from './types';

const ALL = 'all';
const STATUSES: AccountStatus[] = [
  'OVERDUE',
  'DUE_SOON',
  'ON_TRACK',
  'PAID',
  'NO_PLAN',
];

/** Every student's balance, with totals for the selected intake and status. */
export function PaymentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const batchId = params.get('intake') ?? ALL;
  const status = (params.get('status') as AccountStatus | null) ?? undefined;
  const search = params.get('q') ?? '';
  const page = Number(params.get('page') ?? 1);
  const debouncedSearch = useDebounced(search.trim());

  const update = (changes: Record<string, string | undefined>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );

  const { data: batches } = useGetBatchesQuery();
  const { data, isLoading, isFetching, error, refetch } = useGetPaymentsQuery(
    {
      batchId: batchId === ALL ? undefined : batchId,
      status,
      search: debouncedSearch || undefined,
      page,
    },
    { refetchOnMountOrArgChange: true },
  );
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;
  const filtered = !!(debouncedSearch || status || batchId !== ALL);

  return (
    <>
      <PageHeader
        title="Payments"
        description="What each student has paid and still owes. Open a student to record a payment."
      />
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
          <Input
            type="search"
            aria-label="Search students"
            placeholder="Name, NIC or reg. no."
            className="h-11 pl-9"
            value={search}
            onChange={(e) =>
              update({ q: e.target.value || undefined, page: undefined })
            }
          />
        </div>
        <Select
          value={batchId}
          onValueChange={(v) =>
            update({ intake: v === ALL ? undefined : v, page: undefined })
          }
        >
          <SelectTrigger
            className="h-11 w-full sm:w-64"
            aria-label="Filter by intake"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL} className="min-h-11">
              All intakes
            </SelectItem>
            {batches?.map((b) => (
              <SelectItem key={b.id} value={b.id} className="min-h-11">
                {b.course.code} {b.code}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div
        className="mb-4 flex gap-2 overflow-x-auto pb-1"
        role="group"
        aria-label="Filter by status"
      >
        {[undefined, ...STATUSES].map((s) => (
          <Button
            key={s ?? ALL}
            variant={status === s ? 'default' : 'outline'}
            className="min-h-11 shrink-0"
            aria-pressed={status === s}
            onClick={() => update({ status: s, page: undefined })}
          >
            {s ? accountStatusLabels[s] : 'All'}
            {s && data && (
              <span className="tabular-nums opacity-70">{data.counts[s]}</span>
            )}
          </Button>
        ))}
      </div>

      {isLoading ? (
        <ListSkeleton />
      ) : error || !data ? (
        <LoadError onRetry={refetch} />
      ) : (
        <div
          className={cn(
            'flex flex-col gap-4',
            isFetching && 'opacity-60 transition-opacity',
          )}
        >
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile
              label="Course fees"
              value={formatLKR(data.totals.expected)}
            />
            <StatTile
              label="Collected"
              value={formatLKR(data.totals.collected)}
            />
            <StatTile
              label="Still to collect"
              value={formatLKR(data.totals.outstanding)}
            />
            <StatTile label="Overdue" value={formatLKR(data.totals.overdue)} />
          </div>
          {data.items.length === 0 ? (
            <EmptyState
              icon={WalletIcon}
              title={filtered ? 'No matching students' : 'No students yet'}
              description={
                filtered
                  ? 'Try another search, intake or status.'
                  : 'Students appear here once they are enrolled.'
              }
            />
          ) : (
            <>
              <DataTable
                rows={data.items}
                getRowId={(r) => r.enrollmentId}
                onRowClick={(r) =>
                  navigate(`/admin/students/${r.studentId}?tab=payments`)
                }
                columns={[
                  {
                    header: 'Student',
                    cell: (r) => (
                      <span className="flex flex-col">
                        <span className="flex flex-wrap items-center gap-2">
                          {r.fullName}
                          {r.enrollmentStatus === 'WITHDRAWN' && (
                            <Badge variant="secondary">Withdrawn</Badge>
                          )}
                        </span>
                        <span className="font-mono text-xs font-normal text-muted-foreground">
                          {r.registrationNo}
                        </span>
                      </span>
                    ),
                  },
                  {
                    header: 'Plan',
                    cell: (r) => (r.plan ? planLabels[r.plan] : '—'),
                  },
                  {
                    header: 'Paid',
                    className: 'text-right tabular-nums',
                    cell: (r) => formatLKR(r.paid),
                  },
                  {
                    header: 'Still to pay',
                    className: 'text-right tabular-nums',
                    cell: (r) =>
                      r.remaining === null ? '—' : formatLKR(r.remaining),
                  },
                  {
                    header: 'Next due',
                    cell: (r) =>
                      r.nextDue
                        ? `${formatDate(r.nextDue.dueDate)} · ${formatLKR(r.nextDue.amount)}`
                        : '—',
                  },
                  {
                    header: 'Status',
                    cell: (r) => <AccountStatusBadge status={r.status} />,
                  },
                ]}
              />
              <nav
                aria-label="Pages"
                className="flex items-center justify-between gap-2 text-sm"
              >
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={page <= 1}
                  onClick={() => update({ page: String(page - 1) })}
                >
                  Previous
                </Button>
                <span className="text-muted-foreground">
                  {(page - 1) * data.pageSize + 1}–
                  {Math.min(page * data.pageSize, data.total)} of {data.total}
                </span>
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={page >= lastPage}
                  onClick={() => update({ page: String(page + 1) })}
                >
                  Next
                </Button>
              </nav>
            </>
          )}
        </div>
      )}
    </>
  );
}
