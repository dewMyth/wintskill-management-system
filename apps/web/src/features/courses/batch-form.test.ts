import { describe, expect, it } from 'vitest';
import {
  batchSchema,
  feeChanged,
  feeFormDefaults,
  feePayload,
  type BatchFormValues,
} from './batch-form';

const form = (fee: Partial<BatchFormValues['fee']>, feeRequired = true) => ({
  name: '',
  startDate: '2026-01-15',
  endDate: '',
  status: 'PLANNED' as const,
  feeRequired,
  applyTo: 'new' as const,
  fee: { ...feeFormDefaults(null), ...fee },
});

const errors = (values: ReturnType<typeof form>) =>
  batchSchema
    .safeParse(values)
    .error?.issues.map((i) => `${i.path.join('.')}: ${i.message}`) ?? [];

describe('intake fee form', () => {
  it('requires the fee for a new intake, but not for an older one being edited', () => {
    expect(errors(form({}))).toEqual(['fee.fullAmount: Enter the course fee']);
    expect(errors(form({}, false))).toEqual([]);
  });

  it('accepts amounts typed with commas and builds the API body', () => {
    const values = form({
      fullAmount: '60,000',
      installmentsEnabled: true,
      installmentTotal: '70000',
      downPayment: '10000',
      frequency: 'QUARTERLY',
      installmentCount: '2',
    });
    expect(errors(values)).toEqual([]);
    expect(feePayload(values.fee)).toEqual({
      fullAmount: 60000,
      installmentsEnabled: true,
      installmentTotal: 70000,
      downPayment: 10000,
      frequency: 'QUARTERLY',
      installmentCount: 2,
      firstDueDate: null,
    });
  });

  it('checks installment settings only when installments are on', () => {
    expect(
      errors(
        form({
          fullAmount: '60000',
          installmentsEnabled: true,
          downPayment: '60000',
          installmentCount: '0',
        }),
      ),
    ).toEqual([
      'fee.downPayment: Must be less than the installment total',
      'fee.installmentCount: Enter a number from 1 to 104',
    ]);
    const off = form({ fullAmount: '60000', installmentCount: 'abc' });
    expect(errors(off)).toEqual([]);
    expect(feePayload(off.fee)).toMatchObject({
      installmentsEnabled: false,
      frequency: null,
      installmentCount: null,
    });
  });

  it('rejects amounts that are not rupees', () => {
    expect(errors(form({ fullAmount: '12.345' }))).toEqual([
      'fee.fullAmount: Enter an amount in rupees, e.g. 60000',
    ]);
  });

  it('notices when the fee changes', () => {
    const fee = feePayload(form({ fullAmount: '60000' }).fee)!;
    expect(feeChanged(fee, { ...fee })).toBe(false);
    expect(feeChanged(fee, { ...fee, fullAmount: 65000 })).toBe(true);
    expect(feeChanged(null, fee)).toBe(true);
  });
});
