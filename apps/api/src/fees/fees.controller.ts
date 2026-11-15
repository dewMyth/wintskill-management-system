import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators.js';
import type { Profile } from '../generated/prisma/client.js';
import {
  PaymentsOverviewQuery,
  RecordPaymentDto,
  SetBatchFeeDto,
  SetEnrollmentFeeDto,
  VoidPaymentDto,
} from './fees.dto.js';
import { FeesService } from './fees.service.js';

const id = new ParseUUIDPipe();

/** Course fees and payments. Only the admin records money; students read their own. */
@Controller()
@Roles('ADMIN')
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Put('batches/:id/fee')
  setBatchFee(
    @Param('id', id) batchId: string,
    @Body() dto: SetBatchFeeDto,
    @CurrentUser() user: Profile,
  ) {
    return this.fees.setBatchFee(batchId, dto, user);
  }

  @Get('enrollments/:id/fee')
  account(@Param('id', id) enrollmentId: string) {
    return this.fees.account(enrollmentId);
  }

  @Put('enrollments/:id/fee')
  setEnrollmentFee(
    @Param('id', id) enrollmentId: string,
    @Body() dto: SetEnrollmentFeeDto,
  ) {
    return this.fees.setEnrollmentFee(enrollmentId, dto);
  }

  @Post('enrollments/:id/payments')
  recordPayment(
    @Param('id', id) enrollmentId: string,
    @Body() dto: RecordPaymentDto,
    @CurrentUser() user: Profile,
  ) {
    return this.fees.recordPayment(enrollmentId, dto, user);
  }

  @Post('payments/:id/void')
  voidPayment(
    @Param('id', id) paymentId: string,
    @Body() dto: VoidPaymentDto,
    @CurrentUser() user: Profile,
  ) {
    return this.fees.voidPayment(paymentId, dto.reason, user);
  }

  @Get('payments')
  overview(@Query() query: PaymentsOverviewQuery) {
    return this.fees.overview(query);
  }

  @Get('me/payments')
  @Roles('STUDENT')
  mine(@CurrentUser() user: Profile) {
    return this.fees.forStudent(user);
  }
}
