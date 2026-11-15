import { useState } from 'react';
import { toast } from 'sonner';
import { FormDialog } from '@/components/FormDialog';
import { TextField } from '@/components/TextField';
import { FieldLegend, FieldSet } from '@/components/ui/field';
import { parseAmount } from '@/features/courses/batch-form';
import { formatLKR } from '@/lib/format';
import { errorMessage } from '@/services/api';
import { previewSchedule } from './fee-schedule';
import { useSetEnrollmentFeeMutation } from './fees-api';
import { SchedulePreview } from './SchedulePreview';
import { installmentsPhrase, type FeeAccount, type PaymentPlan } from './types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: FeeAccount;
}

/**
 * Chooses or changes the student's plan and discount. Keeping the plan keeps the amounts the
 * student agreed to; a new plan is priced from the intake's current fee.
 */
export function PlanDialog(props: Props) {
  // Mounted only while open, so the form starts from the saved plan every time.
  return props.open && props.account.batchFee ? <PlanForm {...props} /> : null;
}

function PlanForm({ open, onOpenChange, account }: Props) {
  const [save, { isLoading }] = useSetEnrollmentFeeMutation();
  const [plan, setPlan] = useState<PaymentPlan>(account.fee?.plan ?? 'FULL');
  const [discount, setDiscount] = useState(
    account.fee?.discount ? String(account.fee.discount) : '',
  );
  const [reason, setReason] = useState(account.fee?.discountReason ?? '');
  const [error, setError] = useState<string>();
  const fee = account.batchFee!;

  const keepsTerms = account.fee?.plan === plan;
  const total = keepsTerms
    ? account.fee!.totalAmount
    : plan === 'FULL'
      ? fee.fullAmount
      : (fee.installmentTotal ?? fee.fullAmount);
  const discountValue = parseAmount(discount);
  const validDiscount =
    discountValue === null ||
    (!Number.isNaN(discountValue) && discountValue <= total);
  const preview =
    !keepsTerms && validDiscount
      ? previewSchedule(fee, plan, account.batch.startDate, discountValue ?? 0)
      : null;

  const options: { plan: PaymentPlan; label: string }[] = [
    { plan: 'FULL', label: `Pay in full · ${formatLKR(fee.fullAmount)}` },
  ];
  if (
    (fee.installmentsEnabled && fee.frequency && fee.installmentCount) ||
    account.fee?.plan === 'INSTALLMENTS'
  )
    options.push({
      plan: 'INSTALLMENTS',
      label:
        account.fee?.plan === 'INSTALLMENTS'
          ? `Installments · ${formatLKR(account.fee.totalAmount)} (as agreed)`
          : `Installments · ${formatLKR(fee.installmentTotal ?? fee.fullAmount)}, ${installmentsPhrase(fee.installmentCount!, fee.frequency!)}`,
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validDiscount) {
      setError(`The discount must be an amount up to ${formatLKR(total)}`);
      return;
    }
    const result = await save({
      enrollmentId: account.enrollmentId,
      plan,
      discount: discountValue ?? 0,
      discountReason: discountValue ? reason.trim() || null : null,
    });
    if (result.error) {
      setError(errorMessage(result.error));
      return;
    }
    toast.success('Payment plan saved');
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={account.fee ? 'Change plan or discount' : 'Choose payment plan'}
      description={`${account.batch.course.name} · intake ${account.batch.code}. Recorded payments are kept.`}
      submitLabel="Save"
      onSubmit={submit}
      submitting={isLoading}
      error={error}
    >
      <FieldSet className="gap-2">
        <FieldLegend variant="label" className="mb-0">
          Plan
        </FieldLegend>
        <div role="radiogroup" className="flex flex-col gap-2">
          {options.map((o) => (
            <label
              key={o.plan}
              className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 has-checked:border-primary has-checked:bg-primary/5"
            >
              <input
                type="radio"
                name="fee-plan"
                checked={plan === o.plan}
                onChange={() => setPlan(o.plan)}
                className="size-4 accent-primary"
              />
              <span className="text-sm">{o.label}</span>
            </label>
          ))}
        </div>
      </FieldSet>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="fee-discount"
          label="Discount (LKR, optional)"
          inputMode="decimal"
          value={discount}
          onChange={(e) => {
            setDiscount(e.target.value);
            setError(undefined);
          }}
        />
        <TextField
          id="fee-discount-reason"
          label="Reason for the discount"
          placeholder="e.g. Sibling discount"
          maxLength={200}
          disabled={!discountValue}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </div>
      {preview && (
        <div className="rounded-lg bg-muted px-4 py-2">
          <SchedulePreview items={preview} />
        </div>
      )}
    </FormDialog>
  );
}
