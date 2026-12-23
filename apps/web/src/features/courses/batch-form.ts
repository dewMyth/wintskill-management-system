import { z } from 'zod';
import type { BatchFee } from '@/features/fees/types';

const AMOUNT = /^\d+(\.\d{1,2})?$/;
/** "60,000" -> 60000; blank -> null; not a valid amount -> NaN. */
export const parseAmount = (value: string) => {
  const v = value.replace(/[,\s]/g, '');
  if (!v) return null;
  return AMOUNT.test(v) ? Number(v) : NaN;
};

export const feeSchema = z.object({
  fullAmount: z.string(),
  installmentsEnabled: z.boolean(),
  installmentTotal: z.string(),
  downPayment: z.string(),
  frequency: z.enum(['WEEKLY', 'MONTHLY', 'QUARTERLY']),
  installmentCount: z.string(),
  firstDueDate: z.string(),
});
export type FeeFormValues = z.infer<typeof feeSchema>;

export const batchSchema = z
  .object({
    name: z.string().trim().max(120),
    startDate: z.string().min(1, 'Choose the start date'),
    endDate: z.string(),
    status: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED']),
    /** False only when editing an older intake that has no fee yet. */
    feeRequired: z.boolean(),
    fee: feeSchema,
    applyTo: z.enum(['new', 'all']),
  })
  .refine((v) => !v.endDate || v.endDate >= v.startDate, {
    path: ['endDate'],
    message: 'Must be on or after the start date',
  })
  .superRefine((v, ctx) => {
    const issue = (field: keyof FeeFormValues, message: string) =>
      ctx.addIssue({ code: 'custom', path: ['fee', field], message });
    const full = parseAmount(v.fee.fullAmount);
    if (full === null) {
      if (v.feeRequired) issue('fullAmount', 'Enter the course fee');
      return;
    }
    if (Number.isNaN(full))
      return issue('fullAmount', 'Enter an amount in rupees, e.g. 60000');
    if (!v.fee.installmentsEnabled) return;
    const total = parseAmount(v.fee.installmentTotal);
    if (Number.isNaN(total))
      issue('installmentTotal', 'Enter an amount in rupees');
    const down = parseAmount(v.fee.downPayment);
    if (Number.isNaN(down)) issue('downPayment', 'Enter an amount in rupees');
    else if (down !== null && down >= (total ?? full))
      issue('downPayment', 'Must be less than the installment total');
    const count = Number(v.fee.installmentCount);
    if (!Number.isInteger(count) || count < 1 || count > 104)
      issue('installmentCount', 'Enter a number from 1 to 104');
  });
export type BatchFormValues = z.infer<typeof batchSchema>;

export const feeFormDefaults = (fee: BatchFee | null): FeeFormValues => ({
  fullAmount: fee ? String(fee.fullAmount) : '',
  installmentsEnabled: fee?.installmentsEnabled ?? false,
  installmentTotal:
    fee?.installmentTotal != null ? String(fee.installmentTotal) : '',
  downPayment: fee?.downPayment != null ? String(fee.downPayment) : '',
  frequency: fee?.frequency ?? 'MONTHLY',
  installmentCount:
    fee?.installmentCount != null ? String(fee.installmentCount) : '',
  firstDueDate: fee?.firstDueDate ?? '',
});

/** The API body for a valid form; null when no fee was entered. */
export function feePayload(v: FeeFormValues): BatchFee | null {
  const fullAmount = parseAmount(v.fullAmount);
  if (fullAmount === null) return null;
  const on = v.installmentsEnabled;
  return {
    fullAmount,
    installmentsEnabled: on,
    installmentTotal: on ? parseAmount(v.installmentTotal) : null,
    downPayment: on ? parseAmount(v.downPayment) || null : null,
    frequency: on ? v.frequency : null,
    installmentCount: on ? Number(v.installmentCount) : null,
    firstDueDate: v.firstDueDate || null,
  };
}

/** Whether the form changes what the intake charges. */
export const feeChanged = (before: BatchFee | null, after: BatchFee | null) => {
  if (!after) return false;
  if (!before) return true;
  const keys = Object.keys(after) as (keyof BatchFee)[];
  return keys.some((k) => (before[k] ?? null) !== (after[k] ?? null));
};
