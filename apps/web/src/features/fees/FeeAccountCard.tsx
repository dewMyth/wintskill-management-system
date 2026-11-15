import { BanknoteIcon, Ban, ReceiptTextIcon, SettingsIcon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { FormDialog } from '@/components/FormDialog';
import { TextField } from '@/components/TextField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatLKR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { errorMessage } from '@/services/api';
import { useGetFeeAccountQuery, useVoidPaymentMutation } from './fees-api';
import { PlanDialog } from './PlanDialog';
import { RecordPaymentDialog } from './RecordPaymentDialog';
import { AccountStatusBadge, InstallmentStatusBadge } from './StatusBadges';
import {
  frequencyLabels,
  methodLabels,
  planLabels,
  type FeeAccount,
  type Payment,
} from './types';

/** Headline figures: due, paid, still to pay, next payment. */
export function FeeSummaryGrid({ account }: { account: FeeAccount }) {
  const s = account.summary;
  const items: [string, string, string?][] = [
    ['Course fee', s.due === null ? '—' : formatLKR(s.due)],
    ['Paid', formatLKR(s.paid)],
    [
      'Still to pay',
      s.remaining === null ? '—' : formatLKR(s.remaining),
      s.overdue > 0 ? `${formatLKR(s.overdue)} overdue` : undefined,
    ],
    [
      s.credit > 0 ? 'Credit' : 'Next payment',
      s.credit > 0
        ? formatLKR(s.credit)
        : s.nextDue
          ? formatLKR(s.nextDue.amount)
          : '—',
      s.credit === 0 && s.nextDue
        ? `due ${formatDate(s.nextDue.dueDate)}`
        : undefined,
    ],
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(([label, value, detail]) => (
        <div key={label} className="rounded-lg bg-muted px-3 py-2">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{value}</dd>
          {detail && (
            <dd
              className={cn(
                'text-xs',
                detail.includes('overdue')
                  ? 'font-medium text-destructive'
                  : 'text-muted-foreground',
              )}
            >
              {detail}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}

/** Installments with what has been covered so far. */
export function InstallmentList({ account }: { account: FeeAccount }) {
  const hasDown =
    account.installments[0]?.seq === 0 && account.installments.length > 1;
  return (
    <ol className="flex flex-col divide-y text-sm">
      {account.installments.map((i) => (
        <li
          key={i.seq}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
        >
          <span className="w-28 text-muted-foreground">
            {i.seq === 0
              ? hasDown
                ? 'Down payment'
                : 'Full payment'
              : `Payment ${i.seq}`}
          </span>
          <span className="flex-1">{formatDate(i.dueDate)}</span>
          <span className="tabular-nums">
            {i.status === 'PARTLY_PAID' ||
            (i.status === 'OVERDUE' && i.paid > 0)
              ? `${formatLKR(i.paid)} of ${formatLKR(i.amount)}`
              : formatLKR(i.amount)}
          </span>
          <InstallmentStatusBadge status={i.status} />
        </li>
      ))}
    </ol>
  );
}

export function PaymentList({
  payments,
  onVoid,
}: {
  payments: Payment[];
  onVoid?: (p: Payment) => void;
}) {
  if (!payments.length)
    return (
      <p className="py-2 text-sm text-muted-foreground">
        No payments recorded yet.
      </p>
    );
  return (
    <ul className="flex flex-col divide-y text-sm">
      {payments.map((p) => (
        <li
          key={p.id}
          className={cn(
            'flex items-start gap-3 py-2',
            p.voidedAt && 'text-muted-foreground',
          )}
        >
          <ReceiptTextIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2">
              <span
                className={cn(
                  'font-semibold tabular-nums',
                  p.voidedAt && 'line-through',
                )}
              >
                {formatLKR(p.amount)}
              </span>
              <span>{formatDate(p.paidOn)}</span>
              <span className="text-muted-foreground">
                {methodLabels[p.method]}
                {p.reference && ` · ${p.reference}`}
              </span>
            </p>
            <p className="text-xs text-muted-foreground">
              Receipt <span className="font-mono">{p.receiptNo}</span>
              {p.recordedBy && ` · recorded by ${p.recordedBy}`}
            </p>
            {p.note && <p className="text-xs">{p.note}</p>}
            {p.voidedAt && (
              <p className="text-xs font-medium text-destructive">
                Voided by {p.voidedBy}: {p.voidReason}
              </p>
            )}
          </div>
          {onVoid && !p.voidedAt && (
            <Button
              variant="ghost"
              size="icon"
              className="size-11 shrink-0 text-muted-foreground"
              aria-label={`Void payment ${p.receiptNo}`}
              onClick={() => onVoid(p)}
            >
              <Ban />
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

function VoidDialog({
  payment,
  account,
  onClose,
}: {
  payment?: Payment;
  account: FeeAccount;
  onClose: () => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [voidPayment, { isLoading }] = useVoidPaymentMutation();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) {
      setError('Say why, e.g. "Entered twice"');
      return;
    }
    const result = await voidPayment({
      enrollmentId: account.enrollmentId,
      paymentId: payment!.id,
      reason: reason.trim(),
    });
    if (result.error) {
      setError(errorMessage(result.error));
      return;
    }
    toast.success(`Payment ${payment!.receiptNo} voided`);
    setReason('');
    onClose();
  };
  return (
    <FormDialog
      open={!!payment}
      onOpenChange={(open) => {
        if (!open) {
          setReason('');
          setError(undefined);
          onClose();
        }
      }}
      title={`Void payment ${payment?.receiptNo ?? ''}?`}
      description={
        payment &&
        `${formatLKR(payment.amount)} on ${formatDate(payment.paidOn)} will no longer count towards the fee. It stays in the history, crossed out. To correct an amount, void it and record the payment again.`
      }
      submitLabel="Void payment"
      onSubmit={submit}
      submitting={isLoading}
      error={error}
    >
      <TextField
        id="void-reason"
        label="Reason"
        maxLength={300}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setError(undefined);
        }}
      />
    </FormDialog>
  );
}

/** One course's fee on the student page: summary, schedule, payments and actions. */
export function FeeAccountCard({ enrollmentId }: { enrollmentId: string }) {
  const { data: account, error } = useGetFeeAccountQuery(enrollmentId);
  const [recording, setRecording] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [voiding, setVoiding] = useState<Payment>();

  if (error)
    return (
      <Card>
        <CardContent className="text-sm text-destructive">
          {errorMessage(error)}
        </CardContent>
      </Card>
    );
  if (!account) return <Skeleton className="h-48 w-full rounded-xl" />;
  const { fee, summary } = account;

  return (
    <Card data-testid={`fee-account-${account.registrationNo}`}>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2">
            <h3>{account.batch.course.name}</h3>
            <AccountStatusBadge status={summary.status} />
          </CardTitle>
          <p className="mt-1 font-mono text-sm text-muted-foreground">
            {account.registrationNo}
          </p>
          {fee && (
            <p className="mt-1 text-sm">
              {planLabels[fee.plan]}
              {fee.plan === 'INSTALLMENTS' &&
                fee.frequency &&
                ` · ${frequencyLabels[fee.frequency].toLowerCase()}`}
              {fee.discount > 0 && (
                <span className="text-muted-foreground">
                  {' '}
                  · {formatLKR(fee.discount)} discount
                  {fee.discountReason && ` (${fee.discountReason})`}
                </span>
              )}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {fee && (
            <Button className="min-h-11" onClick={() => setRecording(true)}>
              <BanknoteIcon /> Record payment
            </Button>
          )}
          {account.batchFee && (
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => setPlanning(true)}
            >
              <SettingsIcon /> {fee ? 'Plan & discount' : 'Choose plan'}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!fee ? (
          <p className="rounded-lg bg-muted px-4 py-3 text-sm">
            {account.batchFee ? (
              'No payment plan chosen yet. Choose one to start tracking payments.'
            ) : (
              <>
                Intake {account.batch.code} has no course fee yet.{' '}
                <Link
                  to={`/admin/courses/${account.batch.course.id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Set it on the course page
                </Link>
                .
              </>
            )}
          </p>
        ) : (
          <>
            <FeeSummaryGrid account={account} />
            <div className="grid gap-6 lg:grid-cols-2">
              <section>
                <h4 className="mb-1 font-medium">Schedule</h4>
                <InstallmentList account={account} />
              </section>
              <section>
                <h4 className="mb-1 font-medium">Payments</h4>
                <PaymentList payments={account.payments} onVoid={setVoiding} />
              </section>
            </div>
          </>
        )}
        {!fee && account.payments.length > 0 && (
          <PaymentList payments={account.payments} onVoid={setVoiding} />
        )}
      </CardContent>
      <RecordPaymentDialog
        open={recording}
        onOpenChange={setRecording}
        account={account}
      />
      <PlanDialog
        open={planning}
        onOpenChange={setPlanning}
        account={account}
      />
      <VoidDialog
        payment={voiding}
        account={account}
        onClose={() => setVoiding(undefined)}
      />
    </Card>
  );
}
