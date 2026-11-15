/** Course fees and payments for the dev seed and `db:sample`, priced like the app does. */
import {
  buildSchedule,
  fromCents,
  toCents,
  type Frequency,
} from '../src/fees/fee-schedule.js';
import type { PrismaClient } from '../src/generated/prisma/client.js';

export interface IntakeFee {
  fullAmount: number;
  installmentsEnabled: boolean;
  installmentTotal?: number;
  downPayment?: number;
  frequency?: Frequency;
  installmentCount?: number;
}

/** Puts an enrollment on a plan, copied from its intake's fee, with its schedule. */
export async function addEnrollmentFee(
  prisma: PrismaClient,
  enrollment: { id: string; batch: { startDate: Date } },
  fee: IntakeFee,
  plan: 'FULL' | 'INSTALLMENTS',
) {
  const terms =
    plan === 'FULL'
      ? {
          totalAmount: fee.fullAmount,
          downPayment: null,
          frequency: null,
          installmentCount: null,
        }
      : {
          totalAmount: fee.installmentTotal ?? fee.fullAmount,
          downPayment: fee.downPayment ?? null,
          frequency: fee.frequency!,
          installmentCount: fee.installmentCount!,
        };
  const firstDueDate = enrollment.batch.startDate;
  const schedule = buildSchedule({
    plan,
    total: toCents(terms.totalAmount),
    downPayment: terms.downPayment && toCents(terms.downPayment),
    frequency: terms.frequency,
    installmentCount: terms.installmentCount,
    firstDueDate: firstDueDate.toISOString().slice(0, 10),
  });
  await prisma.enrollmentFee.create({
    data: {
      enrollmentId: enrollment.id,
      plan,
      ...terms,
      firstDueDate,
      installments: {
        create: schedule.map((i) => ({
          seq: i.seq,
          dueDate: new Date(i.dueDate),
          amount: fromCents(i.amount),
        })),
      },
    },
  });
  return schedule.map((i) => ({
    dueDate: i.dueDate,
    amount: fromCents(i.amount),
  }));
}

/** Records a payment with the next receipt number of `year`, as the app does. */
export async function addPayment(
  prisma: PrismaClient,
  data: {
    enrollmentId: string;
    amount: number;
    paidOn: string;
    recordedById: string;
    method?: 'CASH' | 'BANK_TRANSFER';
  },
) {
  const year = Number(data.paidOn.slice(0, 4));
  const { lastSeq } = await prisma.receiptCounter.upsert({
    where: { year },
    create: { year, lastSeq: 1 },
    update: { lastSeq: { increment: 1 } },
  });
  await prisma.payment.create({
    data: {
      ...data,
      method: data.method ?? 'CASH',
      paidOn: new Date(data.paidOn),
      receiptNo: `RCPT-${year}-${String(lastSeq).padStart(6, '0')}`,
    },
  });
}
