import {
  addPeriods,
  allocate,
  buildSchedule,
  toCents,
} from './fee-schedule.js';

const rs = (rupees: number) => rupees * 100;

describe('addPeriods', () => {
  it('adds weeks across a month end', () => {
    expect(addPeriods('2026-01-29', 'WEEKLY', 1)).toBe('2026-02-05');
  });

  it('keeps the day of the month, or the last day where it does not exist', () => {
    expect(addPeriods('2026-01-31', 'MONTHLY', 1)).toBe('2026-02-28');
    expect(addPeriods('2026-01-31', 'MONTHLY', 2)).toBe('2026-03-31');
    expect(addPeriods('2028-01-31', 'MONTHLY', 1)).toBe('2028-02-29');
  });

  it('adds quarters across a year end', () => {
    expect(addPeriods('2026-11-30', 'QUARTERLY', 1)).toBe('2027-02-28');
    expect(addPeriods('2026-11-30', 'QUARTERLY', 2)).toBe('2027-05-30');
  });
});

describe('buildSchedule', () => {
  it('pay in full is one payment on the first due date', () => {
    expect(
      buildSchedule({
        plan: 'FULL',
        total: rs(150000),
        firstDueDate: '2026-02-01',
      }),
    ).toEqual([{ seq: 0, dueDate: '2026-02-01', amount: rs(150000) }]);
  });

  it('down payment first, then equal monthly parts with the rounding on the last', () => {
    const items = buildSchedule({
      plan: 'INSTALLMENTS',
      total: rs(100000),
      downPayment: rs(10000),
      frequency: 'MONTHLY',
      installmentCount: 7,
      firstDueDate: '2026-01-31',
    });
    expect(items.map((i) => [i.seq, i.dueDate, i.amount / 100])).toEqual([
      [0, '2026-01-31', 10000],
      [1, '2026-02-28', 12857],
      [2, '2026-03-31', 12857],
      [3, '2026-04-30', 12857],
      [4, '2026-05-31', 12857],
      [5, '2026-06-30', 12857],
      [6, '2026-07-31', 12857],
      [7, '2026-08-31', 12858],
    ]);
    expect(items.reduce((s, i) => s + i.amount, 0)).toBe(rs(100000));
  });

  it('without a down payment the first installment is due on the first due date', () => {
    const items = buildSchedule({
      plan: 'INSTALLMENTS',
      total: rs(30000),
      frequency: 'WEEKLY',
      installmentCount: 3,
      firstDueDate: '2026-03-02',
    });
    expect(items).toEqual([
      { seq: 1, dueDate: '2026-03-02', amount: rs(10000) },
      { seq: 2, dueDate: '2026-03-09', amount: rs(10000) },
      { seq: 3, dueDate: '2026-03-16', amount: rs(10000) },
    ]);
  });

  it('keeps cents on the last installment', () => {
    const items = buildSchedule({
      plan: 'INSTALLMENTS',
      total: toCents('1000.50'),
      frequency: 'QUARTERLY',
      installmentCount: 3,
      firstDueDate: '2026-01-15',
    });
    expect(items.map((i) => i.amount)).toEqual([33300, 33300, 33450]);
  });

  it('a down payment larger than the total (after a discount) covers it all', () => {
    expect(
      buildSchedule({
        plan: 'INSTALLMENTS',
        total: rs(5000),
        downPayment: rs(10000),
        frequency: 'MONTHLY',
        installmentCount: 3,
        firstDueDate: '2026-01-01',
      }),
    ).toEqual([{ seq: 0, dueDate: '2026-01-01', amount: rs(5000) }]);
  });

  it('a fully discounted fee leaves one zero payment', () => {
    expect(
      buildSchedule({ plan: 'FULL', total: -100, firstDueDate: '2026-01-01' }),
    ).toEqual([{ seq: 0, dueDate: '2026-01-01', amount: 0 }]);
  });
});

describe('allocate', () => {
  const schedule = [
    { seq: 0, dueDate: '2026-01-01', amount: rs(10000) },
    { seq: 1, dueDate: '2026-02-01', amount: rs(20000) },
    { seq: 2, dueDate: '2026-03-01', amount: rs(20000) },
  ];

  it('covers the oldest installment first', () => {
    const a = allocate(schedule, rs(15000), '2026-01-20');
    expect(a.items.map((i) => [i.status, i.paid / 100])).toEqual([
      ['PAID', 10000],
      ['PARTLY_PAID', 5000],
      ['DUE', 0],
    ]);
    expect(a.remaining).toBe(rs(35000));
    expect(a.nextDue).toEqual({ dueDate: '2026-02-01', amount: rs(15000) });
    expect(a.status).toBe('ON_TRACK');
  });

  it('marks unpaid past installments overdue, but not ones due today', () => {
    const a = allocate(schedule, rs(15000), '2026-02-02');
    expect(a.items.map((i) => i.status)).toEqual(['PAID', 'OVERDUE', 'DUE']);
    expect(a.overdue).toBe(rs(15000));
    expect(a.status).toBe('OVERDUE');
    expect(allocate(schedule, rs(10000), '2026-02-01').status).toBe('DUE_SOON');
  });

  it('is due soon within 7 days of the next due date', () => {
    expect(allocate(schedule, rs(10000), '2026-01-25').status).toBe('DUE_SOON');
    expect(allocate(schedule, rs(10000), '2026-01-24').status).toBe('ON_TRACK');
  });

  it('shows overpayment as a credit', () => {
    const a = allocate(schedule, rs(52000), '2026-05-01');
    expect(a.status).toBe('PAID');
    expect(a.remaining).toBe(0);
    expect(a.credit).toBe(rs(2000));
    expect(a.nextDue).toBeNull();
  });

  it('a zero fee is paid', () => {
    expect(
      allocate([{ seq: 0, dueDate: '2026-01-01', amount: 0 }], 0, '2026-05-01')
        .status,
    ).toBe('PAID');
  });
});
