import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { academyDate } from '../src/common/academy-day.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import {
  createTestApp,
  createTestUser,
  randomLetters,
  signIn,
  supabaseAdmin,
  type TestUser,
} from './helpers.js';

let app: NestExpressApplication;
let server: App;
let prisma: PrismaService;
let admin: TestUser;
let teacher: TestUser;
const courseIds: string[] = [];
const today = academyDate();

const as = (token: string) => ({
  get: (url: string) =>
    request(server).get(`/api/v1${url}`).auth(token, { type: 'bearer' }),
  post: (url: string, body?: object) =>
    request(server)
      .post(`/api/v1${url}`)
      .auth(token, { type: 'bearer' })
      .send(body),
  put: (url: string, body: object) =>
    request(server)
      .put(`/api/v1${url}`)
      .auth(token, { type: 'bearer' })
      .send(body),
});
const adminApi = () => as(admin.token);

/** Installments: 10,000 down on 15 Jan 2026, then 3 monthly parts of 20,000. Full price 60,000. */
const installmentFee = {
  fullAmount: 60000,
  installmentsEnabled: true,
  installmentTotal: 70000,
  downPayment: 10000,
  frequency: 'MONTHLY',
  installmentCount: 3,
};

async function newCourse() {
  const code = `F${randomLetters(4)}`;
  const course = await prisma.course.create({
    data: { code, name: `Fees ${code}` },
  });
  courseIds.push(course.id);
  return course;
}

async function newIntake(fee?: object, startDate = '2026-01-15') {
  const course = await newCourse();
  const res = await adminApi()
    .post(`/courses/${course.id}/batches`, { startDate, fee })
    .expect(201);
  return res.body as { id: string; code: string };
}

async function register(batchId: string, plan?: string) {
  const res = await adminApi()
    .post('/students', {
      batchId,
      plan,
      fullName: 'Nimali Perera',
      nameWithInitials: 'N. Perera',
      nicOrPassport: `${Math.floor(1e11 + Math.random() * 9e11)}`,
      dateOfBirth: '2002-03-04',
      address: '1 Temple Road, Maharagama',
      mobilePhone: '0771234567',
    })
    .expect(201);
  const enrollment = await prisma.enrollment.findUniqueOrThrow({
    where: { registrationNo: res.body.registrationNo },
  });
  return { ...res.body, enrollmentId: enrollment.id } as {
    enrollmentId: string;
    profileId: string;
    username: string;
    temporaryPassword: string;
  };
}

const account = async (enrollmentId: string) =>
  (await adminApi().get(`/enrollments/${enrollmentId}/fee`).expect(200)).body;

const pay = (enrollmentId: string, amount: number, extra: object = {}) =>
  adminApi().post(`/enrollments/${enrollmentId}/payments`, {
    amount,
    paidOn: today,
    method: 'CASH',
    ...extra,
  });

beforeAll(async () => {
  ({ app, server, prisma } = await createTestApp());
  [admin, teacher] = await Promise.all([
    createTestUser(prisma, 'ADMIN'),
    createTestUser(prisma, 'TEACHER'),
  ]);
});

afterAll(async () => {
  const batch = { courseId: { in: courseIds } };
  const students = await prisma.student.findMany({
    where: { enrollments: { some: { batch } } },
  });
  // Enrollment deletes cascade to fees, schedules and payments.
  await prisma.enrollment.deleteMany({
    where: { studentId: { in: students.map((s) => s.id) } },
  });
  await prisma.student.deleteMany({
    where: { id: { in: students.map((s) => s.id) } },
  });
  const profileIds = students.map((s) => s.profileId);
  await prisma.profile.deleteMany({ where: { id: { in: profileIds } } });
  for (const id of profileIds) await supabaseAdmin.auth.admin.deleteUser(id);
  await prisma.batch.deleteMany({ where: batch });
  await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
  await Promise.all([admin.remove(), teacher.remove()]);
  await app.close();
});

describe('intake fee', () => {
  it('is saved with the intake and listed with it', async () => {
    const batch = await newIntake(installmentFee);
    const listed = (await adminApi().get('/batches').expect(200)).body.find(
      (b: { id: string }) => b.id === batch.id,
    );
    expect(listed.fee).toMatchObject({
      ...installmentFee,
      firstDueDate: null,
    });
  });

  it('rejects incomplete installment settings and a down payment that covers everything', async () => {
    const course = await newCourse();
    const post = (fee: object) =>
      adminApi().post(`/courses/${course.id}/batches`, {
        startDate: '2026-01-15',
        fee,
      });
    await post({ fullAmount: 1000, installmentsEnabled: true }).expect(400);
    await post({ fullAmount: -1, installmentsEnabled: false }).expect(400);
    await post({ fullAmount: 10.123, installmentsEnabled: false }).expect(400);
    await post({ ...installmentFee, downPayment: 70000 }).expect(400);
    // Installment fields are ignored when installments are off.
    const res = await post({
      fullAmount: 1000,
      installmentsEnabled: false,
      frequency: 'WEEKLY',
    }).expect(201);
    const fee = await prisma.batchFee.findUniqueOrThrow({
      where: { batchId: res.body.id },
    });
    expect(fee.frequency).toBeNull();
  });
});

describe('a student on installments', () => {
  it('gets a schedule, payments cover the oldest installment first, and a void restores the balance', async () => {
    const batch = await newIntake(installmentFee, '2030-01-15');
    const student = await register(batch.id, 'INSTALLMENTS');

    let a = await account(student.enrollmentId);
    expect(a.fee).toMatchObject({
      plan: 'INSTALLMENTS',
      totalAmount: 70000,
      discount: 0,
    });
    expect(a.installments.map((i: { dueDate: string }) => i.dueDate)).toEqual([
      '2030-01-15',
      '2030-02-15',
      '2030-03-15',
      '2030-04-15',
    ]);
    expect(a.summary).toMatchObject({
      due: 70000,
      paid: 0,
      remaining: 70000,
      status: 'ON_TRACK',
    });

    const paid = await pay(student.enrollmentId, 25000, {
      method: 'BANK_TRANSFER',
      reference: 'BOC 1234',
    }).expect(201);
    expect(paid.body.receiptNo).toMatch(/^RCPT-\d{4}-\d{6}$/);
    a = paid.body.account;
    expect(
      a.installments.map((i: { status: string; paid: number }) => [
        i.status,
        i.paid,
      ]),
    ).toEqual([
      ['PAID', 10000],
      ['PARTLY_PAID', 15000],
      ['DUE', 0],
      ['DUE', 0],
    ]);
    expect(a.summary).toMatchObject({
      paid: 25000,
      remaining: 45000,
      nextDue: { dueDate: '2030-02-15', amount: 5000 },
    });

    const paymentId = a.payments[0].id;
    a = (
      await adminApi()
        .post(`/payments/${paymentId}/void`, { reason: 'Wrong student' })
        .expect(201)
    ).body;
    expect(a.summary).toMatchObject({ paid: 0, remaining: 70000 });
    expect(a.payments[0]).toMatchObject({
      voidReason: 'Wrong student',
      voidedBy: 'E2E ADMIN',
    });
    await adminApi()
      .post(`/payments/${paymentId}/void`, { reason: 'Again' })
      .expect(409);
  });

  it('shows unpaid past installments as overdue', async () => {
    const batch = await newIntake(installmentFee, '2025-01-15');
    const student = await register(batch.id, 'INSTALLMENTS');
    await pay(student.enrollmentId, 10000).expect(201);
    const a = await account(student.enrollmentId);
    expect(a.summary).toMatchObject({ status: 'OVERDUE', overdue: 60000 });
  });

  it('refuses a future payment date and a zero amount', async () => {
    const batch = await newIntake(installmentFee);
    const student = await register(batch.id);
    await pay(student.enrollmentId, 100, { paidOn: '2099-01-01' }).expect(400);
    await pay(student.enrollmentId, 0).expect(400);
  });

  it('allows overpayment and shows it as a credit', async () => {
    const batch = await newIntake({
      fullAmount: 5000,
      installmentsEnabled: false,
    });
    const student = await register(batch.id);
    const a = (await pay(student.enrollmentId, 6000).expect(201)).body.account;
    expect(a.summary).toMatchObject({
      status: 'PAID',
      remaining: 0,
      credit: 1000,
    });
  });
});

describe('plans', () => {
  it('pays in full when no plan is given, and refuses installments the intake does not offer', async () => {
    const batch = await newIntake({
      fullAmount: 50000,
      installmentsEnabled: false,
    });
    const student = await register(batch.id);
    expect((await account(student.enrollmentId)).fee).toMatchObject({
      plan: 'FULL',
      totalAmount: 50000,
    });
    await adminApi()
      .put(`/enrollments/${student.enrollmentId}/fee`, { plan: 'INSTALLMENTS' })
      .expect(400);
  });

  it('an intake without a fee leaves the plan unchosen until the fee is set', async () => {
    const batch = await newIntake();
    const student = await register(batch.id, 'INSTALLMENTS');
    expect((await account(student.enrollmentId)).summary.status).toBe(
      'NO_PLAN',
    );
    await pay(student.enrollmentId, 1000).expect(400);
    await adminApi()
      .put(`/enrollments/${student.enrollmentId}/fee`, { plan: 'FULL' })
      .expect(400);

    await adminApi()
      .put(`/batches/${batch.id}/fee`, installmentFee)
      .expect(200);
    const a = (
      await adminApi()
        .put(`/enrollments/${student.enrollmentId}/fee`, {
          plan: 'INSTALLMENTS',
          discount: 5000,
          discountReason: 'Sibling',
        })
        .expect(200)
    ).body;
    expect(a.summary.due).toBe(65000);
    expect(a.installments[0].amount).toBe(10000);
    expect(a.fee.discountReason).toBe('Sibling');
  });

  it('changing the plan reprices from the intake and keeps payments', async () => {
    const batch = await newIntake(installmentFee);
    const student = await register(batch.id, 'INSTALLMENTS');
    await pay(student.enrollmentId, 10000).expect(201);
    const a = (
      await adminApi()
        .put(`/enrollments/${student.enrollmentId}/fee`, { plan: 'FULL' })
        .expect(200)
    ).body;
    expect(a.summary).toMatchObject({ due: 60000, paid: 10000 });
    expect(a.installments).toHaveLength(1);
    await adminApi()
      .put(`/enrollments/${student.enrollmentId}/fee`, {
        plan: 'FULL',
        discount: 70000,
      })
      .expect(400);
  });
});

describe('editing an intake fee', () => {
  it('reaches enrolled students only when asked, keeping discounts and payments', async () => {
    const batch = await newIntake(installmentFee, '2030-01-15');
    const full = await register(batch.id, 'FULL');
    const split = await register(batch.id, 'INSTALLMENTS');
    await adminApi()
      .put(`/enrollments/${full.enrollmentId}/fee`, {
        plan: 'FULL',
        discount: 5000,
      })
      .expect(200);
    await pay(full.enrollmentId, 20000).expect(201);

    const raised = {
      ...installmentFee,
      fullAmount: 65000,
      installmentTotal: 80000,
    };
    const newOnly = await adminApi()
      .put(`/batches/${batch.id}/fee`, raised)
      .expect(200);
    expect(newOnly.body).toMatchObject({ updated: 0, skipped: 0 });
    expect((await account(full.enrollmentId)).summary.due).toBe(55000);

    const all = await adminApi()
      .put(`/batches/${batch.id}/fee`, { ...raised, applyToEnrolled: true })
      .expect(200);
    expect(all.body).toMatchObject({ updated: 2, skipped: 0 });
    const f = await account(full.enrollmentId);
    expect(f.fee).toMatchObject({ totalAmount: 65000, discount: 5000 });
    expect(f.summary).toMatchObject({
      due: 60000,
      paid: 20000,
      remaining: 40000,
    });
    expect((await account(split.enrollmentId)).summary.due).toBe(80000);

    // Installments switched off: students on installments keep their plan.
    const off = await adminApi()
      .put(`/batches/${batch.id}/fee`, {
        fullAmount: 65000,
        installmentsEnabled: false,
        applyToEnrolled: true,
      })
      .expect(200);
    expect(off.body).toMatchObject({ updated: 1, skipped: 1 });
    expect((await account(split.enrollmentId)).fee.plan).toBe('INSTALLMENTS');
  });
});

describe('receipts and the overview', () => {
  it('gives parallel payments different receipt numbers', async () => {
    const batch = await newIntake({
      fullAmount: 100000,
      installmentsEnabled: false,
    });
    const student = await register(batch.id);
    const results = await Promise.all(
      Array.from({ length: 10 }, () => pay(student.enrollmentId, 100)),
    );
    const receipts = results.map((r) => r.body.receiptNo as string);
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(receipts).size).toBe(10);
    expect((await account(student.enrollmentId)).summary.paid).toBe(1000);
  });

  it('lists balances per student with totals, filtered by status', async () => {
    const batch = await newIntake(
      { fullAmount: 40000, installmentsEnabled: false },
      '2025-06-01',
    );
    const late = await register(batch.id);
    const done = await register(batch.id);
    await pay(done.enrollmentId, 40000).expect(201);
    await pay(late.enrollmentId, 15000).expect(201);

    const res = await adminApi()
      .get(`/payments?batchId=${batch.id}`)
      .expect(200);
    expect(res.body.totals).toEqual({
      expected: 80000,
      collected: 55000,
      outstanding: 25000,
      overdue: 25000,
    });
    expect(res.body.counts).toMatchObject({ PAID: 1, OVERDUE: 1 });
    const overdue = await adminApi()
      .get(`/payments?batchId=${batch.id}&status=OVERDUE`)
      .expect(200);
    expect(overdue.body.items).toHaveLength(1);
    expect(overdue.body.items[0]).toMatchObject({
      enrollmentId: late.enrollmentId,
      remaining: 25000,
      plan: 'FULL',
    });
  });
});

describe('the student', () => {
  it('sees their own payments, without voided entries or office notes', async () => {
    const batch = await newIntake({
      fullAmount: 30000,
      installmentsEnabled: false,
    });
    const student = await register(batch.id);
    const other = await register(batch.id);
    await pay(student.enrollmentId, 10000, { note: 'Paid by uncle' }).expect(
      201,
    );
    const wrong = (await pay(student.enrollmentId, 999).expect(201)).body;
    await adminApi()
      .post(`/payments/${wrong.account.payments[0].id}/void`, {
        reason: 'Typo',
      })
      .expect(201);
    await pay(other.enrollmentId, 5000).expect(201);

    await prisma.profile.update({
      where: { id: student.profileId },
      data: { mustChangePassword: false },
    });
    const token = await signIn(student.username, student.temporaryPassword);
    const mine = (await as(token).get('/me/payments').expect(200)).body;
    expect(mine).toHaveLength(1);
    expect(mine[0].summary).toMatchObject({ paid: 10000, remaining: 20000 });
    expect(mine[0].payments).toHaveLength(1);
    expect(mine[0].payments[0].note).toBeNull();
    expect(mine[0].payments[0]).not.toHaveProperty('recordedBy');
    await as(token).get(`/enrollments/${student.enrollmentId}/fee`).expect(403);
  });
});

describe('dashboard', () => {
  it('shows the outstanding fee total', async () => {
    const res = await as(admin.token).get('/dashboard').expect(200);
    expect(res.body.fees).toEqual({
      outstanding: expect.any(Number),
      overdue: expect.any(Number),
      overdueStudents: expect.any(Number),
    });
  });
});
