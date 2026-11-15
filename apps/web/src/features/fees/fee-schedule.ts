/**
 * Schedule preview for the intake form and plan picker. Same rules as the API's
 * apps/api/src/fees/fee-schedule.ts, which is what is actually saved.
 * Money is handled in cents (integers) and dates as "YYYY-MM-DD" strings, so neither
 * floating point nor time zones can shift a value.
 */

export type Plan = 'FULL' | 'INSTALLMENTS';
export type Frequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';

export interface ScheduleInput {
  plan: Plan;
  /** Amount the student must pay, after any discount, in cents. */
  total: number;
  /** Paid first, on `firstDueDate`. Installments only. */
  downPayment?: number | null;
  frequency?: Frequency | null;
  installmentCount?: number | null;
  firstDueDate: string;
}

export interface ScheduleItem {
  seq: number;
  dueDate: string;
  amount: number;
}

export const toCents = (value: number | string | { toString(): string }) =>
  Math.round(Number(value.toString()) * 100);
export const fromCents = (cents: number) => cents / 100;

const pad = (n: number) => String(n).padStart(2, '0');
const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** Adds `n` periods to a date. Months keep the original day where it exists: Jan 31 → Feb 28 → Mar 31. */
export function addPeriods(date: string, frequency: Frequency, n: number) {
  const [y, m, d] = date.split('-').map(Number);
  if (frequency === 'WEEKLY') {
    const next = new Date(Date.UTC(y, m - 1, d + 7 * n));
    return next.toISOString().slice(0, 10);
  }
  const months = m - 1 + n * (frequency === 'MONTHLY' ? 1 : 3);
  const year = y + Math.floor(months / 12);
  const month = ((months % 12) + 12) % 12;
  return `${year}-${pad(month + 1)}-${pad(Math.min(d, daysInMonth(year, month)))}`;
}

/**
 * Due dates and amounts. Pay in full: one payment on the first due date. Installments: the
 * down payment on the first due date, then the rest split equally in whole rupees (the last
 * one takes the rounding), one period apart.
 */
export function buildSchedule(input: ScheduleInput): ScheduleItem[] {
  const total = Math.max(0, input.total);
  const { frequency, installmentCount: count, firstDueDate } = input;
  if (input.plan === 'FULL' || !frequency || !count) {
    return [{ seq: 0, dueDate: firstDueDate, amount: total }];
  }
  const down = Math.min(Math.max(0, input.downPayment ?? 0), total);
  const rest = total - down;
  const items: ScheduleItem[] = [];
  if (down > 0) items.push({ seq: 0, dueDate: firstDueDate, amount: down });
  const each = Math.floor(rest / count / 100) * 100;
  for (let i = 1; i <= count; i++) {
    const amount = i === count ? rest - each * (count - 1) : each;
    if (amount <= 0) continue;
    items.push({
      seq: i,
      dueDate: addPeriods(firstDueDate, frequency, down > 0 ? i : i - 1),
      amount,
    });
  }
  return items.length ? items : [{ seq: 0, dueDate: firstDueDate, amount: 0 }];
}

/** What a student on `plan` would pay, in rupees, for an intake's fee. */
export function previewSchedule(
  fee: {
    fullAmount: number;
    installmentTotal: number | null;
    downPayment: number | null;
    frequency: Frequency | null;
    installmentCount: number | null;
    firstDueDate: string | null;
  },
  plan: Plan,
  startDate: string,
  discount = 0,
) {
  const total =
    plan === 'FULL' ? fee.fullAmount : (fee.installmentTotal ?? fee.fullAmount);
  return buildSchedule({
    plan,
    total: toCents(total) - toCents(discount),
    downPayment: fee.downPayment === null ? null : toCents(fee.downPayment),
    frequency: fee.frequency,
    installmentCount: fee.installmentCount,
    firstDueDate: fee.firstDueDate ?? startDate.slice(0, 10),
  }).map((i) => ({ ...i, amount: fromCents(i.amount) }));
}
