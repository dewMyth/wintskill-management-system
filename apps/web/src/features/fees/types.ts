export type PaymentPlan = 'FULL' | 'INSTALLMENTS';
export type Frequency = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY';
export type PaymentMethod =
  'CASH' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE' | 'OTHER';
export type InstallmentStatus = 'PAID' | 'PARTLY_PAID' | 'DUE' | 'OVERDUE';
export type AccountStatus =
  'PAID' | 'OVERDUE' | 'DUE_SOON' | 'ON_TRACK' | 'NO_PLAN';

/** The fee an intake offers. Amounts in LKR. */
export interface BatchFee {
  fullAmount: number;
  installmentsEnabled: boolean;
  installmentTotal: number | null;
  downPayment: number | null;
  frequency: Frequency | null;
  installmentCount: number | null;
  /** "YYYY-MM-DD"; null = the intake's start date. */
  firstDueDate: string | null;
}

export interface FeeSummary {
  due: number | null;
  paid: number;
  remaining: number | null;
  credit: number;
  overdue: number;
  nextDue: { dueDate: string; amount: number } | null;
  status: AccountStatus;
}

export interface Payment {
  id: string;
  receiptNo: string;
  amount: number;
  paidOn: string;
  method: PaymentMethod;
  reference: string | null;
  note: string | null;
  createdAt: string;
  /** Admin only. */
  recordedBy?: string;
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidReason?: string | null;
}

export interface FeeAccount {
  enrollmentId: string;
  registrationNo: string;
  enrollmentStatus: 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
  student: { id: string; fullName: string };
  batch: {
    id: string;
    code: string;
    name: string;
    startDate: string;
    course: { id: string; code: string; name: string };
  };
  batchFee: BatchFee | null;
  fee: {
    plan: PaymentPlan;
    totalAmount: number;
    discount: number;
    discountReason: string | null;
    downPayment: number | null;
    frequency: Frequency | null;
    installmentCount: number | null;
    firstDueDate: string;
  } | null;
  summary: FeeSummary;
  installments: {
    seq: number;
    dueDate: string;
    amount: number;
    paid: number;
    status: InstallmentStatus;
  }[];
  payments: Payment[];
}

export interface PaymentsOverviewRow {
  enrollmentId: string;
  studentId: string;
  fullName: string;
  registrationNo: string;
  enrollmentStatus: FeeAccount['enrollmentStatus'];
  batch: { id: string; code: string; course: { code: string; name: string } };
  plan: PaymentPlan | null;
  due: number | null;
  paid: number;
  remaining: number | null;
  overdue: number;
  nextDue: FeeSummary['nextDue'];
  status: AccountStatus;
}

export interface PaymentsOverview {
  totals: {
    expected: number;
    collected: number;
    outstanding: number;
    overdue: number;
  };
  counts: Record<AccountStatus, number>;
  total: number;
  page: number;
  pageSize: number;
  items: PaymentsOverviewRow[];
}

export const frequencyLabels: Record<Frequency, string> = {
  WEEKLY: 'Weekly',
  MONTHLY: 'Monthly',
  QUARTERLY: 'Every 3 months',
};

/** "3 monthly payments", "6 payments every 3 months" */
export const installmentsPhrase = (count: number, frequency: Frequency) =>
  frequency === 'QUARTERLY'
    ? `${count} payment${count === 1 ? '' : 's'} every 3 months`
    : `${count} ${frequency === 'WEEKLY' ? 'weekly' : 'monthly'} payment${count === 1 ? '' : 's'}`;

export const planLabels: Record<PaymentPlan, string> = {
  FULL: 'Pay in full',
  INSTALLMENTS: 'Installments',
};

export const methodLabels: Record<PaymentMethod, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank transfer',
  CARD: 'Card',
  CHEQUE: 'Cheque',
  OTHER: 'Other',
};

export const accountStatusLabels: Record<AccountStatus, string> = {
  PAID: 'Paid up',
  OVERDUE: 'Overdue',
  DUE_SOON: 'Due this week',
  ON_TRACK: 'On track',
  NO_PLAN: 'No plan',
};

export const installmentStatusLabels: Record<InstallmentStatus, string> = {
  PAID: 'Paid',
  PARTLY_PAID: 'Partly paid',
  DUE: 'Due',
  OVERDUE: 'Overdue',
};
