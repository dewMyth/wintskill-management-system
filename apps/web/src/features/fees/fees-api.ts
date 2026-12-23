import { api } from '@/services/api';
import type {
  AccountStatus,
  BatchFee,
  FeeAccount,
  PaymentMethod,
  PaymentPlan,
  PaymentsOverview,
} from './types';

const listTag = { type: 'Fees' as const, id: 'LIST' };
const accountTag = (enrollmentId: string) => ({
  type: 'Fees' as const,
  id: enrollmentId,
});

export interface PaymentsQuery {
  batchId?: string;
  status?: AccountStatus;
  search?: string;
  page?: number;
}

export const feesApi = api.injectEndpoints({
  endpoints: (build) => ({
    getFeeAccount: build.query<FeeAccount, string>({
      query: (enrollmentId) => `enrollments/${enrollmentId}/fee`,
      providesTags: (_r, _e, id) => [accountTag(id)],
    }),
    getPayments: build.query<PaymentsOverview, PaymentsQuery>({
      query: (params) => ({ url: 'payments', params }),
      providesTags: [listTag],
    }),
    getMyPayments: build.query<FeeAccount[], void>({
      query: () => 'me/payments',
      providesTags: [listTag],
    }),
    setBatchFee: build.mutation<
      { updated: number; skipped: number },
      { batchId: string; courseId: string; applyToEnrolled: boolean } & BatchFee
    >({
      query: ({ batchId, courseId: _courseId, ...body }) => ({
        url: `batches/${batchId}/fee`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (_r, _e, { courseId }) => [
        { type: 'Course', id: courseId },
        { type: 'Batch', id: 'LIST' },
        'Fees',
      ],
    }),
    setEnrollmentFee: build.mutation<
      FeeAccount,
      {
        enrollmentId: string;
        plan: PaymentPlan;
        discount?: number;
        discountReason?: string | null;
      }
    >({
      query: ({ enrollmentId, ...body }) => ({
        url: `enrollments/${enrollmentId}/fee`,
        method: 'PUT',
        body,
      }),
      invalidatesTags: (_r, _e, { enrollmentId }) => [
        accountTag(enrollmentId),
        listTag,
      ],
    }),
    recordPayment: build.mutation<
      { receiptNo: string; account: FeeAccount },
      {
        enrollmentId: string;
        amount: number;
        paidOn: string;
        method: PaymentMethod;
        reference?: string | null;
        note?: string | null;
      }
    >({
      query: ({ enrollmentId, ...body }) => ({
        url: `enrollments/${enrollmentId}/payments`,
        method: 'POST',
        body,
      }),
      invalidatesTags: (_r, _e, { enrollmentId }) => [
        accountTag(enrollmentId),
        listTag,
      ],
    }),
    voidPayment: build.mutation<
      FeeAccount,
      { enrollmentId: string; paymentId: string; reason: string }
    >({
      query: ({ paymentId, reason }) => ({
        url: `payments/${paymentId}/void`,
        method: 'POST',
        body: { reason },
      }),
      invalidatesTags: (_r, _e, { enrollmentId }) => [
        accountTag(enrollmentId),
        listTag,
      ],
    }),
  }),
});

export const {
  useGetFeeAccountQuery,
  useGetPaymentsQuery,
  useGetMyPaymentsQuery,
  useSetBatchFeeMutation,
  useSetEnrollmentFeeMutation,
  useRecordPaymentMutation,
  useVoidPaymentMutation,
} = feesApi;
