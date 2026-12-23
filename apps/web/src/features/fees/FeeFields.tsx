import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { TextField } from '@/components/TextField';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  batchSchema,
  feePayload,
  type BatchFormValues,
} from '@/features/courses/batch-form';
import { formatLKR } from '@/lib/format';
import { previewSchedule } from './fee-schedule';
import { SchedulePreview } from './SchedulePreview';
import { frequencyLabels, type Frequency } from './types';

interface Props {
  form: UseFormReturn<BatchFormValues>;
  /** Students already in the intake: changing the fee asks whether to update them. */
  enrolled: number;
  feeChanged: boolean;
}

/** Course fee section of the intake form, with a live preview of the installment plan. */
export function FeeFields({ form, enrolled, feeChanged }: Props) {
  const { errors } = form.formState;
  const values = useWatch({ control: form.control });
  const on = values.fee?.installmentsEnabled ?? false;
  const parsed = batchSchema.safeParse(values);
  const fee = parsed.success ? feePayload(parsed.data.fee) : null;
  const preview =
    fee?.installmentsEnabled && values.startDate
      ? previewSchedule(fee, 'INSTALLMENTS', values.startDate)
      : null;

  return (
    <FieldSet className="gap-4 rounded-lg border p-4">
      <FieldLegend className="mb-0">Course fee</FieldLegend>
      <TextField
        id="fee-full"
        label="Pay in full (LKR)"
        inputMode="decimal"
        placeholder="e.g. 60000"
        error={errors.fee?.fullAmount}
        {...form.register('fee.fullAmount')}
      />
      <Field orientation="horizontal">
        <Controller
          control={form.control}
          name="fee.installmentsEnabled"
          render={({ field }) => (
            <Checkbox
              id="fee-installments"
              className="size-5"
              checked={field.value}
              onCheckedChange={(checked) => field.onChange(checked === true)}
            />
          )}
        />
        <FieldLabel htmlFor="fee-installments">
          Students can also pay in installments
        </FieldLabel>
      </Field>

      {on && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              id="fee-installment-total"
              label="Installment total (LKR)"
              description="Leave blank to use the full price."
              inputMode="decimal"
              placeholder={values.fee?.fullAmount || undefined}
              error={errors.fee?.installmentTotal}
              {...form.register('fee.installmentTotal')}
            />
            <TextField
              id="fee-down"
              label="Down payment (LKR, optional)"
              description="Paid first, e.g. a registration fee."
              inputMode="decimal"
              error={errors.fee?.downPayment}
              {...form.register('fee.downPayment')}
            />
            <Field>
              <FieldLabel htmlFor="fee-frequency">How often</FieldLabel>
              <Controller
                control={form.control}
                name="fee.frequency"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(v) => field.onChange(v as Frequency)}
                  >
                    <SelectTrigger id="fee-frequency" className="h-11 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(frequencyLabels).map(([value, label]) => (
                        <SelectItem
                          key={value}
                          value={value}
                          className="min-h-11"
                        >
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </Field>
            <TextField
              id="fee-count"
              label="Number of installments"
              description="Not counting the down payment."
              inputMode="numeric"
              error={errors.fee?.installmentCount}
              {...form.register('fee.installmentCount')}
            />
          </div>
          <TextField
            id="fee-first-due"
            type="date"
            label="First payment due (optional)"
            description="Leave blank to use the start date."
            error={errors.fee?.firstDueDate}
            {...form.register('fee.firstDueDate')}
          />
          {preview && (
            <div
              className="rounded-lg bg-muted px-4 py-3"
              data-testid="fee-schedule-preview"
            >
              <p className="mb-1 text-sm font-medium">
                Installment plan ·{' '}
                {formatLKR(preview.reduce((s, i) => s + i.amount, 0))}
              </p>
              <SchedulePreview items={preview} />
            </div>
          )}
        </>
      )}

      {enrolled > 0 && feeChanged && (
        <Field>
          <FieldLabel>Apply the new fee to</FieldLabel>
          <Controller
            control={form.control}
            name="applyTo"
            render={({ field }) => (
              <div role="radiogroup" className="flex flex-col gap-2">
                {(
                  [
                    ['new', 'New enrolments only'],
                    [
                      'all',
                      `New enrolments and the ${enrolled} enrolled student${enrolled === 1 ? '' : 's'}`,
                    ],
                  ] as const
                ).map(([value, label]) => (
                  <label
                    key={value}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 has-checked:border-primary has-checked:bg-primary/5"
                  >
                    <input
                      type="radio"
                      name="applyTo"
                      value={value}
                      checked={field.value === value}
                      onChange={() => field.onChange(value)}
                      className="size-4 accent-primary"
                    />
                    <span className="text-sm">{label}</span>
                  </label>
                ))}
              </div>
            )}
          />
          <FieldDescription>
            Enrolled students keep their discounts and recorded payments.
          </FieldDescription>
        </Field>
      )}
    </FieldSet>
  );
}
