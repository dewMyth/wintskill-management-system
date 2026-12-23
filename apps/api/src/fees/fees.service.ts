import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { academyDate } from '../common/academy-day.js';
import type {
  Batch,
  BatchFee,
  InstallmentFrequency,
  PaymentPlan,
  Prisma,
  Profile,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  allocate,
  buildSchedule,
  fromCents,
  toCents,
  type AccountStatus,
} from './fee-schedule.js';
import type {
  BatchFeeDto,
  PaymentsOverviewQuery,
  RecordPaymentDto,
  SetBatchFeeDto,
  SetEnrollmentFeeDto,
} from './fees.dto.js';

type Db = Prisma.TransactionClient;
type Money = Prisma.Decimal | number | string;

/** A student's agreed fee, as stored on EnrollmentFee. */
interface FeeTerms {
  plan: PaymentPlan;
  totalAmount: Money;
  discount: Money;
  discountReason: string | null;
  downPayment: Money | null;
  frequency: InstallmentFrequency | null;
  installmentCount: number | null;
  firstDueDate: Date;
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const num = (d: Money | null) => (d === null ? null : Number(d.toString()));

/** Fee columns from the form: installment fields are cleared when installments are off. */
export function batchFeeData(dto: BatchFeeDto) {
  const on = dto.installmentsEnabled;
  if (on && dto.downPayment != null) {
    const total = dto.installmentTotal ?? dto.fullAmount;
    if (dto.downPayment >= total)
      throw new BadRequestException(
        'The down payment must be less than the installment total',
      );
  }
  return {
    fullAmount: dto.fullAmount,
    installmentsEnabled: on,
    installmentTotal: on ? (dto.installmentTotal ?? null) : null,
    downPayment: on && dto.downPayment ? dto.downPayment : null,
    frequency: on ? dto.frequency! : null,
    installmentCount: on ? dto.installmentCount! : null,
    firstDueDate: dto.firstDueDate ? new Date(dto.firstDueDate) : null,
  };
}

/** What a student on `plan` agrees to, copied from the intake's fee. */
function termsFor(
  fee: BatchFee,
  batch: Pick<Batch, 'startDate'>,
  plan: PaymentPlan,
) {
  const firstDueDate = fee.firstDueDate ?? batch.startDate;
  if (plan === 'FULL')
    return {
      plan,
      totalAmount: fee.fullAmount,
      downPayment: null,
      frequency: null,
      installmentCount: null,
      firstDueDate,
    };
  if (!fee.installmentsEnabled)
    throw new BadRequestException('This intake does not offer installments');
  return {
    plan,
    totalAmount: fee.installmentTotal ?? fee.fullAmount,
    downPayment: fee.downPayment,
    frequency: fee.frequency,
    installmentCount: fee.installmentCount,
    firstDueDate,
  };
}

function scheduleFor(fee: FeeTerms) {
  return buildSchedule({
    plan: fee.plan,
    total: toCents(fee.totalAmount) - toCents(fee.discount),
    downPayment: fee.downPayment === null ? null : toCents(fee.downPayment),
    frequency: fee.frequency,
    installmentCount: fee.installmentCount,
    firstDueDate: day(fee.firstDueDate),
  });
}

const accountInclude = {
  student: { select: { id: true, profile: { select: { fullName: true } } } },
  batch: {
    include: {
      course: { select: { id: true, code: true, name: true } },
      fee: true,
    },
  },
  fee: { include: { installments: { orderBy: { seq: 'asc' } } } },
  payments: {
    orderBy: [{ paidOn: 'desc' }, { createdAt: 'desc' }],
    include: {
      recordedBy: { select: { fullName: true } },
      voidedBy: { select: { fullName: true } },
    },
  },
} satisfies Prisma.EnrollmentInclude;

type AccountRow = Prisma.EnrollmentGetPayload<{
  include: typeof accountInclude;
}>;

export const publicBatchFee = (fee: BatchFee | null) =>
  fee && {
    fullAmount: num(fee.fullAmount)!,
    installmentsEnabled: fee.installmentsEnabled,
    installmentTotal: num(fee.installmentTotal),
    downPayment: num(fee.downPayment),
    frequency: fee.frequency,
    installmentCount: fee.installmentCount,
    firstDueDate: fee.firstDueDate && day(fee.firstDueDate),
    updatedAt: fee.updatedAt,
  };

/** Account summary in rupees, from the schedule and the money paid. */
function summarise(
  installments: { seq: number; dueDate: Date; amount: Money }[],
  paidCents: number,
  today: string,
) {
  const a = allocate(
    installments.map((i) => ({
      seq: i.seq,
      dueDate: day(i.dueDate),
      amount: toCents(i.amount),
    })),
    paidCents,
    today,
  );
  return {
    summary: {
      due: fromCents(a.due),
      paid: fromCents(a.paid),
      remaining: fromCents(a.remaining),
      credit: fromCents(a.credit),
      overdue: fromCents(a.overdue),
      nextDue: a.nextDue && {
        dueDate: a.nextDue.dueDate,
        amount: fromCents(a.nextDue.amount),
      },
      status: a.status,
    },
    installments: a.items.map((i) => ({
      seq: i.seq,
      dueDate: i.dueDate,
      amount: fromCents(i.amount),
      paid: fromCents(i.paid),
      status: i.status,
    })),
  };
}

@Injectable()
export class FeesService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Sets an intake's fee. With `applyToEnrolled`, students already enrolled are repriced
   * on their current plan; their discounts and payments are kept. Students on installments
   * stay as they are if the intake no longer offers installments.
   */
  async setBatchFee(batchId: string, dto: SetBatchFeeDto, user: Profile) {
    const data = batchFeeData(dto);
    return this.prisma.$transaction(async (tx) => {
      const batch = await tx.batch.findUniqueOrThrow({
        where: { id: batchId },
      });
      const fee = await tx.batchFee.upsert({
        where: { batchId },
        create: { ...data, batchId, updatedById: user.id },
        update: { ...data, updatedById: user.id },
      });
      let updated = 0;
      let skipped = 0;
      if (dto.applyToEnrolled) {
        const fees = await tx.enrollmentFee.findMany({
          where: { enrollment: { batchId } },
        });
        for (const current of fees) {
          if (current.plan === 'INSTALLMENTS' && !fee.installmentsEnabled) {
            skipped++;
            continue;
          }
          const terms = termsFor(fee, batch, current.plan);
          if (toCents(current.discount) > toCents(terms.totalAmount)) {
            skipped++;
            continue;
          }
          await this.writeFee(tx, current.enrollmentId, {
            ...terms,
            discount: current.discount,
            discountReason: current.discountReason,
          });
          updated++;
        }
      }
      return { fee: publicBatchFee(fee), updated, skipped };
    });
  }

  /**
   * Gives a new enrollment its fee, copied from the intake. No fee on the intake: nothing to
   * copy, the admin chooses the plan once a fee is set. Call inside the enrollment transaction.
   */
  async startEnrollmentFee(
    tx: Db,
    enrollmentId: string,
    plan: PaymentPlan | undefined,
  ) {
    const { batch } = await tx.enrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: { batch: { include: { fee: true } } },
    });
    if (!batch.fee) return;
    await this.writeFee(tx, enrollmentId, {
      ...termsFor(batch.fee, batch, plan ?? 'FULL'),
      discount: 0,
      discountReason: null,
    });
  }

  /**
   * Chooses or changes a student's plan and discount. A new plan is priced from the intake's
   * current fee; keeping the plan keeps the agreed amounts and only changes the discount.
   */
  async setEnrollmentFee(enrollmentId: string, dto: SetEnrollmentFeeDto) {
    await this.prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: enrollmentId },
        include: { fee: true, batch: { include: { fee: true } } },
      });
      const current = enrollment.fee;
      let terms;
      if (current && current.plan === dto.plan) {
        terms = current;
      } else {
        if (!enrollment.batch.fee)
          throw new BadRequestException(
            "Set the intake's course fee before choosing a plan",
          );
        terms = termsFor(enrollment.batch.fee, enrollment.batch, dto.plan);
      }
      const discount = dto.discount ?? num(current?.discount ?? 0)!;
      if (toCents(discount) > toCents(terms.totalAmount))
        throw new BadRequestException(
          'The discount cannot be more than the course fee',
        );
      await this.writeFee(tx, enrollmentId, {
        plan: terms.plan,
        totalAmount: terms.totalAmount,
        downPayment: terms.downPayment,
        frequency: terms.frequency,
        installmentCount: terms.installmentCount,
        firstDueDate: terms.firstDueDate,
        discount,
        discountReason:
          dto.discountReason !== undefined
            ? dto.discountReason || null
            : discount > 0
              ? (current?.discountReason ?? null)
              : null,
      });
    });
    return this.account(enrollmentId);
  }

  /** Saves the agreed fee and rebuilds its schedule. */
  private async writeFee(tx: Db, enrollmentId: string, fee: FeeTerms) {
    await tx.enrollmentFee.upsert({
      where: { enrollmentId },
      create: { ...fee, enrollmentId },
      update: fee,
    });
    await tx.feeInstallment.deleteMany({ where: { enrollmentId } });
    await tx.feeInstallment.createMany({
      data: scheduleFor(fee).map((i) => ({
        enrollmentId,
        seq: i.seq,
        dueDate: new Date(i.dueDate),
        amount: fromCents(i.amount),
      })),
    });
  }

  /** Everything the student's Payments tab shows for one enrollment. */
  async account(enrollmentId: string, { forStudent = false } = {}) {
    const row = await this.prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollmentId },
      include: accountInclude,
    });
    return this.toAccount(row, academyDate(), forStudent);
  }

  private toAccount(row: AccountRow, today: string, forStudent: boolean) {
    const live = row.payments.filter((p) => !p.voidedAt);
    const paid = live.reduce((sum, p) => sum + toCents(p.amount), 0);
    const computed = row.fee
      ? summarise(row.fee.installments, paid, today)
      : null;
    const payments = (forStudent ? live : row.payments).map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      amount: num(p.amount)!,
      paidOn: day(p.paidOn),
      method: p.method,
      reference: p.reference,
      note: forStudent ? null : p.note,
      createdAt: p.createdAt,
      ...(!forStudent && {
        recordedBy: p.recordedBy.fullName,
        voidedAt: p.voidedAt,
        voidedBy: p.voidedBy?.fullName ?? null,
        voidReason: p.voidReason,
      }),
    }));
    return {
      enrollmentId: row.id,
      registrationNo: row.registrationNo,
      enrollmentStatus: row.status,
      student: { id: row.student.id, fullName: row.student.profile.fullName },
      batch: {
        id: row.batch.id,
        code: row.batch.code,
        name: row.batch.name,
        startDate: day(row.batch.startDate),
        course: row.batch.course,
      },
      batchFee: publicBatchFee(row.batch.fee),
      fee: row.fee && {
        plan: row.fee.plan,
        totalAmount: num(row.fee.totalAmount)!,
        discount: num(row.fee.discount)!,
        discountReason: forStudent ? null : row.fee.discountReason,
        downPayment: num(row.fee.downPayment),
        frequency: row.fee.frequency,
        installmentCount: row.fee.installmentCount,
        firstDueDate: day(row.fee.firstDueDate),
      },
      summary: computed?.summary ?? {
        due: null,
        paid: fromCents(paid),
        remaining: null,
        credit: 0,
        overdue: 0,
        nextDue: null,
        status: 'NO_PLAN' as const,
      },
      installments: computed?.installments ?? [],
      payments,
    };
  }

  /** The signed-in student's accounts, one per enrollment. */
  async forStudent(user: Profile) {
    const rows = await this.prisma.enrollment.findMany({
      where: { student: { profileId: user.id } },
      orderBy: { enrolledAt: 'asc' },
      include: accountInclude,
    });
    const today = academyDate();
    return rows.map((r) => this.toAccount(r, today, true));
  }

  /** Records money received. The receipt number counts up within the current year. */
  async recordPayment(
    enrollmentId: string,
    dto: RecordPaymentDto,
    user: Profile,
  ) {
    const today = academyDate();
    if (dto.paidOn > today)
      throw new BadRequestException('The payment date cannot be in the future');
    const year = Number(today.slice(0, 4));
    const payment = await this.prisma.$transaction(async (tx) => {
      const enrollment = await tx.enrollment.findUniqueOrThrow({
        where: { id: enrollmentId },
        include: { fee: { select: { plan: true } } },
      });
      if (!enrollment.fee)
        throw new BadRequestException(
          'Choose a payment plan for this course before recording payments',
        );
      // A single INSERT … ON CONFLICT: parallel payments get different numbers.
      const { lastSeq } = await tx.receiptCounter.upsert({
        where: { year },
        create: { year, lastSeq: 1 },
        update: { lastSeq: { increment: 1 } },
      });
      return tx.payment.create({
        data: {
          enrollmentId,
          receiptNo: `RCPT-${year}-${String(lastSeq).padStart(6, '0')}`,
          amount: dto.amount,
          paidOn: new Date(dto.paidOn),
          method: dto.method,
          reference: dto.reference || null,
          note: dto.note || null,
          recordedById: user.id,
        },
      });
    });
    return {
      receiptNo: payment.receiptNo,
      account: await this.account(enrollmentId),
    };
  }

  /** Voids a payment entered by mistake. It stays in the history, crossed out. */
  async voidPayment(id: string, reason: string, user: Profile) {
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id },
    });
    if (payment.voidedAt)
      throw new ConflictException('This payment is already voided');
    await this.prisma.payment.update({
      where: { id },
      data: { voidedAt: new Date(), voidedById: user.id, voidReason: reason },
    });
    return this.account(payment.enrollmentId);
  }

  /** Students' balances for the admin Payments page and dashboard. */
  async overview({
    batchId,
    status,
    search,
    page = 1,
    pageSize = 50,
  }: Partial<PaymentsOverviewQuery> = {}) {
    const contains = { contains: search, mode: 'insensitive' } as const;
    const rows = await this.prisma.enrollment.findMany({
      where: {
        batchId,
        ...(search && {
          OR: [
            { registrationNo: contains },
            { student: { profile: { fullName: contains } } },
            { student: { nicOrPassport: contains } },
          ],
        }),
      },
      orderBy: { registrationNo: 'asc' },
      select: {
        id: true,
        registrationNo: true,
        status: true,
        student: {
          select: { id: true, profile: { select: { fullName: true } } },
        },
        batch: {
          select: {
            id: true,
            code: true,
            course: { select: { code: true, name: true } },
          },
        },
        fee: {
          select: {
            plan: true,
            installments: {
              select: { seq: true, dueDate: true, amount: true },
            },
          },
        },
      },
    });
    const sums = await this.prisma.payment.groupBy({
      by: ['enrollmentId'],
      where: { voidedAt: null, enrollmentId: { in: rows.map((r) => r.id) } },
      _sum: { amount: true },
    });
    const paidBy = new Map(
      sums.map((s) => [s.enrollmentId, toCents(s._sum.amount ?? 0)]),
    );
    const today = academyDate();

    const all = rows.map((r) => {
      const paid = paidBy.get(r.id) ?? 0;
      const s = r.fee
        ? summarise(r.fee.installments, paid, today).summary
        : null;
      return {
        enrollmentId: r.id,
        studentId: r.student.id,
        fullName: r.student.profile.fullName,
        registrationNo: r.registrationNo,
        enrollmentStatus: r.status,
        batch: { id: r.batch.id, code: r.batch.code, course: r.batch.course },
        plan: r.fee?.plan ?? null,
        due: s?.due ?? null,
        paid: fromCents(paid),
        remaining: s?.remaining ?? null,
        overdue: s?.overdue ?? 0,
        nextDue: s?.nextDue ?? null,
        status: (s?.status ?? 'NO_PLAN') as AccountStatus | 'NO_PLAN',
      };
    });
    const filtered = status ? all.filter((r) => r.status === status) : all;
    const sum = (xs: (number | null)[]) =>
      fromCents(xs.reduce<number>((t, x) => t + toCents(x ?? 0), 0));
    return {
      totals: {
        expected: sum(filtered.map((r) => r.due)),
        collected: sum(filtered.map((r) => r.paid)),
        outstanding: sum(filtered.map((r) => r.remaining)),
        overdue: sum(filtered.map((r) => r.overdue)),
      },
      counts: Object.fromEntries(
        (['PAID', 'OVERDUE', 'DUE_SOON', 'ON_TRACK', 'NO_PLAN'] as const).map(
          (k) => [k, all.filter((r) => r.status === k).length],
        ),
      ),
      total: filtered.length,
      page,
      pageSize,
      items: filtered.slice((page - 1) * pageSize, page * pageSize),
    };
  }
}
