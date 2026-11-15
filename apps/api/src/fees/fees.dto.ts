import { applyDecorators } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { Trim } from '../common/transforms.js';
import {
  InstallmentFrequency,
  PaymentMethod,
  PaymentPlan,
} from '../generated/prisma/enums.js';

const DATE = { strict: true, strictSeparator: true };
/** LKR with at most two decimals, up to 100 million. */
const Money = () =>
  applyDecorators(
    IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false }),
    Min(0),
    Max(100_000_000),
  );

/** The fee an intake offers. Installment fields are needed only when installments are enabled. */
export class BatchFeeDto {
  @Money()
  fullAmount: number;

  @IsBoolean()
  installmentsEnabled: boolean;

  /** Defaults to the full amount. */
  @ValidateIf(
    (o: BatchFeeDto) => o.installmentsEnabled && o.installmentTotal != null,
  )
  @Money()
  installmentTotal?: number | null;

  @ValidateIf(
    (o: BatchFeeDto) => o.installmentsEnabled && o.downPayment != null,
  )
  @Money()
  downPayment?: number | null;

  @ValidateIf((o: BatchFeeDto) => o.installmentsEnabled)
  @IsEnum(InstallmentFrequency)
  frequency?: InstallmentFrequency | null;

  /** Installments after the down payment. */
  @ValidateIf((o: BatchFeeDto) => o.installmentsEnabled)
  @IsInt()
  @Min(1)
  @Max(104)
  installmentCount?: number | null;

  /** Defaults to the intake's start date. */
  @IsOptional()
  @IsISO8601(DATE)
  firstDueDate?: string | null;
}

export class SetBatchFeeDto extends BatchFeeDto {
  /** Also reprice students already enrolled (their discounts and payments are kept). */
  @IsOptional()
  @IsBoolean()
  applyToEnrolled?: boolean;
}

export class SetEnrollmentFeeDto {
  @IsEnum(PaymentPlan)
  plan: PaymentPlan;

  @IsOptional()
  @Money()
  discount?: number;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  discountReason?: string | null;
}

export class RecordPaymentDto {
  @IsNumber({ maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false })
  @Min(0.01)
  @Max(100_000_000)
  amount: number;

  @IsISO8601(DATE)
  paidOn: string;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference?: string | null;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class VoidPaymentDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  reason: string;
}

export const ACCOUNT_STATUSES = [
  'PAID',
  'OVERDUE',
  'DUE_SOON',
  'ON_TRACK',
  'NO_PLAN',
] as const;
export type AccountFilter = (typeof ACCOUNT_STATUSES)[number];

export class PaymentsOverviewQuery {
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsIn(ACCOUNT_STATUSES)
  status?: AccountFilter;

  @Trim()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  page = 1;

  @Type(() => Number)
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 50;
}
