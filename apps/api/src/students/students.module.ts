import { Module } from '@nestjs/common';
import { AccountsModule } from '../accounts/accounts.module.js';
import { EnrollmentsModule } from '../enrollments/enrollments.module.js';
import { FeesModule } from '../fees/fees.module.js';
import { StudentsController } from './students.controller.js';
import { StudentsService } from './students.service.js';

@Module({
  imports: [AccountsModule, EnrollmentsModule, FeesModule],
  controllers: [StudentsController],
  providers: [StudentsService],
})
export class StudentsModule {}
