import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { FormDialog } from '@/components/FormDialog';
import { TextField } from '@/components/TextField';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { parseAmount } from '@/features/courses/batch-form';
import { formatLKR } from '@/lib/format';
import { errorMessage } from '@/services/api';
import { useRecordPaymentMutation } from './fees-api';
import { methodLabels, type FeeAccount, type PaymentMethod } from './types';

/** The academy is in Sri Lanka (UTC+05:30), so "today" there can differ from UTC. */
const academyToday = () =>
  new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

const schema = z
  .object({
    amount: z.string(),
    paidOn: z.string().min(1, 'Choose the date'),
    method: z.enum(['CASH', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'OTHER']),
    reference: z.string().trim().max(100),
    note: z.string().trim().max(500),
  })
  .superRefine((v, ctx) => {
    const amount = parseAmount(v.amount);
    if (amount === null || Number.isNaN(amount) || amount <= 0)
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Enter the amount received, e.g. 20000',
      });
    if (v.paidOn > academyToday())
      ctx.addIssue({
        code: 'custom',
        path: ['paidOn'],
        message: 'Cannot be in the future',
      });
  });
type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: FeeAccount;
}

/** Records money received from the student, e.g. at the front desk. */
export function RecordPaymentDialog({ open, onOpenChange, account }: Props) {
  const [record] = useRecordPaymentMutation();
  const form = useForm<FormValues>({ resolver: zodResolver(schema) });
  const { errors, isSubmitting } = form.formState;
  const typed = parseAmount(
    useWatch({ control: form.control, name: 'amount' }) ?? '',
  );
  const remaining = account.summary.remaining ?? 0;
  const over =
    typed !== null && !Number.isNaN(typed) && typed > remaining
      ? typed - remaining
      : 0;

  useEffect(() => {
    if (!open) return;
    const suggested = account.summary.nextDue?.amount ?? remaining;
    form.reset({
      amount: suggested > 0 ? String(suggested) : '',
      paidOn: academyToday(),
      method: 'CASH',
      reference: '',
      note: '',
    });
  }, [open, account, remaining, form]);

  const onSubmit = async (v: FormValues) => {
    const result = await record({
      enrollmentId: account.enrollmentId,
      amount: parseAmount(v.amount)!,
      paidOn: v.paidOn,
      method: v.method,
      reference: v.reference || null,
      note: v.note || null,
    });
    if (result.error) {
      form.setError('root', { message: errorMessage(result.error) });
      return;
    }
    toast.success(`Payment recorded. Receipt ${result.data.receiptNo}`);
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Record payment"
      description={`${account.student.fullName} · ${account.registrationNo}. Still to pay: ${formatLKR(remaining)}.`}
      submitLabel="Record payment"
      onSubmit={form.handleSubmit(onSubmit)}
      submitting={isSubmitting}
      error={errors.root?.message}
    >
      <TextField
        id="payment-amount"
        label="Amount received (LKR)"
        inputMode="decimal"
        error={errors.amount}
        description={
          over > 0
            ? `This is ${formatLKR(over)} more than the student owes. The extra is shown as a credit.`
            : undefined
        }
        {...form.register('amount')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="payment-date"
          type="date"
          label="Date received"
          max={academyToday()}
          error={errors.paidOn}
          {...form.register('paidOn')}
        />
        <Field data-invalid={!!errors.method}>
          <FieldLabel htmlFor="payment-method">Method</FieldLabel>
          <Controller
            control={form.control}
            name="method"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(v) => field.onChange(v as PaymentMethod)}
              >
                <SelectTrigger id="payment-method" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(methodLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value} className="min-h-11">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FieldError errors={[errors.method]} />
        </Field>
      </div>
      <TextField
        id="payment-reference"
        label="Reference (optional)"
        placeholder="Bank reference or cheque number"
        error={errors.reference}
        {...form.register('reference')}
      />
      <TextField
        id="payment-note"
        label="Note (optional)"
        description="Only staff see notes."
        error={errors.note}
        {...form.register('note')}
      />
    </FormDialog>
  );
}
