import { FieldDescription, FieldLegend, FieldSet } from '@/components/ui/field';
import { useGetBatchesQuery } from '@/features/courses/courses-api';
import { formatLKR } from '@/lib/format';
import { previewSchedule } from './fee-schedule';
import { SchedulePreview } from './SchedulePreview';
import { installmentsPhrase, type PaymentPlan } from './types';

interface Props {
  batchId: string;
  value: PaymentPlan;
  onChange: (plan: PaymentPlan) => void;
}

/** Pay in full or installments, with what each costs, for the chosen intake. */
export function PlanPicker({ batchId, value, onChange }: Props) {
  const { data: batches } = useGetBatchesQuery();
  const batch = batches?.find((b) => b.id === batchId);
  if (!batch) return null;
  const fee = batch.fee;
  if (!fee)
    return (
      <p className="rounded-lg bg-muted px-4 py-3 text-sm" role="note">
        This intake has no course fee yet. Choose the payment plan later on the
        student's Payments tab.
      </p>
    );

  const options: { plan: PaymentPlan; title: string; detail: string }[] = [
    { plan: 'FULL', title: 'Pay in full', detail: formatLKR(fee.fullAmount) },
  ];
  if (fee.installmentsEnabled && fee.frequency && fee.installmentCount)
    options.push({
      plan: 'INSTALLMENTS',
      title: 'Installments',
      detail: `${formatLKR(fee.installmentTotal ?? fee.fullAmount)} · ${fee.downPayment ? `${formatLKR(fee.downPayment)} down, then ` : ''}${installmentsPhrase(fee.installmentCount, fee.frequency)}`,
    });
  const chosen = options.some((o) => o.plan === value) ? value : 'FULL';

  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label" className="mb-0">
        Payment plan
      </FieldLegend>
      <div role="radiogroup" className="flex flex-col gap-2">
        {options.map((o) => (
          <label
            key={o.plan}
            className="flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border p-3 has-checked:border-primary has-checked:bg-primary/5"
          >
            <input
              type="radio"
              name={`plan-${batchId}`}
              value={o.plan}
              checked={chosen === o.plan}
              onChange={() => onChange(o.plan)}
              className="mt-1 size-4 accent-primary"
            />
            <span className="flex flex-col">
              <span className="font-medium">{o.title}</span>
              <span className="text-sm text-muted-foreground">{o.detail}</span>
            </span>
          </label>
        ))}
      </div>
      {chosen === 'INSTALLMENTS' && (
        <div className="rounded-lg bg-muted px-4 py-2">
          <SchedulePreview
            items={previewSchedule(fee, 'INSTALLMENTS', batch.startDate)}
          />
        </div>
      )}
      {options.length === 1 && (
        <FieldDescription>This intake is paid in full.</FieldDescription>
      )}
    </FieldSet>
  );
}
