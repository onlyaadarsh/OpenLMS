import { Module } from '@nestjs/common';
import { TenantModule } from '../tenant/tenant.module';
import { WorkspaceController } from './workspace.controller';

@Module({
  imports: [TenantModule],
  controllers: [WorkspaceController],
})
export class WorkspaceModule {}
