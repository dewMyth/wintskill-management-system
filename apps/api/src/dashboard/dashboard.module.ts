import { Module } from '@nestjs/common';
import { FeesModule } from '../fees/fees.module.js';
import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

@Module({
  imports: [FeesModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
