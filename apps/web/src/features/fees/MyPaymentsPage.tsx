import { WalletIcon } from 'lucide-react';
import { EmptyState } from '@/components/EmptyState';
import { ListSkeleton, LoadError } from '@/components/LoadState';
import { PageHeader } from '@/components/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FeeSummaryGrid, InstallmentList, PaymentList } from './FeeAccountCard';
import { useGetMyPaymentsQuery } from './fees-api';
import { AccountStatusBadge } from './StatusBadges';
import { planLabels } from './types';

/** The student's own course fees: read-only. */
export function MyPaymentsPage() {
  const { data, error, refetch } = useGetMyPaymentsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <>
      <PageHeader
        title="Payments"
        description="Your course fees and the payments the academy has recorded. Ask the office if something looks wrong."
      />
      {error ? (
        <LoadError onRetry={refetch} />
      ) : !data ? (
        <ListSkeleton rows={2} />
      ) : data.length === 0 ? (
        <EmptyState icon={WalletIcon} title="No courses yet" />
      ) : (
        <div className="flex flex-col gap-4">
          {data.map((a) => (
            <Card key={a.enrollmentId}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  <h2>{a.batch.course.name}</h2>
                  <AccountStatusBadge status={a.summary.status} />
                </CardTitle>
                <p className="font-mono text-sm text-muted-foreground">
                  {a.registrationNo}
                  {a.fee && (
                    <span className="font-sans">
                      {' '}
                      · {planLabels[a.fee.plan]}
                    </span>
                  )}
                </p>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                {!a.fee ? (
                  <p className="text-sm text-muted-foreground">
                    The academy has not set up the fee for this course yet.
                  </p>
                ) : (
                  <>
                    <FeeSummaryGrid account={a} />
                    <div className="grid gap-6 lg:grid-cols-2">
                      <section>
                        <h3 className="mb-1 font-medium">When to pay</h3>
                        <InstallmentList account={a} />
                      </section>
                      <section>
                        <h3 className="mb-1 font-medium">Payments received</h3>
                        <PaymentList payments={a.payments} />
                      </section>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
