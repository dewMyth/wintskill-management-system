import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { toast } from 'sonner';
import { FormDialog } from '@/components/FormDialog';
import { TextField } from '@/components/TextField';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { FeeFields } from '@/features/fees/FeeFields';
import { useSetBatchFeeMutation } from '@/features/fees/fees-api';
import { todayInput, toDateInput } from '@/lib/format';
import { errorMessage } from '@/services/api';
import { nextBatchCode } from './batch-code';
import {
  batchSchema,
  feeChanged,
  feeFormDefaults,
  feePayload,
  type BatchFormValues,
} from './batch-form';
import { useCreateBatchMutation, useUpdateBatchMutation } from './courses-api';
import {
  batchStatusLabels,
  type Batch,
  type BatchStatus,
  type CourseDetail,
} from './types';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: CourseDetail;
  /** Edit this intake; leave out to start a new one. */
  batch?: Batch;
}

export function BatchFormDialog({ open, onOpenChange, course, batch }: Props) {
  const [createBatch] = useCreateBatchMutation();
  const [updateBatch] = useUpdateBatchMutation();
  const [setBatchFee] = useSetBatchFeeMutation();
  const form = useForm<BatchFormValues>({ resolver: zodResolver(batchSchema) });
  const { errors, isSubmitting } = form.formState;
  const startDate = useWatch({ control: form.control, name: 'startDate' });
  const feeValues = useWatch({ control: form.control, name: 'fee' });
  const changed =
    !!batch && !!feeValues && feeChanged(batch.fee, safeFee(feeValues));
  // A new intake's code comes from its start year; the API assigns the same one.
  const code =
    batch?.code ??
    (startDate
      ? nextBatchCode(
          Number(startDate.slice(0, 4)),
          course.batches.map((b) => b.code),
        )
      : null);

  useEffect(() => {
    if (!open) return;
    form.reset({
      name: batch?.name ?? '',
      startDate: batch ? toDateInput(batch.startDate) : todayInput(),
      endDate: toDateInput(batch?.endDate ?? null),
      status: batch?.status ?? 'PLANNED',
      feeRequired: !batch || !!batch.fee,
      fee: feeFormDefaults(batch?.fee ?? null),
      applyTo: 'new',
    });
  }, [open, batch, form]);

  const onSubmit = async (values: BatchFormValues) => {
    const { name, startDate, endDate, status, applyTo } = values;
    const fee = feePayload(values.fee);
    if (!batch) {
      const result = await createBatch({
        courseId: course.id,
        name: name || undefined,
        startDate,
        endDate: endDate || null,
        fee: fee!,
      });
      if (result.error) {
        form.setError('root', { message: errorMessage(result.error) });
        return;
      }
      toast.success(`Intake ${result.data.code} started`);
      onOpenChange(false);
      return;
    }
    const result = await updateBatch({
      courseId: course.id,
      id: batch.id,
      name: name || undefined,
      startDate,
      endDate: endDate || null,
      status,
    });
    if (result.error) {
      form.setError('root', { message: errorMessage(result.error) });
      return;
    }
    if (fee && feeChanged(batch.fee, fee)) {
      const applyToEnrolled = applyTo === 'all' && batch.enrollmentCount > 0;
      const saved = await setBatchFee({
        batchId: batch.id,
        courseId: course.id,
        applyToEnrolled,
        ...fee,
      });
      if (saved.error) {
        form.setError('root', {
          message: `Intake saved, but not the fee: ${errorMessage(saved.error)}`,
        });
        return;
      }
      const { updated, skipped } = saved.data;
      toast.success(
        applyToEnrolled
          ? `Intake updated. New fee applied to ${updated} student${updated === 1 ? '' : 's'}` +
              (skipped
                ? `; ${skipped} on installments kept their plan (choose a new one on their Payments tab)`
                : '')
          : 'Intake updated',
      );
    } else {
      toast.success('Intake updated');
    }
    onOpenChange(false);
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={batch ? `Edit intake ${batch.code}` : 'Start new intake'}
      description={
        batch
          ? undefined
          : 'The intake code is the start year and the next intake number for that year.'
      }
      submitLabel={batch ? 'Save' : 'Start intake'}
      onSubmit={form.handleSubmit(onSubmit)}
      submitting={isSubmitting}
      error={errors.root?.message}
    >
      {!batch && (
        <div
          className="rounded-lg bg-muted px-4 py-3 text-sm"
          data-testid="batch-code-preview"
        >
          {code ? (
            <>
              Intake code{' '}
              <span className="font-mono font-semibold">{code}</span>. Students
              get numbers like{' '}
              <span className="font-mono">
                WINT/{course.code}/{code}/001
              </span>
              .
            </>
          ) : startDate ? (
            `${course.code} already has 99 intakes starting in ${startDate.slice(0, 4)}.`
          ) : (
            'Choose the start date to see the intake code.'
          )}
        </div>
      )}
      <TextField
        id="batch-name"
        label="Name (optional)"
        placeholder={code ? `${course.code} ${code}` : undefined}
        error={errors.name}
        {...form.register('name')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="batch-start"
          type="date"
          label="Start date"
          error={errors.startDate}
          {...form.register('startDate')}
        />
        <TextField
          id="batch-end"
          type="date"
          label="End date (optional)"
          error={errors.endDate}
          {...form.register('endDate')}
        />
      </div>
      <FeeFields
        form={form}
        enrolled={batch?.enrollmentCount ?? 0}
        feeChanged={changed}
      />
      {batch && (
        <Field>
          <FieldLabel htmlFor="batch-status">Status</FieldLabel>
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <Select
                value={field.value}
                onValueChange={(v) => field.onChange(v as BatchStatus)}
              >
                <SelectTrigger id="batch-status" className="h-11 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(batchStatusLabels).map(([value, label]) => (
                    <SelectItem key={value} value={value} className="min-h-11">
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </Field>
      )}
    </FormDialog>
  );
}

/** The fee typed so far, or null while the price is blank or not a number. */
function safeFee(fee: BatchFormValues['fee']) {
  const parsed = feePayload(fee);
  return parsed && !Number.isNaN(parsed.fullAmount) ? parsed : null;
}
