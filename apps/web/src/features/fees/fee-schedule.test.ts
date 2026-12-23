import { describe, expect, it } from 'vitest';
import { formatLKR } from '@/lib/format';
import { previewSchedule } from './fee-schedule';

describe('previewSchedule', () => {
  const fee = {
    fullAmount: 60000,
    installmentTotal: 70000,
    downPayment: 10000,
    frequency: 'MONTHLY' as const,
    installmentCount: 3,
    firstDueDate: null,
  };

  it('matches the API rules: down payment, then equal monthly parts from the start date', () => {
    expect(
      previewSchedule(fee, 'INSTALLMENTS', '2026-01-31T00:00:00.000Z'),
    ).toEqual([
      { seq: 0, dueDate: '2026-01-31', amount: 10000 },
      { seq: 1, dueDate: '2026-02-28', amount: 20000 },
      { seq: 2, dueDate: '2026-03-31', amount: 20000 },
      { seq: 3, dueDate: '2026-04-30', amount: 20000 },
    ]);
  });

  it('pay in full uses the full price', () => {
    expect(previewSchedule(fee, 'FULL', '2026-01-31')).toEqual([
      { seq: 0, dueDate: '2026-01-31', amount: 60000 },
    ]);
  });
});

describe('formatLKR', () => {
  it('shows cents only when there are some', () => {
    expect(formatLKR(60000)).toBe('LKR 60,000');
    expect(formatLKR(1250.5)).toBe('LKR 1,250.50');
  });
});
