/**
 * Fee arithmetic, kept free of the database so it can be unit tested.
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

export type InstallmentStatus = 'PAID' | 'PARTLY_PAID' | 'DUE' | 'OVERDUE';
export type AccountStatus = 'PAID' | 'OVERDUE' | 'DUE_SOON' | 'ON_TRACK';

/**
 * Applies the money paid to the installments, oldest first, and sums up the account.
 * `today` is the academy's local date; "due soon" means within the next 7 days.
 */
export function allocate(
  schedule: ScheduleItem[],
  paid: number,
  today: string,
) {
  let left = paid;
  const items = [...schedule]
    .sort((a, b) => a.seq - b.seq)
    .map((item) => {
      const covered = Math.min(item.amount, Math.max(0, left));
      left -= covered;
      const status: InstallmentStatus =
        covered >= item.amount
          ? 'PAID'
          : item.dueDate < today
            ? 'OVERDUE'
            : covered > 0
              ? 'PARTLY_PAID'
              : 'DUE';
      return { ...item, paid: covered, status };
    });

  const due = schedule.reduce((sum, i) => sum + i.amount, 0);
  const overdue = items
    .filter((i) => i.status === 'OVERDUE')
    .reduce((sum, i) => sum + i.amount - i.paid, 0);
  const next = items.find((i) => i.paid < i.amount);
  const soon = addPeriods(today, 'WEEKLY', 1);
  const status: AccountStatus =
    paid >= due
      ? 'PAID'
      : overdue > 0
        ? 'OVERDUE'
        : next && next.dueDate <= soon
          ? 'DUE_SOON'
          : 'ON_TRACK';

  return {
    items,
    due,
    paid,
    remaining: Math.max(0, due - paid),
    credit: Math.max(0, paid - due),
    overdue,
    nextDue: next
      ? { dueDate: next.dueDate, amount: next.amount - next.paid }
      : null,
    status,
  };
}
